using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Web;
using SpotifyDownloader.WinUI.Models;

namespace SpotifyDownloader.WinUI.Services;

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
            // Ignore kill failures
        }
    }

    public static string CleanYouTubeUrl(string url)
    {
        if (string.IsNullOrWhiteSpace(url)) return url;

        url = url.Trim().TrimEnd(')', ']', '>', '}', '\'', '"', '.');

        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
        {
            return url;
        }

        var host = uri.Host.ToLowerInvariant();
        if (!host.Contains("youtube.com") && !host.Contains("youtu.be"))
        {
            return url;
        }

        var path = uri.AbsolutePath.Trim('/');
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
            var videoId = query["v"];
            if (!string.IsNullOrEmpty(videoId))
            {
                return $"https://www.youtube.com/watch?v={videoId}";
            }
        }
        else if (uri.AbsolutePath.StartsWith("/live/", StringComparison.OrdinalIgnoreCase) ||
                 uri.AbsolutePath.StartsWith("/shorts/", StringComparison.OrdinalIgnoreCase))
        {
            var parts = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length >= 2)
            {
                return $"https://www.youtube.com/watch?v={parts[1]}";
            }
        }

        return url;
    }

    private static string SanitizeFileName(string name) =>
        InvalidFileCharsRegex().Replace(name ?? "Unknown", string.Empty).Trim();

    private static string ResolveFfmpeg(string preferredDir, string configDir)
    {
        var p1 = Path.Combine(preferredDir, "ffmpeg.exe");
        if (File.Exists(p1)) return p1;

        var p2 = Path.Combine(configDir, "ffmpeg.exe");
        if (File.Exists(p2)) return p2;

        return "ffmpeg";
    }

    private static string? FindJsRuntime(string baseDir)
    {
        string[] runtimes = ["node", "deno", "quickjs"];
        foreach (var rt in runtimes)
        {
            var local = Path.Combine(baseDir, $"{rt}.exe");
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
        AppConfig config,
        string configDir,
        Action<string, string> onLog,
        CancellationToken cancellationToken = default)
    {
        var saveDir = config.SaveDirectory;
        if (string.IsNullOrWhiteSpace(saveDir) || !Directory.Exists(saveDir))
        {
            onLog("Thư mục lưu nhạc không hợp lệ. Vui lòng kiểm tra lại trong Cài đặt.", "error");
            return false;
        }

        return request.Source switch
        {
            MediaSource.Artlist => await RunArtlistAsync(request, config, saveDir, configDir, onLog, cancellationToken),
            MediaSource.Musicbed => await RunMusicbedAsync(request, config, saveDir, configDir, onLog, cancellationToken),
            MediaSource.YouTube => await RunYouTubeAsync(request, config, saveDir, configDir, onLog, cancellationToken),
            _ => await RunSpotifyAsync(request, config, saveDir, configDir, onLog, cancellationToken)
        };
    }

    private async Task<bool> RunArtlistAsync(
        DownloadRequest request,
        AppConfig config,
        string saveDir,
        string configDir,
        Action<string, string> onLog,
        CancellationToken ct)
    {
        onLog("Bắt đầu phân tích liên kết Artlist...", "system");

        var url = request.Url.Trim();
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

        object payload = isSfx && int.TryParse(mediaId, out var intId)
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

        var token = config.Settings.ArtlistToken.Trim();
        if (!string.IsNullOrEmpty(token))
        {
            reqMsg.Headers.TryAddWithoutValidation("Authorization", token.StartsWith("eyJ", StringComparison.Ordinal) ? $"Bearer {token}" : token);
        }

        reqMsg.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

        using var res = await SharedHttp.SendAsync(reqMsg, ct);
        if (!res.IsSuccessStatusCode)
        {
            onLog($"Yêu cầu Artlist API thất bại (HTTP {(int)res.StatusCode}).", "error");
            return false;
        }

        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
        var key = isSfx ? "sfxs" : "songs";
        if (!doc.RootElement.TryGetProperty("data", out var dataEl) ||
            !dataEl.TryGetProperty(key, out var listEl) ||
            listEl.GetArrayLength() == 0)
        {
            onLog("Không tìm thấy bài hát/SFX này trên Artlist.", "error");
            return false;
        }

        var item = listEl[0];
        var title = SanitizeFileName(item.GetProperty("songName").GetString() ?? "Unknown");
        var artist = SanitizeFileName(item.GetProperty("artistName").GetString() ?? "Unknown");
        var downloadUrl = item.TryGetProperty("sitePlayableFilePath", out var dlEl) ? dlEl.GetString() : null;

        if (string.IsNullOrWhiteSpace(downloadUrl))
        {
            onLog("Không tìm thấy liên kết phát trực tiếp để tải về.", "error");
            return false;
        }

        onLog($"Đang tải luồng âm thanh: {artist} - {title}", "system");

        var fmt = string.IsNullOrWhiteSpace(request.ArtlistFormat) ? config.Settings.ArtlistFormat : request.ArtlistFormat;
        var overwrite = string.IsNullOrWhiteSpace(request.ArtlistOverwrite) ? config.Settings.ArtlistOverwrite : request.ArtlistOverwrite;

        var tempPath = Path.Combine(saveDir, $"{artist} - {title}.aac");
        var finalExt = fmt == "mp3" ? "mp3" : "aac";
        var finalPath = Path.Combine(saveDir, $"{artist} - {title}.{finalExt}");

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
            var ffmpeg = ResolveFfmpeg(configDir, configDir);
            var ok = await RunSimpleProcessAsync(ffmpeg, ["-y", "-i", tempPath, "-acodec", "libmp3lame", "-ab", "320k", finalPath], saveDir, ct);
            try { File.Delete(tempPath); } catch { }

            if (!ok)
            {
                onLog("Chuyển đổi MP3 thất bại (lỗi ffmpeg).", "error");
                return false;
            }
        }

        onLog($"Hoàn tất! Đã lưu tại: {finalPath}", "success");
        return true;
    }

    private async Task<bool> RunMusicbedAsync(
        DownloadRequest request,
        AppConfig config,
        string saveDir,
        string configDir,
        Action<string, string> onLog,
        CancellationToken ct)
    {
        onLog("Bắt đầu phân tích liên kết Musicbed...", "system");
        var url = request.Url.Trim();

        var cookieHeader = BuildCookieHeader(config);
        var authHeader = BuildMusicbedAuthHeader(config, cookieHeader, out var hasCreds, onLog);

        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
        {
            onLog("URL Musicbed không hợp lệ.", "error");
            return false;
        }

        var parts = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        var songId = parts.LastOrDefault(p => p.All(char.IsDigit));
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

        var html = await pageRes.Content.ReadAsStringAsync(ct);
        var (title, artist) = ExtractMusicbedMetadata(html);
        var safeTitle = SanitizeFileName(title);
        var safeArtist = SanitizeFileName(artist);

        string? downloadUrl = null;
        if (hasCreds)
        {
            try
            {
                var previewApi = $"https://novus-api.musicbed.com/api/songs/downloads/{songId}/preview";
                using var apiReq = CreateMusicbedRequest(HttpMethod.Get, previewApi, authHeader, cookieHeader);
                using var apiRes = await SharedHttp.SendAsync(apiReq, ct);

                if (apiRes.StatusCode is HttpStatusCode.MovedPermanently or HttpStatusCode.Found && apiRes.Headers.Location is not null)
                {
                    downloadUrl = apiRes.Headers.Location.ToString();
                    onLog("Tìm thấy liên kết bản đầy đủ (Full Length) từ API.", "system");
                }
                else if (apiRes.IsSuccessStatusCode)
                {
                    var contentType = apiRes.Content.Headers.ContentType?.MediaType ?? string.Empty;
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

            var fullMatch = matches.FirstOrDefault(x => x.Contains("full", StringComparison.OrdinalIgnoreCase) || !x.Contains("30-", StringComparison.OrdinalIgnoreCase));
            downloadUrl = fullMatch ?? matches[0];
        }

        onLog($"Đang xử lý bài hát: {safeArtist} - {safeTitle}", "system");

        var is30s = downloadUrl.Contains("30-", StringComparison.OrdinalIgnoreCase)
                    || downloadUrl.Contains("_30s", StringComparison.OrdinalIgnoreCase)
                    || downloadUrl.Contains("preview_30", StringComparison.OrdinalIgnoreCase);

        if (is30s && !hasCreds)
        {
            onLog($"Chưa đăng nhập Musicbed: kích hoạt tìm bản Full qua YouTube cho \"{safeArtist} - {safeTitle}\"...", "system");
            var ytDlp = File.Exists(config.YtDlpPath) ? config.YtDlpPath : Path.Combine(configDir, "yt-dlp.exe");
            if (File.Exists(ytDlp))
            {
                var ytArgs = new List<string>
                {
                    "--ffmpeg-location", ResolveFfmpegDir(ytDlp, configDir),
                    "--paths", $"home:{saveDir}",
                    "--windows-filenames",
                    "-x", "--audio-format", "mp3", "--audio-quality", "0",
                    "-o", $"{safeArtist} - {safeTitle}.%(ext)s",
                    $"ytsearch1:{safeArtist} {safeTitle}"
                };

                var jsRt = FindJsRuntime(configDir);
                ytArgs.AddRange(!string.IsNullOrEmpty(jsRt)
                    ? ["--js-runtimes", jsRt]
                    : ["--extractor-args", "youtube:player_client=android"]);

                if (await RunStreamingProcessAsync(ytDlp, ytArgs, saveDir, configDir, onLog, ct))
                {
                    return true;
                }
            }
        }

        var fmt = string.IsNullOrWhiteSpace(config.Settings.Format) ? "mp3" : config.Settings.Format;
        var tempPath = Path.Combine(saveDir, $"{safeArtist} - {safeTitle}.mp3");
        var finalPath = Path.Combine(saveDir, $"{safeArtist} - {safeTitle}.{fmt}");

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
            var ffmpeg = ResolveFfmpeg(configDir, configDir);
            List<string> ffArgs = fmt == "m4a"
                ? ["-y", "-i", tempPath, "-acodec", "aac", "-ab", "256k", finalPath]
                : ["-y", "-i", tempPath, finalPath];

            var ok = await RunSimpleProcessAsync(ffmpeg, ffArgs, saveDir, ct);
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

    private static string BuildCookieHeader(AppConfig config)
    {
        if (config.MusicbedCookies is null || config.MusicbedCookies.Count == 0)
            return string.Empty;

        return string.Join("; ", config.MusicbedCookies.Select(kv => $"{kv.Key}={kv.Value}"));
    }

    private static string? BuildMusicbedAuthHeader(AppConfig config, string existingCookie, out bool hasCreds, Action<string, string> onLog)
    {
        hasCreds = !string.IsNullOrEmpty(existingCookie);
        var token = config.Settings.MusicbedToken.Trim();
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
            var clean = ogMatch.Groups[1].Value.Split('|')[0].Trim();
            var idx = clean.IndexOf(" by ", StringComparison.OrdinalIgnoreCase);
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

    private static string ResolveFfmpegDir(string exePath, string configDir)
    {
        var dir = Path.GetDirectoryName(exePath) ?? configDir;
        return File.Exists(Path.Combine(dir, "ffmpeg.exe")) ? dir : configDir;
    }

    private async Task<bool> RunYouTubeAsync(
        DownloadRequest request,
        AppConfig config,
        string saveDir,
        string configDir,
        Action<string, string> onLog,
        CancellationToken ct)
    {
        var exePath = File.Exists(config.YtDlpPath)
            ? config.YtDlpPath
            : Path.Combine(configDir, "yt-dlp.exe");

        if (!File.Exists(exePath))
        {
            onLog("Không tìm thấy file yt-dlp.exe. Hãy cấu hình đường dẫn trong Cài đặt.", "error");
            return false;
        }

        var ffmpegDir = ResolveFfmpegDir(exePath, configDir);
        var tempDir = Path.Combine(Path.GetTempPath(), "SpotifyDownloader_ytdlp");
        Directory.CreateDirectory(tempDir);

        var cleanUrl = CleanYouTubeUrl(request.Url);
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

        var jsRuntime = FindJsRuntime(configDir);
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
            var formatFilter = request.YouTubeQuality switch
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
        return await RunStreamingProcessAsync(exePath, args, saveDir, configDir, onLog, ct);
    }

    private async Task<bool> RunSpotifyAsync(
        DownloadRequest request,
        AppConfig config,
        string saveDir,
        string configDir,
        Action<string, string> onLog,
        CancellationToken ct)
    {
        var exePath = File.Exists(config.SpotdlPath)
            ? config.SpotdlPath
            : Path.Combine(configDir, "spotdl.exe");

        if (!File.Exists(exePath))
        {
            onLog("Không tìm thấy file spotdl.exe. Hãy cấu hình đường dẫn trong Cài đặt.", "error");
            return false;
        }

        var args = new List<string> { request.Url.Trim() };
        var jsRuntime = FindJsRuntime(configDir);
        args.AddRange(!string.IsNullOrEmpty(jsRuntime)
            ? ["--yt-dlp-args", $"--js-runtimes {jsRuntime}"]
            : ["--yt-dlp-args", "--extractor-args youtube:player_client=android"]);

        var exeDir = Path.GetDirectoryName(exePath) ?? configDir;
        var ffmpegPath = Path.Combine(exeDir, "ffmpeg.exe");
        if (!File.Exists(ffmpegPath)) ffmpegPath = Path.Combine(configDir, "ffmpeg.exe");
        if (File.Exists(ffmpegPath)) args.AddRange(["--ffmpeg", ffmpegPath]);

        if (!string.IsNullOrWhiteSpace(config.Settings.Format)) args.AddRange(["--format", config.Settings.Format]);
        if (!string.IsNullOrWhiteSpace(config.Settings.Bitrate) && config.Settings.Bitrate != "disable") args.AddRange(["--bitrate", config.Settings.Bitrate]);
        if (!string.IsNullOrWhiteSpace(config.Settings.Overwrite)) args.AddRange(["--overwrite", config.Settings.Overwrite]);
        if (config.Settings.Lyrics) args.Add("--generate-lrc");
        if (config.Settings.Restrict) args.AddRange(["--restrict", "ascii"]);
        if (config.Settings.Explicit) args.Add("--skip-explicit");

        return await RunStreamingProcessAsync(exePath, args, saveDir, configDir, onLog, ct);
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
        foreach (var a in args) psi.ArgumentList.Add(a);

        using var p = Process.Start(psi);
        if (p is null) return false;
        await p.WaitForExitAsync(ct);
        return p.ExitCode == 0;
    }

    private async Task<bool> RunStreamingProcessAsync(
        string exePath,
        IEnumerable<string> args,
        string workingDir,
        string configDir,
        Action<string, string> onLog,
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

        foreach (var arg in args) psi.ArgumentList.Add(arg);

        var currentPath = psi.EnvironmentVariables["PATH"] ?? string.Empty;
        if (!currentPath.Contains(configDir, StringComparison.OrdinalIgnoreCase))
        {
            psi.EnvironmentVariables["PATH"] = $"{configDir}{Path.PathSeparator}{currentPath}";
        }

        onLog($"Đang khởi chạy: {Path.GetFileName(exePath)}", "system");

        using var process = new Process { StartInfo = psi, EnableRaisingEvents = true };
        _activeProcess = process;

        process.OutputDataReceived += (_, e) =>
        {
            if (!string.IsNullOrWhiteSpace(e.Data))
            {
                var level = e.Data.Contains("error", StringComparison.OrdinalIgnoreCase) ? "error" : "info";
                onLog(e.Data, level);
            }
        };

        process.ErrorDataReceived += (_, e) =>
        {
            if (!string.IsNullOrWhiteSpace(e.Data)) onLog(e.Data, "error");
        };

        process.Start();
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();

        await process.WaitForExitAsync(ct);
        var exitCode = process.ExitCode;
        _activeProcess = null;

        if (exitCode == 0)
        {
            onLog("Hoàn tất tải xuống!", "success");
            return true;
        }

        onLog($"Tiến trình kết thúc với mã lỗi {exitCode}.", "error");
        return false;
    }

    [GeneratedRegex(@"[\\/*?:""<>|]")]
    private static partial Regex InvalidFileCharsRegex();

    [GeneratedRegex(@"/(song|track|album|pack)/.*?/(\d+)", RegexOptions.IgnoreCase)]
    private static partial Regex ArtlistPathRegex();

    [GeneratedRegex(@"/(\d+)(?:\?|$)")]
    private static partial Regex TrailingIdRegex();

    [GeneratedRegex(@"<meta property=""og:title"" content=""(.*?)""", RegexOptions.IgnoreCase)]
    private static partial Regex OgTitleRegex();

    [GeneratedRegex(@"<title>(.*?)</title>", RegexOptions.IgnoreCase)]
    private static partial Regex HtmlTitleRegex();
}
