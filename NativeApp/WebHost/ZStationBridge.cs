using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using ZStationStudio.Models;
using ZStationStudio.Services;

namespace ZStationStudio.WebHost
{
    public sealed class ZStationBridge : IDisposable
    {
        private const string MediaHostPrefix = "https://media.zstation.local/";
        private const string AppOrigin = "https://app.zstation.local";

        private static readonly HashSet<string> WebImageExtensions = new(StringComparer.OrdinalIgnoreCase)
        {
            ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg"
        };

        private static readonly HashSet<string> WebVideoExtensions = new(StringComparer.OrdinalIgnoreCase)
        {
            ".mp4", ".mov", ".webm", ".m4v", ".mkv", ".avi"
        };

        private readonly Window _window;
        private readonly CoreWebView2 _webView;
        private readonly DataManager _dataManager = new();
        private readonly AudioPlayerService _audioPlayer = new();
        private readonly VideoPreviewService _videoPreview = new();
        private readonly UpdateService _updateService = new();
        private readonly DownloaderConfigService _downloaderConfig = new();
        private readonly DownloadService _downloadService = new();
        private readonly MusicalKeyService _keyService;
        private DownloaderApiServer? _downloaderApiServer;
        private CancellationTokenSource? _downloadCts;
        private CancellationTokenSource? _keyAnalyzeCts;

        private readonly object _indexLock = new();
        private readonly SemaphoreSlim _initGate = new(1, 1);
        private readonly List<FileSystemWatcher> _folderWatchers = new();

        private List<SfxItem> _allFiles = new();
        private Dictionary<string, SfxItem> _fileByNormPath = new(StringComparer.OrdinalIgnoreCase);
        private List<VirtualFolderNode> _rootFolders = new();

        private UpdateCheckResult? _lastUpdateCheck;
        private DispatcherTimer? _tagSyncDebounceTimer;
        private long _lastPositionPushTicks;
        private string? _lastWaveformPath;
        private float[]? _lastWaveformPeaks;
        private double _effectiveZoomFactor = 1.0;
        private string _displayLabel = string.Empty;
        private int _displayDpiPercent = 100;
        private bool _initialized;
        private bool _disposed;

        public ZStationBridge(Window window, CoreWebView2 webView)
        {
            _window = window;
            _webView = webView;
            _keyService = new MusicalKeyService(_dataManager.DataDir);

            _audioPlayer.PositionChanged += OnAudioPositionChanged;
            _audioPlayer.PlaybackStopped += OnAudioPlaybackStopped;
            _audioPlayer.WaveformReady += OnAudioWaveformReady;
        }

        public void Attach()
        {
            _webView.AddWebResourceRequestedFilter($"{MediaHostPrefix}*", CoreWebView2WebResourceContext.All);
            _webView.WebResourceRequested += OnWebResourceRequested;
            _webView.WebMessageReceived += OnWebMessageReceived;
        }

        public void OnMonitorMetricsChanged()
        {
            if (_disposed || !_initialized) return;
            if (_window is not MainWindow mw) return;

            string mode = string.IsNullOrWhiteSpace(_dataManager.Settings.UiScaleMode) ? "auto" : _dataManager.Settings.UiScaleMode;
            double manualZoom = _dataManager.Settings.UiZoomFactor;
            var metrics = mw.ApplyWebViewZoom(mode, manualZoom, out double effectiveZoom);
            _effectiveZoomFactor = effectiveZoom;
            _displayLabel = metrics.Label;
            _displayDpiPercent = metrics.DpiPercent;

            PushEvent("app:displayScaleChanged", new
            {
                uiScaleMode = mode,
                uiZoomFactor = manualZoom,
                effectiveZoomFactor = _effectiveZoomFactor,
                displayLabel = _displayLabel,
                displayDpiPercent = _displayDpiPercent
            });
        }

        private async Task EnsureInitializedAsync()
        {
            if (_initialized) return;

            await _initGate.WaitAsync().ConfigureAwait(false);
            try
            {
                if (_initialized) return;

                try
                {
                    DesktopShortcutHelper.EnsureDesktopShortcut();
                }
                catch
                {
                }

                await _dataManager.LoadSettingsAsync().ConfigureAwait(false);

                _dataManager.Settings.MusicalKeys ??= new Dictionary<string, string>();
                if (_keyService.SyncFromSettings(_dataManager.Settings.MusicalKeys))
                {
                    if (_keyService.ExportToSettings(_dataManager.Settings.MusicalKeys) > 0)
                    {
                        _dataManager.ScheduleSaveSettings();
                    }
                }

                _audioPlayer.SetWaveformCacheDirectory(_dataManager.GetWaveformCacheDir());
                _videoPreview.SetCacheDirectory(_dataManager.GetVideoCacheDir());

                await _window.Dispatcher.InvokeAsync(() =>
                {
                    _window.Topmost = _dataManager.Settings.AlwaysOnTop;
                    _audioPlayer.Volume = _dataManager.Settings.Volume;
                    _audioPlayer.IsMuted = _dataManager.Settings.IsMuted;
                    _audioPlayer.IsLooping = _dataManager.Settings.IsLooping;

                    if (_window is MainWindow mw)
                    {
                        string mode = string.IsNullOrWhiteSpace(_dataManager.Settings.UiScaleMode) ? "auto" : _dataManager.Settings.UiScaleMode;
                        var metrics = mw.ApplyWebViewZoom(mode, _dataManager.Settings.UiZoomFactor, out double effectiveZoom);
                        _effectiveZoomFactor = effectiveZoom;
                        _displayLabel = metrics.Label;
                        _displayDpiPercent = metrics.DpiPercent;
                    }
                });

                List<SfxItem> loaded = await _dataManager.LoadDataAsync().ConfigureAwait(false);
                lock (_indexLock)
                {
                    _allFiles = loaded;
                    RebuildIndexLocked();
                }

                await _window.Dispatcher.InvokeAsync(SetupDropboxWatcher);
                _ = CheckForUpdateSilentlyOnStartupAsync();

                _downloaderConfig.Load();
                _downloaderApiServer = new DownloaderApiServer(_downloaderConfig, _downloadService);
                _downloaderApiServer.ShowWindowRequested += () =>
                {
                    _ = _window.Dispatcher.BeginInvoke(() =>
                    {
                        if (_window.WindowState == WindowState.Minimized)
                            _window.WindowState = WindowState.Normal;
                        _window.Activate();
                    });
                };
                _downloaderApiServer.ExternalLogReceived += (msg, level) =>
                {
                    PushEvent("downloader:log", new { message = msg, level });
                };
                _downloaderApiServer.DownloadCompletedAsync += async (startedUtc) =>
                {
                    if (_downloaderConfig.Current.AutoImportToBin)
                    {
                        await AutoImportDownloadedFilesAsync(startedUtc, null).ConfigureAwait(false);
                    }
                    PushEvent("downloader:done", new { success = true });
                };
                _downloaderApiServer.Start();

                _initialized = true;
            }
            finally
            {
                _initGate.Release();
            }
        }

        private void RebuildIndexLocked()
        {
            var map = new Dictionary<string, SfxItem>(_allFiles.Count, StringComparer.OrdinalIgnoreCase);
            foreach (var item in _allFiles)
            {
                string norm = string.IsNullOrEmpty(item.FilePathNorm)
                    ? DataManager.NormalizePath(item.FilePath)
                    : item.FilePathNorm;
                item.FilePathNorm = norm;
                if (item.IsAudio && item.MusicalKeyRoot < 0 && _keyService.TryGetCached(item.FilePath, out var cachedKey))
                {
                    item.MusicalKeyRoot = cachedKey.Root;
                    item.MusicalKeyMode = cachedKey.Mode;
                }
                map[norm] = item;
            }
            _fileByNormPath = map;
            _rootFolders = _dataManager.BuildVirtualFolderHierarchy(includeSubfoldersInCount: false);
        }

        private SfxItem? FindKnownItem(string? filePath)
        {
            if (string.IsNullOrWhiteSpace(filePath)) return null;
            string norm = DataManager.NormalizePath(filePath);
            lock (_indexLock)
            {
                return _fileByNormPath.TryGetValue(norm, out var item) ? item : null;
            }
        }

        private void OnWebResourceRequested(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            if (_disposed) return;

            try
            {
                var uri = new Uri(e.Request.Uri);
                string route = uri.AbsolutePath.Trim('/').ToLowerInvariant();
                string? rawPath = ExtractQueryParam(uri.Query, "p");
                var knownItem = string.IsNullOrWhiteSpace(rawPath) ? null : FindKnownItem(rawPath);

                if (string.IsNullOrWhiteSpace(rawPath) || knownItem == null)
                {
                    e.Response = CreateNotFoundResponse();
                    return;
                }

                string? resolvedPath = null;
                string contentType = "image/jpeg";
                bool isVideoStream = false;
                bool allowHydrate = string.Equals(ExtractQueryParam(uri.Query, "hydrate"), "1", StringComparison.Ordinal);

                switch (route)
                {
                    case "thumb":
                        resolvedPath = _videoPreview.GetThumbnailFilePath(rawPath);
                        contentType = "image/jpeg";
                        break;
                    case "strip":
                        resolvedPath = _videoPreview.GetScrubStripFilePath(rawPath);
                        contentType = "image/jpeg";
                        break;
                    case "file":
                        // Defense-in-depth: never open/hydrate a cloud-only file unless explicitly requested
                        if (!allowHydrate && VideoPreviewService.IsCloudPlaceholder(rawPath))
                        {
                            e.Response = CreateNotFoundResponse();
                            return;
                        }
                        string ext = Path.GetExtension(rawPath);
                        if (WebImageExtensions.Contains(ext))
                        {
                            resolvedPath = rawPath;
                            contentType = GetMediaMimeType(ext);
                        }
                        else if (WebVideoExtensions.Contains(ext))
                        {
                            resolvedPath = rawPath;
                            contentType = GetMediaMimeType(ext);
                            isVideoStream = true;
                        }
                        break;
                }

                if (string.IsNullOrWhiteSpace(resolvedPath) || !File.Exists(resolvedPath))
                {
                    e.Response = CreateNotFoundResponse();
                    return;
                }

                if (isVideoStream)
                {
                    var fi = new FileInfo(resolvedPath);
                    long totalLength = fi.Length;
                    string? rangeHeader = null;
                    try { rangeHeader = e.Request.Headers.GetHeader("Range"); } catch { }

                    if (!string.IsNullOrEmpty(rangeHeader) && rangeHeader.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase))
                    {
                        string[] parts = rangeHeader[6..].Split('-');
                        long start = long.TryParse(parts[0], out long s) ? s : 0;
                        long end = parts.Length > 1 && long.TryParse(parts[1], out long en)
                            ? Math.Min(en, totalLength - 1)
                            : Math.Min(start + (2 * 1024 * 1024) - 1, totalLength - 1);

                        if (start >= totalLength || start < 0 || end < start)
                        {
                            e.Response = CreateNotFoundResponse();
                            return;
                        }

                        long chunkLen = end - start + 1;
                        byte[] buf = new byte[chunkLen];
                        using (var fs = new FileStream(resolvedPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                        {
                            fs.Seek(start, SeekOrigin.Begin);
                            int readTotal = 0;
                            while (readTotal < buf.Length)
                            {
                                int n = fs.Read(buf, readTotal, buf.Length - readTotal);
                                if (n <= 0) break;
                                readTotal += n;
                            }
                            chunkLen = readTotal;
                        }

                        if (allowHydrate)
                        {
                            VideoPreviewService.MarkCloudFileHydrated(knownItem.FilePath);
                        }
                        if (knownItem.IsCloudOnly && !VideoPreviewService.IsCloudPlaceholder(knownItem.FilePath))
                        {
                            knownItem.IsCloudOnly = false;
                            PushEvent("media:cloudStatus", new { filePath = knownItem.FilePath, isCloudOnly = false });
                        }

                        var msRange = new MemoryStream(buf, 0, (int)chunkLen, writable: false);
                        e.Response = _webView.Environment.CreateWebResourceResponse(
                            msRange,
                            206,
                            "Partial Content",
                            $"Content-Type: {contentType}\r\nAccept-Ranges: bytes\r\nContent-Range: bytes {start}-{start + chunkLen - 1}/{totalLength}\r\nContent-Length: {chunkLen}\r\nAccess-Control-Allow-Origin: {AppOrigin}");
                        return;
                    }

                    var fsFull = new FileStream(resolvedPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
                    if (allowHydrate)
                    {
                        VideoPreviewService.MarkCloudFileHydrated(knownItem.FilePath);
                    }
                    if (knownItem.IsCloudOnly && !VideoPreviewService.IsCloudPlaceholder(knownItem.FilePath))
                    {
                        knownItem.IsCloudOnly = false;
                        PushEvent("media:cloudStatus", new { filePath = knownItem.FilePath, isCloudOnly = false });
                    }
                    e.Response = _webView.Environment.CreateWebResourceResponse(
                        fsFull,
                        200,
                        "OK",
                        $"Content-Type: {contentType}\r\nAccept-Ranges: bytes\r\nContent-Length: {totalLength}\r\nAccess-Control-Allow-Origin: {AppOrigin}");
                    return;
                }

                byte[] bytes = File.ReadAllBytes(resolvedPath);
                if (route == "file")
                {
                    if (allowHydrate)
                    {
                        VideoPreviewService.MarkCloudFileHydrated(knownItem.FilePath);
                    }
                    if (knownItem.IsCloudOnly && !VideoPreviewService.IsCloudPlaceholder(knownItem.FilePath))
                    {
                        knownItem.IsCloudOnly = false;
                        PushEvent("media:cloudStatus", new { filePath = knownItem.FilePath, isCloudOnly = false });
                    }
                }
                var ms = new MemoryStream(bytes, writable: false);
                e.Response = _webView.Environment.CreateWebResourceResponse(
                    ms,
                    200,
                    "OK",
                    $"Content-Type: {contentType}\r\nCache-Control: public, max-age=3600\r\nAccess-Control-Allow-Origin: {AppOrigin}");
            }
            catch
            {
                e.Response = CreateNotFoundResponse();
            }
        }

        private CoreWebView2WebResourceResponse CreateNotFoundResponse()
        {
            return _webView.Environment.CreateWebResourceResponse(
                Stream.Null,
                404,
                "Not Found",
                $"Access-Control-Allow-Origin: {AppOrigin}");
        }

        private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (_disposed) return;

            string json;
            try
            {
                json = e.WebMessageAsJson;
            }
            catch
            {
                return;
            }

            if (string.IsNullOrWhiteSpace(json)) return;

            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("type", out var typeProp)
                    && string.Equals(typeProp.GetString(), "externalDrop", StringComparison.Ordinal))
                {
                    string? targetBinId = root.TryGetProperty("targetBinId", out var binProp)
                        && binProp.ValueKind == JsonValueKind.String
                        ? binProp.GetString()
                        : null;

                    var droppedPaths = new List<string>();
                    if (e.AdditionalObjects != null)
                    {
                        foreach (object obj in e.AdditionalObjects)
                        {
                            if (obj is CoreWebView2File fileObj && !string.IsNullOrWhiteSpace(fileObj.Path))
                            {
                                droppedPaths.Add(fileObj.Path);
                            }
                        }
                    }

                    if (droppedPaths.Count > 0)
                    {
                        await HandleExternalDropAsync(droppedPaths, targetBinId).ConfigureAwait(false);
                    }
                    return;
                }

                var request = JsonSerializer.Deserialize<BridgeRequest>(json, BridgeJson.Options);
                if (request == null || string.IsNullOrWhiteSpace(request.Id)) return;

                try
                {
                    object? data = await DispatchRpcAsync(request.Method, request.Params).ConfigureAwait(false);
                    SendResponse(new BridgeResponse
                    {
                        Id = request.Id,
                        Ok = true,
                        Data = data
                    });
                }
                catch (Exception ex)
                {
                    SendResponse(new BridgeResponse
                    {
                        Id = request.Id,
                        Ok = false,
                        Error = ex.Message
                    });
                }
            }
            catch (Exception ex)
            {
                Debug.WriteLine($"Bridge message parse error: {ex.Message}");
            }
        }

        private async Task HandleExternalDropAsync(List<string> droppedPaths, string? targetBinId)
        {
            await EnsureInitializedAsync().ConfigureAwait(false);

            var dirs = droppedPaths.Where(Directory.Exists).ToList();
            var files = droppedPaths.Where(File.Exists).ToList();

            foreach (string dir in dirs)
            {
                await _dataManager.ImportFolderAsBinHierarchyAsync(dir, _allFiles, targetBinId).ConfigureAwait(false);
            }

            if (files.Count > 0)
            {
                await _dataManager.ImportAudioFilesAsync(files, _allFiles, targetBinId).ConfigureAwait(false);
            }

            lock (_indexLock)
            {
                RebuildIndexLocked();
            }

            PushEvent("library:changed", BuildAppState());
        }

        private async Task<object?> DispatchRpcAsync(string method, JsonElement? paramsEl)
        {
            switch (method)
            {
                case "app:init":
                {
                    await EnsureInitializedAsync().ConfigureAwait(false);
                    var defaultQuery = new QueryParamsDto();
                    return new
                    {
                        appState = BuildAppState(),
                        queryResult = RunQuery(defaultQuery),
                        playerState = BuildPlayerStateDto(null)
                    };
                }

                case "app:setAlwaysOnTop":
                {
                    bool val = GetBoolParam(paramsEl, "value");
                    await _window.Dispatcher.InvokeAsync(() => _window.Topmost = val);
                    _dataManager.Settings.AlwaysOnTop = val;
                    _dataManager.ScheduleSaveSettings();
                    return new { alwaysOnTop = val };
                }

                case "app:setAutoPreview":
                {
                    bool val = GetBoolParam(paramsEl, "value");
                    _dataManager.Settings.AutoPreview = val;
                    _dataManager.ScheduleSaveSettings();
                    return new { autoPreview = val };
                }

                case "app:setSettingsSaveDelay":
                {
                    int current = _dataManager.GetSettingsSaveDelaySeconds();
                    int seconds = (int)Math.Round(GetDoubleParam(paramsEl, "seconds", current));
                    seconds = DataManager.ClampSettingsSaveDelaySeconds(seconds);
                    _dataManager.Settings.SettingsSaveDelaySeconds = seconds;
                    _dataManager.ScheduleSaveSettings();
                    return new { settingsSaveDelaySeconds = seconds };
                }

                case "app:setDisplayScale":
                {
                    string mode = (GetStringParam(paramsEl, "mode") ?? "auto").Trim().ToLowerInvariant();
                    if (mode != "manual") mode = "auto";
                    double manualZoom = Math.Clamp(GetDoubleParam(paramsEl, "zoomFactor", _effectiveZoomFactor), 0.85, 1.75);

                    _dataManager.Settings.UiScaleMode = mode;
                    if (mode == "manual")
                    {
                        _dataManager.Settings.UiZoomFactor = manualZoom;
                    }

                    if (_window is MainWindow mw)
                    {
                        await _window.Dispatcher.InvokeAsync(() =>
                        {
                            var metrics = mw.ApplyWebViewZoom(mode, _dataManager.Settings.UiZoomFactor, out double effectiveZoom);
                            _effectiveZoomFactor = effectiveZoom;
                            _displayLabel = metrics.Label;
                            _displayDpiPercent = metrics.DpiPercent;
                        });
                    }

                    _dataManager.ScheduleSaveSettings();
                    return new
                    {
                        uiScaleMode = mode,
                        uiZoomFactor = _dataManager.Settings.UiZoomFactor,
                        effectiveZoomFactor = _effectiveZoomFactor,
                        displayLabel = _displayLabel,
                        displayDpiPercent = _displayDpiPercent
                    };
                }

                case "app:rescan":
                case "app:refreshView":
                {
                    await EnsureInitializedAsync().ConfigureAwait(false);
                    var q = GetSubParam<QueryParamsDto>(paramsEl, "query") ?? new QueryParamsDto();
                    await RefreshLibraryFromDiskAsync().ConfigureAwait(false);
                    return new
                    {
                        appState = BuildAppState(),
                        queryResult = RunQuery(q)
                    };
                }

                case "library:query":
                {
                    await EnsureInitializedAsync().ConfigureAwait(false);
                    var q = paramsEl.HasValue
                        ? JsonSerializer.Deserialize<QueryParamsDto>(paramsEl.Value.GetRawText(), BridgeJson.Options) ?? new QueryParamsDto()
                        : new QueryParamsDto();
                    return RunQuery(q);
                }

                case "bin:create":
                {
                    string name = GetStringParam(paramsEl, "name") ?? "Bin mới";
                    string? parentId = GetStringParam(paramsEl, "parentId");
                    var created = await _dataManager.AddVirtualFolderAsync(name, parentId).ConfigureAwait(false);
                    lock (_indexLock)
                    {
                        RebuildIndexLocked();
                    }
                    return new
                    {
                        appState = BuildAppState(),
                        createdId = created.Id
                    };
                }

                case "bin:rename":
                {
                    string id = GetStringParam(paramsEl, "id") ?? string.Empty;
                    string name = GetStringParam(paramsEl, "name") ?? string.Empty;
                    if (!string.IsNullOrWhiteSpace(id) && !string.IsNullOrWhiteSpace(name))
                    {
                        await _dataManager.RenameVirtualFolderAsync(id, name).ConfigureAwait(false);
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }
                    return new { appState = BuildAppState() };
                }

                case "bin:delete":
                {
                    var ids = GetStringListParam(paramsEl, "ids");
                    if (ids.Count > 0)
                    {
                        await _dataManager.DeleteVirtualFoldersAsync(ids, _allFiles).ConfigureAwait(false);
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }
                    return new { appState = BuildAppState() };
                }

                case "bin:toggleOpen":
                {
                    string id = GetStringParam(paramsEl, "id") ?? string.Empty;
                    bool isOpen = GetBoolParam(paramsEl, "isOpen");
                    if (!string.IsNullOrWhiteSpace(id))
                    {
                        _dataManager.SetVirtualFolderOpenState(id, isOpen);
                    }
                    return new { ok = true };
                }

                case "bin:move":
                {
                    string id = GetStringParam(paramsEl, "id") ?? string.Empty;
                    string? newParentId = GetStringParam(paramsEl, "newParentId");
                    if (!string.IsNullOrWhiteSpace(id))
                    {
                        await _dataManager.MoveVirtualFolderAsync(id, newParentId).ConfigureAwait(false);
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }
                    return new { appState = BuildAppState() };
                }

                case "bin:reorder":
                {
                    string draggedId = GetStringParam(paramsEl, "draggedId") ?? string.Empty;
                    string targetId = GetStringParam(paramsEl, "targetId") ?? string.Empty;
                    string posRaw = GetStringParam(paramsEl, "position") ?? "inside";
                    FolderDropPosition pos = posRaw.ToLowerInvariant() switch
                    {
                        "before" => FolderDropPosition.Before,
                        "after" => FolderDropPosition.After,
                        "inside" => FolderDropPosition.Inside,
                        _ => FolderDropPosition.None
                    };
                    if (!string.IsNullOrWhiteSpace(draggedId) && !string.IsNullOrWhiteSpace(targetId) && pos != FolderDropPosition.None)
                    {
                        await _dataManager.ReorderVirtualFolderAsync(draggedId, targetId, pos).ConfigureAwait(false);
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }
                    return new { appState = BuildAppState() };
                }

                case "bin:sync":
                {
                    string id = GetStringParam(paramsEl, "id") ?? string.Empty;
                    if (string.IsNullOrWhiteSpace(id))
                    {
                        return new { appState = BuildAppState(), addedFiles = 0, removedFiles = 0, newSubBins = 0 };
                    }
                    var (addedFiles, removedFiles, newSubBins) = await _dataManager.SyncVirtualFolderAsync(id, _allFiles).ConfigureAwait(false);
                    lock (_indexLock)
                    {
                        RebuildIndexLocked();
                    }
                    return new
                    {
                        appState = BuildAppState(),
                        addedFiles,
                        removedFiles,
                        newSubBins
                    };
                }

                case "bin:importFolder":
                {
                    string? parentId = GetStringParam(paramsEl, "parentId");
                    string? selectedDir = await _window.Dispatcher.InvokeAsync(() =>
                    {
                        var dlg = new Microsoft.Win32.OpenFolderDialog
                        {
                            Title = "Chọn thư mục Media để Import vào Bin"
                        };
                        return dlg.ShowDialog(_window) == true ? dlg.FolderName : null;
                    });

                    if (string.IsNullOrWhiteSpace(selectedDir))
                    {
                        return new { cancelled = true };
                    }

                    var imported = await _dataManager.ImportFolderAsBinHierarchyAsync(selectedDir, _allFiles, parentId).ConfigureAwait(false);
                    lock (_indexLock)
                    {
                        RebuildIndexLocked();
                    }
                    return new
                    {
                        cancelled = false,
                        appState = BuildAppState(),
                        folderName = imported?.Name ?? Path.GetFileName(selectedDir)
                    };
                }

                case "bin:importFiles":
                {
                    string? targetFolderId = GetStringParam(paramsEl, "targetFolderId");
                    string[]? selectedFiles = await _window.Dispatcher.InvokeAsync(() =>
                    {
                        var dlg = new Microsoft.Win32.OpenFileDialog
                        {
                            Title = "Chọn file Âm thanh / Video / Hình ảnh để Import",
                            Multiselect = true,
                            Filter = "Tất cả Media|*.wav;*.mp3;*.ogg;*.flac;*.aac;*.m4a;*.aiff;*.wma;*.opus;*.mp4;*.mov;*.mkv;*.avi;*.webm;*.wmv;*.m4v;*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp;*.svg;*.psd;*.ai;*.pdf|Âm thanh|*.wav;*.mp3;*.ogg;*.flac;*.aac;*.m4a;*.aiff;*.wma;*.opus|Video|*.mp4;*.mov;*.mkv;*.avi;*.webm;*.wmv;*.m4v|Hình ảnh & Thiết kế|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp;*.svg;*.psd;*.ai;*.pdf|Tất cả file|*.*"
                        };
                        return dlg.ShowDialog(_window) == true ? dlg.FileNames : null;
                    });

                    if (selectedFiles == null || selectedFiles.Length == 0)
                    {
                        return new { cancelled = true };
                    }

                    var added = await _dataManager.ImportAudioFilesAsync(selectedFiles, _allFiles, targetFolderId).ConfigureAwait(false);
                    lock (_indexLock)
                    {
                        RebuildIndexLocked();
                    }
                    return new
                    {
                        cancelled = false,
                        appState = BuildAppState(),
                        addedCount = added.Count
                    };
                }

                case "media:delete":
                {
                    var filePaths = GetStringListParam(paramsEl, "filePaths");
                    string? targetFolderId = GetStringParam(paramsEl, "targetFolderId");
                    int removedCount = 0;
                    if (filePaths.Count > 0)
                    {
                        removedCount = await _dataManager.DeleteMediaFilesAsync(filePaths, _allFiles, targetFolderId).ConfigureAwait(false);
                        if (!string.IsNullOrEmpty(_audioPlayer.CurrentFilePath)
                            && filePaths.Any(p => string.Equals(p, _audioPlayer.CurrentFilePath, StringComparison.OrdinalIgnoreCase)))
                        {
                            _audioPlayer.Stop();
                        }
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }
                    return new
                    {
                        appState = BuildAppState(),
                        removedCount
                    };
                }

                case "media:requestThumb":
                {
                    string? filePath = GetStringParam(paramsEl, "filePath");
                    bool allowCloudHydrate = GetBoolParam(paramsEl, "allowCloudHydrate");
                    var item = FindKnownItem(filePath);
                    if (item != null)
                    {
                        _ = GenerateThumbAndNotifyAsync(item, allowCloudHydrate);
                    }
                    return new { ok = true };
                }

                case "media:requestStrip":
                {
                    string? filePath = GetStringParam(paramsEl, "filePath");
                    bool allowCloudHydrate = GetBoolParam(paramsEl, "allowCloudHydrate");
                    var item = FindKnownItem(filePath);
                    if (item != null)
                    {
                        _ = GenerateStripAndNotifyAsync(item, allowCloudHydrate);
                    }
                    return new { ok = true };
                }

                case "keys:analyzeScope":
                {
                    await EnsureInitializedAsync().ConfigureAwait(false);
                    string? folderId = GetStringParam(paramsEl, "folderId");
                    bool includeSubfolders = GetBoolParam(paramsEl, "includeSubfolders");
                    int started = StartKeyAnalysis(folderId, includeSubfolders);
                    return new { started };
                }

                case "keys:cancelAnalyze":
                {
                    try { _keyAnalyzeCts?.Cancel(); } catch { }
                    return new { ok = true };
                }

                case "media:openLocation":
                {
                    string? filePath = GetStringParam(paramsEl, "filePath");
                    if (!string.IsNullOrWhiteSpace(filePath) && File.Exists(filePath))
                    {
                        Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{filePath}\"")
                        {
                            UseShellExecute = true
                        });
                    }
                    return new { ok = true };
                }

                case "player:load":
                {
                    string filePath = GetStringParam(paramsEl, "filePath") ?? string.Empty;
                    bool autoPlay = GetBoolParam(paramsEl, "autoPlay");
                    var item = FindKnownItem(filePath);
                    bool wasCloud = (item?.IsCloudOnly ?? false) || VideoPreviewService.IsCloudPlaceholder(filePath);

                    _audioPlayer.InPosition = 0;
                    _audioPlayer.OutPosition = 0;

                    if (wasCloud && File.Exists(filePath))
                    {
                        await VideoPreviewService.HydrateCloudFileAsync(filePath).ConfigureAwait(false);
                    }

                    await _audioPlayer.LoadFileAsync(filePath, autoPlay, item?.Duration ?? 0, allowCloudHydrate: true).ConfigureAwait(false);

                    if (item != null)
                    {
                        if (item.Duration <= 0 && _audioPlayer.TotalDuration > 0)
                        {
                            item.Duration = _audioPlayer.TotalDuration;
                        }

                        bool isNowCloud = VideoPreviewService.IsCloudPlaceholder(item.FilePath);
                        if (item.IsCloudOnly != isNowCloud)
                        {
                            item.IsCloudOnly = isNowCloud;
                            PushEvent("media:cloudStatus", new { filePath = item.FilePath, isCloudOnly = isNowCloud });
                        }

                        if (item.IsVideo && !isNowCloud)
                        {
                            bool missingThumb = !File.Exists(_videoPreview.GetThumbnailFilePath(item.FilePath));
                            bool missingStrip = !File.Exists(_videoPreview.GetScrubStripFilePath(item.FilePath));
                            if (wasCloud || missingThumb)
                            {
                                _ = GenerateThumbAndNotifyAsync(item, allowCloudHydrate: true);
                            }
                            if (wasCloud || missingStrip)
                            {
                                _ = GenerateStripAndNotifyAsync(item, allowCloudHydrate: true);
                            }
                        }
                    }
                    return BuildPlayerStateDto(item);
                }

                case "player:play":
                    _audioPlayer.Play();
                    return new { isPlaying = _audioPlayer.IsPlaying };

                case "player:pause":
                    _audioPlayer.Pause();
                    return new { isPlaying = _audioPlayer.IsPlaying };

                case "player:toggle":
                    _audioPlayer.TogglePlay();
                    return new { isPlaying = _audioPlayer.IsPlaying };

                case "player:seek":
                {
                    double seconds = GetDoubleParam(paramsEl, "seconds");
                    _audioPlayer.Seek(seconds);
                    return new { ok = true };
                }

                case "player:setVolume":
                {
                    double vol = Math.Clamp(GetDoubleParam(paramsEl, "volume", 1.0), 0.0, 1.0);
                    _audioPlayer.Volume = vol;
                    _audioPlayer.IsMuted = vol <= 0.0;
                    _dataManager.Settings.Volume = vol;
                    _dataManager.Settings.IsMuted = _audioPlayer.IsMuted;
                    _dataManager.ScheduleSaveSettings();
                    return new { ok = true };
                }

                case "player:setMuted":
                {
                    bool muted = GetBoolParam(paramsEl, "muted");
                    _audioPlayer.IsMuted = muted;
                    _dataManager.Settings.IsMuted = muted;
                    _dataManager.ScheduleSaveSettings();
                    return new { ok = true };
                }

                case "player:setLoop":
                {
                    bool looping = GetBoolParam(paramsEl, "looping");
                    _audioPlayer.IsLooping = looping;
                    _dataManager.Settings.IsLooping = looping;
                    _dataManager.ScheduleSaveSettings();
                    return new { ok = true };
                }

                case "player:setSelection":
                {
                    double inSec = GetDoubleParam(paramsEl, "inSec");
                    double outSec = GetDoubleParam(paramsEl, "outSec");
                    _audioPlayer.InPosition = inSec;
                    _audioPlayer.OutPosition = outSec;
                    return new { ok = true };
                }

                case "drag:startFiles":
                {
                    var filePaths = GetStringListParam(paramsEl, "filePaths");
                    bool useTrim = GetBoolParam(paramsEl, "useTrim");
                    if (filePaths.Count > 0)
                    {
                        _ = _window.Dispatcher.BeginInvoke(() => StartNativeFileDragOut(filePaths, useTrim));
                    }
                    return new { ok = true };
                }

                case "update:check":
                {
                    var res = await _updateService.CheckForUpdateAsync().ConfigureAwait(false);
                    _lastUpdateCheck = res;
                    return new UpdateCheckDto
                    {
                        IsSuccess = res.IsSuccess,
                        IsUpdateAvailable = res.IsUpdateAvailable,
                        CurrentVersion = res.CurrentVersion,
                        LatestVersion = res.LatestManifest?.Version,
                        ReleaseNotes = res.LatestManifest?.ReleaseNotes,
                        SourceDescription = res.SourceDescription,
                        ErrorMessage = res.ErrorMessage
                    };
                }

                case "update:apply":
                {
                    if (_lastUpdateCheck == null || !_lastUpdateCheck.IsUpdateAvailable)
                    {
                        _lastUpdateCheck = await _updateService.CheckForUpdateAsync().ConfigureAwait(false);
                    }
                    if (_lastUpdateCheck == null || !_lastUpdateCheck.IsUpdateAvailable || _lastUpdateCheck.LatestManifest == null)
                    {
                        return new { success = false, message = "Hiện tại đã là phiên bản mới nhất." };
                    }
                    var (success, message) = await _updateService.DownloadAndApplyUpdateAsync(
                        _lastUpdateCheck,
                        (pct, msg) => PushEvent("update:progress", new { percent = pct, message = msg })
                    ).ConfigureAwait(false);

                    if (success)
                    {
                        _ = Task.Run(async () =>
                        {
                            await Task.Delay(400).ConfigureAwait(false);
                            _ = _window.Dispatcher.BeginInvoke(() =>
                            {
                                Application.Current?.Shutdown();
                            });
                        });
                    }

                    return new { success, message };
                }

                case "media:openExternal":
                {
                    string? filePath = GetStringParam(paramsEl, "filePath");
                    if (!string.IsNullOrWhiteSpace(filePath) && File.Exists(filePath))
                    {
                        Process.Start(new ProcessStartInfo(filePath) { UseShellExecute = true });
                    }
                    return new { ok = true };
                }

                case "tags:assign":
                {
                    var filePaths = GetStringListParam(paramsEl, "filePaths");
                    string tag = (GetStringParam(paramsEl, "tag") ?? string.Empty).Trim();
                    bool add = GetBoolParam(paramsEl, "add", true);

                    if (!string.IsNullOrWhiteSpace(tag) && filePaths.Count > 0)
                    {
                        string normTag = SearchNormalizer.Normalize(tag);
                        if (add)
                        {
                            _dataManager.Settings.DeletedTags.RemoveAll(t => SearchNormalizer.Normalize(t) == normTag);
                            if (!_dataManager.Settings.CustomTags.Any(t => SearchNormalizer.Normalize(t) == normTag))
                            {
                                _dataManager.Settings.CustomTags.Add(tag);
                            }
                        }

                        var updatedItems = new List<object>(filePaths.Count);
                        lock (_indexLock)
                        {
                            // Build normalized-key -> existing keys map once for O(1) lookup
                            var normKeyMap = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
                            foreach (string k in _dataManager.Settings.Tags.Keys)
                            {
                                string nk = DataManager.NormalizePath(k);
                                if (!normKeyMap.TryGetValue(nk, out var list))
                                {
                                    list = new List<string>(1);
                                    normKeyMap[nk] = list;
                                }
                                list.Add(k);
                            }

                            foreach (string fp in filePaths)
                            {
                                string normPath = DataManager.NormalizePath(fp);
                                if (!_fileByNormPath.TryGetValue(normPath, out var item)) continue;

                                var nextTags = item.Tags.ToList();
                                if (add)
                                {
                                    if (!nextTags.Any(t => SearchNormalizer.Normalize(t) == normTag))
                                    {
                                        nextTags.Add(tag);
                                    }
                                }
                                else
                                {
                                    nextTags.RemoveAll(t => SearchNormalizer.Normalize(t) == normTag);
                                }

                                item.Tags = nextTags;
                                item.SearchNormalized = SearchNormalizer.Normalize($"{item.FileName} {item.FolderName} {item.TagsDisplay}");

                                if (normKeyMap.TryGetValue(normPath, out var matchingKeys))
                                {
                                    foreach (string mk in matchingKeys)
                                    {
                                        _dataManager.Settings.Tags.Remove(mk);
                                    }
                                }
                                if (nextTags.Count > 0)
                                {
                                    _dataManager.Settings.Tags[item.FilePath] = nextTags.ToList();
                                }

                                updatedItems.Add(new { filePath = item.FilePath, tags = nextTags });
                            }
                        }

                        _dataManager.RebuildFastTagIndex();
                        _dataManager.ScheduleSaveSettings();
                        return new { appState = BuildAppState(), updatedItems };
                    }

                    return new { appState = BuildAppState(), updatedItems = Array.Empty<object>() };
                }

                case "tags:create":
                {
                    string name = (GetStringParam(paramsEl, "name") ?? string.Empty).Trim();
                    if (!string.IsNullOrWhiteSpace(name))
                    {
                        string norm = SearchNormalizer.Normalize(name);
                        _dataManager.Settings.DeletedTags.RemoveAll(t => SearchNormalizer.Normalize(t) == norm);
                        if (!_dataManager.Settings.CustomTags.Any(t => SearchNormalizer.Normalize(t) == norm))
                        {
                            _dataManager.Settings.CustomTags.Add(name);
                        }
                        _dataManager.RebuildFastTagIndex();
                        _dataManager.ScheduleSaveSettings();
                    }
                    return new { appState = BuildAppState() };
                }

                case "tags:rename":
                {
                    string oldName = (GetStringParam(paramsEl, "oldName") ?? string.Empty).Trim();
                    string newName = (GetStringParam(paramsEl, "newName") ?? string.Empty).Trim();
                    if (!string.IsNullOrWhiteSpace(oldName) && !string.IsNullOrWhiteSpace(newName))
                    {
                        string normOld = SearchNormalizer.Normalize(oldName);
                        string normNew = SearchNormalizer.Normalize(newName);

                        _dataManager.Settings.CustomTags.RemoveAll(t => SearchNormalizer.Normalize(t) == normOld);
                        _dataManager.Settings.DeletedTags.RemoveAll(t => SearchNormalizer.Normalize(t) == normNew);
                        if (!_dataManager.Settings.CustomTags.Any(t => SearchNormalizer.Normalize(t) == normNew))
                        {
                            _dataManager.Settings.CustomTags.Add(newName);
                        }

                        foreach (string key in _dataManager.Settings.Tags.Keys.ToList())
                        {
                            var list = _dataManager.Settings.Tags[key];
                            if (list == null) continue;
                            bool changed = false;
                            for (int i = 0; i < list.Count; i++)
                            {
                                if (SearchNormalizer.Normalize(list[i]) == normOld)
                                {
                                    list[i] = newName;
                                    changed = true;
                                }
                            }
                            if (changed)
                            {
                                _dataManager.Settings.Tags[key] = list.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
                            }
                        }

                        lock (_indexLock)
                        {
                            foreach (var item in _allFiles)
                            {
                                if (item.NormalizedTags.Contains(normOld))
                                {
                                    item.Tags = item.Tags
                                        .Select(t => SearchNormalizer.Normalize(t) == normOld ? newName : t)
                                        .Distinct(StringComparer.OrdinalIgnoreCase)
                                        .ToList();
                                    item.SearchNormalized = SearchNormalizer.Normalize($"{item.FileName} {item.FolderName} {item.TagsDisplay}");
                                }
                            }
                        }

                        _dataManager.RebuildFastTagIndex();
                        _dataManager.ScheduleSaveSettings();
                    }
                    return new { appState = BuildAppState() };
                }

                case "tags:delete":
                {
                    string name = (GetStringParam(paramsEl, "name") ?? string.Empty).Trim();
                    if (!string.IsNullOrWhiteSpace(name))
                    {
                        string norm = SearchNormalizer.Normalize(name);
                        _dataManager.Settings.CustomTags.RemoveAll(t => SearchNormalizer.Normalize(t) == norm);
                        if (!_dataManager.Settings.DeletedTags.Any(t => SearchNormalizer.Normalize(t) == norm))
                        {
                            _dataManager.Settings.DeletedTags.Add(name);
                        }

                        foreach (string key in _dataManager.Settings.Tags.Keys.ToList())
                        {
                            var list = _dataManager.Settings.Tags[key];
                            if (list == null) continue;
                            int removed = list.RemoveAll(t => SearchNormalizer.Normalize(t) == norm);
                            if (removed > 0 && list.Count == 0)
                            {
                                _dataManager.Settings.Tags.Remove(key);
                            }
                        }

                        lock (_indexLock)
                        {
                            foreach (var item in _allFiles)
                            {
                                if (item.NormalizedTags.Contains(norm))
                                {
                                    item.Tags = item.Tags.Where(t => SearchNormalizer.Normalize(t) != norm).ToList();
                                    item.SearchNormalized = SearchNormalizer.Normalize($"{item.FileName} {item.FolderName} {item.TagsDisplay}");
                                }
                            }
                        }

                        _dataManager.RebuildFastTagIndex();
                        _dataManager.ScheduleSaveSettings();
                    }
                    return new { appState = BuildAppState() };
                }

                case "bin:updateLink":
                {
                    string id = GetStringParam(paramsEl, "id") ?? string.Empty;
                    string? name = GetStringParam(paramsEl, "name");
                    string? linkedPath = GetStringParam(paramsEl, "linkedPath");
                    bool autoSync = GetBoolParam(paramsEl, "autoSync", true);
                    if (!string.IsNullOrWhiteSpace(id))
                    {
                        await _dataManager.UpdateVirtualFolderLinkAsync(id, name, linkedPath, autoSync).ConfigureAwait(false);
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }
                    return new { appState = BuildAppState() };
                }

                case "bin:unlink":
                {
                    string id = GetStringParam(paramsEl, "id") ?? string.Empty;
                    bool includeDescendants = GetBoolParam(paramsEl, "includeDescendants", false);
                    if (!string.IsNullOrWhiteSpace(id))
                    {
                        await _dataManager.UnlinkVirtualFolderAsync(id, includeDescendants).ConfigureAwait(false);
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }
                    return new { appState = BuildAppState() };
                }

                case "bin:smartRelinkChildren":
                {
                    string? parentBinId = GetStringParam(paramsEl, "parentBinId");
                    string? parentDiskPath = GetStringParam(paramsEl, "parentDiskPath");
                    bool syncAfter = GetBoolParam(paramsEl, "syncAfter", true);

                    if (string.IsNullOrWhiteSpace(parentDiskPath))
                    {
                        parentDiskPath = await _window.Dispatcher.InvokeAsync(() =>
                        {
                            var dlg = new Microsoft.Win32.OpenFolderDialog
                            {
                                Title = "Chọn thư mục gốc trên ổ đĩa để quét & Relink (kiểu DaVinci)"
                            };
                            return dlg.ShowDialog(_window) == true ? dlg.FolderName : null;
                        });
                    }

                    if (string.IsNullOrWhiteSpace(parentDiskPath) || !Directory.Exists(parentDiskPath))
                    {
                        return new { cancelled = true };
                    }

                    return await Task.Run(async () =>
                    {
                        var allFolders = _dataManager.Settings.VirtualFolders.ToList();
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

                        var targets = new List<VirtualFolder>();
                        bool isLeafDirect = false;
                        if (string.IsNullOrWhiteSpace(parentBinId))
                        {
                            // Global Relink: only touch Bins that are broken or unlinked (never overwrite valid links)
                            targets = allFolders
                                .Where(f => string.IsNullOrWhiteSpace(f.LinkedPath) || !Directory.Exists(f.LinkedPath))
                                .ToList();
                        }
                        else
                        {
                            CollectSubtree(parentBinId, targets);
                            if (targets.Count == 0)
                            {
                                var selfNode = allFolders.FirstOrDefault(f =>
                                    string.Equals(f.Id, parentBinId, StringComparison.OrdinalIgnoreCase));
                                if (selfNode != null)
                                {
                                    targets.Add(selfNode);
                                    isLeafDirect = true;
                                }
                            }
                        }

                        int totalChildren = targets.Count;
                        var matchedBins = new List<VirtualFolder>();
                        var matchedNames = new List<string>();
                        var unmatchedNames = new List<string>();

                        void MigrateTagsForPath(string? oldDir, string newDir)
                        {
                            if (string.IsNullOrWhiteSpace(oldDir) ||
                                string.Equals(oldDir, newDir, StringComparison.OrdinalIgnoreCase))
                            {
                                return;
                            }
                            string normOld = DataManager.NormalizePath(oldDir).TrimEnd('\\') + "\\";
                            var toMigrate = _dataManager.Settings.Tags
                                .Where(kv => DataManager.NormalizePath(kv.Key).StartsWith(normOld, StringComparison.OrdinalIgnoreCase))
                                .ToList();
                            foreach (var kv in toMigrate)
                            {
                                string rel = kv.Key.Substring(oldDir.TrimEnd('\\').Length).TrimStart('\\');
                                string nextKey = Path.Combine(newDir, rel);
                                if (!_dataManager.Settings.Tags.ContainsKey(nextKey))
                                {
                                    _dataManager.Settings.Tags[nextKey] = kv.Value.ToList();
                                }
                            }
                        }

                        void ApplyLinkInMemory(VirtualFolder vf, string matchedDir)
                        {
                            string? oldPath = vf.LinkedPath;
                            vf.LinkedPath = matchedDir.Trim();
                            vf.AutoSync = true;
                            string normLinked = DataManager.NormalizePath(vf.LinkedPath);
                            _dataManager.Settings.DeletedFolderPaths?.RemoveAll(dp =>
                                DataManager.NormalizePath(dp).Equals(normLinked, StringComparison.OrdinalIgnoreCase));
                            MigrateTagsForPath(oldPath, vf.LinkedPath);
                            matchedBins.Add(vf);
                            matchedNames.Add(vf.Name);
                        }

                        if (isLeafDirect && targets.Count == 1)
                        {
                            var self = targets[0];
                            // If user picked a parent folder containing a subfolder with the same name, use that subfolder; otherwise use the picked folder itself
                            string directSub = Path.Combine(parentDiskPath, self.Name);
                            string chosen = Directory.Exists(directSub) ? directSub : parentDiskPath;
                            ApplyLinkInMemory(self, chosen);
                        }
                        else if (targets.Count > 0)
                        {
                            // BFS scan up to depth 5 on background thread, stopping early once all targets match by folder name
                            var pendingByName = new Dictionary<string, List<VirtualFolder>>(StringComparer.OrdinalIgnoreCase);
                            foreach (var t in targets)
                            {
                                if (!pendingByName.TryGetValue(t.Name, out var list))
                                {
                                    list = new List<VirtualFolder>();
                                    pendingByName[t.Name] = list;
                                }
                                list.Add(t);
                            }

                            var matchedIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                            var scannedDirs = new List<string> { parentDiskPath };
                            var queue = new Queue<(string Dir, int Depth)>();
                            queue.Enqueue((parentDiskPath, 0));

                            // Check root folder name itself too
                            string rootName = Path.GetFileName(parentDiskPath.TrimEnd('\\', '/'));
                            if (!string.IsNullOrWhiteSpace(rootName) && pendingByName.TryGetValue(rootName, out var rootHits))
                            {
                                foreach (var hit in rootHits)
                                {
                                    ApplyLinkInMemory(hit, parentDiskPath);
                                    matchedIds.Add(hit.Id);
                                }
                                pendingByName.Remove(rootName);
                            }

                            const int MaxDepth = 5;
                            const int MaxDirs = 6000;
                            while (queue.Count > 0 && pendingByName.Count > 0 && scannedDirs.Count < MaxDirs)
                            {
                                var (dir, depth) = queue.Dequeue();
                                if (depth >= MaxDepth) continue;

                                IEnumerable<string> subs;
                                try
                                {
                                    subs = Directory.EnumerateDirectories(dir, "*", SearchOption.TopDirectoryOnly);
                                }
                                catch
                                {
                                    continue;
                                }

                                foreach (string sub in subs)
                                {
                                    if (scannedDirs.Count >= MaxDirs) break;
                                    scannedDirs.Add(sub);
                                    string name = Path.GetFileName(sub);
                                    if (!string.IsNullOrWhiteSpace(name) && pendingByName.TryGetValue(name, out var hits))
                                    {
                                        foreach (var hit in hits)
                                        {
                                            ApplyLinkInMemory(hit, sub);
                                            matchedIds.Add(hit.Id);
                                        }
                                        pendingByName.Remove(name);
                                        if (pendingByName.Count == 0) break;
                                    }
                                    if (depth + 1 < MaxDepth)
                                    {
                                        queue.Enqueue((sub, depth + 1));
                                    }
                                }
                            }

                            // DaVinci-style fallback: for any remaining Bin that has known filenames, search scannedDirs for matching filenames
                            var remainingWithFiles = targets
                                .Where(t => !matchedIds.Contains(t.Id) && t.Files.Count > 0)
                                .ToList();

                            if (remainingWithFiles.Count > 0)
                            {
                                var wantedFileNames = new Dictionary<string, List<VirtualFolder>>(StringComparer.OrdinalIgnoreCase);
                                foreach (var vf in remainingWithFiles)
                                {
                                    foreach (string fp in vf.Files.Take(5))
                                    {
                                        string fn = Path.GetFileName(fp);
                                        if (string.IsNullOrWhiteSpace(fn)) continue;
                                        if (!wantedFileNames.TryGetValue(fn, out var list))
                                        {
                                            list = new List<VirtualFolder>();
                                            wantedFileNames[fn] = list;
                                        }
                                        if (!list.Contains(vf)) list.Add(vf);
                                    }
                                }

                                foreach (string dir in scannedDirs)
                                {
                                    if (remainingWithFiles.All(v => matchedIds.Contains(v.Id))) break;
                                    try
                                    {
                                        foreach (string f in Directory.EnumerateFiles(dir, "*", SearchOption.TopDirectoryOnly))
                                        {
                                            string fn = Path.GetFileName(f);
                                            if (wantedFileNames.TryGetValue(fn, out var vfs))
                                            {
                                                foreach (var vf in vfs)
                                                {
                                                    if (matchedIds.Add(vf.Id))
                                                    {
                                                        ApplyLinkInMemory(vf, dir);
                                                    }
                                                }
                                            }
                                        }
                                    }
                                    catch { }
                                }
                            }

                            foreach (var t in targets)
                            {
                                if (!matchedIds.Contains(t.Id))
                                {
                                    unmatchedNames.Add(t.Name);
                                }
                            }
                        }

                        int totalAdded = 0;
                        if (syncAfter && matchedBins.Count > 0)
                        {
                            foreach (var mb in matchedBins)
                            {
                                var (added, _, _) = await _dataManager.SyncVirtualFolderAsync(mb.Id, _allFiles).ConfigureAwait(false);
                                totalAdded += added;
                            }
                        }

                        if (matchedBins.Count > 0)
                        {
                            _dataManager.RebuildFastTagIndex();
                            await _dataManager.SaveSettingsAsync().ConfigureAwait(false);
                        }

                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }

                        return (object)new
                        {
                            cancelled = false,
                            parentDiskPath,
                            matchedCount = matchedBins.Count,
                            totalChildren,
                            matchedNames,
                            unmatchedNames,
                            addedFiles = totalAdded,
                            appState = BuildAppState()
                        };
                    }).ConfigureAwait(false);
                }

                case "relink:scan":
                {
                    await EnsureInitializedAsync().ConfigureAwait(false);
                    string? parentBinId = GetStringParam(paramsEl, "parentBinId");
                    string? targetDiskPath = GetStringParam(paramsEl, "targetDiskPath");

                    if (string.IsNullOrWhiteSpace(targetDiskPath))
                    {
                        targetDiskPath = await _window.Dispatcher.InvokeAsync(() =>
                        {
                            var dlg = new Microsoft.Win32.OpenFolderDialog
                            {
                                Title = "Smart Relink Engine — Chọn thư mục đích để quét 1 lượt"
                            };
                            return dlg.ShowDialog(_window) == true ? dlg.FolderName : null;
                        });
                    }

                    if (string.IsNullOrWhiteSpace(targetDiskPath) || !Directory.Exists(targetDiskPath))
                    {
                        return new SmartRelinkScanResultDto { Cancelled = true };
                    }

                    List<SfxItem> snapshot;
                    lock (_indexLock)
                    {
                        snapshot = _allFiles.ToList();
                    }

                    var engine = new SmartRelinkService();
                    return await engine.ScanAsync(targetDiskPath, parentBinId, _dataManager, snapshot).ConfigureAwait(false);
                }

                case "relink:apply":
                {
                    await EnsureInitializedAsync().ConfigureAwait(false);
                    var fileLinks = new List<(string OldPath, string NewPath)>();
                    var binLinks = new List<(string BinId, string NewPath)>();

                    if (paramsEl.HasValue && paramsEl.Value.TryGetProperty("fileLinks", out var flEl) && flEl.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var item in flEl.EnumerateArray())
                        {
                            string oldP = item.TryGetProperty("oldPath", out var op) ? (op.GetString() ?? string.Empty).Trim() : string.Empty;
                            string newP = item.TryGetProperty("newPath", out var np) ? (np.GetString() ?? string.Empty).Trim() : string.Empty;
                            if (!string.IsNullOrWhiteSpace(oldP) && !string.IsNullOrWhiteSpace(newP) && File.Exists(newP))
                            {
                                fileLinks.Add((oldP, newP));
                            }
                        }
                    }

                    if (paramsEl.HasValue && paramsEl.Value.TryGetProperty("binLinks", out var blEl) && blEl.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var item in blEl.EnumerateArray())
                        {
                            string bId = item.TryGetProperty("binId", out var bi) ? (bi.GetString() ?? string.Empty).Trim() : string.Empty;
                            string newP = item.TryGetProperty("newPath", out var np) ? (np.GetString() ?? string.Empty).Trim() : string.Empty;
                            if (!string.IsNullOrWhiteSpace(bId) && !string.IsNullOrWhiteSpace(newP) && Directory.Exists(newP))
                            {
                                binLinks.Add((bId, newP));
                            }
                        }
                    }

                    int appliedFiles = 0;
                    int appliedBins = 0;
                    int addedFromSync = 0;

                    await Task.Run(async () =>
                    {
                        // 1. Apply File-level Relinks + Migrate Tags
                        if (fileLinks.Count > 0)
                        {
                            var remapByNorm = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                            foreach (var (oldP, newP) in fileLinks)
                            {
                                remapByNorm[DataManager.NormalizePath(oldP)] = newP;

                                // Migrate tags from oldPath -> newPath
                                string normOld = DataManager.NormalizePath(oldP);
                                var tagKeys = _dataManager.Settings.Tags.Keys
                                    .Where(k => DataManager.NormalizePath(k).Equals(normOld, StringComparison.OrdinalIgnoreCase))
                                    .ToList();
                                foreach (string tk in tagKeys)
                                {
                                    if (_dataManager.Settings.Tags.TryGetValue(tk, out var tagList) && tagList.Count > 0)
                                    {
                                        if (!_dataManager.Settings.Tags.ContainsKey(newP))
                                        {
                                            _dataManager.Settings.Tags[newP] = tagList.ToList();
                                        }
                                    }
                                }
                            }

                            foreach (var vf in _dataManager.Settings.VirtualFolders)
                            {
                                bool changed = false;
                                for (int i = 0; i < vf.Files.Count; i++)
                                {
                                    string norm = DataManager.NormalizePath(vf.Files[i]);
                                    if (remapByNorm.TryGetValue(norm, out string? nextPath))
                                    {
                                        vf.Files[i] = nextPath;
                                        changed = true;
                                        appliedFiles++;
                                    }
                                }
                                if (changed)
                                {
                                    vf.Files = vf.Files.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
                                }
                            }

                            lock (_indexLock)
                            {
                                foreach (var item in _allFiles)
                                {
                                    string norm = DataManager.NormalizePath(item.FilePath);
                                    if (remapByNorm.TryGetValue(norm, out string? nextPath))
                                    {
                                        item.FilePath = nextPath;
                                        item.FileName = Path.GetFileName(nextPath);
                                        item.FolderName = Path.GetFileName(Path.GetDirectoryName(nextPath) ?? string.Empty) ?? string.Empty;
                                    }
                                }
                            }
                        }

                        // 2. Apply Bin-level Relinks + Migrate Tags + Sync
                        var syncedBinIds = new List<string>();
                        foreach (var (binId, newPath) in binLinks)
                        {
                            var vf = _dataManager.Settings.VirtualFolders.FirstOrDefault(f =>
                                string.Equals(f.Id, binId, StringComparison.OrdinalIgnoreCase));
                            if (vf == null) continue;

                            string? oldDir = vf.LinkedPath;
                            vf.LinkedPath = newPath;
                            vf.AutoSync = true;
                            appliedBins++;
                            syncedBinIds.Add(vf.Id);

                            string normLinked = DataManager.NormalizePath(newPath);
                            _dataManager.Settings.DeletedFolderPaths?.RemoveAll(dp =>
                                DataManager.NormalizePath(dp).Equals(normLinked, StringComparison.OrdinalIgnoreCase));

                            if (!string.IsNullOrWhiteSpace(oldDir)
                                && !string.Equals(oldDir, newPath, StringComparison.OrdinalIgnoreCase))
                            {
                                string normOld = DataManager.NormalizePath(oldDir).TrimEnd('\\') + "\\";
                                var toMigrate = _dataManager.Settings.Tags
                                    .Where(kv => DataManager.NormalizePath(kv.Key).StartsWith(normOld, StringComparison.OrdinalIgnoreCase))
                                    .ToList();
                                foreach (var kv in toMigrate)
                                {
                                    string rel = kv.Key.Substring(oldDir.TrimEnd('\\').Length).TrimStart('\\');
                                    string nextKey = Path.Combine(newPath, rel);
                                    if (!_dataManager.Settings.Tags.ContainsKey(nextKey))
                                    {
                                        _dataManager.Settings.Tags[nextKey] = kv.Value.ToList();
                                    }
                                }
                            }
                        }

                        foreach (string bid in syncedBinIds)
                        {
                            var (added, _, _) = await _dataManager.SyncVirtualFolderAsync(bid, _allFiles).ConfigureAwait(false);
                            addedFromSync += added;
                        }

                        if (appliedFiles > 0 || appliedBins > 0)
                        {
                            _dataManager.RebuildFastTagIndex();
                            await _dataManager.SaveSettingsAsync().ConfigureAwait(false);
                        }

                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }).ConfigureAwait(false);

                    return new
                    {
                        appliedFiles,
                        appliedBins,
                        addedFromSync,
                        appState = BuildAppState()
                    };
                }

                case "relink:pickFile":
                {
                    string title = GetStringParam(paramsEl, "title") ?? "Force Link — Chọn file thay thế";
                    string? picked = await _window.Dispatcher.InvokeAsync(() =>
                    {
                        var dlg = new Microsoft.Win32.OpenFileDialog
                        {
                            Title = title,
                            Filter = "Tất cả file (*.*)|*.*"
                        };
                        return dlg.ShowDialog(_window) == true ? dlg.FileName : null;
                    });
                    return new { path = picked };
                }

                case "bin:pickFolderDialog":
                {
                    string? initialPath = GetStringParam(paramsEl, "initialPath");
                    string? picked = await _window.Dispatcher.InvokeAsync(() =>
                    {
                        var dlg = new Microsoft.Win32.OpenFolderDialog
                        {
                            Title = "Chọn thư mục ổ đĩa"
                        };
                        if (!string.IsNullOrWhiteSpace(initialPath) && Directory.Exists(initialPath))
                        {
                            dlg.InitialDirectory = initialPath;
                        }
                        return dlg.ShowDialog(_window) == true ? dlg.FolderName : null;
                    });
                    return string.IsNullOrWhiteSpace(picked)
                        ? new { cancelled = true, path = (string?)null }
                        : new { cancelled = false, path = (string?)picked };
                }

                case "bin:addFiles":
                {
                    string folderId = GetStringParam(paramsEl, "folderId") ?? string.Empty;
                    var filePaths = GetStringListParam(paramsEl, "filePaths");
                    if (!string.IsNullOrWhiteSpace(folderId) && filePaths.Count > 0)
                    {
                        await _dataManager.AddFilesToVirtualFolderAsync(folderId, filePaths).ConfigureAwait(false);
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }
                    return new { appState = BuildAppState(), addedCount = filePaths.Count };
                }

                case "bin:removeFiles":
                {
                    string folderId = GetStringParam(paramsEl, "folderId") ?? string.Empty;
                    var filePaths = GetStringListParam(paramsEl, "filePaths");
                    if (!string.IsNullOrWhiteSpace(folderId) && filePaths.Count > 0)
                    {
                        await _dataManager.RemoveFilesFromVirtualFolderAsync(folderId, filePaths).ConfigureAwait(false);
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }
                    return new { appState = BuildAppState(), removedCount = filePaths.Count };
                }

                case "cache:stats":
                {
                    return BuildCacheStatsDto();
                }

                case "cache:clear":
                {
                    bool clearWaveform = GetBoolParam(paramsEl, "clearWaveform");
                    bool clearVideo = GetBoolParam(paramsEl, "clearVideo");
                    bool clearIndex = GetBoolParam(paramsEl, "clearIndex");
                    await _dataManager.ClearCacheAsync(clearWaveform, clearVideo, clearIndex).ConfigureAwait(false);
                    var nextStats = BuildCacheStatsDto();
                    return new
                    {
                        appState = BuildAppState(),
                        stats = nextStats
                    };
                }

                case "cache:changeDir":
                {
                    bool browse = GetBoolParam(paramsEl, "browse");
                    string? newDir = GetStringParam(paramsEl, "newDir");
                    bool moveExisting = GetBoolParam(paramsEl, "moveExisting", true);

                    if (browse)
                    {
                        string? picked = await _window.Dispatcher.InvokeAsync(() =>
                        {
                            var dlg = new Microsoft.Win32.OpenFolderDialog
                            {
                                Title = "Chọn thư mục lưu Cache (Waveform, Video Preview & Index)"
                            };
                            return dlg.ShowDialog(_window) == true ? dlg.FolderName : null;
                        });
                        if (string.IsNullOrWhiteSpace(picked))
                        {
                            return new
                            {
                                cancelled = true,
                                success = false,
                                message = "Đã hủy chọn thư mục.",
                                appState = BuildAppState(),
                                stats = BuildCacheStatsDto()
                            };
                        }
                        newDir = picked;
                    }

                    var (ok, msg) = await _dataManager.ChangeCacheDirectoryAsync(newDir, moveExisting).ConfigureAwait(false);
                    if (ok)
                    {
                        _audioPlayer.SetWaveformCacheDirectory(_dataManager.GetWaveformCacheDir());
                        _videoPreview.SetCacheDirectory(_dataManager.GetVideoCacheDir());
                    }

                    return new
                    {
                        cancelled = false,
                        success = ok,
                        message = msg,
                        appState = BuildAppState(),
                        stats = BuildCacheStatsDto()
                    };
                }

                case "cache:openDir":
                {
                    string dir = _dataManager.GetActiveCacheRootDirectory();
                    Directory.CreateDirectory(dir);
                    Process.Start(new ProcessStartInfo("explorer.exe", $"\"{dir}\"") { UseShellExecute = true });
                    return new { ok = true };
                }

                case "tagfile:stats":
                {
                    return BuildTagFileStatsDto();
                }

                case "tagfile:link":
                {
                    string? pickedFile = await _window.Dispatcher.InvokeAsync(() =>
                    {
                        var dlg = new Microsoft.Win32.OpenFileDialog
                        {
                            Title = "Chọn File Tag đồng bộ (sfx-settings-sync.json)",
                            Filter = "JSON File (*.json)|*.json|Tất cả file (*.*)|*.*",
                            CheckFileExists = true
                        };
                        string? curDir = Path.GetDirectoryName(DataManager.DropboxSyncFile);
                        if (!string.IsNullOrWhiteSpace(curDir) && Directory.Exists(curDir))
                        {
                            dlg.InitialDirectory = curDir;
                        }
                        return dlg.ShowDialog(_window) == true ? dlg.FileName : null;
                    });

                    if (string.IsNullOrWhiteSpace(pickedFile))
                    {
                        return new { cancelled = true, success = false, message = "Đã hủy chọn file." };
                    }

                    var (ok, msg) = await _dataManager.LoadAndLinkTagSyncFileAsync(pickedFile, _allFiles).ConfigureAwait(false);
                    if (ok)
                    {
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                        await _window.Dispatcher.InvokeAsync(SetupDropboxWatcher);
                    }

                    return new
                    {
                        cancelled = false,
                        success = ok,
                        message = msg,
                        appState = BuildAppState(),
                        stats = BuildTagFileStatsDto()
                    };
                }

                case "tagfile:backup":
                {
                    bool saveAs = GetBoolParam(paramsEl, "saveAs");
                    string? customTarget = null;
                    if (saveAs)
                    {
                        customTarget = await _window.Dispatcher.InvokeAsync(() =>
                        {
                            var dlg = new Microsoft.Win32.SaveFileDialog
                            {
                                Title = "Xuất bản sao lưu File Tag & Bin",
                                Filter = "JSON File (*.json)|*.json",
                                FileName = $"sfx-settings-backup-{DateTime.Now:yyyyMMdd-HHmmss}.json"
                            };
                            return dlg.ShowDialog(_window) == true ? dlg.FileName : null;
                        });
                        if (string.IsNullOrWhiteSpace(customTarget))
                        {
                            return new { cancelled = true, success = false, message = "Đã hủy sao lưu." };
                        }
                    }

                    var (ok, msg, backupPath) = await _dataManager.CreateAutoBackupSnapshotAsync(customTarget).ConfigureAwait(false);
                    return new
                    {
                        cancelled = false,
                        success = ok,
                        message = msg,
                        backupPath,
                        stats = BuildTagFileStatsDto()
                    };
                }

                case "tagfile:optimize":
                {
                    var (ok, msg) = await _dataManager.OptimizeTagFileAndIndexAsync(_allFiles).ConfigureAwait(false);
                    lock (_indexLock)
                    {
                        RebuildIndexLocked();
                    }
                    return new
                    {
                        success = ok,
                        message = msg,
                        appState = BuildAppState(),
                        stats = BuildTagFileStatsDto()
                    };
                }

                case "tagfile:syncNow":
                {
                    bool ok = await _dataManager.SyncWithDropboxMasterAsync(_allFiles).ConfigureAwait(false);
                    if (ok)
                    {
                        lock (_indexLock)
                        {
                            RebuildIndexLocked();
                        }
                    }
                    return new
                    {
                        success = ok,
                        message = ok
                            ? "Đã đồng bộ dữ liệu Tag & Bin mới nhất từ File Tag."
                            : "Không tìm thấy hoặc không thể đọc File Tag đồng bộ.",
                        appState = BuildAppState(),
                        stats = BuildTagFileStatsDto()
                    };
                }

                case "tagfile:openLocation":
                {
                    string path = DataManager.DropboxSyncFile;
                    if (File.Exists(path))
                    {
                        Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{path}\"") { UseShellExecute = true });
                    }
                    else
                    {
                        string? dir = Path.GetDirectoryName(path);
                        if (!string.IsNullOrWhiteSpace(dir))
                        {
                            Directory.CreateDirectory(dir);
                            Process.Start(new ProcessStartInfo("explorer.exe", $"\"{dir}\"") { UseShellExecute = true });
                        }
                    }
                    return new { ok = true };
                }

                case "tagfile:openBackupsDir":
                {
                    string dir = _dataManager.GetTagBackupsDir();
                    Directory.CreateDirectory(dir);
                    Process.Start(new ProcessStartInfo("explorer.exe", $"\"{dir}\"") { UseShellExecute = true });
                    return new { ok = true };
                }

                case "downloader:getState":
                {
                    await EnsureInitializedAsync().ConfigureAwait(false);
                    return BuildDownloaderStateDto();
                }

                case "downloader:saveConfig":
                {
                    await EnsureInitializedAsync().ConfigureAwait(false);
                    var cfg = _downloaderConfig.Current;

                    string? saveDir = GetStringParam(paramsEl, "saveDirectory");
                    if (saveDir != null) cfg.SaveDirectory = saveDir.Trim();

                    string? spotdlPath = GetStringParam(paramsEl, "spotdlPath");
                    if (spotdlPath != null) cfg.SpotdlPath = spotdlPath.Trim();

                    string? ytDlpPath = GetStringParam(paramsEl, "ytDlpPath");
                    if (ytDlpPath != null) cfg.YtDlpPath = ytDlpPath.Trim();

                    if (paramsEl.HasValue && paramsEl.Value.TryGetProperty("autoImportToBin", out var aiProp)
                        && (aiProp.ValueKind == JsonValueKind.True || aiProp.ValueKind == JsonValueKind.False))
                    {
                        cfg.AutoImportToBin = aiProp.GetBoolean();
                    }

                    string? format = GetStringParam(paramsEl, "format");
                    if (!string.IsNullOrWhiteSpace(format)) cfg.Settings.Format = format.Trim();

                    string? bitrate = GetStringParam(paramsEl, "bitrate");
                    if (!string.IsNullOrWhiteSpace(bitrate)) cfg.Settings.Bitrate = bitrate.Trim();

                    string? overwrite = GetStringParam(paramsEl, "overwrite");
                    if (!string.IsNullOrWhiteSpace(overwrite)) cfg.Settings.Overwrite = overwrite.Trim();

                    if (paramsEl.HasValue && paramsEl.Value.TryGetProperty("lyrics", out var lyrProp)
                        && (lyrProp.ValueKind == JsonValueKind.True || lyrProp.ValueKind == JsonValueKind.False))
                    {
                        cfg.Settings.Lyrics = lyrProp.GetBoolean();
                    }

                    string? artlistFormat = GetStringParam(paramsEl, "artlistFormat");
                    if (!string.IsNullOrWhiteSpace(artlistFormat)) cfg.Settings.ArtlistFormat = artlistFormat.Trim();

                    string? artlistToken = GetStringParam(paramsEl, "artlistToken");
                    if (artlistToken != null) cfg.Settings.ArtlistToken = artlistToken.Trim();

                    string? musicbedToken = GetStringParam(paramsEl, "musicbedToken");
                    if (musicbedToken != null) cfg.Settings.MusicbedToken = musicbedToken.Trim();

                    _downloaderConfig.Save();
                    return BuildDownloaderStateDto();
                }

                case "downloader:artlistLogin":
                {
                    Task<string?> tokenTask = await _window.Dispatcher.InvokeAsync(() =>
                    {
                        var loginWin = new ZStationStudio.Controls.ArtlistLoginWindow(_window);
                        loginWin.Show();
                        return loginWin.TokenTask;
                    });

                    string? capturedToken = await tokenTask.ConfigureAwait(false);
                    if (string.IsNullOrWhiteSpace(capturedToken))
                    {
                        return new { ok = false, cancelled = true, state = BuildDownloaderStateDto() };
                    }

                    _downloaderConfig.Current.Settings.ArtlistToken = capturedToken.Trim();
                    _downloaderConfig.Save();
                    return new
                    {
                        ok = true,
                        cancelled = false,
                        token = capturedToken.Trim(),
                        state = BuildDownloaderStateDto()
                    };
                }

                case "downloader:browseSaveDir":
                {
                    string? picked = await _window.Dispatcher.InvokeAsync(() =>
                    {
                        var dlg = new Microsoft.Win32.OpenFolderDialog
                        {
                            Title = "Chọn thư mục lưu nhạc & video tải về"
                        };
                        if (Directory.Exists(_downloaderConfig.Current.SaveDirectory))
                        {
                            dlg.InitialDirectory = _downloaderConfig.Current.SaveDirectory;
                        }
                        return dlg.ShowDialog(_window) == true ? dlg.FolderName : null;
                    });

                    if (string.IsNullOrWhiteSpace(picked))
                    {
                        return new { cancelled = true, state = BuildDownloaderStateDto() };
                    }

                    _downloaderConfig.Current.SaveDirectory = picked;
                    _downloaderConfig.Save();
                    return new { cancelled = false, state = BuildDownloaderStateDto() };
                }

                case "downloader:browseTool":
                {
                    string tool = GetStringParam(paramsEl, "tool") ?? "ytdlp";
                    string expectedName = tool == "spotdl" ? "spotdl.exe" : "yt-dlp.exe";
                    string? picked = await _window.Dispatcher.InvokeAsync(() =>
                    {
                        var dlg = new Microsoft.Win32.OpenFileDialog
                        {
                            Title = $"Chọn đường dẫn {expectedName}",
                            Filter = "Executable (*.exe)|*.exe|All files (*.*)|*.*",
                            FileName = expectedName
                        };
                        return dlg.ShowDialog(_window) == true ? dlg.FileName : null;
                    });

                    if (string.IsNullOrWhiteSpace(picked))
                    {
                        return new { cancelled = true, state = BuildDownloaderStateDto() };
                    }

                    if (tool == "spotdl") _downloaderConfig.Current.SpotdlPath = picked;
                    else _downloaderConfig.Current.YtDlpPath = picked;

                    _downloaderConfig.Save();
                    return new { cancelled = false, state = BuildDownloaderStateDto() };
                }

                case "downloader:installTools":
                {
                    await EnsureInitializedAsync().ConfigureAwait(false);
                    var (ok, msg) = await DownloadService.InstallMissingToolsAsync(
                        _downloaderConfig,
                        (logMsg, level) => PushEvent("downloader:log", new { message = logMsg, level }),
                        (pct, statusMsg) => PushEvent("downloader:toolsProgress", new { percent = pct, message = statusMsg })
                    ).ConfigureAwait(false);

                    return new
                    {
                        success = ok,
                        message = msg,
                        state = BuildDownloaderStateDto()
                    };
                }

                case "downloader:start":
                {
                    await EnsureInitializedAsync().ConfigureAwait(false);
                    if (_downloadService.IsDownloading)
                    {
                        return new { success = false, message = "Đang có tiến trình tải chạy." };
                    }

                    string url = (GetStringParam(paramsEl, "url") ?? string.Empty).Trim();
                    if (string.IsNullOrWhiteSpace(url))
                    {
                        return new { success = false, message = "Vui lòng nhập đường dẫn (Spotify / YouTube / Artlist / Musicbed)." };
                    }

                    string sourceParam = (GetStringParam(paramsEl, "source") ?? "auto").ToLowerInvariant();
                    if (sourceParam == "auto")
                    {
                        string low = url.ToLowerInvariant();
                        if (low.Contains("youtube.com") || low.Contains("youtu.be")) sourceParam = "youtube";
                        else if (low.Contains("artlist.io") || low.Contains("/content/music/") || low.Contains("y29udgvudc9") || low.EndsWith(".aac") || low.Contains(".aac?")) sourceParam = "artlist";
                        else if (low.Contains("musicbed.com")) sourceParam = "musicbed";
                        else sourceParam = "spotify";
                    }

                    MediaSource source = sourceParam switch
                    {
                        "youtube" => MediaSource.YouTube,
                        "artlist" => MediaSource.Artlist,
                        "musicbed" => MediaSource.Musicbed,
                        _ => MediaSource.Spotify
                    };

                    string ytMode = GetStringParam(paramsEl, "ytMode") ?? "mp3";
                    string ytQuality = GetStringParam(paramsEl, "ytQuality") ?? "best";
                    string artlistFormat = GetStringParam(paramsEl, "artlistFormat") ?? _downloaderConfig.Current.Settings.ArtlistFormat;
                    string? targetBinId = GetStringParam(paramsEl, "targetBinId");

                    _downloadCts?.Dispose();
                    _downloadCts = new CancellationTokenSource();
                    var ct = _downloadCts.Token;

                    var req = new DownloadRequest
                    {
                        Source = source,
                        Url = url,
                        YouTubeMode = ytMode,
                        YouTubeQuality = ytQuality,
                        ArtlistFormat = artlistFormat,
                        ArtlistOverwrite = _downloaderConfig.Current.Settings.ArtlistOverwrite
                    };

                    _ = Task.Run(async () =>
                    {
                        var startedUtc = DateTime.UtcNow.AddSeconds(-2);
                        bool ok = false;
                        int importedCount = 0;
                        try
                        {
                            ok = await _downloadService.RunDownloadAsync(
                                req,
                                _downloaderConfig.Current,
                                _downloaderConfig.ToolsDirectory,
                                (logMsg, level) => PushEvent("downloader:log", new { message = logMsg, level }),
                                ct).ConfigureAwait(false);

                            if (ok && _downloaderConfig.Current.AutoImportToBin)
                            {
                                importedCount = await AutoImportDownloadedFilesAsync(startedUtc, targetBinId).ConfigureAwait(false);
                                if (importedCount > 0)
                                {
                                    PushEvent("downloader:log", new
                                    {
                                        message = $"Đã tự động thêm {importedCount} file mới vào Z-Station Studio!",
                                        level = "success"
                                    });
                                }
                            }
                        }
                        catch (OperationCanceledException)
                        {
                            PushEvent("downloader:log", new { message = "Đã hủy tác vụ tải xuống.", level = "system" });
                        }
                        catch (Exception ex)
                        {
                            PushEvent("downloader:log", new { message = $"Lỗi: {ex.Message}", level = "error" });
                        }
                        finally
                        {
                            PushEvent("downloader:done", new { success = ok, importedCount });
                        }
                    });

                    return new { success = true };
                }

                case "downloader:cancel":
                {
                    _downloadCts?.Cancel();
                    _downloadService.CancelCurrent();
                    return new { ok = true };
                }

                case "downloader:openSaveDir":
                {
                    string dir = _downloaderConfig.Current.SaveDirectory;
                    if (!string.IsNullOrWhiteSpace(dir))
                    {
                        Directory.CreateDirectory(dir);
                        Process.Start(new ProcessStartInfo("explorer.exe", $"\"{dir}\"") { UseShellExecute = true });
                    }
                    return new { ok = true };
                }

                default:
                    return new { ok = true };
            }
        }

        private async Task RefreshLibraryFromDiskAsync()
        {
            if (_dataManager.Settings.VirtualFolders.Any(v => !string.IsNullOrWhiteSpace(v.LinkedPath)))
            {
                await _dataManager.SyncAllLinkedFoldersAsync(_allFiles, autoOnly: false).ConfigureAwait(false);
            }

            List<string> allPathsToCheck;
            lock (_indexLock)
            {
                allPathsToCheck = _allFiles
                    .Select(f => f.FilePath)
                    .Where(p => !string.IsNullOrWhiteSpace(p))
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList();
            }

            var deadBag = new ConcurrentBag<string>();
            await Task.Run(() =>
            {
                Parallel.ForEach(allPathsToCheck, new ParallelOptions { MaxDegreeOfParallelism = 32 }, p =>
                {
                    try
                    {
                        string? root = Path.GetPathRoot(p);
                        if (!string.IsNullOrEmpty(root) && Directory.Exists(root) && !File.Exists(p))
                        {
                            deadBag.Add(p);
                        }
                    }
                    catch
                    {
                    }
                });
            }).ConfigureAwait(false);

            if (!deadBag.IsEmpty)
            {
                var deadSet = new HashSet<string>(deadBag, StringComparer.OrdinalIgnoreCase);
                lock (_indexLock)
                {
                    _allFiles.RemoveAll(f => deadSet.Contains(f.FilePath) || deadSet.Contains(f.FilePathNorm));
                }
                foreach (var vf in _dataManager.Settings.VirtualFolders.ToList())
                {
                    vf.Files.RemoveAll(f => deadSet.Contains(f));
                }
                foreach (string dead in deadSet)
                {
                    _dataManager.Settings.Tags.Remove(dead);
                    _dataManager.Settings.Tags.Remove(dead.Replace('/', '\\'));
                }
                _dataManager.ScheduleSaveSettings();
                _ = _dataManager.SaveLibraryIndexCacheAsync(_allFiles);
            }

            if (!string.IsNullOrEmpty(_audioPlayer.CurrentFilePath) && !File.Exists(_audioPlayer.CurrentFilePath))
            {
                _audioPlayer.Stop();
            }

            lock (_indexLock)
            {
                RebuildIndexLocked();
            }
        }

        private async Task GenerateThumbAndNotifyAsync(SfxItem item, bool allowCloudHydrate = false)
        {
            try
            {
                bool wasCloud = item.IsCloudOnly;
                await _videoPreview.EnsureThumbnailAsync(item, allowCloudHydrate).ConfigureAwait(false);
                if (_disposed) return;

                bool isNowCloud = VideoPreviewService.IsCloudPlaceholder(item.FilePath);
                if (item.IsCloudOnly != isNowCloud || wasCloud != isNowCloud)
                {
                    item.IsCloudOnly = isNowCloud;
                    PushEvent("media:cloudStatus", new { filePath = item.FilePath, isCloudOnly = isNowCloud });
                }

                await _window.Dispatcher.InvokeAsync(() =>
                {
                    string thumbPath = _videoPreview.GetThumbnailFilePath(item.FilePath);
                    long v = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                    string? thumbUrl = null;

                    if (File.Exists(thumbPath))
                    {
                        thumbUrl = BuildMediaUrl("thumb", item.FilePath, v);
                    }
                    else if (!isNowCloud && item.IsImage && WebImageExtensions.Contains(item.Extension) && File.Exists(item.FilePath))
                    {
                        thumbUrl = BuildMediaUrl("file", item.FilePath, v);
                    }

                    if (!string.IsNullOrEmpty(thumbUrl))
                    {
                        PushEvent("media:thumbReady", new
                        {
                            filePath = item.FilePath,
                            thumbUrl,
                            resolutionBadge = item.ResolutionBadge,
                            duration = item.Duration,
                            durationText = item.DurationText
                        });
                    }
                }, DispatcherPriority.Background);
            }
            catch
            {
            }
        }

        private async Task GenerateStripAndNotifyAsync(SfxItem item, bool allowCloudHydrate = false)
        {
            try
            {
                await _videoPreview.EnsureScrubStripAsync(item, allowCloudHydrate).ConfigureAwait(false);
                if (_disposed) return;

                string stripPath = _videoPreview.GetScrubStripFilePath(item.FilePath);
                if (File.Exists(stripPath))
                {
                    long v = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                    PushEvent("media:stripReady", new
                    {
                        filePath = item.FilePath,
                        stripUrl = BuildMediaUrl("strip", item.FilePath, v)
                    });
                }
            }
            catch
            {
            }
        }

        private void StartNativeFileDragOut(List<string> filePaths, bool useTrim)
        {
            try
            {
                var compatiblePaths = new List<string>();

                if (useTrim && filePaths.Count == 1 && _audioPlayer.HasSelection)
                {
                    string src = filePaths[0];
                    string? trimmed = _audioPlayer.ExportTrimmedWav(src, _audioPlayer.InPosition, _audioPlayer.OutPosition);
                    if (!string.IsNullOrEmpty(trimmed) && File.Exists(trimmed))
                    {
                        compatiblePaths.Add(trimmed);
                    }
                }

                if (compatiblePaths.Count == 0)
                {
                    foreach (string path in filePaths)
                    {
                        string compat = _audioPlayer.EnsureDragCompatibleFile(path);
                        if (!string.IsNullOrEmpty(compat) && File.Exists(compat))
                        {
                            compatiblePaths.Add(compat);
                        }
                    }
                }

                if (compatiblePaths.Count > 0)
                {
                    var data = new DataObject(DataFormats.FileDrop, compatiblePaths.ToArray());
                    DragDrop.DoDragDrop(_window, data, DragDropEffects.Copy);
                }
            }
            catch (Exception ex)
            {
                Debug.WriteLine($"StartNativeFileDragOut error: {ex.Message}");
            }
        }

        private AppStateDto BuildAppState()
        {
            List<SfxItem> itemsSnapshot;
            List<VirtualFolderNode> rootsSnapshot;
            lock (_indexLock)
            {
                itemsSnapshot = _allFiles.ToList();
                rootsSnapshot = _rootFolders.ToList();
            }

            var tagCounts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            foreach (var item in itemsSnapshot)
            {
                foreach (string tag in item.Tags)
                {
                    if (string.IsNullOrWhiteSpace(tag)) continue;
                    tagCounts[tag] = tagCounts.TryGetValue(tag, out int c) ? c + 1 : 1;
                }
            }

            foreach (string knownTag in _dataManager.GetAllUniqueTags(itemsSnapshot))
            {
                if (!string.IsNullOrWhiteSpace(knownTag) && !tagCounts.ContainsKey(knownTag))
                {
                    tagCounts[knownTag] = 0;
                }
            }

            var tagList = tagCounts
                .OrderByDescending(kv => kv.Value)
                .ThenBy(kv => kv.Key, StringComparer.OrdinalIgnoreCase)
                .Select(kv => new TagSummaryDto { Name = kv.Key, Count = kv.Value })
                .ToList();

            return new AppStateDto
            {
                Version = _updateService.GetCurrentVersion(),
                AlwaysOnTop = _dataManager.Settings.AlwaysOnTop,
                AutoPreview = _dataManager.Settings.AutoPreview,
                Volume = _audioPlayer.Volume,
                IsMuted = _audioPlayer.IsMuted,
                IsLooping = _audioPlayer.IsLooping,
                UiScaleMode = string.IsNullOrWhiteSpace(_dataManager.Settings.UiScaleMode) ? "auto" : _dataManager.Settings.UiScaleMode,
                UiZoomFactor = _dataManager.Settings.UiZoomFactor,
                SettingsSaveDelaySeconds = _dataManager.GetSettingsSaveDelaySeconds(),
                EffectiveZoomFactor = _effectiveZoomFactor,
                DisplayLabel = _displayLabel,
                DisplayDpiPercent = _displayDpiPercent,
                CacheSizeText = GetCachedCacheSizeText(itemsSnapshot.Count),
                HasUpdateAvailable = _lastUpdateCheck?.IsUpdateAvailable == true,
                LatestVersion = _lastUpdateCheck?.LatestManifest?.Version,
                ReleaseNotes = _lastUpdateCheck?.LatestManifest?.ReleaseNotes,
                TotalFiles = itemsSnapshot.Count,
                UntaggedCount = itemsSnapshot.Count(f => f.Tags.Count == 0),
                AllTags = tagList,
                Bins = rootsSnapshot.Select(MapBinNode).ToList()
            };
        }

        private string _cachedCacheSizeText = "0 KB";
        private DateTime _cacheSizeLastUtc = DateTime.MinValue;
        private int _cacheSizeRefreshing = 0;

        private string GetCachedCacheSizeText(int itemCount)
        {
            if ((DateTime.UtcNow - _cacheSizeLastUtc).TotalSeconds >= 60
                && Interlocked.CompareExchange(ref _cacheSizeRefreshing, 1, 0) == 0)
            {
                _ = Task.Run(() =>
                {
                    try
                    {
                        var stats = _dataManager.GetCacheStats(itemCount);
                        string nextText = FormatCacheBytes(stats.TotalBytes);
                        bool changed = !string.Equals(_cachedCacheSizeText, nextText, StringComparison.Ordinal);
                        _cachedCacheSizeText = nextText;
                        _cacheSizeLastUtc = DateTime.UtcNow;
                        if (changed)
                        {
                            PushEvent("cache:sizeUpdated", new { cacheSizeText = nextText });
                        }
                    }
                    catch { }
                    finally
                    {
                        Interlocked.Exchange(ref _cacheSizeRefreshing, 0);
                    }
                });
            }
            return _cachedCacheSizeText;
        }

        private QueryResultDto RunQuery(QueryParamsDto q)
        {
            List<SfxItem> itemsSnapshot;
            List<VirtualFolderNode> rootsSnapshot;
            lock (_indexLock)
            {
                itemsSnapshot = _allFiles.ToList();
                rootsSnapshot = _rootFolders.ToList();
            }

            string rawQuery = (q.Search ?? string.Empty).Trim();
            string[] queryTerms = string.IsNullOrEmpty(rawQuery)
                ? Array.Empty<string>()
                : SearchNormalizer.Normalize(rawQuery).Split(' ', StringSplitOptions.RemoveEmptyEntries);

            var wantedNormTags = (q.Tags ?? new List<string>())
                .Where(t => !string.IsNullOrWhiteSpace(t))
                .Select(SearchNormalizer.Normalize)
                .Distinct(StringComparer.Ordinal)
                .ToList();

            string mediaTypeFilter = string.IsNullOrWhiteSpace(q.MediaType) ? "all" : q.MediaType.ToLowerInvariant();
            string keyModeFilter = string.IsNullOrWhiteSpace(q.KeyMode) ? "all" : q.KeyMode.ToLowerInvariant();
            bool hasKeyFilter = (q.KeyRoot.HasValue && q.KeyRoot.Value >= 0 && q.KeyRoot.Value < 12)
                || keyModeFilter == "major"
                || keyModeFilter == "minor";
            bool hasSearchOrTagFilter = queryTerms.Length > 0
                || wantedNormTags.Count > 0
                || q.UntaggedOnly
                || mediaTypeFilter != "all"
                || hasKeyFilter;

            HashSet<string>? allowedFiles = null;
            var visibleSubfolders = new List<VirtualFolderNode>();
            var breadcrumb = new List<BreadcrumbSegmentDto>
            {
                new() { Id = null, Name = "Thư viện gốc" }
            };

            if (!string.IsNullOrWhiteSpace(q.FolderId))
            {
                var pathNodes = new List<VirtualFolderNode>();
                var target = FindNodeWithPath(rootsSnapshot, q.FolderId, pathNodes);
                if (target != null)
                {
                    foreach (var seg in pathNodes)
                    {
                        breadcrumb.Add(new BreadcrumbSegmentDto { Id = seg.Id, Name = seg.Name });
                    }

                    allowedFiles = q.IncludeSubfolders ? target.AllDescendantFiles : target.DirectFiles;

                    if (!q.IncludeSubfolders && target.Children.Count > 0)
                    {
                        visibleSubfolders = queryTerms.Length > 0
                            ? target.Children
                                .Where(c => SearchNormalizer.MatchesAllTerms(SearchNormalizer.Normalize(c.Name), queryTerms))
                                .ToList()
                            : target.Children.ToList();
                    }
                }
            }
            else if (!q.IncludeSubfolders && !hasSearchOrTagFilter && rootsSnapshot.Count > 0)
            {
                visibleSubfolders = rootsSnapshot.ToList();
                var allFolderFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var rf in rootsSnapshot)
                {
                    allFolderFiles.UnionWith(rf.AllDescendantFiles);
                }
                allowedFiles = new HashSet<string>(
                    itemsSnapshot.Select(x => x.FilePathNorm).Where(p => !allFolderFiles.Contains(p)),
                    StringComparer.OrdinalIgnoreCase);
            }

            var scoped = itemsSnapshot
                .Where(item => allowedFiles == null || allowedFiles.Contains(item.FilePathNorm))
                .ToList();

            int totalCount = scoped.Count;

            var preKeyFiltered = scoped.Where(item =>
            {
                if (q.UntaggedOnly && item.Tags.Count > 0) return false;

                if (mediaTypeFilter != "all")
                {
                    bool matchType = mediaTypeFilter switch
                    {
                        "audio" => item.IsAudio,
                        "video" => item.IsVideo,
                        "image" => item.IsImage,
                        "design" => item.IsDesign,
                        _ => true
                    };
                    if (!matchType) return false;
                }

                if (wantedNormTags.Count > 0)
                {
                    var itemNormTags = item.NormalizedTags;
                    if (q.TagLogicAnd)
                    {
                        if (!wantedNormTags.All(wt => itemNormTags.Contains(wt))) return false;
                    }
                    else
                    {
                        if (!wantedNormTags.Any(wt => itemNormTags.Contains(wt))) return false;
                    }
                }

                if (queryTerms.Length > 0 && !SearchNormalizer.MatchesAllTerms(item.SearchNormalized, queryTerms))
                {
                    return false;
                }

                return true;
            }).ToList();

            var keyCounts = new int[12];
            int detectedKeyCount = 0;
            int unanalyzedLocalAudioCount = 0;
            foreach (var item in preKeyFiltered)
            {
                if (!item.IsAudio) continue;
                if (item.MusicalKeyRoot >= 0 && item.MusicalKeyRoot < 12)
                {
                    detectedKeyCount++;
                    bool modeMatchesForCount = keyModeFilter == "all"
                        || string.IsNullOrEmpty(item.MusicalKeyMode)
                        || string.Equals(item.MusicalKeyMode, keyModeFilter, StringComparison.OrdinalIgnoreCase);
                    if (modeMatchesForCount)
                    {
                        keyCounts[item.MusicalKeyRoot]++;
                    }
                }
                else if (!item.IsCloudOnly && !_keyService.HasCacheEntry(item.FilePath))
                {
                    unanalyzedLocalAudioCount++;
                }
            }

            IEnumerable<SfxItem> filtered = preKeyFiltered;
            if (hasKeyFilter)
            {
                int wantedRoot = (q.KeyRoot.HasValue && q.KeyRoot.Value >= 0 && q.KeyRoot.Value < 12) ? q.KeyRoot.Value : -1;
                filtered = preKeyFiltered.Where(item =>
                {
                    if (!item.IsAudio || item.MusicalKeyRoot < 0) return false;

                    if (wantedRoot < 0)
                    {
                        return string.Equals(item.MusicalKeyMode, keyModeFilter, StringComparison.OrdinalIgnoreCase);
                    }

                    bool exactRoot = item.MusicalKeyRoot == wantedRoot;
                    if (keyModeFilter == "all")
                    {
                        if (exactRoot) return true;
                        if (q.IncludeRelativeKey)
                        {
                            int relMinor = (wantedRoot + 9) % 12;
                            int relMajor = (wantedRoot + 3) % 12;
                            return (item.MusicalKeyRoot == relMinor && string.Equals(item.MusicalKeyMode, "minor", StringComparison.OrdinalIgnoreCase))
                                || (item.MusicalKeyRoot == relMajor && string.Equals(item.MusicalKeyMode, "major", StringComparison.OrdinalIgnoreCase));
                        }
                        return false;
                    }

                    bool itemModeMatches = string.IsNullOrEmpty(item.MusicalKeyMode)
                        || string.Equals(item.MusicalKeyMode, keyModeFilter, StringComparison.OrdinalIgnoreCase);
                    if (exactRoot && itemModeMatches) return true;

                    if (q.IncludeRelativeKey)
                    {
                        if (keyModeFilter == "major")
                        {
                            int relMinor = (wantedRoot + 9) % 12;
                            return item.MusicalKeyRoot == relMinor
                                && string.Equals(item.MusicalKeyMode, "minor", StringComparison.OrdinalIgnoreCase);
                        }
                        if (keyModeFilter == "minor")
                        {
                            int relMajor = (wantedRoot + 3) % 12;
                            return item.MusicalKeyRoot == relMajor
                                && string.Equals(item.MusicalKeyMode, "major", StringComparison.OrdinalIgnoreCase);
                        }
                    }

                    return false;
                });
            }

            IEnumerable<SfxItem> sorted = (q.SortBy ?? "name").ToLowerInvariant() switch
            {
                "folder" => q.SortDesc
                    ? filtered.OrderByDescending(x => x.FolderName).ThenBy(x => x.FileName)
                    : filtered.OrderBy(x => x.FolderName).ThenBy(x => x.FileName),
                "created" => q.SortDesc
                    ? filtered.OrderByDescending(x => x.CreatedDate).ThenBy(x => x.FileName)
                    : filtered.OrderBy(x => x.CreatedDate).ThenBy(x => x.FileName),
                "duration" => q.SortDesc
                    ? filtered.OrderByDescending(x => x.Duration)
                    : filtered.OrderBy(x => x.Duration),
                "format" => q.SortDesc
                    ? filtered.OrderByDescending(x => x.Extension).ThenBy(x => x.FileName)
                    : filtered.OrderBy(x => x.Extension).ThenBy(x => x.FileName),
                "size" => q.SortDesc
                    ? filtered.OrderByDescending(x => x.FileSize)
                    : filtered.OrderBy(x => x.FileSize),
                _ => q.SortDesc
                    ? filtered.OrderByDescending(x => x.FileName)
                    : filtered.OrderBy(x => x.FileName)
            };

            var itemDtos = sorted.Select(MapMediaItem).ToList();

            return new QueryResultDto
            {
                Items = itemDtos,
                Subfolders = visibleSubfolders.Select(MapBinNode).ToList(),
                TotalCount = totalCount,
                FilteredCount = itemDtos.Count,
                UntaggedCount = itemsSnapshot.Count(f => f.Tags.Count == 0),
                KeyCounts = keyCounts,
                DetectedKeyCount = detectedKeyCount,
                UnanalyzedLocalAudioCount = unanalyzedLocalAudioCount,
                Breadcrumb = breadcrumb
            };
        }

        private int StartKeyAnalysis(string? folderId, bool includeSubfolders)
        {
            try { _keyAnalyzeCts?.Cancel(); } catch { }
            var cts = new CancellationTokenSource();
            _keyAnalyzeCts = cts;

            List<SfxItem> candidates;
            lock (_indexLock)
            {
                HashSet<string>? allowedFiles = null;
                if (!string.IsNullOrWhiteSpace(folderId))
                {
                    var pathNodes = new List<VirtualFolderNode>();
                    var target = FindNodeWithPath(_rootFolders, folderId, pathNodes);
                    if (target != null)
                    {
                        allowedFiles = includeSubfolders ? target.AllDescendantFiles : target.DirectFiles;
                    }
                }

                candidates = _allFiles
                    .Where(item =>
                        item.IsAudio
                        && item.MusicalKeyRoot < 0
                        && !item.IsCloudOnly
                        && !_keyService.HasCacheEntry(item.FilePath)
                        && (allowedFiles == null || allowedFiles.Contains(item.FilePathNorm)))
                    .ToList();
            }

            if (candidates.Count == 0)
            {
                PushEvent("keys:done", new { processed = 0, total = 0, detected = 0, cancelled = false });
                return 0;
            }

            int total = candidates.Count;
            _ = Task.Run(() =>
            {
                int processed = 0;
                int detected = 0;
                long lastPushMs = 0;
                bool cancelled = false;

                PushEvent("keys:progress", new { processed = 0, total, detected = 0, isRunning = true });

                try
                {
                    var opts = new ParallelOptions
                    {
                        MaxDegreeOfParallelism = Math.Max(1, Math.Min(4, Environment.ProcessorCount / 2)),
                        CancellationToken = cts.Token
                    };

                    Parallel.ForEach(candidates, opts, item =>
                    {
                        cts.Token.ThrowIfCancellationRequested();

                        if (item.IsCloudOnly || VideoPreviewService.IsCloudPlaceholder(item.FilePath))
                        {
                            item.IsCloudOnly = true;
                            Interlocked.Increment(ref processed);
                            return;
                        }

                        var info = MusicalKeyService.AnalyzeLocalAudioFile(item.FilePath, cts.Token);
                        _keyService.SetCached(item.FilePath, info, item.FileSize);

                        if (info.IsValid)
                        {
                            item.MusicalKeyRoot = info.Root;
                            item.MusicalKeyMode = info.Mode;
                            Interlocked.Increment(ref detected);
                        }

                        int doneNow = Interlocked.Increment(ref processed);
                        long nowMs = Environment.TickCount64;
                        long prevMs = Interlocked.Read(ref lastPushMs);
                        if (doneNow == total || nowMs - prevMs >= 200)
                        {
                            if (Interlocked.CompareExchange(ref lastPushMs, nowMs, prevMs) == prevMs || doneNow == total)
                            {
                                PushEvent("keys:progress", new
                                {
                                    processed = doneNow,
                                    total,
                                    detected = Volatile.Read(ref detected),
                                    isRunning = true
                                });
                            }
                        }
                    });
                }
                catch (OperationCanceledException)
                {
                    cancelled = true;
                }
                finally
                {
                    _keyService.SaveCache();
                    try
                    {
                        _dataManager.Settings.MusicalKeys ??= new Dictionary<string, string>();
                        if (_keyService.ExportToSettings(_dataManager.Settings.MusicalKeys) > 0)
                        {
                            _dataManager.ScheduleSaveSettings();
                        }
                    }
                    catch { }
                    if (!_disposed)
                    {
                        PushEvent("keys:done", new
                        {
                            processed = Volatile.Read(ref processed),
                            total,
                            detected = Volatile.Read(ref detected),
                            cancelled
                        });
                    }
                }
            }, cts.Token);

            return total;
        }

        private MediaItemDto MapMediaItem(SfxItem item)
        {
            string mediaType = item.IsVideo ? "video" : (item.IsImage ? "image" : (item.IsDesign ? "design" : "audio"));

            bool hasThumb = false;
            string? thumbUrl = null;
            bool hasStrip = false;
            string? stripUrl = null;
            string? previewUrl = null;

            if (!item.IsAudio && !string.IsNullOrWhiteSpace(item.FilePath))
            {
                string thumbPath = _videoPreview.GetThumbnailFilePath(item.FilePath);
                if (File.Exists(thumbPath))
                {
                    hasThumb = true;
                    thumbUrl = BuildMediaUrl("thumb", item.FilePath);
                }

                if (item.IsVideo)
                {
                    string stripPath = _videoPreview.GetScrubStripFilePath(item.FilePath);
                    if (File.Exists(stripPath))
                    {
                        hasStrip = true;
                        stripUrl = BuildMediaUrl("strip", item.FilePath);
                    }
                    if (WebVideoExtensions.Contains(Path.GetExtension(item.FilePath)))
                    {
                        previewUrl = BuildMediaUrl("file", item.FilePath, allowHydrate: true);
                    }
                }
                else if (item.IsImage && WebImageExtensions.Contains(Path.GetExtension(item.FilePath)))
                {
                    previewUrl = BuildMediaUrl("file", item.FilePath, allowHydrate: true);
                }
            }

            return new MediaItemDto
            {
                FilePath = item.FilePath,
                FileName = item.FileName,
                BaseName = item.BaseName,
                RelativePath = item.RelativePath,
                Extension = item.Extension,
                FolderName = item.FolderName,
                FileSize = item.FileSize,
                FileSizeText = item.FileSizeText,
                CreatedDate = item.CreatedDate != DateTime.MinValue ? item.CreatedDate.ToString("O") : string.Empty,
                CreatedDateText = item.CreatedDateText,
                Duration = item.Duration,
                DurationText = item.DurationText,
                MediaType = mediaType,
                ResolutionBadge = item.ResolutionBadge,
                IsCloudOnly = item.IsCloudOnly,
                MusicalKeyRoot = item.MusicalKeyRoot,
                MusicalKeyMode = item.MusicalKeyMode,
                MusicalKeyLabel = item.MusicalKeyLabel,
                Tags = item.Tags.ToList(),
                ThumbUrl = thumbUrl,
                StripUrl = stripUrl,
                PreviewUrl = previewUrl,
                HasThumb = hasThumb,
                HasStrip = hasStrip
            };
        }

        private CacheStatsDto BuildCacheStatsDto()
        {
            int count;
            lock (_indexLock)
            {
                count = _allFiles.Count;
            }
            var stats = _dataManager.GetCacheStats(count);
            string totalText = FormatCacheBytes(stats.TotalBytes);
            _cachedCacheSizeText = totalText;
            _cacheSizeLastUtc = DateTime.UtcNow;
            PushEvent("cache:sizeUpdated", new { cacheSizeText = totalText });
            return new CacheStatsDto
            {
                ActiveCacheDirectory = stats.ActiveCacheDirectory,
                IsCustomDirectory = stats.IsCustomDirectory,
                WaveformFileCount = stats.WaveformFileCount,
                WaveformBytes = stats.WaveformBytes,
                WaveformSizeText = FormatCacheBytes(stats.WaveformBytes),
                VideoFileCount = stats.VideoFileCount,
                VideoBytes = stats.VideoBytes,
                VideoSizeText = FormatCacheBytes(stats.VideoBytes),
                IndexEntryCount = stats.IndexEntryCount,
                IndexBytes = stats.IndexBytes,
                IndexSizeText = FormatCacheBytes(stats.IndexBytes),
                TotalBytes = stats.TotalBytes,
                TotalSizeText = totalText
            };
        }

        private TagFileStatsDto BuildTagFileStatsDto()
        {
            List<SfxItem> snapshot;
            lock (_indexLock)
            {
                snapshot = _allFiles.ToList();
            }
            var info = _dataManager.GetTagFileStats(snapshot);
            return new TagFileStatsDto
            {
                FilePath = info.FilePath,
                Exists = info.Exists,
                FileSizeBytes = info.FileSizeBytes,
                FileSizeText = FormatCacheBytes(info.FileSizeBytes),
                LastModifiedText = info.Exists && info.LastModified != DateTime.MinValue
                    ? info.LastModified.ToString("dd/MM/yyyy HH:mm")
                    : "--",
                UniqueTagCount = info.UniqueTagCount,
                TaggedFileCount = info.TaggedFileCount,
                TotalImportedFiles = info.TotalImportedFiles,
                UntaggedFileCount = info.UntaggedFileCount,
                BinCount = info.BinCount,
                BackupFileCount = info.BackupFileCount,
                BackupDirectory = _dataManager.GetTagBackupsDir()
            };
        }

        private object BuildDownloaderStateDto()
        {
            var cfg = _downloaderConfig.Current;
            var tools = DownloadService.GetToolsStatus(cfg, _downloaderConfig.ToolsDirectory);
            return new
            {
                saveDirectory = cfg.SaveDirectory,
                spotdlPath = cfg.SpotdlPath,
                ytDlpPath = cfg.YtDlpPath,
                apiToken = cfg.ApiToken,
                apiPort = _downloaderApiServer?.Port ?? 5500,
                autoImportToBin = cfg.AutoImportToBin,
                isDownloading = _downloadService.IsDownloading,
                settings = new
                {
                    format = cfg.Settings.Format,
                    bitrate = cfg.Settings.Bitrate,
                    overwrite = cfg.Settings.Overwrite,
                    lyrics = cfg.Settings.Lyrics,
                    restrict = cfg.Settings.Restrict,
                    artlistFormat = cfg.Settings.ArtlistFormat,
                    artlistToken = cfg.Settings.ArtlistToken,
                    musicbedToken = cfg.Settings.MusicbedToken
                },
                toolStatus = new
                {
                    ytDlpOk = tools.YtDlpOk,
                    ytDlpPath = tools.YtDlpPath,
                    spotdlOk = tools.SpotdlOk,
                    spotdlPath = tools.SpotdlPath,
                    ffmpegOk = tools.FfmpegOk,
                    ffmpegPath = tools.FfmpegPath,
                    toolsDir = tools.ToolsDir
                }
            };
        }

        private async Task<int> AutoImportDownloadedFilesAsync(DateTime startedUtc, string? targetBinId)
        {
            string saveDir = _downloaderConfig.Current.SaveDirectory;
            if (string.IsNullOrWhiteSpace(saveDir) || !Directory.Exists(saveDir)) return 0;

            var mediaExts = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                ".mp3", ".wav", ".flac", ".ogg", ".aac", ".m4a", ".opus", ".wma",
                ".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi"
            };

            var recentFiles = Directory.EnumerateFiles(saveDir, "*.*", SearchOption.TopDirectoryOnly)
                .Where(f => mediaExts.Contains(Path.GetExtension(f)))
                .Where(f => File.GetLastWriteTimeUtc(f) >= startedUtc)
                .ToList();

            if (recentFiles.Count == 0) return 0;

            var added = await _dataManager.ImportAudioFilesAsync(recentFiles, _allFiles, targetBinId).ConfigureAwait(false);
            lock (_indexLock)
            {
                RebuildIndexLocked();
            }
            PushEvent("library:changed", BuildAppState());
            return added.Count > 0 ? added.Count : recentFiles.Count;
        }

        private static readonly ConcurrentDictionary<string, (bool Exists, DateTime CheckedUtc)> _linkValidityCache
            = new(StringComparer.OrdinalIgnoreCase);

        private static bool CheckLinkValidNonBlocking(string? linkedPath)
        {
            if (string.IsNullOrWhiteSpace(linkedPath)) return true;

            if (_linkValidityCache.TryGetValue(linkedPath, out var entry))
            {
                if ((DateTime.UtcNow - entry.CheckedUtc).TotalSeconds < 60)
                {
                    return entry.Exists;
                }
                // Refresh expired entry asynchronously without blocking UI thread
                _linkValidityCache[linkedPath] = (entry.Exists, DateTime.UtcNow);
                string pathCopy = linkedPath;
                _ = Task.Run(() =>
                {
                    bool ok = false;
                    try { ok = Directory.Exists(pathCopy); } catch { }
                    _linkValidityCache[pathCopy] = (ok, DateTime.UtcNow);
                });
                return entry.Exists;
            }

            // First time seen: assume true immediately and verify in background so UI never freezes on cloud drives
            _linkValidityCache[linkedPath] = (true, DateTime.UtcNow);
            string firstPath = linkedPath;
            _ = Task.Run(() =>
            {
                bool ok = false;
                try { ok = Directory.Exists(firstPath); } catch { }
                _linkValidityCache[firstPath] = (ok, DateTime.UtcNow);
            });
            return true;
        }

        private static BinNodeDto MapBinNode(VirtualFolderNode node)
        {
            bool isLinkValid = CheckLinkValidNonBlocking(node.LinkedPath);
            return new BinNodeDto
            {
                Id = node.Id,
                Name = node.Name,
                ParentId = node.ParentId,
                LinkedPath = node.LinkedPath,
                IsLinkValid = isLinkValid,
                AutoSync = node.AutoSync,
                IsOpen = node.IsExpanded,
                DirectCount = node.DirectCount,
                TotalCount = node.TotalCount,
                Children = node.Children.Select(MapBinNode).ToList()
            };
        }

        private PlayerStateDto BuildPlayerStateDto(SfxItem? loadedItem)
        {
            string? currentPath = _audioPlayer.CurrentFilePath ?? loadedItem?.FilePath;
            double dur = _audioPlayer.TotalDuration > 0
                ? _audioPlayer.TotalDuration
                : (loadedItem?.Duration ?? 0);

            float[]? peaks = !string.IsNullOrEmpty(currentPath)
                && string.Equals(_lastWaveformPath, currentPath, StringComparison.OrdinalIgnoreCase)
                ? _lastWaveformPeaks
                : null;

            return new PlayerStateDto
            {
                FilePath = currentPath,
                IsPlaying = _audioPlayer.IsPlaying,
                CurrentTime = _audioPlayer.CurrentTime,
                Duration = dur,
                Peaks = peaks,
                InSec = _audioPlayer.InPosition,
                OutSec = _audioPlayer.OutPosition
            };
        }

        private void OnAudioPositionChanged(double currentSec, double totalSec)
        {
            if (_disposed) return;

            long now = Environment.TickCount64;
            if (now - _lastPositionPushTicks < 30) return;
            _lastPositionPushTicks = now;

            PushEvent("player:position", new
            {
                currentTime = currentSec,
                duration = totalSec
            });
        }

        private void OnAudioPlaybackStopped()
        {
            if (_disposed) return;
            PushEvent("player:stopped", new { });
        }

        private void OnAudioWaveformReady(string path, float[] peaks, double duration)
        {
            if (_disposed) return;
            _lastWaveformPath = path;
            _lastWaveformPeaks = peaks;
            PushEvent("player:waveform", new
            {
                filePath = path,
                peaks,
                duration
            });
        }

        private async Task CheckForUpdateSilentlyOnStartupAsync()
        {
            try
            {
                await Task.Delay(2500).ConfigureAwait(false);
                if (_disposed) return;

                var res = await _updateService.CheckForUpdateAsync().ConfigureAwait(false);
                if (res.IsSuccess)
                {
                    _lastUpdateCheck = res;
                    PushEvent("update:status", new
                    {
                        hasUpdateAvailable = res.IsUpdateAvailable,
                        latestVersion = res.LatestManifest?.Version
                    });
                }
            }
            catch
            {
            }
        }

        private void SetupDropboxWatcher()
        {
            DisposeWatchers();

            try
            {
                string syncFile = DataManager.DropboxSyncFile;
                string? syncDir = Path.GetDirectoryName(syncFile);
                string syncName = Path.GetFileName(syncFile);
                if (!string.IsNullOrWhiteSpace(syncDir) && Directory.Exists(syncDir) && !string.IsNullOrWhiteSpace(syncName))
                {
                    var tagWatcher = new FileSystemWatcher(syncDir, syncName)
                    {
                        IncludeSubdirectories = false,
                        NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.FileName | NotifyFilters.Size
                    };
                    tagWatcher.Changed += OnTagSyncFileChangedFromDropbox;
                    tagWatcher.Created += OnTagSyncFileChangedFromDropbox;
                    tagWatcher.Renamed += OnTagSyncFileChangedFromDropbox;
                    tagWatcher.EnableRaisingEvents = true;
                    _folderWatchers.Add(tagWatcher);
                }
            }
            catch
            {
            }
        }

        private void OnTagSyncFileChangedFromDropbox(object sender, FileSystemEventArgs e)
        {
            if (_disposed) return;
            if (_dataManager.HasPendingSettingsSave) return;
            if ((DateTime.UtcNow - _dataManager.LastLocalSaveUtc).TotalSeconds < 3.5) return;

            _ = _window.Dispatcher.BeginInvoke(() =>
            {
                if (_disposed) return;
                if (_tagSyncDebounceTimer == null)
                {
                    _tagSyncDebounceTimer = new DispatcherTimer
                    {
                        Interval = TimeSpan.FromMilliseconds(1200)
                    };
                    _tagSyncDebounceTimer.Tick += async (_, _) =>
                    {
                        _tagSyncDebounceTimer.Stop();
                        if (_disposed) return;
                        if (_dataManager.HasPendingSettingsSave) return;
                        if ((DateTime.UtcNow - _dataManager.LastLocalSaveUtc).TotalSeconds < 3.5) return;

                        try
                        {
                            bool ok = await _dataManager.SyncWithDropboxMasterAsync(_allFiles).ConfigureAwait(false);
                            if (ok && !_disposed)
                            {
                                lock (_indexLock)
                                {
                                    RebuildIndexLocked();
                                }
                                PushEvent("library:changed", BuildAppState());
                            }
                        }
                        catch
                        {
                        }
                    };
                }

                _tagSyncDebounceTimer.Stop();
                _tagSyncDebounceTimer.Start();
            });
        }

        private void DisposeWatchers()
        {
            foreach (var w in _folderWatchers)
            {
                try
                {
                    w.EnableRaisingEvents = false;
                    w.Dispose();
                }
                catch
                {
                }
            }
            _folderWatchers.Clear();
        }

        private void SendResponse(BridgeResponse response)
        {
            if (_disposed) return;
            string payloadJson = JsonSerializer.Serialize(response, BridgeJson.Options);
            _ = _window.Dispatcher.BeginInvoke(() =>
            {
                if (_disposed) return;
                try
                {
                    _webView.PostWebMessageAsJson(payloadJson);
                }
                catch
                {
                }
            });
        }

        private void PushEvent(string eventName, object? payload)
        {
            if (_disposed) return;
            string payloadJson = JsonSerializer.Serialize(new BridgeEvent
            {
                Event = eventName,
                Payload = payload
            }, BridgeJson.Options);

            _ = _window.Dispatcher.BeginInvoke(() =>
            {
                if (_disposed) return;
                try
                {
                    _webView.PostWebMessageAsJson(payloadJson);
                }
                catch
                {
                }
            });
        }

        private static VirtualFolderNode? FindNodeWithPath(
            IEnumerable<VirtualFolderNode> nodes,
            string id,
            List<VirtualFolderNode> path)
        {
            foreach (var node in nodes)
            {
                path.Add(node);
                if (string.Equals(node.Id, id, StringComparison.Ordinal))
                {
                    return node;
                }
                var found = FindNodeWithPath(node.Children, id, path);
                if (found != null)
                {
                    return found;
                }
                path.RemoveAt(path.Count - 1);
            }
            return null;
        }

        private static string BuildMediaUrl(string kind, string filePath, long? cacheBust = null, bool allowHydrate = false)
        {
            string url = $"{MediaHostPrefix}{kind}?p={Uri.EscapeDataString(filePath)}";
            if (allowHydrate) url += "&hydrate=1";
            return cacheBust.HasValue ? $"{url}&v={cacheBust.Value}" : url;
        }

        private static string? ExtractQueryParam(string query, string key)
        {
            if (string.IsNullOrEmpty(query)) return null;
            string trimmed = query.StartsWith('?') ? query[1..] : query;
            foreach (string part in trimmed.Split('&', StringSplitOptions.RemoveEmptyEntries))
            {
                int eq = part.IndexOf('=');
                if (eq <= 0) continue;
                string k = Uri.UnescapeDataString(part[..eq]);
                if (string.Equals(k, key, StringComparison.Ordinal))
                {
                    return Uri.UnescapeDataString(part[(eq + 1)..]);
                }
            }
            return null;
        }

        private static string GetMediaMimeType(string ext) => ext.ToLowerInvariant() switch
        {
            ".png" => "image/png",
            ".jpg" or ".jpeg" => "image/jpeg",
            ".webp" => "image/webp",
            ".gif" => "image/gif",
            ".bmp" => "image/bmp",
            ".svg" => "image/svg+xml",
            ".mp4" or ".m4v" => "video/mp4",
            ".mov" => "video/quicktime",
            ".webm" => "video/webm",
            ".mkv" => "video/x-matroska",
            ".avi" => "video/x-msvideo",
            _ => "application/octet-stream"
        };

        private static string FormatCacheBytes(long bytes)
        {
            if (bytes <= 0) return "0 KB";
            double kb = bytes / 1024.0;
            if (kb < 1024.0) return $"{kb:0.0} KB";
            double mb = kb / 1024.0;
            if (mb < 1024.0) return $"{mb:0.00} MB";
            double gb = mb / 1024.0;
            return $"{gb:0.00} GB";
        }

        private static string? GetStringParam(JsonElement? el, string name)
        {
            if (!el.HasValue || el.Value.ValueKind != JsonValueKind.Object) return null;
            if (el.Value.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.String)
            {
                return prop.GetString();
            }
            return null;
        }

        private static bool GetBoolParam(JsonElement? el, string name, bool fallback = false)
        {
            if (!el.HasValue || el.Value.ValueKind != JsonValueKind.Object) return fallback;
            if (el.Value.TryGetProperty(name, out var prop))
            {
                if (prop.ValueKind == JsonValueKind.True) return true;
                if (prop.ValueKind == JsonValueKind.False) return false;
            }
            return fallback;
        }

        private static double GetDoubleParam(JsonElement? el, string name, double fallback = 0)
        {
            if (!el.HasValue || el.Value.ValueKind != JsonValueKind.Object) return fallback;
            if (el.Value.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.Number)
            {
                return prop.GetDouble();
            }
            return fallback;
        }

        private static List<string> GetStringListParam(JsonElement? el, string name)
        {
            var list = new List<string>();
            if (!el.HasValue || el.Value.ValueKind != JsonValueKind.Object) return list;
            if (el.Value.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in prop.EnumerateArray())
                {
                    if (item.ValueKind == JsonValueKind.String)
                    {
                        string? s = item.GetString();
                        if (!string.IsNullOrEmpty(s)) list.Add(s);
                    }
                }
            }
            return list;
        }

        private static T? GetSubParam<T>(JsonElement? el, string name) where T : class
        {
            if (!el.HasValue || el.Value.ValueKind != JsonValueKind.Object) return null;
            if (el.Value.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.Object)
            {
                return JsonSerializer.Deserialize<T>(prop.GetRawText(), BridgeJson.Options);
            }
            return null;
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;

            try
            {
                _webView.WebResourceRequested -= OnWebResourceRequested;
                _webView.WebMessageReceived -= OnWebMessageReceived;
            }
            catch
            {
            }

            _audioPlayer.PositionChanged -= OnAudioPositionChanged;
            _audioPlayer.PlaybackStopped -= OnAudioPlaybackStopped;
            _audioPlayer.WaveformReady -= OnAudioWaveformReady;

            _tagSyncDebounceTimer?.Stop();
            DisposeWatchers();

            _downloadCts?.Cancel();
            _downloadCts?.Dispose();
            _keyAnalyzeCts?.Cancel();
            _keyAnalyzeCts?.Dispose();
            _downloadService.CancelCurrent();
            _downloaderApiServer?.Dispose();

            _dataManager.Settings.AlwaysOnTop = _window.Topmost;
            _dataManager.Settings.Volume = _audioPlayer.Volume;
            _dataManager.Settings.IsMuted = _audioPlayer.IsMuted;
            _dataManager.Settings.IsLooping = _audioPlayer.IsLooping;
            _dataManager.SaveSettingsNow();

            _audioPlayer.Stop();
            _audioPlayer.Dispose();
            _initGate.Dispose();
        }
    }
}
