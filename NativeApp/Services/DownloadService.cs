using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web;
using ZStationStudio.Models;

namespace ZStationStudio.Services
{
    public enum MediaSource
    {
        Spotify,
        YouTube,
        Artlist,
        Musicbed
    }

    public sealed class DownloadRequest
    {
        public MediaSource Source { get; init; }
        public string Url { get; init; } = string.Empty;
        public string YouTubeMode { get; init; } = "mp3";
        public string YouTubeQuality { get; init; } = "best";
        public string ArtlistFormat { get; init; } = "aac";
        public string ArtlistOverwrite { get; init; } = "skip";
    }

    public sealed class DownloaderToolsStatus
    {
        public bool YtDlpOk { get; init; }
        public string YtDlpPath { get; init; } = string.Empty;
        public bool SpotdlOk { get; init; }
        public string SpotdlPath { get; init; } = string.Empty;
        public bool FfmpegOk { get; init; }
        public string FfmpegPath { get; init; } = string.Empty;
        public string ToolsDir { get; init; } = string.Empty;
    }

    public sealed partial class DownloadService
    {
        private const string BrowserUserAgent =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

        private static readonly HttpClient SharedHttp = new(new HttpClientHandler
        {
            AllowAutoRedirect = false,
            AutomaticDecompression = DecompressionMethods.All
        })
        {
            Timeout = TimeSpan.FromSeconds(30)
        };

        private static readonly HttpClient ToolDownloadHttp = new(new HttpClientHandler
        {
            AllowAutoRedirect = true,
            AutomaticDecompression = DecompressionMethods.All
        })
        {
            Timeout = TimeSpan.FromMinutes(10)
        };

        static DownloadService()
        {
            ToolDownloadHttp.DefaultRequestHeaders.UserAgent.ParseAdd("ZStationStudio-Downloader/3.2");
        }

        private Process? _activeProcess;

        public bool IsDownloading => _activeProcess is { HasExited: false };

        public void CancelCurrent()
        {
            try
            {
                if (_activeProcess is { HasExited: false })
                {
                    _activeProcess.Kill(entireProcessTree: true);
                }
            }
            catch
            {
            }
        }

        public static DownloaderToolsStatus GetToolsStatus(DownloaderConfig config, string toolsDir)
        {
            string ytDlp = !string.IsNullOrWhiteSpace(config.YtDlpPath) && File.Exists(config.YtDlpPath)
                ? config.YtDlpPath
                : FindTool("yt-dlp.exe", toolsDir);

            string spotdl = !string.IsNullOrWhiteSpace(config.SpotdlPath) && File.Exists(config.SpotdlPath)
                ? config.SpotdlPath
                : FindTool("spotdl.exe", toolsDir);

            string ffmpeg = FindTool("ffmpeg.exe", toolsDir);

            return new DownloaderToolsStatus
            {
                YtDlpOk = !string.IsNullOrEmpty(ytDlp) && File.Exists(ytDlp),
                YtDlpPath = ytDlp,
                SpotdlOk = !string.IsNullOrEmpty(spotdl) && File.Exists(spotdl),
                SpotdlPath = spotdl,
                FfmpegOk = !string.IsNullOrEmpty(ffmpeg) && File.Exists(ffmpeg),
                FfmpegPath = ffmpeg,
                ToolsDir = toolsDir
            };
        }

        private static string FindTool(string exeName, string toolsDir)
        {
            string[] candidates =
            {
                Path.Combine(toolsDir, exeName),
                Path.Combine(AppContext.BaseDirectory, exeName),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Z-station", exeName)
            };
            foreach (string p in candidates)
            {
                if (File.Exists(p)) return p;
            }
            return string.Empty;
        }

        public static async Task<(bool Success, string Message)> InstallMissingToolsAsync(
            DownloaderConfigService configService,
            Action<string, string> onLog,
            Action<int, string>? onProgress = null,
            CancellationToken ct = default)
        {
            string toolsDir = configService.ToolsDirectory;
            Directory.CreateDirectory(toolsDir);
            var status = GetToolsStatus(configService.Current, toolsDir);

            try
            {
                // 1. yt-dlp.exe
                if (!status.YtDlpOk)
                {
                    onProgress?.Invoke(10, "Đang tải yt-dlp.exe từ GitHub...");
                    onLog("Đang tải yt-dlp.exe (YouTube Engine)...", "system");
                    string dest = Path.Combine(toolsDir, "yt-dlp.exe");
                    await DownloadFileAsync("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe", dest, ct);
                    configService.Current.YtDlpPath = dest;
                    onLog($"Đã cài yt-dlp.exe tại {dest}", "success");
                }

                // 2. spotdl.exe
                if (!status.SpotdlOk)
                {
                    onProgress?.Invoke(35, "Đang tìm bản spotdl.exe mới nhất...");
                    onLog("Đang tải spotdl.exe (Spotify Engine)...", "system");
                    string? spotdlUrl = await ResolveLatestSpotdlWinUrlAsync(ct);
                    if (string.IsNullOrEmpty(spotdlUrl))
                    {
                        throw new InvalidOperationException("Không tìm thấy gói spotdl-win32.exe trên GitHub Releases.");
                    }
                    string dest = Path.Combine(toolsDir, "spotdl.exe");
                    onProgress?.Invoke(45, "Đang tải spotdl.exe...");
                    await DownloadFileAsync(spotdlUrl, dest, ct);
                    configService.Current.SpotdlPath = dest;
                    onLog($"Đã cài spotdl.exe tại {dest}", "success");
                }

                // 3. ffmpeg.exe + ffprobe.exe
                if (!status.FfmpegOk)
                {
                    onProgress?.Invoke(65, "Đang tải ffmpeg.exe (Bộ chuyển đổi MP3/MP4)...");
                    onLog("Đang tải gói FFmpeg Essentials từ GitHub...", "system");
                    string tempZip = Path.Combine(Path.GetTempPath(), $"zstation_ffmpeg_{Guid.NewGuid():N}.zip");
                    try
                    {
                        await DownloadFileAsync(
                            "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip",
                            tempZip,
                            ct);

                        onProgress?.Invoke(85, "Đang giải nén ffmpeg.exe & ffprobe.exe...");
                        using var archive = ZipFile.OpenRead(tempZip);
                        foreach (var entry in archive.Entries)
                        {
                            if (entry.Name.Equals("ffmpeg.exe", StringComparison.OrdinalIgnoreCase)
                                || entry.Name.Equals("ffprobe.exe", StringComparison.OrdinalIgnoreCase))
                            {
                                string dest = Path.Combine(toolsDir, entry.Name);
                                entry.ExtractToFile(dest, overwrite: true);
                            }
                        }
                        onLog("Đã cài đặt ffmpeg.exe & ffprobe.exe thành công!", "success");
                    }
                    finally
                    {
                        try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
                    }
                }

                configService.Save();
                onProgress?.Invoke(100, "Đã cài đặt đầy đủ công cụ tải nhạc!");
                return (true, "Đã cài đặt đầy đủ yt-dlp, spotdl và ffmpeg.");
            }
            catch (Exception ex)
            {
                onLog($"Lỗi cài công cụ: {ex.Message}", "error");
                return (false, ex.Message);
            }
        }

        private static async Task<string?> ResolveLatestSpotdlWinUrlAsync(CancellationToken ct)
        {
            using var res = await ToolDownloadHttp.GetAsync("https://api.github.com/repos/spotDL/spotify-downloader/releases/latest", ct);
            res.EnsureSuccessStatusCode();
            string json = await res.Content.ReadAsStringAsync(ct);
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("assets", out var assets)) return null;

            foreach (var asset in assets.EnumerateArray())
            {
                string? name = asset.TryGetProperty("name", out var n) ? n.GetString() : null;
                string? url = asset.TryGetProperty("browser_download_url", out var u) ? u.GetString() : null;
                if (!string.IsNullOrEmpty(name) && !string.IsNullOrEmpty(url)
                    && name.EndsWith("win32.exe", StringComparison.OrdinalIgnoreCase))
                {
                    return url;
                }
            }
            return null;
        }

        private static async Task DownloadFileAsync(string url, string destPath, CancellationToken ct)
        {
            string tempPath = destPath + ".tmp";
            using var res = await ToolDownloadHttp.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
            res.EnsureSuccessStatusCode();
            await using (var fs = new FileStream(tempPath, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                await res.Content.CopyToAsync(fs, ct);
            }
            File.Move(tempPath, destPath, overwrite: true);
        }

        public static string CleanYouTubeUrl(string url)
        {
            if (string.IsNullOrWhiteSpace(url)) return url;

            url = url.Trim().TrimEnd(')', ']', '>', '}', '\'', '"', '.');

            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
            {
                return url;
            }

            string host = uri.Host.ToLowerInvariant();
            if (!host.Contains("youtube.com") && !host.Contains("youtu.be"))
            {
                return url;
            }

            string path = uri.AbsolutePath.Trim('/');
            if (host.Contains("youtu.be"))
            {
                if (!string.IsNullOrEmpty(path) && path != "playlist")
                {
                    return $"https://www.youtube.com/watch?v={path}";
                }
            }
            else if (uri.AbsolutePath.Contains("watch", StringComparison.OrdinalIgnoreCase))
            {
                var query = HttpUtility.ParseQueryString(uri.Query);
                string? videoId = query["v"];
                if (!string.IsNullOrEmpty(videoId))
                {
                    return $"https://www.youtube.com/watch?v={videoId}";
                }
            }
            else if (uri.AbsolutePath.StartsWith("/live/", StringComparison.OrdinalIgnoreCase) ||
                     uri.AbsolutePath.StartsWith("/shorts/", StringComparison.OrdinalIgnoreCase))
            {
                string[] parts = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length >= 2)
                {
                    return $"https://www.youtube.com/watch?v={parts[1]}";
                }
            }

            return url;
        }

        private static string SanitizeFileName(string name) =>
            InvalidFileCharsRegex().Replace(name ?? "Unknown", string.Empty).Trim();

        private static string ResolveFfmpeg(string preferredDir, string toolsDir)
        {
            string p1 = Path.Combine(preferredDir, "ffmpeg.exe");
            if (File.Exists(p1)) return p1;

            string p2 = Path.Combine(toolsDir, "ffmpeg.exe");
            if (File.Exists(p2)) return p2;

            string p3 = Path.Combine(AppContext.BaseDirectory, "ffmpeg.exe");
            if (File.Exists(p3)) return p3;

            return "ffmpeg";
        }

        private static string? FindJsRuntime(string toolsDir)
        {
            string[] runtimes = ["node", "deno", "quickjs"];
            foreach (string rt in runtimes)
            {
                string local = Path.Combine(toolsDir, $"{rt}.exe");
                if (File.Exists(local)) return $"{rt}:{local}";
            }

            var commonPaths = new (string Type, string Path)[]
            {
                ("node", @"C:\Program Files\nodejs\node.exe"),
                ("node", @"C:\Program Files (x86)\nodejs\node.exe"),
                ("node", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "node", "node.exe")),
                ("deno", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".deno", "bin", "deno.exe"))
            };

            foreach (var (type, path) in commonPaths)
            {
                if (File.Exists(path)) return $"{type}:{path}";
            }

            return null;
        }

        public async Task<bool> RunDownloadAsync(
            DownloadRequest request,
            DownloaderConfig config,
            string toolsDir,
            Action<string, string> onLog,
            CancellationToken cancellationToken = default)
        {
            string saveDir = config.SaveDirectory;
            if (string.IsNullOrWhiteSpace(saveDir))
            {
                onLog("Thư mục lưu nhạc chưa được cấu hình.", "error");
                return false;
            }
            if (!Directory.Exists(saveDir))
            {
                try { Directory.CreateDirectory(saveDir); }
                catch
                {
                    onLog("Thư mục lưu nhạc không hợp lệ. Vui lòng kiểm tra lại trong Cài đặt.", "error");
                    return false;
                }
            }

            return request.Source switch
            {
                MediaSource.Artlist => await RunArtlistAsync(request, config, saveDir, toolsDir, onLog, cancellationToken),
                MediaSource.Musicbed => await RunMusicbedAsync(request, config, saveDir, toolsDir, onLog, cancellationToken),
                MediaSource.YouTube => await RunYouTubeAsync(request, config, saveDir, toolsDir, onLog, cancellationToken),
                _ => await RunSpotifyAsync(request, config, saveDir, toolsDir, onLog, cancellationToken)
            };
        }

        private async Task<bool> RunArtlistAsync(
            DownloadRequest request,
            DownloaderConfig config,
            string saveDir,
            string toolsDir,
            Action<string, string> onLog,
            CancellationToken ct)
        {
            onLog("Bắt đầu phân tích liên kết Artlist...", "system");

            string url = request.Url.Trim();
            string title = "Artlist_Track";
            string artist = "Artlist";
            string? downloadUrl = null;

            bool isDirectCdnUrl = url.Contains("/content/music/", StringComparison.OrdinalIgnoreCase)
                || url.Contains("cms-artifacts.artlist.io", StringComparison.OrdinalIgnoreCase)
                || url.Contains("Y29udGVudC9", StringComparison.Ordinal)
                || url.EndsWith(".aac", StringComparison.OrdinalIgnoreCase)
                || url.Contains(".aac?", StringComparison.OrdinalIgnoreCase);

            if (isDirectCdnUrl)
            {
                downloadUrl = url;
                try
                {
                    var uri = new Uri(url);
                    string seg = Path.GetFileNameWithoutExtension(Uri.UnescapeDataString(uri.AbsolutePath));
                    if (!string.IsNullOrWhiteSpace(seg) && seg.Length <= 80 && !seg.StartsWith("Y29udGVudC9", StringComparison.Ordinal))
                    {
                        title = SanitizeFileName(seg);
                    }
                    else
                    {
                        title = $"Artlist_{DateTime.Now:yyyyMMdd_HHmmss}";
                    }
                }
                catch
                {
                    title = $"Artlist_{DateTime.Now:yyyyMMdd_HHmmss}";
                }
                onLog($"Phát hiện link CDN Artlist trực tiếp — tải ngay không cần Token ({title})...", "system");
            }
            else
            {
                var match = ArtlistPathRegex().Match(url);
                string mediaId;
                bool isSfx;

                if (match.Success)
                {
                    mediaId = match.Groups[2].Value;
                    isSfx = match.Groups[1].Value.Equals("track", StringComparison.OrdinalIgnoreCase)
                            || url.Contains("sfx", StringComparison.OrdinalIgnoreCase);
                }
                else
                {
                    var idMatch = TrailingIdRegex().Match(url);
                    if (!idMatch.Success)
                    {
                        onLog("Không tìm thấy ID bài hát hoặc hiệu ứng từ URL Artlist.", "error");
                        return false;
                    }
                    mediaId = idMatch.Groups[1].Value;
                    isSfx = url.Contains("sfx", StringComparison.OrdinalIgnoreCase);
                }

                onLog($"Đang truy cập Artlist API lấy ID: {mediaId} ({(isSfx ? "SFX" : "Music")})...", "system");

                object payload = isSfx && int.TryParse(mediaId, out int intId)
                    ? new
                    {
                        query = "query Sfxs($ids: [Int!]!) { sfxs(ids: $ids) { songId songName artistName sitePlayableFilePath } }",
                        variables = new { ids = new[] { intId } }
                    }
                    : new
                    {
                        query = "query Songs($ids: [String!]!) { songs(ids: $ids) { songId songName artistName sitePlayableFilePath } }",
                        variables = new { ids = new[] { mediaId } }
                    };

                using var reqMsg = new HttpRequestMessage(HttpMethod.Post, "https://search-api.artlist.io/v1/graphql");
                reqMsg.Headers.TryAddWithoutValidation("User-Agent", BrowserUserAgent);

                string token = config.Settings.ArtlistToken.Trim();
                if (!string.IsNullOrEmpty(token))
                {
                    reqMsg.Headers.TryAddWithoutValidation("Authorization", token.StartsWith("eyJ", StringComparison.Ordinal) ? $"Bearer {token}" : token);
                }

                reqMsg.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

                using var res = await SharedHttp.SendAsync(reqMsg, ct);
                if (!res.IsSuccessStatusCode)
                {
                    int code = (int)res.StatusCode;
                    string hint = (code == 401 || code == 403)
                        ? " Hãy bấm nút 'Đăng nhập Artlist' trong Cài đặt để tự lấy Token mới (hoặc dán link CDN .aac)."
                        : string.Empty;
                    onLog($"Yêu cầu Artlist API thất bại (HTTP {code}).{hint}", "error");
                    return false;
                }

                using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
                string key = isSfx ? "sfxs" : "songs";
                if (!doc.RootElement.TryGetProperty("data", out var dataEl) ||
                    !dataEl.TryGetProperty(key, out var listEl) ||
                    listEl.GetArrayLength() == 0)
                {
                    onLog("Không tìm thấy bài hát/SFX này trên Artlist.", "error");
                    return false;
                }

                var item = listEl[0];
                title = SanitizeFileName(item.GetProperty("songName").GetString() ?? "Unknown");
                artist = SanitizeFileName(item.GetProperty("artistName").GetString() ?? "Unknown");
                downloadUrl = item.TryGetProperty("sitePlayableFilePath", out var dlEl) ? dlEl.GetString() : null;
            }

            if (string.IsNullOrWhiteSpace(downloadUrl))
            {
                onLog("Không tìm thấy liên kết phát trực tiếp để tải về.", "error");
                return false;
            }

            onLog($"Đang tải luồng âm thanh: {artist} - {title}", "system");

            string fmt = string.IsNullOrWhiteSpace(request.ArtlistFormat) ? config.Settings.ArtlistFormat : request.ArtlistFormat;
            string overwrite = string.IsNullOrWhiteSpace(request.ArtlistOverwrite) ? config.Settings.ArtlistOverwrite : request.ArtlistOverwrite;

            string tempPath = Path.Combine(saveDir, $"{artist} - {title}.aac");
            string finalExt = fmt == "mp3" ? "mp3" : "aac";
            string finalPath = Path.Combine(saveDir, $"{artist} - {title}.{finalExt}");

            if (File.Exists(finalPath) && overwrite == "skip")
            {
                onLog($"Bỏ qua: Tệp đã tồn tại ({Path.GetFileName(finalPath)}).", "system");
                return true;
            }

            using var dlReq = new HttpRequestMessage(HttpMethod.Get, downloadUrl);
            dlReq.Headers.TryAddWithoutValidation("Referer", "https://artlist.io/");
            dlReq.Headers.TryAddWithoutValidation("User-Agent", BrowserUserAgent);

            using var mediaRes = await SharedHttp.SendAsync(dlReq, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!mediaRes.IsSuccessStatusCode)
            {
                onLog("Tải tệp từ máy chủ Artlist thất bại.", "error");
                return false;
            }

            await using (var fs = new FileStream(tempPath, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                await mediaRes.Content.CopyToAsync(fs, ct);
            }

            if (fmt == "mp3")
            {
                onLog("Đang chuyển đổi sang MP3 bằng ffmpeg...", "system");
                string ffmpeg = ResolveFfmpeg(toolsDir, toolsDir);
                bool ok = await RunSimpleProcessAsync(ffmpeg, ["-y", "-i", tempPath, "-acodec", "libmp3lame", "-ab", "320k", finalPath], saveDir, ct);
                try { File.Delete(tempPath); } catch { }

                if (!ok)
                {
                    onLog("Chuyển đổi MP3 thất bại (thiếu ffmpeg.exe hoặc lỗi chuyển đổi).", "error");
                    return false;
                }
            }

            onLog($"Hoàn tất! Đã lưu tại: {finalPath}", "success");
            return true;
        }

        private async Task<bool> RunMusicbedAsync(
            DownloadRequest request,
            DownloaderConfig config,
            string saveDir,
            string toolsDir,
            Action<string, string> onLog,
            CancellationToken ct)
        {
            onLog("Bắt đầu phân tích liên kết Musicbed...", "system");
            string url = request.Url.Trim();

            string cookieHeader = BuildCookieHeader(config);
            string? authHeader = BuildMusicbedAuthHeader(config, cookieHeader, out bool hasCreds, onLog);

            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
            {
                onLog("URL Musicbed không hợp lệ.", "error");
                return false;
            }

            string[] parts = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
            string? songId = parts.LastOrDefault(p => p.All(char.IsDigit));
            if (string.IsNullOrEmpty(songId))
            {
                onLog("Không tìm thấy ID bài hát từ URL Musicbed.", "error");
                return false;
            }

            onLog($"Đang kết nối Musicbed lấy thông tin ID: {songId}...", "system");

            using var pageReq = CreateMusicbedRequest(HttpMethod.Get, url, authHeader, cookieHeader);
            using var pageRes = await SharedHttp.SendAsync(pageReq, ct);
            if (!pageRes.IsSuccessStatusCode)
            {
                onLog($"Không thể truy cập trang Musicbed (HTTP {(int)pageRes.StatusCode}).", "error");
                return false;
            }

            string html = await pageRes.Content.ReadAsStringAsync(ct);
            var (title, artist) = ExtractMusicbedMetadata(html);
            string safeTitle = SanitizeFileName(title);
            string safeArtist = SanitizeFileName(artist);

            string? downloadUrl = null;
            if (hasCreds)
            {
                try
                {
                    string previewApi = $"https://novus-api.musicbed.com/api/songs/downloads/{songId}/preview";
                    using var apiReq = CreateMusicbedRequest(HttpMethod.Get, previewApi, authHeader, cookieHeader);
                    using var apiRes = await SharedHttp.SendAsync(apiReq, ct);

                    if (apiRes.StatusCode is HttpStatusCode.MovedPermanently or HttpStatusCode.Found && apiRes.Headers.Location is not null)
                    {
                        downloadUrl = apiRes.Headers.Location.ToString();
                        onLog("Tìm thấy liên kết bản đầy đủ (Full Length) từ API.", "system");
                    }
                    else if (apiRes.IsSuccessStatusCode)
                    {
                        string contentType = apiRes.Content.Headers.ContentType?.MediaType ?? string.Empty;
                        if (contentType.Contains("json", StringComparison.OrdinalIgnoreCase))
                        {
                            using var jsonDoc = JsonDocument.Parse(await apiRes.Content.ReadAsStringAsync(ct));
                            if (jsonDoc.RootElement.TryGetProperty("url", out var u1)) downloadUrl = u1.GetString();
                            else if (jsonDoc.RootElement.TryGetProperty("preview_url", out var u2)) downloadUrl = u2.GetString();
                        }
                        else if (contentType.Contains("audio/", StringComparison.OrdinalIgnoreCase))
                        {
                            downloadUrl = previewApi;
                        }
                    }
                }
                catch (Exception ex)
                {
                    onLog($"Cảnh báo API Musicbed: {ex.Message}", "error");
                }
            }

            if (string.IsNullOrEmpty(downloadUrl))
            {
                var regex = new Regex(@"https?://[^\s""']+" + Regex.Escape(songId) + @"[^\s""']+\.mp3[^\s""']*");
                var matches = regex.Matches(html).Select(m => m.Value.TrimEnd('\\').Split('?')[0]).ToList();

                if (matches.Count == 0)
                {
                    onLog("Không tìm thấy luồng âm thanh trên trang Musicbed.", "error");
                    return false;
                }

                string? fullMatch = matches.FirstOrDefault(x => x.Contains("full", StringComparison.OrdinalIgnoreCase) || !x.Contains("30-", StringComparison.OrdinalIgnoreCase));
                downloadUrl = fullMatch ?? matches[0];
            }

            onLog($"Đang xử lý bài hát: {safeArtist} - {safeTitle}", "system");

            bool is30s = downloadUrl.Contains("30-", StringComparison.OrdinalIgnoreCase)
                        || downloadUrl.Contains("_30s", StringComparison.OrdinalIgnoreCase)
                        || downloadUrl.Contains("preview_30", StringComparison.OrdinalIgnoreCase);

            if (is30s && !hasCreds)
            {
                onLog($"Chưa đăng nhập Musicbed: kích hoạt tìm bản Full qua YouTube cho \"{safeArtist} - {safeTitle}\"...", "system");
                string ytDlp = File.Exists(config.YtDlpPath) ? config.YtDlpPath : FindTool("yt-dlp.exe", toolsDir);
                if (File.Exists(ytDlp))
                {
                    var ytArgs = new List<string>
                    {
                        "--ffmpeg-location", ResolveFfmpegDir(ytDlp, toolsDir),
                        "--paths", $"home:{saveDir}",
                        "--windows-filenames",
                        "-x", "--audio-format", "mp3", "--audio-quality", "0",
                        "-o", $"{safeArtist} - {safeTitle}.%(ext)s",
                        $"ytsearch1:{safeArtist} {safeTitle}"
                    };

                    string? jsRt = FindJsRuntime(toolsDir);
                    ytArgs.AddRange(!string.IsNullOrEmpty(jsRt)
                        ? ["--js-runtimes", jsRt]
                        : ["--extractor-args", "youtube:player_client=android"]);

                    if (await RunStreamingProcessAsync(ytDlp, ytArgs, saveDir, toolsDir, onLog, ct))
                    {
                        return true;
                    }
                }
            }

            string fmt = string.IsNullOrWhiteSpace(config.Settings.Format) ? "mp3" : config.Settings.Format;
            string tempPath = Path.Combine(saveDir, $"{safeArtist} - {safeTitle}.mp3");
            string finalPath = Path.Combine(saveDir, $"{safeArtist} - {safeTitle}.{fmt}");

            if (File.Exists(finalPath) && config.Settings.Overwrite == "skip")
            {
                onLog($"Bỏ qua: Tệp đã tồn tại ({Path.GetFileName(finalPath)}).", "system");
                return true;
            }

            using var dlReq = CreateMusicbedRequest(HttpMethod.Get, downloadUrl, authHeader, cookieHeader);
            using var mediaRes = await SharedHttp.SendAsync(dlReq, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!mediaRes.IsSuccessStatusCode)
            {
                onLog("Tải tệp âm thanh Musicbed thất bại.", "error");
                return false;
            }

            await using (var fs = new FileStream(tempPath, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                await mediaRes.Content.CopyToAsync(fs, ct);
            }

            if (fmt != "mp3")
            {
                onLog($"Đang chuyển đổi sang {fmt.ToUpperInvariant()} bằng ffmpeg...", "system");
                string ffmpeg = ResolveFfmpeg(toolsDir, toolsDir);
                List<string> ffArgs = fmt == "m4a"
                    ? ["-y", "-i", tempPath, "-acodec", "aac", "-ab", "256k", finalPath]
                    : ["-y", "-i", tempPath, finalPath];

                bool ok = await RunSimpleProcessAsync(ffmpeg, ffArgs, saveDir, ct);
                try { File.Delete(tempPath); } catch { }
                if (!ok)
                {
                    onLog("Chuyển đổi định dạng thất bại.", "error");
                    return false;
                }
            }

            onLog($"Hoàn tất! Đã lưu tại: {finalPath}", "success");
            return true;
        }

        private static string BuildCookieHeader(DownloaderConfig config)
        {
            if (config.MusicbedCookies is null || config.MusicbedCookies.Count == 0)
                return string.Empty;

            return string.Join("; ", config.MusicbedCookies.Select(kv => $"{kv.Key}={kv.Value}"));
        }

        private static string? BuildMusicbedAuthHeader(DownloaderConfig config, string existingCookie, out bool hasCreds, Action<string, string> onLog)
        {
            hasCreds = !string.IsNullOrEmpty(existingCookie);
            string token = config.Settings.MusicbedToken.Trim();
            if (string.IsNullOrEmpty(token)) return null;

            hasCreds = true;
            if (token.StartsWith("bearer ", StringComparison.OrdinalIgnoreCase) || token.StartsWith("eyJ", StringComparison.Ordinal))
            {
                onLog("Đang dùng Musicbed Token (Bearer) từ cấu hình.", "system");
                return token.StartsWith("bearer ", StringComparison.OrdinalIgnoreCase) ? token : $"Bearer {token}";
            }

            return null;
        }

        private static HttpRequestMessage CreateMusicbedRequest(HttpMethod method, string url, string? authHeader, string cookieHeader)
        {
            var req = new HttpRequestMessage(method, url);
            req.Headers.TryAddWithoutValidation("User-Agent", BrowserUserAgent);
            req.Headers.TryAddWithoutValidation("Referer", "https://www.musicbed.com/");
            if (!string.IsNullOrEmpty(authHeader))
            {
                req.Headers.TryAddWithoutValidation("Authorization", authHeader);
            }
            if (!string.IsNullOrEmpty(cookieHeader))
            {
                req.Headers.TryAddWithoutValidation("Cookie", cookieHeader);
            }
            return req;
        }

        private static (string Title, string Artist) ExtractMusicbedMetadata(string html)
        {
            var ogMatch = OgTitleRegex().Match(html);
            if (ogMatch.Success)
            {
                string clean = ogMatch.Groups[1].Value.Split('|')[0].Trim();
                int idx = clean.IndexOf(" by ", StringComparison.OrdinalIgnoreCase);
                if (idx > 0)
                {
                    return (clean[..idx].Trim(), clean[(idx + 4)..].Trim());
                }
                return (clean, "Musicbed Artist");
            }

            var titleMatch = HtmlTitleRegex().Match(html);
            return titleMatch.Success
                ? (titleMatch.Groups[1].Value.Split('|')[0].Trim(), "Musicbed Artist")
                : ("Unknown Track", "Musicbed Artist");
        }

        private static string ResolveFfmpegDir(string exePath, string toolsDir)
        {
            string dir = Path.GetDirectoryName(exePath) ?? toolsDir;
            return File.Exists(Path.Combine(dir, "ffmpeg.exe")) ? dir : toolsDir;
        }

        private async Task<bool> RunYouTubeAsync(
            DownloadRequest request,
            DownloaderConfig config,
            string saveDir,
            string toolsDir,
            Action<string, string> onLog,
            CancellationToken ct)
        {
            string exePath = File.Exists(config.YtDlpPath)
                ? config.YtDlpPath
                : FindTool("yt-dlp.exe", toolsDir);

            if (string.IsNullOrWhiteSpace(exePath) || !File.Exists(exePath))
            {
                onLog("Không tìm thấy yt-dlp.exe. Hãy bấm 'Cài tự động công cụ' hoặc chọn đường dẫn.", "error");
                return false;
            }

            string ffmpegDir = ResolveFfmpegDir(exePath, toolsDir);
            string tempDir = Path.Combine(Path.GetTempPath(), "ZStationDownloader_ytdlp");
            Directory.CreateDirectory(tempDir);

            string cleanUrl = CleanYouTubeUrl(request.Url);
            var args = new List<string>
            {
                "--ffmpeg-location", ffmpegDir,
                "--paths", $"home:{saveDir}",
                "--paths", $"temp:{tempDir}",
                "--windows-filenames",
                "--file-access-retries", "10",
                "--retries", "10",
                "--fragment-retries", "10"
            };

            string? jsRuntime = FindJsRuntime(toolsDir);
            args.AddRange(!string.IsNullOrEmpty(jsRuntime)
                ? ["--js-runtimes", jsRuntime]
                : ["--extractor-args", "youtube:player_client=android"]);

            if (Uri.TryCreate(cleanUrl, UriKind.Absolute, out var parsed) &&
                (HttpUtility.ParseQueryString(parsed.Query)["v"] is not null ||
                 parsed.AbsolutePath.Contains("/shorts/", StringComparison.OrdinalIgnoreCase) ||
                 parsed.AbsolutePath.Contains("/live/", StringComparison.OrdinalIgnoreCase) ||
                 (parsed.Host.Equals("youtu.be", StringComparison.OrdinalIgnoreCase) && parsed.AbsolutePath.Trim('/') != "playlist")))
            {
                args.Add("--no-playlist");
            }

            if (request.YouTubeMode == "mp3")
            {
                args.AddRange(["-x", "--audio-format", "mp3", "--audio-quality", "0"]);
            }
            else
            {
                string formatFilter = request.YouTubeQuality switch
                {
                    "1080p" => "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080][ext=mp4]/best",
                    "720p" => "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/best",
                    "480p" => "bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/best[height<=480][ext=mp4]/best",
                    "4k" => "bestvideo[height<=2160][ext=mp4]+bestaudio[ext=m4a]/best",
                    _ => "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best"
                };
                args.AddRange(["-f", formatFilter, "--merge-output-format", "mp4"]);
            }

            if (config.Settings.Restrict) args.Add("--restrict-filenames");
            if (config.Settings.Overwrite == "skip") args.Add("--no-overwrites");
            else if (config.Settings.Overwrite == "force") args.Add("--force-overwrites");

            args.AddRange(["-o", "%(title)s.%(ext)s", cleanUrl]);
            return await RunStreamingProcessAsync(exePath, args, saveDir, toolsDir, onLog, ct);
        }

        public static string CleanSpotifyUrl(string url)
        {
            if (string.IsNullOrWhiteSpace(url)) return url;

            url = url.Trim().TrimEnd(')', ']', '>', '}', '\'', '"', '.');

            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
            {
                return url;
            }

            if (!uri.Host.Contains("spotify.com", StringComparison.OrdinalIgnoreCase))
            {
                return url;
            }

            var match = SpotifyPathRegex().Match(uri.AbsolutePath);
            if (match.Success)
            {
                string type = match.Groups[1].Value.ToLowerInvariant();
                string id = match.Groups[2].Value;
                return $"https://open.spotify.com/{type}/{id}";
            }

            return url;
        }

        private static (string Type, string Id)? ParseSpotifyResource(string url)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
                !uri.Host.Contains("spotify.com", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            var match = SpotifyPathRegex().Match(uri.AbsolutePath);
            if (!match.Success) return null;

            return (match.Groups[1].Value.ToLowerInvariant(), match.Groups[2].Value);
        }

        private static string FormatSpotifyYtDlpJsRuntimeArg(string jsRuntime)
        {
            string[] parts = jsRuntime.Split(':', 2);
            if (parts.Length != 2) return jsRuntime;

            // spotdl parses --yt-dlp-args via Python shlex.split(posix=True), which eats backslashes
            string normalizedPath = parts[1].Replace('\\', '/');
            string value = $"{parts[0]}:{normalizedPath}";
            return value.Contains(' ') ? $"\"{value}\"" : value;
        }

        private static bool IsPythonEncodingCrash(string line)
        {
            return line.Contains("UnicodeEncodeError", StringComparison.OrdinalIgnoreCase)
                || line.Contains("'charmap' codec", StringComparison.OrdinalIgnoreCase)
                || line.Contains(@"encodings\cp", StringComparison.OrdinalIgnoreCase)
                || line.Contains("encodings/cp", StringComparison.OrdinalIgnoreCase);
        }

        private async Task<bool> RunSpotifyAsync(
            DownloadRequest request,
            DownloaderConfig config,
            string saveDir,
            string toolsDir,
            Action<string, string> onLog,
            CancellationToken ct)
        {
            string cleanUrl = CleanSpotifyUrl(request.Url);
            string exePath = File.Exists(config.SpotdlPath)
                ? config.SpotdlPath
                : FindTool("spotdl.exe", toolsDir);

            if (string.IsNullOrWhiteSpace(exePath) || !File.Exists(exePath))
            {
                string ytDlpFallback = File.Exists(config.YtDlpPath)
                    ? config.YtDlpPath
                    : FindTool("yt-dlp.exe", toolsDir);

                if (!string.IsNullOrWhiteSpace(ytDlpFallback) && File.Exists(ytDlpFallback))
                {
                    onLog("Không tìm thấy spotdl.exe — đang chuyển sang tải qua yt-dlp.exe...", "system");
                    return await TryFallbackSpotifyViaYtDlpAsync(cleanUrl, config, saveDir, toolsDir, onLog, ct);
                }

                onLog("Không tìm thấy spotdl.exe. Hãy bấm 'Cài tự động công cụ' hoặc chọn đường dẫn.", "error");
                return false;
            }

            var args = new List<string> { cleanUrl, "--simple-tui" };
            string? jsRuntime = FindJsRuntime(toolsDir);
            args.AddRange(!string.IsNullOrEmpty(jsRuntime)
                ? ["--yt-dlp-args", $"--js-runtimes {FormatSpotifyYtDlpJsRuntimeArg(jsRuntime)}"]
                : ["--yt-dlp-args", "--extractor-args youtube:player_client=android"]);

            string exeDir = Path.GetDirectoryName(exePath) ?? toolsDir;
            string ffmpegPath = Path.Combine(exeDir, "ffmpeg.exe");
            if (!File.Exists(ffmpegPath)) ffmpegPath = Path.Combine(toolsDir, "ffmpeg.exe");
            if (File.Exists(ffmpegPath)) args.AddRange(["--ffmpeg", ffmpegPath]);

            if (!string.IsNullOrWhiteSpace(config.Settings.Format)) args.AddRange(["--format", config.Settings.Format]);
            if (!string.IsNullOrWhiteSpace(config.Settings.Bitrate) && config.Settings.Bitrate != "disable") args.AddRange(["--bitrate", config.Settings.Bitrate]);
            if (!string.IsNullOrWhiteSpace(config.Settings.Overwrite)) args.AddRange(["--overwrite", config.Settings.Overwrite]);
            if (config.Settings.Lyrics) args.Add("--generate-lrc");
            if (config.Settings.Restrict) args.AddRange(["--restrict", "ascii"]);
            if (config.Settings.Explicit) args.Add("--skip-explicit");

            var (success, _, sawEncodingError) = await RunStreamingProcessCoreAsync(
                exePath,
                args,
                saveDir,
                toolsDir,
                onLog,
                suppressLogOnEncodingError: true,
                ct);

            if (success)
            {
                return true;
            }

            if (sawEncodingError && !ct.IsCancellationRequested)
            {
                onLog("spotdl.exe gặp lỗi bảng mã Windows (cp1252) với ký tự tiếng Việt/Unicode — tự động chuyển sang tải bằng yt-dlp.exe...", "system");
                return await TryFallbackSpotifyViaYtDlpAsync(cleanUrl, config, saveDir, toolsDir, onLog, ct);
            }

            return false;
        }

        private async Task<bool> TryFallbackSpotifyViaYtDlpAsync(
            string cleanUrl,
            DownloaderConfig config,
            string saveDir,
            string toolsDir,
            Action<string, string> onLog,
            CancellationToken ct)
        {
            string ytDlp = File.Exists(config.YtDlpPath)
                ? config.YtDlpPath
                : FindTool("yt-dlp.exe", toolsDir);

            if (string.IsNullOrWhiteSpace(ytDlp) || !File.Exists(ytDlp))
            {
                onLog("Không tìm thấy yt-dlp.exe để tải dự phòng. Hãy bấm 'Cài tự động công cụ' trong tab Cài đặt.", "error");
                return false;
            }

            var tracks = await FetchSpotifyTracksAsync(cleanUrl, ct);
            if (tracks.Count == 0)
            {
                onLog("Không lấy được thông tin bài hát từ Spotify để tải dự phòng.", "error");
                return false;
            }

            string audioFormat = (config.Settings.Format ?? "mp3").Trim().ToLowerInvariant() switch
            {
                "m4a" => "m4a",
                "opus" => "opus",
                "flac" => "flac",
                "wav" => "wav",
                _ => "mp3"
            };

            string ffmpegDir = ResolveFfmpegDir(ytDlp, toolsDir);
            string tempDir = Path.Combine(Path.GetTempPath(), "ZStationDownloader_ytdlp");
            Directory.CreateDirectory(tempDir);
            string? jsRuntime = FindJsRuntime(toolsDir);
            string overwrite = (config.Settings.Overwrite ?? "skip").Trim().ToLowerInvariant();

            int succeeded = 0;
            for (int i = 0; i < tracks.Count; i++)
            {
                ct.ThrowIfCancellationRequested();

                var (title, artist) = tracks[i];
                string displayName = string.IsNullOrWhiteSpace(artist) ||
                                     title.StartsWith($"{artist} - ", StringComparison.OrdinalIgnoreCase)
                    ? title
                    : $"{artist} - {title}";
                string safeName = SanitizeFileName(displayName);
                if (string.IsNullOrWhiteSpace(safeName)) safeName = $"Spotify_Track_{i + 1}";

                string expectedPath = Path.Combine(saveDir, $"{safeName}.{audioFormat}");
                if (overwrite == "skip" && File.Exists(expectedPath))
                {
                    onLog($"Bỏ qua ({i + 1}/{tracks.Count}): Tệp đã tồn tại ({Path.GetFileName(expectedPath)}).", "system");
                    succeeded++;
                    continue;
                }

                string query = string.IsNullOrWhiteSpace(artist) ? title : $"{artist} {title}";
                if (tracks.Count > 1)
                {
                    onLog($"Đang tải ({i + 1}/{tracks.Count}): {displayName}", "system");
                }
                else
                {
                    onLog($"Đang tìm và tải qua YouTube (yt-dlp): {displayName}", "system");
                }

                var ytArgs = new List<string>
                {
                    "--ffmpeg-location", ffmpegDir,
                    "--paths", $"home:{saveDir}",
                    "--paths", $"temp:{tempDir}",
                    "--windows-filenames",
                    "--no-playlist",
                    "--file-access-retries", "10",
                    "--retries", "10",
                    "--fragment-retries", "10",
                    "-x", "--audio-format", audioFormat, "--audio-quality", "0"
                };

                ytArgs.AddRange(!string.IsNullOrEmpty(jsRuntime)
                    ? ["--js-runtimes", jsRuntime]
                    : ["--extractor-args", "youtube:player_client=android"]);

                if (config.Settings.Restrict) ytArgs.Add("--restrict-filenames");
                if (overwrite == "skip") ytArgs.Add("--no-overwrites");
                else if (overwrite == "force") ytArgs.Add("--force-overwrites");

                string safeTemplateName = safeName.Replace("%", "%%");
                ytArgs.AddRange(["-o", $"{safeTemplateName}.%(ext)s", $"ytsearch1:{query}"]);

                bool ok = await RunStreamingProcessAsync(ytDlp, ytArgs, saveDir, toolsDir, onLog, ct);
                if (ok) succeeded++;
            }

            if (tracks.Count > 1)
            {
                onLog($"Hoàn tất tải dự phòng Spotify: {succeeded}/{tracks.Count} bài.", succeeded > 0 ? "success" : "error");
            }

            return succeeded > 0;
        }

        private static async Task<List<(string Title, string Artist)>> FetchSpotifyTracksAsync(string cleanUrl, CancellationToken ct)
        {
            var results = new List<(string Title, string Artist)>();
            var resource = ParseSpotifyResource(cleanUrl);

            // 1. Primary: Spotify embed page __NEXT_DATA__ (no API key, returns title + artists / trackList)
            if (resource is { Type: var type, Id: var id } &&
                (type is "track" or "album" or "playlist"))
            {
                try
                {
                    string embedUrl = $"https://open.spotify.com/embed/{type}/{id}";
                    using var req = new HttpRequestMessage(HttpMethod.Get, embedUrl);
                    req.Headers.TryAddWithoutValidation("User-Agent", BrowserUserAgent);
                    using var res = await SharedHttp.SendAsync(req, ct);
                    if (res.IsSuccessStatusCode)
                    {
                        string html = await res.Content.ReadAsStringAsync(ct);
                        var nextDataMatch = NextDataScriptRegex().Match(html);
                        if (nextDataMatch.Success)
                        {
                            using var doc = JsonDocument.Parse(nextDataMatch.Groups[1].Value);
                            if (doc.RootElement.TryGetProperty("props", out var props) &&
                                props.TryGetProperty("pageProps", out var pageProps) &&
                                pageProps.TryGetProperty("state", out var state) &&
                                state.TryGetProperty("data", out var data) &&
                                data.TryGetProperty("entity", out var entity))
                            {
                                if (type == "track")
                                {
                                    string title = GetFirstString(entity, "name", "title");
                                    string artist = ExtractSpotifyArtists(entity);
                                    if (!string.IsNullOrWhiteSpace(title))
                                    {
                                        results.Add((title, artist));
                                        return results;
                                    }
                                }
                                else if (entity.TryGetProperty("trackList", out var trackList) &&
                                         trackList.ValueKind == JsonValueKind.Array)
                                {
                                    foreach (var item in trackList.EnumerateArray())
                                    {
                                        string title = GetFirstString(item, "title", "name");
                                        string artist = ExtractSpotifyArtists(item);
                                        if (!string.IsNullOrWhiteSpace(title))
                                        {
                                            results.Add((title, artist));
                                        }
                                    }
                                    if (results.Count > 0) return results;
                                }
                            }
                        }
                    }
                }
                catch
                {
                    // Fall through to oEmbed / Open Graph metadata
                }
            }

            // 2. Fallback: official keyless Spotify oEmbed endpoint (returns title)
            try
            {
                string oembedUrl = $"https://open.spotify.com/oembed?url={Uri.EscapeDataString(cleanUrl)}";
                using var req = new HttpRequestMessage(HttpMethod.Get, oembedUrl);
                req.Headers.TryAddWithoutValidation("User-Agent", BrowserUserAgent);
                using var res = await SharedHttp.SendAsync(req, ct);
                if (res.IsSuccessStatusCode)
                {
                    using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
                    string title = GetFirstString(doc.RootElement, "title");
                    if (!string.IsNullOrWhiteSpace(title))
                    {
                        results.Add((title, string.Empty));
                        return results;
                    }
                }
            }
            catch
            {
                // Fall through to HTML og:title
            }

            // 3. Last resort: page og:title / <title>
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Get, cleanUrl);
                req.Headers.TryAddWithoutValidation("User-Agent", BrowserUserAgent);
                using var res = await SharedHttp.SendAsync(req, ct);
                if (res.IsSuccessStatusCode)
                {
                    string html = await res.Content.ReadAsStringAsync(ct);
                    var ogMatch = OgTitleRegex().Match(html);
                    string raw = ogMatch.Success
                        ? WebUtility.HtmlDecode(ogMatch.Groups[1].Value)
                        : (HtmlTitleRegex().Match(html) is { Success: true } tm
                            ? WebUtility.HtmlDecode(tm.Groups[1].Value.Split('|')[0])
                            : string.Empty);

                    raw = raw.Trim();
                    if (!string.IsNullOrWhiteSpace(raw))
                    {
                        results.Add((raw, string.Empty));
                    }
                }
            }
            catch
            {
            }

            return results;
        }

        private static string GetFirstString(JsonElement el, params string[] names)
        {
            foreach (string name in names)
            {
                if (el.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.String)
                {
                    string? val = prop.GetString()?.Replace('\u00A0', ' ').Trim();
                    if (!string.IsNullOrWhiteSpace(val)) return val;
                }
            }
            return string.Empty;
        }

        private static string ExtractSpotifyArtists(JsonElement entity)
        {
            if (entity.TryGetProperty("artists", out var artistsEl) && artistsEl.ValueKind == JsonValueKind.Array)
            {
                var names = new List<string>();
                foreach (var a in artistsEl.EnumerateArray())
                {
                    string name = GetFirstString(a, "name");
                    if (!string.IsNullOrWhiteSpace(name)) names.Add(name);
                }
                if (names.Count > 0) return string.Join(", ", names);
            }

            return GetFirstString(entity, "subtitle");
        }

        private static async Task<bool> RunSimpleProcessAsync(string exePath, IEnumerable<string> args, string workingDir, CancellationToken ct)
        {
            var psi = new ProcessStartInfo
            {
                FileName = exePath,
                WorkingDirectory = workingDir,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            foreach (string a in args) psi.ArgumentList.Add(a);

            using var p = Process.Start(psi);
            if (p is null) return false;
            await p.WaitForExitAsync(ct);
            return p.ExitCode == 0;
        }

        private async Task<bool> RunStreamingProcessAsync(
            string exePath,
            IEnumerable<string> args,
            string workingDir,
            string toolsDir,
            Action<string, string> onLog,
            CancellationToken ct)
        {
            var (success, _, _) = await RunStreamingProcessCoreAsync(
                exePath,
                args,
                workingDir,
                toolsDir,
                onLog,
                suppressLogOnEncodingError: false,
                ct);
            return success;
        }

        private async Task<(bool Success, int ExitCode, bool SawEncodingError)> RunStreamingProcessCoreAsync(
            string exePath,
            IEnumerable<string> args,
            string workingDir,
            string toolsDir,
            Action<string, string> onLog,
            bool suppressLogOnEncodingError,
            CancellationToken ct)
        {
            var psi = new ProcessStartInfo
            {
                FileName = exePath,
                WorkingDirectory = workingDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };

            foreach (string arg in args) psi.ArgumentList.Add(arg);

            psi.EnvironmentVariables["PYTHONUTF8"] = "1";
            psi.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8";
            psi.EnvironmentVariables["PYTHONUNBUFFERED"] = "1";

            string currentPath = psi.EnvironmentVariables["PATH"] ?? string.Empty;
            if (!currentPath.Contains(toolsDir, StringComparison.OrdinalIgnoreCase))
            {
                psi.EnvironmentVariables["PATH"] = $"{toolsDir}{Path.PathSeparator}{currentPath}";
            }

            onLog($"Đang khởi chạy: {Path.GetFileName(exePath)}", "system");

            using var process = new Process { StartInfo = psi, EnableRaisingEvents = true };
            _activeProcess = process;
            int encodingErrorFlag = 0;

            process.OutputDataReceived += (_, e) =>
            {
                if (!string.IsNullOrWhiteSpace(e.Data))
                {
                    if (IsPythonEncodingCrash(e.Data)) Interlocked.Exchange(ref encodingErrorFlag, 1);
                    string level = e.Data.Contains("error", StringComparison.OrdinalIgnoreCase) ? "error" : "info";
                    onLog(e.Data, level);
                }
            };

            process.ErrorDataReceived += (_, e) =>
            {
                if (!string.IsNullOrWhiteSpace(e.Data))
                {
                    if (IsPythonEncodingCrash(e.Data)) Interlocked.Exchange(ref encodingErrorFlag, 1);
                    onLog(e.Data, "error");
                }
            };

            int exitCode;
            try
            {
                process.Start();
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();

                await process.WaitForExitAsync(ct).ConfigureAwait(false);
                // Ensure async stdout/stderr callbacks have drained before inspecting flags
                process.WaitForExit();
                exitCode = process.ExitCode;
            }
            catch (OperationCanceledException)
            {
                try
                {
                    if (!process.HasExited) process.Kill(entireProcessTree: true);
                }
                catch
                {
                }
                throw;
            }
            finally
            {
                _activeProcess = null;
            }

            bool sawEncodingError = Volatile.Read(ref encodingErrorFlag) == 1;
            if (exitCode == 0)
            {
                onLog("Hoàn tất tải xuống!", "success");
                return (true, 0, sawEncodingError);
            }

            if (!(suppressLogOnEncodingError && sawEncodingError))
            {
                onLog($"Tiến trình kết thúc với mã lỗi {exitCode}.", "error");
            }
            return (false, exitCode, sawEncodingError);
        }

        [GeneratedRegex(@"[\\/*?:""<>|]")]
        private static partial Regex InvalidFileCharsRegex();

        [GeneratedRegex(@"/(?:intl-[a-z]{2}(?:-[a-z0-9]{2,4})?/)?(track|album|playlist|episode|show)/([A-Za-z0-9]{22})", RegexOptions.IgnoreCase)]
        private static partial Regex SpotifyPathRegex();

        [GeneratedRegex(@"<script id=""__NEXT_DATA__""[^>]*>(.*?)</script>", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
        private static partial Regex NextDataScriptRegex();

        [GeneratedRegex(@"/(song|track|album|pack)/.*?/(\d+)", RegexOptions.IgnoreCase)]
        private static partial Regex ArtlistPathRegex();

        [GeneratedRegex(@"/(\d+)(?:\?|$)")]
        private static partial Regex TrailingIdRegex();

        [GeneratedRegex(@"<meta property=""og:title"" content=""(.*?)""", RegexOptions.IgnoreCase)]
        private static partial Regex OgTitleRegex();

        [GeneratedRegex(@"<title>(.*?)</title>", RegexOptions.IgnoreCase)]
        private static partial Regex HtmlTitleRegex();
    }
}
