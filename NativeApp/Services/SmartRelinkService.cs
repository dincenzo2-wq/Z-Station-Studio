using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using ZStationStudio.Models;

namespace ZStationStudio.Services
{
    public sealed class RelinkCandidateDto
    {
        public string Path { get; set; } = string.Empty;
        public long SizeBytes { get; set; }
        public string SizeText { get; set; } = string.Empty;
        public string ModifiedText { get; set; } = string.Empty;
        public int SimilarityScore { get; set; }
        public bool IsCloudOnly { get; set; }
    }

    public sealed class RelinkFileEntryDto
    {
        public string OldPath { get; set; } = string.Empty;
        public string FileName { get; set; } = string.Empty;
        public long OldSizeBytes { get; set; }
        public string Status { get; set; } = "unmatched"; // matched | ambiguous | unmatched
        public string MatchMethod { get; set; } = string.Empty;
        public string? SelectedNewPath { get; set; }
        public List<RelinkCandidateDto> Candidates { get; set; } = new();
    }

    public sealed class RelinkBinEntryDto
    {
        public string BinId { get; set; } = string.Empty;
        public string BinName { get; set; } = string.Empty;
        public string? OldPath { get; set; }
        public string NewPath { get; set; } = string.Empty;
        public string MatchMethod { get; set; } = string.Empty;
    }

    public sealed class SmartRelinkScanResultDto
    {
        public bool Cancelled { get; set; }
        public string TargetDiskPath { get; set; } = string.Empty;
        public int IndexedFileCount { get; set; }
        public int IndexedDirCount { get; set; }
        public long ElapsedMs { get; set; }
        public List<RelinkFileEntryDto> MatchedFiles { get; set; } = new();
        public List<RelinkFileEntryDto> AmbiguousFiles { get; set; } = new();
        public List<RelinkFileEntryDto> UnmatchedFiles { get; set; } = new();
        public List<RelinkBinEntryDto> MatchedBins { get; set; } = new();
    }

    public sealed class SmartRelinkService
    {
        private static readonly HashSet<string> IgnoredDirNames = new(StringComparer.OrdinalIgnoreCase)
        {
            "$RECYCLE.BIN",
            "System Volume Information",
            ".git",
            ".svn",
            ".hg",
            "node_modules",
            "__MACOSX",
            ".Trash",
            ".Trashes",
            ".Spotlight-V100",
            ".fseventsd"
        };

        private static readonly HashSet<string> IgnoredFileNames = new(StringComparer.OrdinalIgnoreCase)
        {
            ".DS_Store",
            "Thumbs.db",
            "desktop.ini"
        };

        private sealed class IndexedFile
        {
            public string FullPath { get; init; } = string.Empty;
            public string DirectoryPath { get; init; } = string.Empty;
            public string FileName { get; init; } = string.Empty;
            public string BaseName { get; init; } = string.Empty;
            public string Extension { get; init; } = string.Empty;
            public long SizeBytes { get; init; }
            public DateTime LastWriteUtc { get; init; }
            public bool IsCloudOnly { get; init; }
            public string? PartialHash { get; set; }
        }

        private sealed class OfflineTarget
        {
            public string OldPath { get; init; } = string.Empty;
            public string OldDir { get; init; } = string.Empty;
            public string FileName { get; init; } = string.Empty;
            public string BaseName { get; init; } = string.Empty;
            public long KnownSizeBytes { get; init; }
        }

        private const FileAttributes CloudRecallOnOpen = (FileAttributes)0x00040000;
        private const FileAttributes CloudRecallOnDataAccess = (FileAttributes)0x00400000;

        private static bool IsCloudOnlyAttributes(FileAttributes attrs)
        {
            return (attrs & FileAttributes.Offline) != 0
                || (attrs & CloudRecallOnOpen) != 0
                || (attrs & CloudRecallOnDataAccess) != 0;
        }

        /// <summary>
        /// Step 1-4 Smart Relink Engine (Single-Pass Indexing + Neighbor Propagation + 4-Round Lazy Matching).
        /// Runs completely on a background thread and never hydrates cloud-only files.
        /// </summary>
        public Task<SmartRelinkScanResultDto> ScanAsync(
            string targetDiskPath,
            string? parentBinId,
            DataManager dataManager,
            IReadOnlyList<SfxItem> allFiles,
            CancellationToken ct = default)
        {
            return Task.Run(() => ScanCore(targetDiskPath, parentBinId, dataManager, allFiles, ct), ct);
        }

        private static SmartRelinkScanResultDto ScanCore(
            string targetDiskPath,
            string? parentBinId,
            DataManager dataManager,
            IReadOnlyList<SfxItem> allFiles,
            CancellationToken ct)
        {
            var sw = Stopwatch.StartNew();
            var result = new SmartRelinkScanResultDto
            {
                Cancelled = false,
                TargetDiskPath = targetDiskPath
            };

            if (string.IsNullOrWhiteSpace(targetDiskPath) || !Directory.Exists(targetDiskPath))
            {
                result.Cancelled = true;
                return result;
            }

            // Collect target Bins & Offline files
            var allFolders = dataManager.Settings.VirtualFolders.ToList();
            IEnumerable<VirtualFolder> GetChildren(string? pId) =>
                string.IsNullOrWhiteSpace(pId)
                    ? allFolders.Where(f => string.IsNullOrWhiteSpace(f.ParentId))
                    : allFolders.Where(f => string.Equals(f.ParentId, pId, StringComparison.OrdinalIgnoreCase));

            void CollectSubtree(string rootId, List<VirtualFolder> acc)
            {
                foreach (var ch in GetChildren(rootId))
                {
                    acc.Add(ch);
                    CollectSubtree(ch.Id, acc);
                }
            }

            var scopeBins = new List<VirtualFolder>();
            bool isSingleLeafBin = false;
            if (string.IsNullOrWhiteSpace(parentBinId))
            {
                scopeBins = allFolders.ToList();
            }
            else
            {
                var selfNode = allFolders.FirstOrDefault(f =>
                    string.Equals(f.Id, parentBinId, StringComparison.OrdinalIgnoreCase));
                CollectSubtree(parentBinId, scopeBins);
                if (scopeBins.Count == 0 && selfNode != null)
                {
                    scopeBins.Add(selfNode);
                    isSingleLeafBin = true;
                }
                else if (selfNode != null)
                {
                    scopeBins.Insert(0, selfNode);
                }
            }

            // Known file sizes from _allFiles cache
            var knownSizeByNormPath = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
            foreach (var item in allFiles)
            {
                if (!string.IsNullOrWhiteSpace(item.FilePath) && item.FileSize > 0)
                {
                    knownSizeByNormPath[DataManager.NormalizePath(item.FilePath)] = item.FileSize;
                }
            }

            var offlineMap = new Dictionary<string, OfflineTarget>(StringComparer.OrdinalIgnoreCase);
            foreach (var vf in scopeBins)
            {
                foreach (string fp in vf.Files)
                {
                    if (string.IsNullOrWhiteSpace(fp)) continue;
                    string norm = DataManager.NormalizePath(fp);
                    if (offlineMap.ContainsKey(norm)) continue;
                    if (File.Exists(fp)) continue; // Already online

                    knownSizeByNormPath.TryGetValue(norm, out long sz);
                    offlineMap[norm] = new OfflineTarget
                    {
                        OldPath = fp,
                        OldDir = Path.GetDirectoryName(fp) ?? string.Empty,
                        FileName = Path.GetFileName(fp),
                        BaseName = Path.GetFileNameWithoutExtension(fp),
                        KnownSizeBytes = sz
                    };
                }
            }

            // =========================================================================
            // STEP 1: SINGLE-PASS INDEXING ON RAM (OS Headers Only, Skip Junk)
            // =========================================================================
            var byNameAndSize = new Dictionary<(string Name, long Size), List<IndexedFile>>();
            var byName = new Dictionary<string, List<IndexedFile>>(StringComparer.OrdinalIgnoreCase);
            var bySize = new Dictionary<long, List<IndexedFile>>();
            var byBaseName = new Dictionary<string, List<IndexedFile>>(StringComparer.OrdinalIgnoreCase);
            var dirByName = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);

            int indexedFiles = 0;
            int indexedDirs = 0;
            const int MaxDirs = 12000;
            const int MaxFiles = 120000;

            var dirQueue = new Queue<string>();
            dirQueue.Enqueue(targetDiskPath);

            while (dirQueue.Count > 0 && indexedDirs < MaxDirs && !ct.IsCancellationRequested)
            {
                string currentDir = dirQueue.Dequeue();
                indexedDirs++;

                string dirName = Path.GetFileName(currentDir.TrimEnd('\\', '/'));
                if (!string.IsNullOrWhiteSpace(dirName))
                {
                    if (!dirByName.TryGetValue(dirName, out var dl))
                    {
                        dl = new List<string>();
                        dirByName[dirName] = dl;
                    }
                    dl.Add(currentDir);
                }

                // Enumerate subdirectories
                try
                {
                    foreach (string subDir in Directory.EnumerateDirectories(currentDir, "*", SearchOption.TopDirectoryOnly))
                    {
                        string subName = Path.GetFileName(subDir);
                        if (string.IsNullOrWhiteSpace(subName) || IgnoredDirNames.Contains(subName))
                        {
                            continue;
                        }
                        if (indexedDirs + dirQueue.Count < MaxDirs)
                        {
                            dirQueue.Enqueue(subDir);
                        }
                    }
                }
                catch { }

                // Enumerate files in currentDir (only if we have offline files or need file index)
                if (offlineMap.Count > 0 && indexedFiles < MaxFiles)
                {
                    try
                    {
                        var di = new DirectoryInfo(currentDir);
                        foreach (var fi in di.EnumerateFiles("*", SearchOption.TopDirectoryOnly))
                        {
                            if (indexedFiles >= MaxFiles) break;
                            if (IgnoredFileNames.Contains(fi.Name) || fi.Name.StartsWith("._", StringComparison.Ordinal))
                            {
                                continue;
                            }

                            var idx = new IndexedFile
                            {
                                FullPath = fi.FullName,
                                DirectoryPath = currentDir,
                                FileName = fi.Name,
                                BaseName = Path.GetFileNameWithoutExtension(fi.Name),
                                Extension = fi.Extension,
                                SizeBytes = fi.Length,
                                LastWriteUtc = fi.LastWriteTimeUtc,
                                IsCloudOnly = IsCloudOnlyAttributes(fi.Attributes)
                            };
                            indexedFiles++;

                            var nsKey = (idx.FileName.ToLowerInvariant(), idx.SizeBytes);
                            if (!byNameAndSize.TryGetValue(nsKey, out var nsl))
                            {
                                nsl = new List<IndexedFile>(1);
                                byNameAndSize[nsKey] = nsl;
                            }
                            nsl.Add(idx);

                            if (!byName.TryGetValue(idx.FileName, out var nl))
                            {
                                nl = new List<IndexedFile>(1);
                                byName[idx.FileName] = nl;
                            }
                            nl.Add(idx);

                            if (idx.SizeBytes > 0)
                            {
                                if (!bySize.TryGetValue(idx.SizeBytes, out var sl))
                                {
                                    sl = new List<IndexedFile>(1);
                                    bySize[idx.SizeBytes] = sl;
                                }
                                sl.Add(idx);
                            }

                            if (!string.IsNullOrWhiteSpace(idx.BaseName))
                            {
                                if (!byBaseName.TryGetValue(idx.BaseName, out var bl))
                                {
                                    bl = new List<IndexedFile>(1);
                                    byBaseName[idx.BaseName] = bl;
                                }
                                bl.Add(idx);
                            }
                        }
                    }
                    catch { }
                }
            }

            result.IndexedFileCount = indexedFiles;
            result.IndexedDirCount = indexedDirs;

            // =========================================================================
            // STEP 2 & 3: NEIGHBOR PROPAGATION ("LOANG VẾT DẦU") + 4-ROUND LAZY MATCHING
            // =========================================================================
            var learnedDirMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            var resolvedFiles = new Dictionary<string, RelinkFileEntryDto>(StringComparer.OrdinalIgnoreCase);
            var pendingOffline = offlineMap.Values.ToList();

            void LearnAndPropagate(string oldDir, string newDir)
            {
                if (string.IsNullOrWhiteSpace(oldDir) || string.IsNullOrWhiteSpace(newDir)) return;
                if (!learnedDirMap.ContainsKey(oldDir))
                {
                    learnedDirMap[oldDir] = newDir;
                }
            }

            // Round 1 + Neighbor Propagation pass
            var afterRound1 = new List<OfflineTarget>();
            foreach (var target in pendingOffline)
            {
                // Step 3: Neighbor Propagation check first!
                if (!string.IsNullOrWhiteSpace(target.OldDir)
                    && learnedDirMap.TryGetValue(target.OldDir, out string? propagatedDir))
                {
                    string directCandidate = Path.Combine(propagatedDir, target.FileName);
                    if (File.Exists(directCandidate))
                    {
                        var fi = new FileInfo(directCandidate);
                        if (target.KnownSizeBytes <= 0 || fi.Length == target.KnownSizeBytes)
                        {
                            var dto = CreateMatchedEntry(target, directCandidate, "Loang vết dầu (Neighbor Propagation)");
                            resolvedFiles[target.OldPath] = dto;
                            result.MatchedFiles.Add(dto);
                            continue;
                        }
                    }
                }

                // Round 1: Exact Name + Size (instant O(1))
                if (target.KnownSizeBytes > 0
                    && byNameAndSize.TryGetValue((target.FileName.ToLowerInvariant(), target.KnownSizeBytes), out var nsHits)
                    && nsHits.Count == 1)
                {
                    var hit = nsHits[0];
                    LearnAndPropagate(target.OldDir, hit.DirectoryPath);
                    var dto = CreateMatchedEntry(target, hit.FullPath, "Vòng 1: Tên + Dung lượng");
                    resolvedFiles[target.OldPath] = dto;
                    result.MatchedFiles.Add(dto);
                    continue;
                }

                // If size was unknown (0), unique exact filename match is Round 1
                if (target.KnownSizeBytes <= 0
                    && byName.TryGetValue(target.FileName, out var nameHits)
                    && nameHits.Count == 1)
                {
                    var hit = nameHits[0];
                    LearnAndPropagate(target.OldDir, hit.DirectoryPath);
                    var dto = CreateMatchedEntry(target, hit.FullPath, "Vòng 1: Trùng tên duy nhất");
                    resolvedFiles[target.OldPath] = dto;
                    result.MatchedFiles.Add(dto);
                    continue;
                }

                afterRound1.Add(target);
            }

            // Second quick Neighbor Propagation sweep for targets that were visited before their sibling was learned
            var afterProp = new List<OfflineTarget>();
            foreach (var target in afterRound1)
            {
                if (!string.IsNullOrWhiteSpace(target.OldDir)
                    && learnedDirMap.TryGetValue(target.OldDir, out string? propagatedDir))
                {
                    string directCandidate = Path.Combine(propagatedDir, target.FileName);
                    if (File.Exists(directCandidate))
                    {
                        var fi = new FileInfo(directCandidate);
                        if (target.KnownSizeBytes <= 0 || fi.Length == target.KnownSizeBytes)
                        {
                            var dto = CreateMatchedEntry(target, directCandidate, "Loang vết dầu (Neighbor Propagation)");
                            resolvedFiles[target.OldPath] = dto;
                            result.MatchedFiles.Add(dto);
                            continue;
                        }
                    }
                }
                afterProp.Add(target);
            }

            // Round 2: Duplicate Resolution (multiple candidates with same name+size or same name)
            var afterRound2 = new List<OfflineTarget>();
            foreach (var target in afterProp)
            {
                List<IndexedFile>? candidates = null;
                if (target.KnownSizeBytes > 0
                    && byNameAndSize.TryGetValue((target.FileName.ToLowerInvariant(), target.KnownSizeBytes), out var nsHits)
                    && nsHits.Count > 1)
                {
                    candidates = nsHits;
                }
                else if (byName.TryGetValue(target.FileName, out var nameHits) && nameHits.Count > 0)
                {
                    candidates = nameHits;
                }

                if (candidates != null && candidates.Count > 0)
                {
                    // Compute cloud-safe Partial Hash for local candidates if multiple copies exist
                    foreach (var c in candidates)
                    {
                        if (!c.IsCloudOnly && c.PartialHash == null && candidates.Count <= 12)
                        {
                            c.PartialHash = ComputePartialHashSafe(c.FullPath);
                        }
                    }

                    var scored = candidates
                        .Select(c => (File: c, Score: ComputeParentSimilarity(target.OldDir, c.DirectoryPath)))
                        .OrderByDescending(x => x.Score)
                        .ThenByDescending(x => x.File.LastWriteUtc)
                        .ToList();

                    bool clearWinner = scored.Count == 1
                        || (scored[0].Score > scored[1].Score && scored[0].Score >= 1);

                    if (clearWinner)
                    {
                        var best = scored[0].File;
                        LearnAndPropagate(target.OldDir, best.DirectoryPath);
                        var dto = CreateMatchedEntry(target, best.FullPath, "Vòng 2: Ưu tiên cấu trúc thư mục cha");
                        resolvedFiles[target.OldPath] = dto;
                        result.MatchedFiles.Add(dto);
                    }
                    else
                    {
                        var dto = new RelinkFileEntryDto
                        {
                            OldPath = target.OldPath,
                            FileName = target.FileName,
                            OldSizeBytes = target.KnownSizeBytes,
                            Status = "ambiguous",
                            MatchMethod = "Vòng 2: Nhiều bản sao trùng lặp",
                            SelectedNewPath = scored[0].File.FullPath,
                            Candidates = scored.Select(x => ToCandidateDto(x.File, x.Score)).ToList()
                        };
                        resolvedFiles[target.OldPath] = dto;
                        result.AmbiguousFiles.Add(dto);
                    }
                    continue;
                }

                afterRound2.Add(target);
            }

            // Round 3: Rename Rescue (same exact SizeBytes > 0, different filename)
            var afterRound3 = new List<OfflineTarget>();
            foreach (var target in afterRound2)
            {
                if (target.KnownSizeBytes > 0
                    && bySize.TryGetValue(target.KnownSizeBytes, out var sizeHits)
                    && sizeHits.Count > 0
                    && sizeHits.Count <= 15)
                {
                    var scored = sizeHits
                        .Select(c => (File: c, Score: ComputeParentSimilarity(target.OldDir, c.DirectoryPath)))
                        .OrderByDescending(x => x.Score)
                        .ToList();

                    // If unique size match in a propagated/matching parent folder -> auto-match; otherwise Ambiguous for user review
                    if (scored.Count == 1 && scored[0].Score >= 1)
                    {
                        var best = scored[0].File;
                        LearnAndPropagate(target.OldDir, best.DirectoryPath);
                        var dto = CreateMatchedEntry(target, best.FullPath, "Vòng 3: Cứu file đổi tên (cùng dung lượng)");
                        resolvedFiles[target.OldPath] = dto;
                        result.MatchedFiles.Add(dto);
                    }
                    else
                    {
                        var dto = new RelinkFileEntryDto
                        {
                            OldPath = target.OldPath,
                            FileName = target.FileName,
                            OldSizeBytes = target.KnownSizeBytes,
                            Status = "ambiguous",
                            MatchMethod = "Vòng 3: Nghi ngờ file đổi tên (cùng dung lượng)",
                            SelectedNewPath = scored[0].File.FullPath,
                            Candidates = scored.Select(x => ToCandidateDto(x.File, x.Score)).ToList()
                        };
                        resolvedFiles[target.OldPath] = dto;
                        result.AmbiguousFiles.Add(dto);
                    }
                    continue;
                }

                afterRound3.Add(target);
            }

            // Round 4: Loose Match (same BaseName, different extension e.g. .mov <-> .mp4)
            foreach (var target in afterRound3)
            {
                if (!string.IsNullOrWhiteSpace(target.BaseName)
                    && byBaseName.TryGetValue(target.BaseName, out var baseHits)
                    && baseHits.Count > 0
                    && baseHits.Count <= 15)
                {
                    var scored = baseHits
                        .Select(c => (File: c, Score: ComputeParentSimilarity(target.OldDir, c.DirectoryPath)))
                        .OrderByDescending(x => x.Score)
                        .ToList();

                    var dto = new RelinkFileEntryDto
                    {
                        OldPath = target.OldPath,
                        FileName = target.FileName,
                        OldSizeBytes = target.KnownSizeBytes,
                        Status = "ambiguous",
                        MatchMethod = "Vòng 4: Khớp mờ (khác định dạng)",
                        SelectedNewPath = scored[0].File.FullPath,
                        Candidates = scored.Select(x => ToCandidateDto(x.File, x.Score)).ToList()
                    };
                    resolvedFiles[target.OldPath] = dto;
                    result.AmbiguousFiles.Add(dto);
                }
                else
                {
                    result.UnmatchedFiles.Add(new RelinkFileEntryDto
                    {
                        OldPath = target.OldPath,
                        FileName = target.FileName,
                        OldSizeBytes = target.KnownSizeBytes,
                        Status = "unmatched",
                        MatchMethod = "Không tìm thấy"
                    });
                }
            }

            // =========================================================================
            // BIN-LEVEL RELINK DERIVATION (from Neighbor Propagation + Folder Name Map)
            // =========================================================================
            var binsNeedingLink = isSingleLeafBin
                ? scopeBins
                : scopeBins
                    .Where(f => string.IsNullOrWhiteSpace(f.LinkedPath) || !Directory.Exists(f.LinkedPath))
                    .ToList();

            foreach (var vf in binsNeedingLink)
            {
                string? newBinDir = null;
                string method = string.Empty;

                if (isSingleLeafBin)
                {
                    string directSub = Path.Combine(targetDiskPath, vf.Name);
                    newBinDir = Directory.Exists(directSub) ? directSub : targetDiskPath;
                    method = "Chọn trực tiếp";
                }
                else if (!string.IsNullOrWhiteSpace(vf.LinkedPath)
                    && learnedDirMap.TryGetValue(vf.LinkedPath, out string? propDir))
                {
                    newBinDir = propDir;
                    method = "Loang vết dầu từ file";
                }
                else if (dirByName.TryGetValue(vf.Name, out var dirHits) && dirHits.Count > 0)
                {
                    newBinDir = dirHits
                        .OrderByDescending(d => ComputeParentSimilarity(vf.LinkedPath ?? string.Empty, d))
                        .First();
                    method = "Khớp tên thư mục";
                }
                else
                {
                    // Infer from majority of matched files inside this Bin
                    var inferred = vf.Files
                        .Where(fp => resolvedFiles.TryGetValue(fp, out var rf) && !string.IsNullOrWhiteSpace(rf.SelectedNewPath))
                        .Select(fp => Path.GetDirectoryName(resolvedFiles[fp].SelectedNewPath!))
                        .Where(d => !string.IsNullOrWhiteSpace(d))
                        .GroupBy(d => d!, StringComparer.OrdinalIgnoreCase)
                        .OrderByDescending(g => g.Count())
                        .FirstOrDefault()?.Key;
                    if (!string.IsNullOrWhiteSpace(inferred))
                    {
                        newBinDir = inferred;
                        method = "Suy luận từ file media bên trong";
                    }
                }

                if (!string.IsNullOrWhiteSpace(newBinDir)
                    && !string.Equals(vf.LinkedPath, newBinDir, StringComparison.OrdinalIgnoreCase))
                {
                    result.MatchedBins.Add(new RelinkBinEntryDto
                    {
                        BinId = vf.Id,
                        BinName = vf.Name,
                        OldPath = vf.LinkedPath,
                        NewPath = newBinDir,
                        MatchMethod = method
                    });
                }
            }

            sw.Stop();
            result.ElapsedMs = sw.ElapsedMilliseconds;
            return result;
        }

        private static RelinkFileEntryDto CreateMatchedEntry(OfflineTarget target, string newPath, string method)
        {
            return new RelinkFileEntryDto
            {
                OldPath = target.OldPath,
                FileName = target.FileName,
                OldSizeBytes = target.KnownSizeBytes,
                Status = "matched",
                MatchMethod = method,
                SelectedNewPath = newPath
            };
        }

        private static RelinkCandidateDto ToCandidateDto(IndexedFile f, int score)
        {
            return new RelinkCandidateDto
            {
                Path = f.FullPath,
                SizeBytes = f.SizeBytes,
                SizeText = FormatSize(f.SizeBytes),
                ModifiedText = f.LastWriteUtc.ToLocalTime().ToString("dd/MM/yyyy HH:mm"),
                SimilarityScore = score,
                IsCloudOnly = f.IsCloudOnly
            };
        }

        private static int ComputeParentSimilarity(string oldDir, string newDir)
        {
            if (string.IsNullOrWhiteSpace(oldDir) || string.IsNullOrWhiteSpace(newDir)) return 0;
            var oldParts = oldDir.Split(new[] { '\\', '/' }, StringSplitOptions.RemoveEmptyEntries);
            var newParts = newDir.Split(new[] { '\\', '/' }, StringSplitOptions.RemoveEmptyEntries);
            int score = 0;
            int oi = oldParts.Length - 1;
            int ni = newParts.Length - 1;
            while (oi >= 0 && ni >= 0)
            {
                if (string.Equals(oldParts[oi], newParts[ni], StringComparison.OrdinalIgnoreCase))
                {
                    score += 2;
                }
                else
                {
                    break;
                }
                oi--;
                ni--;
            }
            return score;
        }

        /// <summary>
        /// Computes Partial Hash (64KB head + 64KB mid + 64KB tail) for local files only.
        /// Never called on cloud online-only files.
        /// </summary>
        private static string? ComputePartialHashSafe(string filePath)
        {
            try
            {
                const int chunkSize = 64 * 1024;
                using var fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, chunkSize);
                long len = fs.Length;
                using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
                byte[] buf = new byte[chunkSize];

                if (len <= chunkSize * 3)
                {
                    int r;
                    while ((r = fs.Read(buf, 0, buf.Length)) > 0)
                    {
                        sha.AppendData(buf, 0, r);
                    }
                }
                else
                {
                    // Head 64KB
                    int r1 = fs.Read(buf, 0, chunkSize);
                    if (r1 > 0) sha.AppendData(buf, 0, r1);

                    // Mid 64KB
                    fs.Seek((len / 2) - (chunkSize / 2), SeekOrigin.Begin);
                    int r2 = fs.Read(buf, 0, chunkSize);
                    if (r2 > 0) sha.AppendData(buf, 0, r2);

                    // Tail 64KB
                    fs.Seek(len - chunkSize, SeekOrigin.Begin);
                    int r3 = fs.Read(buf, 0, chunkSize);
                    if (r3 > 0) sha.AppendData(buf, 0, r3);
                }

                return Convert.ToHexString(sha.GetHashAndReset());
            }
            catch
            {
                return null;
            }
        }

        private static string FormatSize(long bytes)
        {
            if (bytes < 1024) return $"{bytes} B";
            double kb = bytes / 1024.0;
            if (kb < 1024) return $"{kb:0.0} KB";
            double mb = kb / 1024.0;
            if (mb < 1024) return $"{mb:0.0} MB";
            return $"{mb / 1024.0:0.00} GB";
        }
    }
}
