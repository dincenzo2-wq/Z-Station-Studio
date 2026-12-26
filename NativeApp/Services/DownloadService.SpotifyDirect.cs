using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using ZStationStudio.Models;

namespace ZStationStudio.Services
{
    public sealed partial class DownloadService
    {
        private static readonly HttpClient SpotifyHttp = CreateSpotifyHttpClient();

        private static readonly string[] SpotifyForbiddenVideoWords =
        {
            "live", "cover", "remix", "karaoke", "instrumental",
            "sped up", "speed up", "slowed", "nightcore", "reverb",
            "8d", "acoustic", "lofi", "lo fi", "reaction", "tribute", "parody"
        };

        private static HttpClient CreateSpotifyHttpClient()
        {
            var client = new HttpClient(new HttpClientHandler
            {
                AutomaticDecompression = DecompressionMethods.All,
                AllowAutoRedirect = true
            })
            {
                Timeout = TimeSpan.FromSeconds(30)
            };
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", BrowserUserAgent);
            client.DefaultRequestHeaders.TryAddWithoutValidation("Accept-Language", "en-US,en;q=0.9");
            return client;
        }

        private sealed class SpotifyTrackInfo
        {
            public string Id { get; init; } = string.Empty;
            public string Title { get; init; } = string.Empty;
            public string Artists { get; init; } = string.Empty;
            public double DurationSec { get; init; }
            public string Album { get; init; } = string.Empty;
            public string? CoverUrl { get; init; }
        }

        private sealed class YtCandidate
        {
            public string Id { get; init; } = string.Empty;
            public double DurationSec { get; init; }
            public string Channel { get; init; } = string.Empty;
            public string Title { get; init; } = string.Empty;
        }

        private enum SpotifyTrackOutcome
        {
            Success,
            Skipped,
            Failed
        }

        private async Task<bool> RunSpotifyAsync(
            DownloadRequest request,
            DownloaderConfig config,
            string saveDir,
            string toolsDir,
            Action<string, string> onLog,
            CancellationToken ct)
        {
            onLog("Bắt đầu xử lý Spotify (metadata Spotify → audio YouTube → ffmpeg)...", "system");

            if (!TryParseSpotifyUrl(request.Url, out string kind, out string spotifyId))
            {
                onLog("Link Spotify không hợp lệ. Hãy dán link open.spotify.com (track, album, playlist, artist) hoặc spotify:track:...", "error");
                return false;
            }

            string ytDlp = !string.IsNullOrWhiteSpace(config.YtDlpPath) && File.Exists(config.YtDlpPath)
                ? config.YtDlpPath
                : FindTool("yt-dlp.exe", toolsDir);
            if (string.IsNullOrWhiteSpace(ytDlp) || !File.Exists(ytDlp))
            {
                onLog("Không tìm thấy yt-dlp.exe. Hãy bấm 'Cài / cập nhật tự động' trong Cài đặt.", "error");
                return false;
            }

            string ffmpegPath = Path.Combine(ResolveFfmpegDir(ytDlp, toolsDir), "ffmpeg.exe");
            if (!File.Exists(ffmpegPath)) ffmpegPath = ResolveFfmpeg(toolsDir, toolsDir);
            if (!File.Exists(ffmpegPath))
            {
                onLog("Không tìm thấy ffmpeg.exe. Hãy bấm 'Cài / cập nhật tự động' trong Cài đặt.", "error");
                return false;
            }

            List<SpotifyTrackInfo> tracks;
            try
            {
                onLog($"Đang lấy metadata từ Spotify ({kind})...", "system");
                tracks = await FetchSpotifyTracksAsync(kind, spotifyId, ct).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                onLog($"Không lấy được metadata Spotify: {ex.Message}", "error");
                return false;
            }

            if (tracks.Count == 0)
            {
                onLog("Không tìm thấy bài hát nào trong liên kết Spotify này.", "error");
                return false;
            }

            onLog($"Đã lấy thông tin {tracks.Count} bài từ Spotify.", "system");

            string format = NormalizeSpotifyAudioFormat(config.Settings.Format);
            string overwrite = (config.Settings.Overwrite ?? "skip").Trim().ToLowerInvariant();

            int successCount = 0;
            int skippedCount = 0;
            int failedCount = 0;

            for (int i = 0; i < tracks.Count; i++)
            {
                ct.ThrowIfCancellationRequested();
                SpotifyTrackInfo track = tracks[i];
                onLog($"[{i + 1}/{tracks.Count}] {track.Artists} - {track.Title}", "info");

                SpotifyTrackOutcome outcome;
                try
                {
                    outcome = await DownloadSpotifyTrackAsync(
                        track,
                        config,
                        saveDir,
                        toolsDir,
                        ytDlp,
                        ffmpegPath,
                        format,
                        overwrite,
                        onLog,
                        ct).ConfigureAwait(false);
                }
                catch (OperationCanceledException)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    onLog($"Lỗi xử lý bài hát: {ex.Message}", "error");
                    outcome = SpotifyTrackOutcome.Failed;
                }

                if (outcome == SpotifyTrackOutcome.Success) successCount++;
                else if (outcome == SpotifyTrackOutcome.Skipped) skippedCount++;
                else failedCount++;
            }

            bool allOk = failedCount == 0 && (successCount + skippedCount) > 0;
            onLog(
                $"Hoàn tất Spotify: {successCount} tải xong, {skippedCount} bỏ qua, {failedCount} lỗi.",
                allOk ? "success" : (successCount > 0 ? "warn" : "error"));
            return successCount > 0 || (skippedCount > 0 && failedCount == 0);
        }

        private static bool TryParseSpotifyUrl(string input, out string kind, out string id)
        {
            kind = string.Empty;
            id = string.Empty;
            if (string.IsNullOrWhiteSpace(input)) return false;

            string text = input.Trim();
            Match match = Regex.Match(
                text,
                @"(?:open\.spotify\.com/(?:(?:intl-[a-z]{2}(?:-[a-z]{2})?|embed)/)?|spotify:)(track|album|playlist|artist)[/:]([A-Za-z0-9]+)",
                RegexOptions.IgnoreCase);
            if (!match.Success)
            {
                match = Regex.Match(
                    text,
                    @"spotify\.com/(?:intl-[^/]+/)?(track|album|playlist|artist)/([A-Za-z0-9]+)",
                    RegexOptions.IgnoreCase);
            }
            if (!match.Success) return false;

            kind = match.Groups[1].Value.ToLowerInvariant();
            id = match.Groups[2].Value;
            return id.Length >= 10;
        }

        private static async Task<List<SpotifyTrackInfo>> FetchSpotifyTracksAsync(
            string kind,
            string id,
            CancellationToken ct)
        {
            string embedUrl = $"https://open.spotify.com/embed/{kind}/{id}";
            using HttpResponseMessage res = await SpotifyHttp.GetAsync(embedUrl, ct).ConfigureAwait(false);
            if (!res.IsSuccessStatusCode)
            {
                throw new InvalidOperationException($"Spotify trả về HTTP {(int)res.StatusCode}");
            }

            string html = await res.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            Match match = Regex.Match(
                html,
                "<script[^>]*id=\"__NEXT_DATA__\"[^>]*>(.*?)</script>",
                RegexOptions.Singleline | RegexOptions.IgnoreCase);
            if (!match.Success)
            {
                throw new InvalidOperationException("Spotify đã đổi định dạng trang, không đọc được metadata.");
            }

            using JsonDocument doc = JsonDocument.Parse(match.Groups[1].Value);
            JsonElement entity = doc.RootElement;
            foreach (string part in new[] { "props", "pageProps", "state", "data", "entity" })
            {
                if (!entity.TryGetProperty(part, out JsonElement next))
                {
                    throw new InvalidOperationException("Dữ liệu Spotify không đầy đủ.");
                }
                entity = next;
            }

            string? coverUrl = ExtractSpotifyCoverUrl(entity);
            var tracks = new List<SpotifyTrackInfo>();

            if (entity.TryGetProperty("trackList", out JsonElement list) &&
                list.ValueKind == JsonValueKind.Array &&
                list.GetArrayLength() > 0)
            {
                foreach (JsonElement item in list.EnumerateArray())
                {
                    if (item.ValueKind != JsonValueKind.Object) continue;
                    if (item.TryGetProperty("isPlayable", out JsonElement playable) &&
                        playable.ValueKind == JsonValueKind.False)
                    {
                        continue;
                    }

                    string title = GetJsonString(item, "title") ?? GetJsonString(item, "name") ?? string.Empty;
                    string cleanTitle = CleanSpotifyText(title);
                    if (string.IsNullOrWhiteSpace(cleanTitle)) continue;

                    string artists = CleanSpotifyArtists(GetJsonString(item, "subtitle") ?? string.Empty);
                    if (string.IsNullOrWhiteSpace(artists)) artists = "Unknown Artist";

                    string uri = GetJsonString(item, "uri") ?? string.Empty;
                    string trackId = uri.StartsWith("spotify:track:", StringComparison.OrdinalIgnoreCase)
                        ? uri["spotify:track:".Length..]
                        : string.Empty;
                    double durationSec = item.TryGetProperty("duration", out JsonElement dur) &&
                                         dur.ValueKind == JsonValueKind.Number
                        ? dur.GetDouble() / 1000.0
                        : 0;

                    tracks.Add(new SpotifyTrackInfo
                    {
                        Id = trackId,
                        Title = cleanTitle,
                        Artists = artists,
                        DurationSec = durationSec,
                        CoverUrl = coverUrl
                    });
                }
            }

            string entityType = GetJsonString(entity, "type") ?? kind;
            if (tracks.Count == 0 && string.Equals(entityType, "track", StringComparison.OrdinalIgnoreCase))
            {
                string title = CleanSpotifyText(GetJsonString(entity, "title") ?? GetJsonString(entity, "name") ?? string.Empty);
                if (string.IsNullOrWhiteSpace(title))
                {
                    throw new InvalidOperationException("Không tìm thấy tên bài hát trong dữ liệu Spotify.");
                }

                string artists = "Unknown Artist";
                if (entity.TryGetProperty("artists", out JsonElement artistsEl) &&
                    artistsEl.ValueKind == JsonValueKind.Array)
                {
                    var names = new List<string>();
                    foreach (JsonElement artist in artistsEl.EnumerateArray())
                    {
                        string name = CleanSpotifyText(GetJsonString(artist, "name") ?? string.Empty);
                        if (!string.IsNullOrWhiteSpace(name)) names.Add(name);
                    }
                    if (names.Count > 0) artists = string.Join(", ", names);
                }
                else
                {
                    string sub = CleanSpotifyArtists(GetJsonString(entity, "subtitle") ?? string.Empty);
                    if (!string.IsNullOrWhiteSpace(sub)) artists = sub;
                }

                double durationSec = entity.TryGetProperty("duration", out JsonElement dur) &&
                                     dur.ValueKind == JsonValueKind.Number
                    ? dur.GetDouble() / 1000.0
                    : 0;

                tracks.Add(new SpotifyTrackInfo
                {
                    Id = GetJsonString(entity, "id") ?? id,
                    Title = title,
                    Artists = artists,
                    DurationSec = durationSec,
                    CoverUrl = coverUrl
                });
            }

            return tracks;
        }

        private static string? ExtractSpotifyCoverUrl(JsonElement entity)
        {
            if (entity.TryGetProperty("visualIdentity", out JsonElement visual) &&
                visual.ValueKind == JsonValueKind.Object &&
                visual.TryGetProperty("image", out JsonElement images) &&
                images.ValueKind == JsonValueKind.Array)
            {
                string? best = null;
                double bestWidth = -1;
                foreach (JsonElement image in images.EnumerateArray())
                {
                    string? url = GetJsonString(image, "url");
                    if (string.IsNullOrWhiteSpace(url)) continue;
                    double width = image.TryGetProperty("maxWidth", out JsonElement w) &&
                                   w.ValueKind == JsonValueKind.Number
                        ? w.GetDouble()
                        : 0;
                    if (width > bestWidth)
                    {
                        bestWidth = width;
                        best = url;
                    }
                }
                if (!string.IsNullOrWhiteSpace(best)) return best;
            }

            if (entity.TryGetProperty("coverArt", out JsonElement coverArt) &&
                coverArt.ValueKind == JsonValueKind.Object &&
                coverArt.TryGetProperty("sources", out JsonElement sources) &&
                sources.ValueKind == JsonValueKind.Array)
            {
                foreach (JsonElement source in sources.EnumerateArray())
                {
                    string? url = GetJsonString(source, "url");
                    if (!string.IsNullOrWhiteSpace(url)) return url;
                }
            }

            return null;
        }

        private static string? GetJsonString(JsonElement element, string name)
        {
            if (element.ValueKind != JsonValueKind.Object) return null;
            if (element.TryGetProperty(name, out JsonElement prop) && prop.ValueKind == JsonValueKind.String)
            {
                return prop.GetString();
            }
            return null;
        }

        private static string CleanSpotifyText(string value)
        {
            if (string.IsNullOrEmpty(value)) return string.Empty;
            var sb = new StringBuilder(value.Length);
            foreach (char c in value)
            {
                if (c == '\u200B' || c == '\u200C' || c == '\u200D' || c == '\uFEFF' || char.IsControl(c))
                {
                    continue;
                }
                sb.Append(c);
            }
            return Regex.Replace(sb.ToString(), @"\s+", " ").Trim();
        }

        private static string CleanSpotifyArtists(string value)
        {
            string cleaned = CleanSpotifyText(value);
            cleaned = Regex.Replace(cleaned, @"\s*,\s*", ", ");
            return cleaned.Trim(' ', ',');
        }

        private async Task<SpotifyTrackOutcome> DownloadSpotifyTrackAsync(
            SpotifyTrackInfo track,
            DownloaderConfig config,
            string saveDir,
            string toolsDir,
            string ytDlp,
            string ffmpegPath,
            string format,
            string overwrite,
            Action<string, string> onLog,
            CancellationToken ct)
        {
            string baseName = SanitizeFileName(string.IsNullOrWhiteSpace(track.Artists)
                ? track.Title
                : $"{track.Artists} - {track.Title}");
            if (baseName.Length > 150) baseName = baseName[..150].Trim();
            string finalPath = Path.Combine(saveDir, $"{baseName}.{format}");

            if (File.Exists(finalPath) && overwrite == "skip")
            {
                onLog($"Đã có sẵn trong thư mục, bỏ qua: {Path.GetFileName(finalPath)}", "system");
                return SpotifyTrackOutcome.Skipped;
            }

            string tempDir = Path.Combine(Path.GetTempPath(), "ZStationDownloader_ytdlp");
            Directory.CreateDirectory(tempDir);
            string tempBase = "zs_" + Guid.NewGuid().ToString("N");

            if (File.Exists(finalPath) && overwrite == "metadata")
            {
                string? existingCover = await TryDownloadSpotifyCoverAsync(track, tempDir, tempBase, ct).ConfigureAwait(false);
                string tempTaggedExisting = Path.Combine(tempDir, $"{tempBase}.tagged.{format}");
                bool okTag = await EmbedSpotifyMetadataAsync(
                    finalPath, tempTaggedExisting, track, existingCover, format, ffmpegPath, ct).ConfigureAwait(false);
                if (okTag && File.Exists(tempTaggedExisting))
                {
                    File.Move(tempTaggedExisting, finalPath, overwrite: true);
                    CleanupTempFiles(tempDir, tempBase);
                    onLog($"Đã cập nhật metadata: {Path.GetFileName(finalPath)}", "success");
                    return SpotifyTrackOutcome.Success;
                }
                CleanupTempFiles(tempDir, tempBase);
                onLog("Không cập nhật được metadata cho file đã có.", "error");
                return SpotifyTrackOutcome.Failed;
            }

            onLog("Đang tìm nguồn âm thanh…", "system");
            List<YtCandidate> candidates = await SearchYoutubeCandidatesAsync(
                ytDlp, toolsDir, $"{track.Title} {track.Artists}", 8, ct).ConfigureAwait(false);
            YtCandidate? best = PickBestCandidate(candidates, track);
            if (best == null)
            {
                candidates = await SearchYoutubeCandidatesAsync(
                    ytDlp, toolsDir, $"{track.Title} {track.Artists} audio", 5, ct).ConfigureAwait(false);
                best = PickBestCandidate(candidates, track);
            }

            if (best == null)
            {
                onLog($"Không tìm thấy kết quả YouTube phù hợp cho: {track.Artists} - {track.Title}", "error");
                return SpotifyTrackOutcome.Failed;
            }

            onLog($"Đang tải từ YouTube: {best.Title} ({best.Channel})", "system");

            string tempAudioPattern = Path.Combine(tempDir, tempBase + ".%(ext)s");
            var dlArgs = new List<string>
            {
                "--no-playlist",
                "--newline",
                "--no-mtime",
                "--retries", "5",
                "--fragment-retries", "10",
                "--socket-timeout", "15",
                "-f", "bestaudio/best",
                "-x",
                "--audio-format", format
            };
            if (format is "mp3" or "m4a" or "opus" or "ogg")
            {
                dlArgs.Add("--audio-quality");
                dlArgs.Add(MapYtDlpAudioQuality(config.Settings.Bitrate));
            }
            AddYtDlpRuntimeArgs(dlArgs, toolsDir);
            dlArgs.AddRange(new[]
            {
                "--ffmpeg-location", ResolveFfmpegDir(ytDlp, toolsDir),
                "-o", tempAudioPattern,
                $"https://www.youtube.com/watch?v={best.Id}"
            });

            bool okDownload = await RunStreamingProcessAsync(
                ytDlp, dlArgs, tempDir, toolsDir, onLog, ct, logCompletion: false).ConfigureAwait(false);
            if (!okDownload)
            {
                CleanupTempFiles(tempDir, tempBase);
                return SpotifyTrackOutcome.Failed;
            }

            string? produced = Directory.EnumerateFiles(tempDir, tempBase + ".*")
                .FirstOrDefault(f =>
                    !f.EndsWith(".part", StringComparison.OrdinalIgnoreCase) &&
                    !f.EndsWith(".ytdl", StringComparison.OrdinalIgnoreCase) &&
                    !f.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase) &&
                    !f.EndsWith(".jpeg", StringComparison.OrdinalIgnoreCase) &&
                    !f.EndsWith(".png", StringComparison.OrdinalIgnoreCase));
            if (string.IsNullOrWhiteSpace(produced) || !File.Exists(produced))
            {
                CleanupTempFiles(tempDir, tempBase);
                onLog("yt-dlp không tạo ra file âm thanh.", "error");
                return SpotifyTrackOutcome.Failed;
            }

            string? coverPath = await TryDownloadSpotifyCoverAsync(track, tempDir, tempBase, ct).ConfigureAwait(false);
            string tempTagged = Path.Combine(tempDir, $"{tempBase}.tagged.{format}");
            onLog("Đang ghi metadata & ảnh bìa…", "system");
            bool okEmbed = await EmbedSpotifyMetadataAsync(
                produced, tempTagged, track, coverPath, format, ffmpegPath, ct).ConfigureAwait(false);
            if (okEmbed && File.Exists(tempTagged))
            {
                File.Move(tempTagged, finalPath, overwrite: true);
            }
            else
            {
                onLog("Không gắn được metadata/cover, giữ file gốc từ YouTube.", "warn");
                File.Move(produced, finalPath, overwrite: true);
            }

            if (config.Settings.Lyrics)
            {
                await TryFetchSpotifyLyricsAsync(track, saveDir, baseName, ct).ConfigureAwait(false);
            }

            CleanupTempFiles(tempDir, tempBase);
            onLog($"Đã lưu: {finalPath}", "success");
            return SpotifyTrackOutcome.Success;
        }

        private static void CleanupTempFiles(string tempDir, string tempBase)
        {
            try
            {
                foreach (string file in Directory.EnumerateFiles(tempDir, tempBase + ".*"))
                {
                    try { File.Delete(file); } catch { }
                }
            }
            catch { }
        }

        private static async Task<List<YtCandidate>> SearchYoutubeCandidatesAsync(
            string ytDlpPath,
            string toolsDir,
            string query,
            int maxResults,
            CancellationToken ct)
        {
            var candidates = new List<YtCandidate>();
            var psi = new ProcessStartInfo
            {
                FileName = ytDlpPath,
                WorkingDirectory = toolsDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };

            foreach (string arg in new[]
            {
                "--flat-playlist",
                "--no-warnings",
                "--socket-timeout", "15",
                "--print", "%(id)s|%(duration)s|%(channel)s|%(title)s"
            })
            {
                psi.ArgumentList.Add(arg);
            }
            var runtimeArgs = new List<string>();
            AddYtDlpRuntimeArgs(runtimeArgs, toolsDir);
            foreach (string arg in runtimeArgs) psi.ArgumentList.Add(arg);
            psi.ArgumentList.Add($"ytsearch{maxResults}:{query}");
            SetUtf8ChildEnv(psi);

            using var process = new Process { StartInfo = psi };
            try
            {
                process.Start();
                Task<string> outTask = process.StandardOutput.ReadToEndAsync(ct);
                Task<string> errTask = process.StandardError.ReadToEndAsync(ct);
                await process.WaitForExitAsync(ct).ConfigureAwait(false);
                string stdout = await outTask.ConfigureAwait(false);
                _ = await errTask.ConfigureAwait(false);

                foreach (string rawLine in stdout.Split('\n'))
                {
                    string line = rawLine.Trim();
                    if (string.IsNullOrWhiteSpace(line)) continue;
                    string[] parts = line.Split('|', 4);
                    if (parts.Length < 4) continue;
                    string id = parts[0].Trim();
                    if (id.Length < 6) continue;
                    double duration = double.TryParse(parts[1].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out double d)
                        ? d
                        : 0;
                    candidates.Add(new YtCandidate
                    {
                        Id = id,
                        DurationSec = duration,
                        Channel = parts[2].Trim(),
                        Title = parts[3].Trim()
                    });
                }
            }
            finally
            {
                try
                {
                    if (process.HasExited == false)
                    {
                        process.Kill(entireProcessTree: true);
                    }
                }
                catch { }
            }

            return candidates;
        }

        private static YtCandidate? PickBestCandidate(List<YtCandidate> candidates, SpotifyTrackInfo track)
        {
            if (candidates.Count == 0) return null;

            string origTitle = NormalizeForMatch(track.Title);
            string origArtist = NormalizeForMatch(track.Artists);
            string[] titleTokens = origTitle
                .Split(' ', StringSplitOptions.RemoveEmptyEntries)
                .Where(t => t.Length >= 2)
                .Distinct()
                .ToArray();
            string[] artistTokens = origArtist
                .Split(' ', StringSplitOptions.RemoveEmptyEntries)
                .Where(t => t.Length >= 2)
                .Distinct()
                .ToArray();

            YtCandidate? best = null;
            double bestScore = double.NegativeInfinity;

            foreach (YtCandidate candidate in candidates)
            {
                if (string.IsNullOrWhiteSpace(candidate.Id)) continue;

                string candTitle = NormalizeForMatch(candidate.Title);
                string candAll = NormalizeForMatch($"{candidate.Title} {candidate.Channel}");
                string paddedCandTitle = " " + candTitle + " ";
                string paddedOrigTitle = " " + origTitle + " ";

                bool forbidden = false;
                foreach (string word in SpotifyForbiddenVideoWords)
                {
                    string paddedWord = " " + word + " ";
                    if (paddedCandTitle.Contains(paddedWord, StringComparison.Ordinal) &&
                        !paddedOrigTitle.Contains(paddedWord, StringComparison.Ordinal))
                    {
                        forbidden = true;
                        break;
                    }
                }
                if (forbidden) continue;

                double durationDiff = 0;
                if (track.DurationSec > 0 && candidate.DurationSec > 0)
                {
                    durationDiff = Math.Abs(candidate.DurationSec - track.DurationSec);
                    if (durationDiff > 75) continue;
                }

                int matchedTokens = titleTokens.Count(t => candTitle.Contains(t, StringComparison.Ordinal));
                bool artistMatch = artistTokens.Length > 0 && artistTokens.Any(t => candAll.Contains(t, StringComparison.Ordinal));
                if (matchedTokens == 0 && !artistMatch) continue;
                if (titleTokens.Length >= 3 && matchedTokens == 0) continue;

                double score = matchedTokens * 3.0 + (artistMatch ? 5.0 : 0.0);
                if (track.DurationSec > 0 && candidate.DurationSec > 0)
                {
                    score -= Math.Min(durationDiff, 75) / 10.0;
                }

                if (score > bestScore)
                {
                    bestScore = score;
                    best = candidate;
                }
            }

            return best;
        }

        private async Task<string?> TryDownloadSpotifyCoverAsync(
            SpotifyTrackInfo track,
            string tempDir,
            string tempBase,
            CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(track.CoverUrl)) return null;
            try
            {
                using HttpResponseMessage res = await SpotifyHttp.GetAsync(track.CoverUrl, ct).ConfigureAwait(false);
                if (!res.IsSuccessStatusCode) return null;
                byte[] bytes = await res.Content.ReadAsByteArrayAsync(ct).ConfigureAwait(false);
                if (bytes.Length == 0) return null;
                string coverPath = Path.Combine(tempDir, tempBase + ".jpg");
                await File.WriteAllBytesAsync(coverPath, bytes, ct).ConfigureAwait(false);
                return coverPath;
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch
            {
                return null;
            }
        }

        private async Task<bool> EmbedSpotifyMetadataAsync(
            string inputPath,
            string outputPath,
            SpotifyTrackInfo track,
            string? coverPath,
            string format,
            string ffmpegPath,
            CancellationToken ct)
        {
            bool canUseCover = !string.IsNullOrWhiteSpace(coverPath) &&
                               File.Exists(coverPath) &&
                               format is "mp3" or "m4a" or "flac";

            if (canUseCover)
            {
                if (await TryRunFfmpegEmbedAsync(inputPath, outputPath, track, coverPath, format, ffmpegPath, withCover: true, ct).ConfigureAwait(false))
                {
                    return true;
                }
            }

            if (await TryRunFfmpegEmbedAsync(inputPath, outputPath, track, coverPath, format, ffmpegPath, withCover: false, ct).ConfigureAwait(false))
            {
                return true;
            }

            try
            {
                if (File.Exists(outputPath)) File.Delete(outputPath);
            }
            catch { }
            return false;
        }

        private async Task<bool> TryRunFfmpegEmbedAsync(
            string inputPath,
            string outputPath,
            SpotifyTrackInfo track,
            string? coverPath,
            string format,
            string ffmpegPath,
            bool withCover,
            CancellationToken ct)
        {
            var args = new List<string>
            {
                "-nostdin", "-y", "-hide_banner", "-loglevel", "error",
                "-i", inputPath
            };
            if (withCover && !string.IsNullOrWhiteSpace(coverPath))
            {
                args.Add("-i");
                args.Add(coverPath);
            }

            args.AddRange(new[] { "-map", "0:a" });
            if (withCover && !string.IsNullOrWhiteSpace(coverPath))
            {
                args.AddRange(new[] { "-map", "1:v" });
            }
            args.AddRange(new[] { "-c", "copy" });

            if (withCover && format == "mp3")
            {
                args.AddRange(new[] { "-id3v2_version", "3" });
            }
            if (withCover && format is "mp3" or "m4a" or "flac")
            {
                args.AddRange(new[] { "-disposition:v", "attached_pic" });
            }

            args.AddRange(new[]
            {
                "-metadata", $"title={track.Title}",
                "-metadata", $"artist={track.Artists}"
            });
            if (!string.IsNullOrWhiteSpace(track.Album))
            {
                args.AddRange(new[] { "-metadata", $"album={track.Album}" });
            }
            if (withCover && format == "mp3")
            {
                args.AddRange(new[]
                {
                    "-metadata:s:v", "title=Album cover",
                    "-metadata:s:v", "comment=Cover (front)"
                });
            }

            args.Add(outputPath);
            string workDir = Path.GetDirectoryName(outputPath) ?? Path.GetTempPath();
            bool ok = await RunSimpleProcessAsync(ffmpegPath, args, workDir, ct).ConfigureAwait(false);
            if (ok && File.Exists(outputPath) && new FileInfo(outputPath).Length > 0)
            {
                return true;
            }
            try
            {
                if (File.Exists(outputPath)) File.Delete(outputPath);
            }
            catch { }
            return false;
        }

        private async Task TryFetchSpotifyLyricsAsync(
            SpotifyTrackInfo track,
            string saveDir,
            string baseName,
            CancellationToken ct)
        {
            try
            {
                string leadArtist = track.Artists.Split(',').Select(s => s.Trim()).FirstOrDefault(s => s.Length > 0) ?? track.Artists;
                string searchTitle = Regex.Replace(track.Title, @"\s*-\s*From\s+.*$", string.Empty, RegexOptions.IgnoreCase).Trim();
                if (string.IsNullOrWhiteSpace(searchTitle)) searchTitle = track.Title;

                string url = "https://lrclib.net/api/search?track_name=" + Uri.EscapeDataString(searchTitle) +
                             "&artist_name=" + Uri.EscapeDataString(leadArtist);
                using var req = new HttpRequestMessage(HttpMethod.Get, url);
                req.Headers.TryAddWithoutValidation("User-Agent", "ZStationStudio/1.0 (https://github.com/dincenzo2-wq/Z-Station-Studio)");
                using HttpResponseMessage res = await SharedHttp.SendAsync(req, ct).ConfigureAwait(false);
                if (!res.IsSuccessStatusCode) return;

                using JsonDocument doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct).ConfigureAwait(false));
                if (doc.RootElement.ValueKind != JsonValueKind.Array || doc.RootElement.GetArrayLength() == 0) return;

                string? lyrics = null;
                bool synced = false;
                foreach (JsonElement item in doc.RootElement.EnumerateArray())
                {
                    string? syncedLyrics = GetJsonString(item, "syncedLyrics");
                    if (!string.IsNullOrWhiteSpace(syncedLyrics))
                    {
                        lyrics = syncedLyrics;
                        synced = true;
                        break;
                    }
                    if (lyrics == null)
                    {
                        string? plainLyrics = GetJsonString(item, "plainLyrics");
                        if (!string.IsNullOrWhiteSpace(plainLyrics)) lyrics = plainLyrics;
                    }
                }
                if (string.IsNullOrWhiteSpace(lyrics)) return;

                string lrcPath = Path.Combine(saveDir, baseName + ".lrc");
                await File.WriteAllTextAsync(lrcPath, lyrics, new UTF8Encoding(false), ct).ConfigureAwait(false);
                _ = synced;
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch
            {
            }
        }

        private static string NormalizeSpotifyAudioFormat(string? format)
        {
            string f = (format ?? "mp3").Trim().ToLowerInvariant();
            return f is "mp3" or "flac" or "m4a" or "opus" or "wav" ? f : "mp3";
        }

        private static string MapYtDlpAudioQuality(string? bitrate)
        {
            string b = (bitrate ?? "auto").Trim().ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(b) || b == "auto" || b == "disable") return "0";
            if (b.EndsWith('k') && int.TryParse(b[..^1], out int _)) return b.ToUpperInvariant();
            if (int.TryParse(b, out int numeric)) return numeric.ToString(CultureInfo.InvariantCulture);
            return "0";
        }

        private static void AddYtDlpRuntimeArgs(ICollection<string> args, string toolsDir)
        {
            string? jsRuntime = FindJsRuntime(toolsDir);
            if (!string.IsNullOrEmpty(jsRuntime))
            {
                args.Add("--js-runtimes");
                args.Add(jsRuntime);
            }
            else
            {
                args.Add("--extractor-args");
                args.Add("youtube:player_client=android");
            }
        }

        private static void SetUtf8ChildEnv(ProcessStartInfo psi)
        {
            psi.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8";
            psi.EnvironmentVariables["PYTHONUTF8"] = "1";
        }

        private static string NormalizeForMatch(string? input)
        {
            if (string.IsNullOrWhiteSpace(input)) return string.Empty;
            string decomposed = input.Normalize(NormalizationForm.FormD);
            var sb = new StringBuilder(decomposed.Length);
            foreach (char c in decomposed)
            {
                UnicodeCategory cat = CharUnicodeInfo.GetUnicodeCategory(c);
                if (cat == UnicodeCategory.NonSpacingMark) continue;
                if (char.IsLetterOrDigit(c)) sb.Append(char.ToLowerInvariant(c));
                else sb.Append(' ');
            }
            return Regex.Replace(sb.ToString(), @"\s+", " ").Trim();
        }
    }
}
