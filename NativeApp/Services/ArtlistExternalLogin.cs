using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace ZStationStudio.Services
{
    /// <summary>
    /// Opens a real Chrome/Edge window with a dedicated profile for signing into Artlist,
    /// then listens to the Chrome DevTools Protocol network events to capture the
    /// Authorization: Bearer &lt;JWT&gt; header automatically.
    /// </summary>
    internal sealed class ArtlistExternalLogin : IAsyncDisposable
    {
        private const string DefaultStartUrl = "https://artlist.io/royalty-free-music";
        private const string ProfileFolderName = "ArtlistBrowserProfile";

        private readonly HttpClient _http;
        private readonly CancellationTokenSource _cts = new();
        private readonly TaskCompletionSource<string?> _tcs = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly ConcurrentDictionary<string, byte> _activeTargets = new();
        private int _port;
        private string _browserWsUrl = string.Empty;
        private bool _disposed;

        public event Action<string>? StatusChanged;

        public Task<string?> TokenTask => _tcs.Task;

        public ArtlistExternalLogin()
        {
            _http = new HttpClient(new HttpClientHandler
            {
                UseProxy = false,
                AllowAutoRedirect = false
            })
            {
                Timeout = TimeSpan.FromSeconds(3)
            };
        }

        public async Task<bool> StartAsync(string? startUrl = null)
        {
            if (_disposed) return false;
            string url = string.IsNullOrWhiteSpace(startUrl) ? DefaultStartUrl : startUrl!;

            try
            {
                string? browserPath = FindBrowserExecutable();
                if (string.IsNullOrEmpty(browserPath))
                {
                    RaiseStatus("Không tìm thấy Google Chrome hoặc Microsoft Edge trên máy.");
                    return false;
                }

                string profileDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Z-Station_Studio",
                    ProfileFolderName);
                Directory.CreateDirectory(profileDir);
                string activePortFile = Path.Combine(profileDir, "DevToolsActivePort");

                bool alreadyRunning = await TryUseExistingBrowserAsync(activePortFile).ConfigureAwait(false);
                if (!alreadyRunning)
                {
                    try
                    {
                        if (File.Exists(activePortFile)) File.Delete(activePortFile);
                    }
                    catch { }
                }

                RaiseStatus("Đang mở trình duyệt...");

                var args = new StringBuilder();
                args.Append("--remote-debugging-port=0 ");
                args.Append("--remote-allow-origins=* ");
                args.Append($"--user-data-dir=\"{profileDir}\" ");
                args.Append("--no-first-run --no-default-browser-check ");
                args.Append("--disable-features=msEdgeFirstRunExperience ");
                args.Append("--window-size=1200,860 ");
                // Open a blank tab first. The CDP monitor attaches and enables Network
                // before navigating to Artlist, so the first authenticated requests
                // (including a restored session) are never missed.
                args.Append("about:blank");

                var psi = new ProcessStartInfo
                {
                    FileName = browserPath,
                    Arguments = args.ToString(),
                    UseShellExecute = false
                };

                try
                {
                    Process.Start(psi);
                }
                catch (Exception ex)
                {
                    RaiseStatus($"Không thể mở trình duyệt: {ex.Message}");
                    return false;
                }

                if (!alreadyRunning)
                {
                    if (!await WaitForActivePortAsync(activePortFile).ConfigureAwait(false))
                    {
                        RaiseStatus("Trình duyệt đã mở nhưng chưa sẵn sàng để nhận token. Hãy thử lại hoặc dùng cửa sổ nhúng.");
                        return false;
                    }
                }

                _ = Task.Run(() => MonitorTargetsAsync(url, _cts.Token));
                RaiseStatus("Đã mở trình duyệt. Hãy đăng nhập Artlist trong cửa sổ Chrome/Edge vừa hiện ra — token sẽ tự động được lấy.");
                return true;
            }
            catch (Exception ex)
            {
                RaiseStatus($"Lỗi mở trình duyệt: {ex.Message}");
                return false;
            }
        }

        private async Task<bool> TryUseExistingBrowserAsync(string activePortFile)
        {
            try
            {
                if (!File.Exists(activePortFile)) return false;
                string[] lines = await File.ReadAllLinesAsync(activePortFile).ConfigureAwait(false);
                if (lines.Length < 2) return false;
                if (!int.TryParse(lines[0].Trim(), out int port) || port <= 0) return false;
                string wsPath = lines[1].Trim();
                if (string.IsNullOrEmpty(wsPath)) return false;
                if (!await IsDevToolsAliveAsync(port).ConfigureAwait(false)) return false;

                _port = port;
                _browserWsUrl = $"ws://127.0.0.1:{port}{wsPath}";
                return true;
            }
            catch
            {
                return false;
            }
        }

        private async Task<bool> IsDevToolsAliveAsync(int port)
        {
            try
            {
                using var res = await _http.GetAsync($"http://127.0.0.1:{port}/json/version").ConfigureAwait(false);
                return res.IsSuccessStatusCode;
            }
            catch
            {
                return false;
            }
        }

        private async Task<bool> WaitForActivePortAsync(string activePortFile)
        {
            DateTime deadline = DateTime.UtcNow.AddSeconds(20);
            while (DateTime.UtcNow < deadline && !_cts.IsCancellationRequested)
            {
                if (await TryUseExistingBrowserAsync(activePortFile).ConfigureAwait(false))
                {
                    return true;
                }

                try
                {
                    await Task.Delay(200, _cts.Token).ConfigureAwait(false);
                }
                catch (OperationCanceledException)
                {
                    return false;
                }
            }

            return false;
        }

        private async Task MonitorTargetsAsync(string startUrl, CancellationToken ct)
        {
            bool everConnected = false;
            int failures = 0;

            while (!ct.IsCancellationRequested && !_tcs.Task.IsCompleted)
            {
                try
                {
                    using var res = await _http.GetAsync($"http://127.0.0.1:{_port}/json/list", ct).ConfigureAwait(false);
                    if (!res.IsSuccessStatusCode) throw new InvalidOperationException("DevTools list request failed.");

                    string json = await res.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
                    using var doc = JsonDocument.Parse(json);
                    if (doc.RootElement.ValueKind == JsonValueKind.Array)
                    {
                        foreach (JsonElement target in doc.RootElement.EnumerateArray())
                        {
                            string? type = target.TryGetProperty("type", out JsonElement typeEl) ? typeEl.GetString() : null;
                            if (string.IsNullOrEmpty(type) || type == "browser") continue;
                            if (!target.TryGetProperty("webSocketDebuggerUrl", out JsonElement wsEl)) continue;

                            string? wsUrl = wsEl.GetString();
                            string? id = target.TryGetProperty("id", out JsonElement idEl) ? idEl.GetString() : null;
                            string targetUrl = target.TryGetProperty("url", out JsonElement urlEl)
                                ? (urlEl.GetString() ?? string.Empty)
                                : string.Empty;
                            if (string.IsNullOrEmpty(wsUrl) || string.IsNullOrEmpty(id)) continue;

                            if (_activeTargets.TryAdd(id, 0))
                            {
                                string targetId = id;
                                string targetWs = wsUrl;
                                _ = Task.Run(() => MonitorTargetAsync(targetId, targetWs, targetUrl, startUrl, ct), CancellationToken.None);
                            }
                        }
                    }

                    everConnected = true;
                    failures = 0;
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                catch
                {
                    failures++;
                    if (everConnected && failures >= 15)
                    {
                        RaiseStatus("Trình duyệt đã đóng trước khi lấy được token. Bấm 'Mở lại trình duyệt' để thử lại.");
                        break;
                    }
                }

                try
                {
                    await Task.Delay(250, ct).ConfigureAwait(false);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
            }
        }

        private async Task MonitorTargetAsync(string targetId, string wsUrl, string targetUrl, string startUrl, CancellationToken ct)
        {
            ClientWebSocket? ws = null;
            try
            {
                ws = new ClientWebSocket();
                ws.Options.KeepAliveInterval = TimeSpan.FromSeconds(15);

                using (var connectCts = CancellationTokenSource.CreateLinkedTokenSource(ct))
                {
                    connectCts.CancelAfter(TimeSpan.FromSeconds(5));
                    await ws.ConnectAsync(new Uri(wsUrl), connectCts.Token).ConfigureAwait(false);
                }

                await SendTextAsync(ws, "{\"id\":1,\"method\":\"Network.enable\"}", ct).ConfigureAwait(false);

                if (!string.IsNullOrWhiteSpace(startUrl) && IsBlankPage(targetUrl))
                {
                    await SendTextAsync(ws, "{\"id\":2,\"method\":\"Page.enable\"}", ct).ConfigureAwait(false);
                    string navMessage = JsonSerializer.Serialize(new
                    {
                        id = 3,
                        method = "Page.navigate",
                        @params = new { url = startUrl }
                    });
                    await SendTextAsync(ws, navMessage, ct).ConfigureAwait(false);
                }

                var buffer = new byte[64 * 1024];
                using var ms = new MemoryStream();

                while (!ct.IsCancellationRequested && !_tcs.Task.IsCompleted && ws.State == WebSocketState.Open)
                {
                    ms.SetLength(0);
                    WebSocketReceiveResult result;
                    do
                    {
                        result = await ws.ReceiveAsync(new ArraySegment<byte>(buffer), ct).ConfigureAwait(false);
                        if (result.MessageType == WebSocketMessageType.Close) return;
                        ms.Write(buffer, 0, result.Count);
                    }
                    while (!result.EndOfMessage);

                    if (ms.Length == 0) continue;
                    string message = Encoding.UTF8.GetString(ms.GetBuffer(), 0, (int)ms.Length);

                    if (!message.Contains("requestWillBeSent", StringComparison.Ordinal)) continue;
                    if (!message.Contains("Authorization", StringComparison.OrdinalIgnoreCase)) continue;
                    if (!TryExtractToken(message, out string? token) || string.IsNullOrEmpty(token)) continue;

                    if (_tcs.TrySetResult(token))
                    {
                        RaiseStatus("Đã lấy Artlist Token thành công! Đang đóng cửa sổ...");
                    }
                    return;
                }
            }
            catch (OperationCanceledException)
            {
            }
            catch
            {
            }
            finally
            {
                try { ws?.Dispose(); } catch { }
                _activeTargets.TryRemove(targetId, out _);
            }
        }

        private static bool IsBlankPage(string? url)
        {
            if (string.IsNullOrWhiteSpace(url)) return true;
            return url.Equals("about:blank", StringComparison.OrdinalIgnoreCase)
                || url.StartsWith("chrome://newtab", StringComparison.OrdinalIgnoreCase)
                || url.StartsWith("edge://newtab", StringComparison.OrdinalIgnoreCase)
                || url.StartsWith("chrome-search://", StringComparison.OrdinalIgnoreCase);
        }

        private static Task SendTextAsync(ClientWebSocket ws, string text, CancellationToken ct)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(text);
            return ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, ct);
        }

        private static bool TryExtractToken(string message, out string? token)
        {
            token = null;
            try
            {
                using var doc = JsonDocument.Parse(message);
                JsonElement root = doc.RootElement;
                if (!root.TryGetProperty("method", out JsonElement methodEl)) return false;
                if (!root.TryGetProperty("params", out JsonElement p)) return false;

                string? method = methodEl.GetString();
                JsonElement headers;
                if (method == "Network.requestWillBeSent")
                {
                    if (!p.TryGetProperty("request", out JsonElement request) ||
                        !request.TryGetProperty("headers", out headers))
                    {
                        return false;
                    }
                }
                else if (method == "Network.requestWillBeSentExtraInfo")
                {
                    if (!p.TryGetProperty("headers", out headers)) return false;
                }
                else
                {
                    return false;
                }

                if (headers.ValueKind != JsonValueKind.Object) return false;
                foreach (JsonProperty prop in headers.EnumerateObject())
                {
                    if (!prop.Name.Equals("Authorization", StringComparison.OrdinalIgnoreCase)) continue;

                    string? raw = prop.Value.ValueKind switch
                    {
                        JsonValueKind.String => prop.Value.GetString(),
                        JsonValueKind.Array => prop.Value.EnumerateArray()
                            .Select(v => v.GetString())
                            .FirstOrDefault(v => !string.IsNullOrWhiteSpace(v)),
                        _ => null
                    };
                    if (string.IsNullOrWhiteSpace(raw)) continue;

                    string value = raw.Trim();
                    if (value.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                    {
                        value = value[7..].Trim();
                    }

                    if (value.StartsWith("eyJ", StringComparison.Ordinal) &&
                        value.Length > 40 &&
                        value.Count(c => c == '.') >= 2)
                    {
                        token = value;
                        return true;
                    }
                }
            }
            catch
            {
            }

            return false;
        }

        private static string? FindBrowserExecutable()
        {
            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates =
            {
                Path.Combine(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(localAppData, "Microsoft", "Edge", "Application", "msedge.exe")
            };

            foreach (string candidate in candidates)
            {
                if (File.Exists(candidate)) return candidate;
            }

            foreach (string exeName in new[] { "chrome.exe", "msedge.exe" })
            {
                try
                {
                    using RegistryKey? key =
                        Registry.LocalMachine.OpenSubKey($@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{exeName}") ??
                        Registry.CurrentUser.OpenSubKey($@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{exeName}");
                    string? path = key?.GetValue(null) as string;
                    if (!string.IsNullOrWhiteSpace(path))
                    {
                        path = path.Trim().Trim('"');
                        if (File.Exists(path)) return path;
                    }
                }
                catch { }
            }

            return null;
        }

        private void RaiseStatus(string message)
        {
            try { StatusChanged?.Invoke(message); } catch { }
        }

        public async ValueTask DisposeAsync()
        {
            if (_disposed) return;
            _disposed = true;

            try { _cts.Cancel(); } catch { }

            string wsUrl = _browserWsUrl;
            if (!string.IsNullOrEmpty(wsUrl))
            {
                try
                {
                    using var ws = new ClientWebSocket();
                    using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                    await ws.ConnectAsync(new Uri(wsUrl), cts.Token).ConfigureAwait(false);
                    await SendTextAsync(ws, "{\"id\":9999,\"method\":\"Browser.close\"}", cts.Token).ConfigureAwait(false);
                    try
                    {
                        var buf = new byte[1024];
                        await ws.ReceiveAsync(new ArraySegment<byte>(buf), cts.Token).ConfigureAwait(false);
                    }
                    catch { }
                }
                catch { }
            }

            _tcs.TrySetResult(null);
            try { _http.Dispose(); } catch { }
            try { _cts.Dispose(); } catch { }
        }
    }
}
