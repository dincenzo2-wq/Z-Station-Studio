using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Microsoft.Windows.AppNotifications;
using Microsoft.Windows.AppNotifications.Builder;

namespace SpotifyDownloader.WinUI.Services;

public sealed class LocalApiServer : IDisposable
{
    private readonly ConfigService _configService;
    private readonly DownloadService _downloadService;
    private readonly ConcurrentDictionary<string, DownloadJobState> _jobs = new();
    private HttpListener? _listener;
    private CancellationTokenSource? _cts;

    public int Port { get; private set; }
    public event Action? ShowWindowRequested;
    public event Action<string, string>? ExternalLogReceived;

    private sealed class DownloadJobState
    {
        public ConcurrentQueue<string> PendingLogs { get; } = new();
        public bool IsCompleted { get; set; }
        public int ExitCode { get; set; }
    }

    public LocalApiServer(ConfigService configService, DownloadService downloadService)
    {
        _configService = configService;
        _downloadService = downloadService;
    }

    public static bool TryFocusExistingInstance(string configDir)
    {
        var portFile = Path.Combine(configDir, "app.port");
        if (!File.Exists(portFile)) return false;

        try
        {
            var text = File.ReadAllText(portFile).Trim();
            if (!int.TryParse(text, out var existingPort)) return false;

            using var client = new HttpClient { Timeout = TimeSpan.FromMilliseconds(800) };
            var ping = client.GetAsync($"http://127.0.0.1:{existingPort}/api/ping").GetAwaiter().GetResult();
            if (!ping.IsSuccessStatusCode) return false;

            client.PostAsync($"http://127.0.0.1:{existingPort}/api/show", null).GetAwaiter().GetResult();
            return true;
        }
        catch
        {
            return false;
        }
    }

    public void Start()
    {
        try
        {
            AppNotificationManager.Default.Register();
        }
        catch
        {
            // Safe fallback if notification registration fails in unpackaged mode
        }

        Port = FindFreePort(5500, 55);
        _cts = new CancellationTokenSource();
        _listener = new HttpListener();
        _listener.Prefixes.Add($"http://127.0.0.1:{Port}/");
        _listener.Start();

        try
        {
            File.WriteAllText(Path.Combine(_configService.ConfigDirectory, "app.port"), Port.ToString());
        }
        catch
        {
            // Ignore write errors
        }

        _ = Task.Run(() => ListenLoopAsync(_cts.Token));
    }

    private static int FindFreePort(int startPort, int maxAttempts)
    {
        for (int p = startPort; p < startPort + maxAttempts; p++)
        {
            try
            {
                using var listener = new TcpListener(IPAddress.Loopback, p);
                listener.Start();
                listener.Stop();
                return p;
            }
            catch
            {
                // Port in use
            }
        }
        return startPort;
    }

    private async Task ListenLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested && _listener is { IsListening: true })
        {
            try
            {
                var ctx = await _listener.GetContextAsync();
                _ = Task.Run(() => HandleRequestAsync(ctx), ct);
            }
            catch when (ct.IsCancellationRequested)
            {
                break;
            }
            catch
            {
                // Keep listener alive
            }
        }
    }

    private async Task HandleRequestAsync(HttpListenerContext ctx)
    {
        var req = ctx.Request;
        var res = ctx.Response;

        res.Headers.Add("Access-Control-Allow-Origin", "*");
        res.Headers.Add("Access-Control-Allow-Headers", "Content-Type, X-API-Token");
        res.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS");

        if (req.HttpMethod == "OPTIONS")
        {
            res.StatusCode = 204;
            res.Close();
            return;
        }

        var path = req.Url?.AbsolutePath ?? "/";

        if (path == "/api/ping")
        {
            await WriteJsonAsync(res, 200, new { status = "ok" });
            return;
        }

        if (path == "/api/show")
        {
            ShowWindowRequested?.Invoke();
            await WriteJsonAsync(res, 200, new { status = "shown" });
            return;
        }

        // Token check for protected endpoints
        var expectedToken = _configService.Current.ApiToken;
        var headerToken = req.Headers["X-API-Token"];
        var queryToken = req.QueryString["token"];
        if (!string.IsNullOrEmpty(expectedToken) &&
            headerToken != expectedToken &&
            queryToken != expectedToken)
        {
            await WriteJsonAsync(res, 401, new { error = "Unauthorized: Invalid API Token" });
            return;
        }

        if (path == "/api/config" && req.HttpMethod == "GET")
        {
            await WriteJsonAsync(res, 200, _configService.Current);
            return;
        }

        if (path == "/api/download/status" && req.HttpMethod == "GET")
        {
            var jobId = req.QueryString["id"] ?? string.Empty;
            if (!_jobs.TryGetValue(jobId, out var job))
            {
                await WriteJsonAsync(res, 404, new { error = "Job not found" });
                return;
            }

            var logs = new List<string>();
            while (job.PendingLogs.TryDequeue(out var line))
            {
                logs.Add(line);
            }

            await WriteJsonAsync(res, 200, new
            {
                logs,
                is_completed = job.IsCompleted,
                exit_code = job.ExitCode
            });
            return;
        }

        if (path == "/api/download" && req.HttpMethod == "POST")
        {
            using var reader = new StreamReader(req.InputStream, Encoding.UTF8);
            var body = await reader.ReadToEndAsync();
            using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
            var root = doc.RootElement;

            var url = root.TryGetProperty("url", out var urlEl) ? urlEl.GetString() : null;
            if (string.IsNullOrWhiteSpace(url))
            {
                await WriteJsonAsync(res, 400, new { error = "Missing URL link" });
                return;
            }

            var sourceStr = root.TryGetProperty("source", out var srcEl) ? srcEl.GetString()?.ToLowerInvariant() : "spotify";
            var lowerUrl = url.ToLowerInvariant();
            if (lowerUrl.Contains("youtube.com") || lowerUrl.Contains("youtu.be")) sourceStr = "youtube";
            else if (lowerUrl.Contains("spotify.com")) sourceStr = "spotify";
            else if (lowerUrl.Contains("artlist.io")) sourceStr = "artlist";
            else if (lowerUrl.Contains("musicbed.com")) sourceStr = "musicbed";

            var source = sourceStr switch
            {
                "youtube" => MediaSource.YouTube,
                "artlist" => MediaSource.Artlist,
                "musicbed" => MediaSource.Musicbed,
                _ => MediaSource.Spotify
            };

            var ytMode = root.TryGetProperty("yt_mode", out var ym) ? ym.GetString() ?? "mp3" : "mp3";
            var ytQuality = root.TryGetProperty("yt_quality", out var yq) ? yq.GetString() ?? "best" : "best";

            var jobId = Guid.NewGuid().ToString("D");
            var job = new DownloadJobState();
            _jobs[jobId] = job;

            _ = Task.Run(async () =>
            {
                var downloadReq = new DownloadRequest
                {
                    Source = source,
                    Url = url,
                    YouTubeMode = ytMode,
                    YouTubeQuality = ytQuality,
                    ArtlistFormat = _configService.Current.Settings.ArtlistFormat,
                    ArtlistOverwrite = _configService.Current.Settings.ArtlistOverwrite
                };

                ExternalLogReceived?.Invoke($"[Extension] Nhận yêu cầu tải ({source}): {url}", "system");

                var ok = await _downloadService.RunDownloadAsync(
                    downloadReq,
                    _configService.Current,
                    _configService.ConfigDirectory,
                    (msg, level) =>
                    {
                        job.PendingLogs.Enqueue(msg);
                        ExternalLogReceived?.Invoke(msg, level);
                    });

                job.ExitCode = ok ? 0 : 1;
                job.IsCompleted = true;

                ShowToastNotification(
                    ok ? "Tải nhạc hoàn tất" : "Tải nhạc thất bại",
                    ok ? $"Đã lưu từ {source} vào {_configService.Current.SaveDirectory}" : $"Không thể tải liên kết {source}. Kiểm tra Studio Console.");
            });

            await WriteJsonAsync(res, 200, new { job_id = jobId });
            return;
        }

        await WriteJsonAsync(res, 404, new { error = "Not Found" });
    }

    private static void ShowToastNotification(string title, string message)
    {
        try
        {
            var toast = new AppNotificationBuilder()
                .AddText(title)
                .AddText(message)
                .BuildNotification();
            AppNotificationManager.Default.Show(toast);
        }
        catch
        {
            // Ignore toast errors when notification service is unavailable
        }
    }

    private static async Task WriteJsonAsync(HttpListenerResponse res, int statusCode, object data)
    {
        var json = JsonSerializer.Serialize(data);
        var bytes = Encoding.UTF8.GetBytes(json);
        res.StatusCode = statusCode;
        res.ContentType = "application/json; charset=utf-8";
        res.ContentLength64 = bytes.Length;
        await res.OutputStream.WriteAsync(bytes);
        res.Close();
    }

    public void Dispose()
    {
        _cts?.Cancel();
        _listener?.Stop();
        _listener?.Close();
        try
        {
            AppNotificationManager.Default.Unregister();
        }
        catch
        {
            // Ignore
        }
    }
}
