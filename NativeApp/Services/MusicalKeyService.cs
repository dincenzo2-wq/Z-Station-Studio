using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace ZStationStudio.Services
{
    public readonly record struct MusicalKeyInfo(int Root, string Mode, string Source)
    {
        public static readonly MusicalKeyInfo None = new(-1, string.Empty, string.Empty);
        public bool IsValid => Root >= 0 && Root < 12;

        public string Label => MusicalKeyService.FormatKeyLabel(Root, Mode);
    }

    public sealed class MusicalKeyCacheEntry
    {
        public int Root { get; set; } = -1;
        public string Mode { get; set; } = string.Empty;
        public string Source { get; set; } = string.Empty;
        public long FileSize { get; set; }
    }

    /// <summary>
    /// Detects musical key (pitch class 0..11 + major/minor mode) via:
    /// 1) Fast, zero-I/O filename/folder parser (100% safe for Cloud-only files).
    /// 2) Real-FFT + 12-bin Chroma + Temperley Major/Minor profile correlation for local audio files.
    /// </summary>
    public sealed class MusicalKeyService
    {
        public static readonly string[] PitchNames =
        {
            "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"
        };

        // Temperley key profiles (same as tndp-x-fcxpvn-x-multiplysound KeyDetector)
        private static readonly double[] TemperleyMajor =
        {
            0.748, 0.060, 0.488, 0.082, 0.670, 0.460, 0.096, 0.715, 0.104, 0.366, 0.057, 0.400
        };

        private static readonly double[] TemperleyMinor =
        {
            0.712, 0.084, 0.474, 0.618, 0.049, 0.460, 0.105, 0.747, 0.404, 0.067, 0.133, 0.330
        };

        // Folder / Filename regexes (compiled once, zero disk I/O)
        private static readonly Regex KeyDirRegex = new(
            @"^key\s+of\s+([A-G][#b♯♭]?)(?:\s*(m|min|minor|maj|major))?(?:\s*[_:/\-]\s*[A-G][#b♯♭]?(?:\s*(?:m|min|minor|maj|major))?)?\s*$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex KeyParenSuffixRegex = new(
            @"\(\s*([A-G][#b♯♭]?)(?:\s*(m|min|minor|maj|major))?(?:\s*[:/\-_]\s*[A-G][#b♯♭]?(?:m|min|maj)?)?\s*\)\s*$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex KeyAfterModeRegex = new(
            @"\b(Major|Minor)\s+([A-G][#b♯♭]?)(?:[_:/\-][A-G][#b♯♭]?)?(?=$|[\s_\-)\].])",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex KeyBeforeModeRegex = new(
            @"(?:^|[\s_\-([.])([A-G][#b♯♭]?)(?:[_:/\-][A-G][#b♯♭]?)?\s*(m|min|minor|maj|major)(?=$|[\s_\-)\].])",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex KeyPrefixedRegex = new(
            @"\b(?:key|scale|gam|tone)[\s_\-:=]+([A-G][#b♯♭]?)\s*(m|min|minor|maj|major)?(?=$|[\s_\-)\].])",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex BareSharpFlatSuffixRegex = new(
            @"[\s_\-]([A-G][#b♯♭])(?=$|[\s_\-)\].])",
            RegexOptions.Compiled);

        private static readonly Regex TrailingSingleKeyRegex = new(
            @"[\s_\-]([A-G][#b♯♭]?)(m|min|maj)?\s*$",
            RegexOptions.Compiled);

        private readonly string _cacheFilePath;
        private readonly ConcurrentDictionary<string, MusicalKeyCacheEntry> _cache = new(StringComparer.OrdinalIgnoreCase);
        private readonly object _saveLock = new();

        public MusicalKeyService(string dataDir)
        {
            _cacheFilePath = Path.Combine(dataDir, "musical_keys_cache.json");
            LoadCache();
        }

        public static string FormatKeyLabel(int root, string? mode)
        {
            if (root < 0 || root >= 12) return string.Empty;
            string name = PitchNames[root];
            if (string.Equals(mode, "minor", StringComparison.OrdinalIgnoreCase))
                return name + "m";
            return name;
        }

        public static int ParsePitchClass(string? token)
        {
            if (string.IsNullOrWhiteSpace(token)) return -1;
            string s = token.Trim()
                .Replace('♯', '#')
                .Replace('♭', 'b');

            if (s.Length == 0) return -1;
            char letter = char.ToUpperInvariant(s[0]);
            int basePc = letter switch
            {
                'C' => 0,
                'D' => 2,
                'E' => 4,
                'F' => 5,
                'G' => 7,
                'A' => 9,
                'B' => 11,
                _ => -1
            };
            if (basePc < 0) return -1;

            if (s.Length >= 2)
            {
                if (s[1] == '#') basePc = (basePc + 1) % 12;
                else if (s[1] == 'b' || s[1] == 'B') basePc = (basePc + 11) % 12;
            }
            return basePc;
        }

        private static string NormalizeMode(string? modeToken)
        {
            if (string.IsNullOrWhiteSpace(modeToken)) return string.Empty;
            string m = modeToken.Trim().ToLowerInvariant();
            if (m == "m" || m.StartsWith("min", StringComparison.Ordinal)) return "minor";
            if (m.StartsWith("maj", StringComparison.Ordinal)) return "major";
            return string.Empty;
        }

        /// <summary>
        /// Pure-string musical key parser from file name and parent folder names (0ms, never touches disk/cloud).
        /// </summary>
        public static MusicalKeyInfo TryParseFromPath(string? filePath)
        {
            if (string.IsNullOrWhiteSpace(filePath)) return MusicalKeyInfo.None;

            string baseName = Path.GetFileNameWithoutExtension(filePath);
            if (!string.IsNullOrEmpty(baseName))
            {
                var fromName = TryParseFromText(baseName, allowTrailingBareNote: true);
                if (fromName.IsValid) return fromName;
            }

            // Check up to 2 parent directory names (e.g. "Key of Am", "F# Minor", "C#m")
            try
            {
                string? dir = Path.GetDirectoryName(filePath);
                for (int depth = 0; depth < 2 && !string.IsNullOrEmpty(dir); depth++)
                {
                    string dirName = Path.GetFileName(dir);
                    if (!string.IsNullOrEmpty(dirName))
                    {
                        var dm = KeyDirRegex.Match(dirName);
                        if (dm.Success)
                        {
                            int pc = ParsePitchClass(dm.Groups[1].Value);
                            if (pc >= 0)
                            {
                                string mode = NormalizeMode(dm.Groups[2].Value);
                                return new MusicalKeyInfo(pc, mode, "name");
                            }
                        }

                        var fromDir = TryParseFromText(dirName, allowTrailingBareNote: false);
                        if (fromDir.IsValid) return fromDir;
                    }
                    dir = Path.GetDirectoryName(dir);
                }
            }
            catch { }

            return MusicalKeyInfo.None;
        }

        private static MusicalKeyInfo TryParseFromText(string text, bool allowTrailingBareNote)
        {
            // 1. Explicit "Key of X" / "Key_Am" / "Scale Dm"
            var mPref = KeyPrefixedRegex.Match(text);
            if (mPref.Success)
            {
                int pc = ParsePitchClass(mPref.Groups[1].Value);
                if (pc >= 0) return new MusicalKeyInfo(pc, NormalizeMode(mPref.Groups[2].Value), "name");
            }

            // 2. Parenthesized suffix: "Hit (F#m)", "Pad (C# - Db)", "Loop (Am)"
            var mParen = KeyParenSuffixRegex.Match(text);
            if (mParen.Success)
            {
                int pc = ParsePitchClass(mParen.Groups[1].Value);
                if (pc >= 0) return new MusicalKeyInfo(pc, NormalizeMode(mParen.Groups[2].Value), "name");
            }

            // 3. Explicit mode before pitch: "Minor F#", "Major C"
            var mAfter = KeyAfterModeRegex.Match(text);
            if (mAfter.Success)
            {
                int pc = ParsePitchClass(mAfter.Groups[2].Value);
                if (pc >= 0) return new MusicalKeyInfo(pc, NormalizeMode(mAfter.Groups[1].Value), "name");
            }

            // 4. Explicit pitch + mode: "Am", "C#m", "Eb min", "D Major", "F#min"
            var mBefore = KeyBeforeModeRegex.Match(text);
            if (mBefore.Success)
            {
                string pitchStr = mBefore.Groups[1].Value;
                string modeStr = mBefore.Groups[2].Value;
                // Avoid matching random lowercase words like "am" unless pitch letter is uppercase or mode is explicit min/maj
                bool isExplicitMode = modeStr.Length >= 3;
                bool isUpperPitch = pitchStr.Length > 0 && char.IsUpper(pitchStr[0]);
                if (isExplicitMode || isUpperPitch)
                {
                    int pc = ParsePitchClass(pitchStr);
                    if (pc >= 0) return new MusicalKeyInfo(pc, NormalizeMode(modeStr), "name");
                }
            }

            // 5. Sharp/flat token with delimiter: "Riser_F#_120bpm"
            var mSharpFlat = BareSharpFlatSuffixRegex.Match(text);
            if (mSharpFlat.Success)
            {
                int pc = ParsePitchClass(mSharpFlat.Groups[1].Value);
                if (pc >= 0) return new MusicalKeyInfo(pc, string.Empty, "name");
            }

            // 6. Trailing uppercase single-letter key separated by space/underscore/hyphen: "Cinematic Drone C", "Sub Hit_G"
            if (allowTrailingBareNote)
            {
                var mTrail = TrailingSingleKeyRegex.Match(text);
                if (mTrail.Success)
                {
                    string pitchStr = mTrail.Groups[1].Value;
                    string modeStr = mTrail.Groups[2].Value;
                    // Guard against common trailing single letters like "v2", "A" in "Part A", etc.
                    if (pitchStr.Length >= 2 || !string.IsNullOrEmpty(modeStr))
                    {
                        int pc = ParsePitchClass(pitchStr);
                        if (pc >= 0) return new MusicalKeyInfo(pc, NormalizeMode(modeStr), "name");
                    }
                }
            }

            return MusicalKeyInfo.None;
        }

        public static string FormatCompactLabel(MusicalKeyInfo info)
        {
            if (!info.IsValid) return "-";
            string name = PitchNames[info.Root];
            if (string.Equals(info.Mode, "minor", StringComparison.OrdinalIgnoreCase))
                return name + "m";
            if (string.Equals(info.Mode, "major", StringComparison.OrdinalIgnoreCase))
                return name + "M";
            return name;
        }

        public static bool TryParseCompactLabel(string? label, out MusicalKeyInfo info)
        {
            info = MusicalKeyInfo.None;
            if (string.IsNullOrWhiteSpace(label)) return false;
            string s = label.Trim();
            if (s == "-")
            {
                info = new MusicalKeyInfo(-1, string.Empty, "atonal");
                return true;
            }
            string mode = string.Empty;
            if (s.EndsWith("m", StringComparison.Ordinal))
            {
                mode = "minor";
                s = s[..^1];
            }
            else if (s.EndsWith("M", StringComparison.Ordinal))
            {
                mode = "major";
                s = s[..^1];
            }
            int pc = ParsePitchClass(s);
            if (pc < 0) return false;
            info = new MusicalKeyInfo(pc, mode, "fft");
            return true;
        }

        /// <summary>
        /// Merges keys from AppSettings.MusicalKeys (sfx-settings-sync.json) into the in-memory cache.
        /// Returns true if local cache had additional entries not yet present in settingsKeys.
        /// </summary>
        public bool SyncFromSettings(Dictionary<string, string>? settingsKeys)
        {
            if (settingsKeys != null)
            {
                foreach (var kv in settingsKeys)
                {
                    string norm = DataManager.NormalizePath(kv.Key);
                    if (string.IsNullOrEmpty(norm)) continue;
                    if (TryParseCompactLabel(kv.Value, out var parsed))
                    {
                        if (!_cache.TryGetValue(norm, out var existing) || existing.Root < 0)
                        {
                            _cache[norm] = new MusicalKeyCacheEntry
                            {
                                Root = parsed.Root,
                                Mode = parsed.Mode,
                                Source = parsed.Source
                            };
                        }
                    }
                }
            }

            if (settingsKeys == null) return false;
            foreach (var kv in _cache)
            {
                if (!settingsKeys.ContainsKey(kv.Key)) return true;
            }
            return false;
        }

        /// <summary>
        /// Exports all cached FFT keys into AppSettings.MusicalKeys so they are persisted
        /// and synced inside sfx-settings-sync.json.
        /// </summary>
        public int ExportToSettings(Dictionary<string, string> settingsKeys)
        {
            int addedOrUpdated = 0;
            foreach (var kv in _cache)
            {
                var info = kv.Value.Root >= 0 && kv.Value.Root < 12
                    ? new MusicalKeyInfo(kv.Value.Root, kv.Value.Mode ?? string.Empty, kv.Value.Source ?? "fft")
                    : MusicalKeyInfo.None;
                string compact = FormatCompactLabel(info);
                if (!settingsKeys.TryGetValue(kv.Key, out var cur) || cur != compact)
                {
                    settingsKeys[kv.Key] = compact;
                    addedOrUpdated++;
                }
            }
            return addedOrUpdated;
        }

        public bool TryGetCached(string filePath, out MusicalKeyInfo info)
        {
            string norm = DataManager.NormalizePath(filePath);
            if (_cache.TryGetValue(norm, out var entry) && entry.Root >= 0 && entry.Root < 12)
            {
                info = new MusicalKeyInfo(entry.Root, entry.Mode ?? string.Empty, entry.Source ?? "fft");
                return true;
            }
            info = MusicalKeyInfo.None;
            return false;
        }

        public bool HasCacheEntry(string filePath)
        {
            string norm = DataManager.NormalizePath(filePath);
            return _cache.ContainsKey(norm);
        }

        public void SetCached(string filePath, MusicalKeyInfo info, long fileSize = 0)
        {
            string norm = DataManager.NormalizePath(filePath);
            if (string.IsNullOrEmpty(norm)) return;
            _cache[norm] = new MusicalKeyCacheEntry
            {
                Root = info.IsValid ? info.Root : -1,
                Mode = info.IsValid ? info.Mode : string.Empty,
                Source = info.IsValid ? info.Source : "atonal",
                FileSize = fileSize
            };
        }

        public void SaveCache()
        {
            lock (_saveLock)
            {
                try
                {
                    var dir = Path.GetDirectoryName(_cacheFilePath);
                    if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                    string json = JsonSerializer.Serialize(_cache, new JsonSerializerOptions { WriteIndented = false });
                    string tmp = _cacheFilePath + ".tmp";
                    File.WriteAllText(tmp, json);
                    File.Move(tmp, _cacheFilePath, overwrite: true);
                }
                catch { }
            }
        }

        private void LoadCache()
        {
            try
            {
                if (!File.Exists(_cacheFilePath)) return;
                string json = File.ReadAllText(_cacheFilePath);
                var loaded = JsonSerializer.Deserialize<Dictionary<string, MusicalKeyCacheEntry>>(json);
                if (loaded == null) return;
                foreach (var kv in loaded)
                {
                    _cache[kv.Key] = kv.Value;
                }
            }
            catch { }
        }

        /// <summary>
        /// Analyzes a local (non-cloud) audio file via Real-FFT + 12-bin Chroma + Temperley key profiles.
        /// Never call this on a cloud-only file!
        /// </summary>
        public static MusicalKeyInfo AnalyzeLocalAudioFile(string filePath, CancellationToken ct = default)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(filePath) || !File.Exists(filePath)) return MusicalKeyInfo.None;
                if (VideoPreviewService.IsCloudPlaceholder(filePath)) return MusicalKeyInfo.None;

                using var reader = new UniversalAudioReader(filePath);
                int sampleRate = reader.WaveFormat.SampleRate;
                int channels = Math.Max(1, reader.WaveFormat.Channels);
                if (sampleRate < 8000) return MusicalKeyInfo.None;

                // Skip first 10% for long tracks to avoid silent/intro fade-ins
                double totalSec = reader.TotalTime.TotalSeconds;
                if (totalSec > 18.0)
                {
                    try { reader.CurrentTime = TimeSpan.FromSeconds(Math.Min(totalSec * 0.12, 15.0)); } catch { }
                }

                // Read up to 24 seconds of mono samples (decimated if sampleRate > 48000)
                const double maxAnalyzeSeconds = 24.0;
                int maxMonoSamples = (int)Math.Min(sampleRate * maxAnalyzeSeconds, 24 * 48000);
                var mono = new float[maxMonoSamples];
                float[] readBuf = new float[8192 * channels];
                int monoCount = 0;

                while (monoCount < maxMonoSamples)
                {
                    ct.ThrowIfCancellationRequested();
                    int toRead = Math.Min(readBuf.Length, (maxMonoSamples - monoCount) * channels);
                    int read = reader.Read(readBuf, 0, toRead);
                    if (read <= 0) break;

                    int frames = read / channels;
                    for (int f = 0; f < frames && monoCount < maxMonoSamples; f++)
                    {
                        float sum = 0f;
                        int baseIdx = f * channels;
                        for (int ch = 0; ch < channels; ch++)
                        {
                            sum += readBuf[baseIdx + ch];
                        }
                        mono[monoCount++] = sum / channels;
                    }
                }

                if (monoCount < 8192) return MusicalKeyInfo.None;

                double[] chroma = ComputeChroma(mono, monoCount, sampleRate);
                var (root, mode, score) = MatchTemperleyKey(chroma);

                // Reject pure noise / atonal impacts / clicks
                if (root < 0 || score < 0.36) return MusicalKeyInfo.None;

                return new MusicalKeyInfo(root, mode, "fft");
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch
            {
                return MusicalKeyInfo.None;
            }
        }

        private static double[] ComputeChroma(float[] mono, int length, int sampleRate)
        {
            const int n = 8192;
            const int hop = 2048;
            var total = new double[12];
            if (length < n) return total;

            var fft = new RealFft(n);
            var mags = new double[n / 2];
            var binPc = new int[n / 2];
            var binW = new double[n / 2];
            Array.Fill(binPc, -1);

            for (int k = 1; k < n / 2; k++)
            {
                double f = (double)k * sampleRate / n;
                if (f < 60.0 || f > 2200.0) continue;
                double midi = 69.0 + 12.0 * Math.Log2(f / 440.0);
                int nearest = (int)Math.Round(midi);
                double dev = Math.Abs(midi - nearest);
                binPc[k] = ((nearest % 12) + 12) % 12;
                binW[k] = Math.Max(0.0, 1.0 - dev * 1.6);
            }

            var frame = new double[12];
            for (int start = 0; start + n <= length; start += hop)
            {
                fft.Magnitudes(mono, start, mags);
                Array.Clear(frame, 0, 12);
                for (int k = 1; k < n / 2; k++)
                {
                    int pc = binPc[k];
                    if (pc >= 0 && mags[k] > 0)
                    {
                        frame[pc] += Math.Sqrt(mags[k]) * binW[k];
                    }
                }
                double s = 0;
                for (int i = 0; i < 12; i++) s += frame[i];
                if (s > 1e-6)
                {
                    for (int i = 0; i < 12; i++) total[i] += frame[i] / s;
                }
            }

            double mx = 1e-9;
            for (int i = 0; i < 12; i++)
            {
                if (total[i] > mx) mx = total[i];
            }
            for (int i = 0; i < 12; i++) total[i] /= mx;
            return total;
        }

        private static (int Root, string Mode, double Score) MatchTemperleyKey(double[] chroma)
        {
            int bestRoot = -1;
            string bestMode = string.Empty;
            double bestScore = -2.0;
            var rotated = new double[12];

            for (int root = 0; root < 12; root++)
            {
                for (int m = 0; m < 2; m++)
                {
                    double[] prof = m == 0 ? TemperleyMajor : TemperleyMinor;
                    for (int i = 0; i < 12; i++)
                    {
                        rotated[i] = prof[((i - root) % 12 + 12) % 12];
                    }
                    double r = Pearson(chroma, rotated);
                    if (r > bestScore)
                    {
                        bestScore = r;
                        bestRoot = root;
                        bestMode = m == 0 ? "major" : "minor";
                    }
                }
            }

            return (bestRoot, bestMode, bestScore);
        }

        private static double Pearson(double[] a, double[] b)
        {
            double ma = 0, mb = 0;
            for (int i = 0; i < 12; i++)
            {
                ma += a[i];
                mb += b[i];
            }
            ma /= 12.0;
            mb /= 12.0;

            double num = 0, da = 0, db = 0;
            for (int i = 0; i < 12; i++)
            {
                double x = a[i] - ma;
                double y = b[i] - mb;
                num += x * y;
                da += x * x;
                db += y * y;
            }
            double d = Math.Sqrt(da * db);
            return d > 1e-9 ? num / d : 0.0;
        }

        private sealed class RealFft
        {
            private readonly int _n;
            private readonly double[] _win;
            private readonly int[] _bitRev;
            private readonly double[] _cosTbl;
            private readonly double[] _sinTbl;
            private readonly double[] _re;
            private readonly double[] _im;

            public RealFft(int size)
            {
                _n = size;
                _win = new double[size];
                for (int i = 0; i < size; i++)
                {
                    _win[i] = 0.5 * (1.0 - Math.Cos(2.0 * Math.PI * i / (size - 1)));
                }
                int bits = (int)Math.Round(Math.Log2(size));
                _bitRev = new int[size];
                for (int i = 0; i < size; i++)
                {
                    int x = i, y = 0;
                    for (int b = 0; b < bits; b++)
                    {
                        y = (y << 1) | (x & 1);
                        x >>= 1;
                    }
                    _bitRev[i] = y;
                }
                _cosTbl = new double[size / 2];
                _sinTbl = new double[size / 2];
                for (int i = 0; i < size / 2; i++)
                {
                    double ang = -2.0 * Math.PI * i / size;
                    _cosTbl[i] = Math.Cos(ang);
                    _sinTbl[i] = Math.Sin(ang);
                }
                _re = new double[size];
                _im = new double[size];
            }

            public void Magnitudes(float[] src, int offset, double[] output)
            {
                int n = _n;
                for (int i = 0; i < n; i++)
                {
                    int j = _bitRev[i];
                    _re[j] = src[offset + i] * _win[i];
                    _im[j] = 0.0;
                }

                for (int len = 2; len <= n; len <<= 1)
                {
                    int half = len >> 1;
                    int step = n / len;
                    for (int i = 0; i < n; i += len)
                    {
                        for (int k = 0; k < half; k++)
                        {
                            int tw = k * step;
                            double wr = _cosTbl[tw];
                            double wi = _sinTbl[tw];
                            double uR = _re[i + k];
                            double uI = _im[i + k];
                            int vIdx = i + k + half;
                            double tR = wr * _re[vIdx] - wi * _im[vIdx];
                            double tI = wr * _im[vIdx] + wi * _re[vIdx];
                            _re[vIdx] = uR - tR;
                            _im[vIdx] = uI - tI;
                            _re[i + k] = uR + tR;
                            _im[i + k] = uI + tI;
                        }
                    }
                }

                int halfN = n >> 1;
                for (int k = 0; k < halfN; k++)
                {
                    output[k] = Math.Sqrt(_re[k] * _re[k] + _im[k] * _im[k]);
                }
            }
        }
    }
}
