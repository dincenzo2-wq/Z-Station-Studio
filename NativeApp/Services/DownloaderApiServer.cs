using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using ZStationStudio.Models;

namespace ZStationStudio.Services
{
    public sealed class DownloaderApiServer : IDisposable
    {
        private readonly DownloaderConfigService _configService;
        private readonly DownloadService _downloadService;
        private readonly ConcurrentDictionary<string, DownloadJobState> _jobs = new();
        private HttpListener? _listener;
        private CancellationTokenSource? _cts;

        public int Port { get; private set; }
        public event Action? ShowWindowRequested;
        public event Action<string, string>? ExternalLogReceived;
        public event Func<DateTime, Task>? DownloadCompletedAsync;

        private sealed class DownloadJobState
        {
            public ConcurrentQueue<string> PendingLogs { get; } = new();
            public bool IsCompleted { get; set; }
            public int ExitCode { get; set; }
        }

        public DownloaderApiServer(DownloaderConfigService configService, DownloadService downloadService)
        {
            _configService = configService;
            _downloadService = downloadService;
        }

        public void Start()
        {
            try
            {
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
                }

                _ = Task.Run(() => ListenLoopAsync(_cts.Token));
            }
            catch
            {
            }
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
                    var ctx = await _listener.GetContextAsync().ConfigureAwait(false);
                    _ = Task.Run(() => HandleRequestAsync(ctx), ct);
                }
                catch when (ct.IsCancellationRequested)
                {
                    break;
                }
                catch
                {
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

            string path = req.Url?.AbsolutePath ?? "/";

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

            string expectedToken = _configService.Current.ApiToken;
            string? headerToken = req.Headers["X-API-Token"];
            string? queryToken = req.QueryString["token"];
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
                string jobId = req.QueryString["id"] ?? string.Empty;
                if (!_jobs.TryGetValue(jobId, out var job))
                {
                    await WriteJsonAsync(res, 404, new { error = "Job not found" });
                    return;
                }

                var logs = new List<string>();
                while (job.PendingLogs.TryDequeue(out string? line))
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
                string body = await reader.ReadToEndAsync();
                using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
                var root = doc.RootElement;

                string? url = root.TryGetProperty("url", out var urlEl) ? urlEl.GetString() : null;
                if (string.IsNullOrWhiteSpace(url))
                {
                    await WriteJsonAsync(res, 400, new { error = "Missing URL link" });
                    return;
                }

                string sourceStr = root.TryGetProperty("source", out var srcEl)
                    ? srcEl.GetString()?.ToLowerInvariant() ?? "spotify"
                    : "spotify";
                string lowerUrl = url.ToLowerInvariant();
                if (lowerUrl.Contains("youtube.com") || lowerUrl.Contains("youtu.be")) sourceStr = "youtube";
                else if (lowerUrl.Contains("spotify.com")) sourceStr = "spotify";
                else if (lowerUrl.Contains("artlist.io")) sourceStr = "artlist";
                else if (lowerUrl.Contains("musicbed.com")) sourceStr = "musicbed";

                MediaSource source = sourceStr switch
                {
                    "youtube" => MediaSource.YouTube,
                    "artlist" => MediaSource.Artlist,
                    "musicbed" => MediaSource.Musicbed,
                    _ => MediaSource.Spotify
                };

                string ytMode = root.TryGetProperty("yt_mode", out var ym) ? ym.GetString() ?? "mp3" : "mp3";
                string ytQuality = root.TryGetProperty("yt_quality", out var yq) ? yq.GetString() ?? "best" : "best";

                string jobId = Guid.NewGuid().ToString("D");
                var job = new DownloadJobState();
                _jobs[jobId] = job;

                _ = Task.Run(async () =>
                {
                    var startedUtc = DateTime.UtcNow.AddSeconds(-2);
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

                    bool ok = await _downloadService.RunDownloadAsync(
                        downloadReq,
                        _configService.Current,
                        _configService.ToolsDirectory,
                        (msg, level) =>
                        {
                            job.PendingLogs.Enqueue(msg);
                            ExternalLogReceived?.Invoke(msg, level);
                        });

                    job.ExitCode = ok ? 0 : 1;
                    job.IsCompleted = true;

                    if (ok && DownloadCompletedAsync != null)
                    {
                        await DownloadCompletedAsync.Invoke(startedUtc);
                    }
                });

                await WriteJsonAsync(res, 200, new { job_id = jobId });
                return;
            }

            await WriteJsonAsync(res, 404, new { error = "Not Found" });
        }

        private static async Task WriteJsonAsync(HttpListenerResponse res, int statusCode, object data)
        {
            string json = JsonSerializer.Serialize(data);
            byte[] bytes = Encoding.UTF8.GetBytes(json);
            res.StatusCode = statusCode;
            res.ContentType = "application/json; charset=utf-8";
            res.ContentLength64 = bytes.Length;
            await res.OutputStream.WriteAsync(bytes);
            res.Close();
        }

        public void Dispose()
        {
            _cts?.Cancel();
            try { _listener?.Stop(); } catch { }
            try { _listener?.Close(); } catch { }
            _cts?.Dispose();
        }
    }
}
