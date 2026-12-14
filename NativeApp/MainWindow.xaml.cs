using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using ZStationStudio.Controls;
using ZStationStudio.WebHost;

namespace ZStationStudio
{
    public readonly record struct DisplayMetrics(
        int PhysicalWidth,
        int PhysicalHeight,
        int DpiPercent,
        string Label,
        double RecommendedZoom);

    public partial class MainWindow : Window
    {
        private const int DwmwaUseImmersiveDarkMode = 20;
        private const int DwmwaUseImmersiveDarkModeFallback = 19;
        private const int DwmwaCaptionColor = 35;
        private const uint MonitorDefaultToNearest = 2;

        [DllImport("dwmapi.dll", PreserveSig = true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MonitorInfo lpmi);

        [StructLayout(LayoutKind.Sequential)]
        private struct RectStruct
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
        private struct MonitorInfo
        {
            public int CbSize;
            public RectStruct RcMonitor;
            public RectStruct RcWork;
            public uint DwFlags;
        }

        private ZStationBridge? _bridge;
        private DispatcherTimer? _monitorDebounceTimer;
        private string _lastMonitorKey = string.Empty;

        public MainWindow()
        {
            InitializeComponent();
            Loaded += MainWindow_Loaded;
            Closing += MainWindow_Closing;
            LocationChanged += MainWindow_MonitorMaybeChanged;
            DpiChanged += MainWindow_DpiChanged;
        }

        public DisplayMetrics GetCurrentDisplayMetrics()
        {
            int physW = 1920;
            int physH = 1080;
            double dpiScale = 1.0;

            try
            {
                var dpi = VisualTreeHelper.GetDpi(this);
                if (dpi.DpiScaleX > 0.1) dpiScale = dpi.DpiScaleX;
            }
            catch { }

            try
            {
                IntPtr hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd != IntPtr.Zero)
                {
                    IntPtr hMon = MonitorFromWindow(hwnd, MonitorDefaultToNearest);
                    if (hMon != IntPtr.Zero)
                    {
                        var mi = new MonitorInfo { CbSize = Marshal.SizeOf<MonitorInfo>() };
                        if (GetMonitorInfo(hMon, ref mi))
                        {
                            int w = Math.Abs(mi.RcMonitor.Right - mi.RcMonitor.Left);
                            int h = Math.Abs(mi.RcMonitor.Bottom - mi.RcMonitor.Top);
                            if (w > 0 && h > 0)
                            {
                                physW = w;
                                physH = h;
                            }
                        }
                    }
                }
            }
            catch { }

            int dpiPct = Math.Max(100, (int)Math.Round(dpiScale * 100.0));
            double logicalW = physW / dpiScale;
            double logicalH = physH / dpiScale;

            // Reference baseline: 2K (2560x1440) @ 100% DPI => 1.00 zoom.
            // FHD (1920x1080 @ 100%) => 0.75 (75%), 4K (3840x2160 @ 100%) => 1.50 (150%),
            // 4K @ 125% DPI => 1.20 (120%), Ultrawide 3440x1440 @ 100% => 1.00 (100%).
            double rawZoom = Math.Min(logicalW / 2560.0, logicalH / 1440.0);
            double recommended = Math.Clamp(Math.Round(rawZoom * 20.0) / 20.0, 0.75, 1.50);

            string tier = physH >= 2000 || physW >= 3600
                ? "4K"
                : physH >= 1350 || physW >= 2400
                    ? "2K"
                    : "FHD";
            string label = $"{tier} · {physW}×{physH}";

            return new DisplayMetrics(physW, physH, dpiPct, label, recommended);
        }

        public DisplayMetrics ApplyWebViewZoom(string mode, double manualZoom, out double effectiveZoom)
        {
            var metrics = GetCurrentDisplayMetrics();
            bool isAuto = !string.Equals(mode, "manual", StringComparison.OrdinalIgnoreCase);
            effectiveZoom = isAuto
                ? metrics.RecommendedZoom
                : Math.Clamp(Math.Round(manualZoom * 100.0) / 100.0, 0.65, 1.75);

            try
            {
                if (StudioWebView.CoreWebView2 != null && Math.Abs(StudioWebView.ZoomFactor - effectiveZoom) > 0.005)
                {
                    StudioWebView.ZoomFactor = effectiveZoom;
                }
            }
            catch { }

            _lastMonitorKey = $"{metrics.PhysicalWidth}x{metrics.PhysicalHeight}@{metrics.DpiPercent}";
            return metrics;
        }

        private void MainWindow_DpiChanged(object sender, DpiChangedEventArgs e)
        {
            ScheduleMonitorCheck();
        }

        private void MainWindow_MonitorMaybeChanged(object? sender, EventArgs e)
        {
            ScheduleMonitorCheck();
        }

        private void ScheduleMonitorCheck()
        {
            if (_bridge == null) return;
            if (_monitorDebounceTimer == null)
            {
                _monitorDebounceTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(160) };
                _monitorDebounceTimer.Tick += (_, _) =>
                {
                    _monitorDebounceTimer.Stop();
                    var m = GetCurrentDisplayMetrics();
                    string key = $"{m.PhysicalWidth}x{m.PhysicalHeight}@{m.DpiPercent}";
                    if (!string.Equals(key, _lastMonitorKey, StringComparison.Ordinal))
                    {
                        _lastMonitorKey = key;
                        _bridge?.OnMonitorMetricsChanged();
                    }
                };
            }
            _monitorDebounceTimer.Stop();
            _monitorDebounceTimer.Start();
        }

        protected override void OnSourceInitialized(EventArgs e)
        {
            base.OnSourceInitialized(e);
            ApplyDarkTitleBar();
        }

        private void ApplyDarkTitleBar()
        {
            try
            {
                IntPtr hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd == IntPtr.Zero) return;

                int useDark = 1;
                if (DwmSetWindowAttribute(hwnd, DwmwaUseImmersiveDarkMode, ref useDark, sizeof(int)) != 0)
                {
                    _ = DwmSetWindowAttribute(hwnd, DwmwaUseImmersiveDarkModeFallback, ref useDark, sizeof(int));
                }

                // COLORREF is 0x00BBGGRR => #121212 = 0x00121212
                int captionColor = 0x00121212;
                _ = DwmSetWindowAttribute(hwnd, DwmwaCaptionColor, ref captionColor, sizeof(int));
            }
            catch
            {
            }
        }

        private async void MainWindow_Loaded(object sender, RoutedEventArgs e)
        {
            try
            {
                StudioWebView.DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 18, 18, 18);

                string userDataFolder = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Z-Station_Studio",
                    "WebView2Data");
                Directory.CreateDirectory(userDataFolder);

                var env = await CoreWebView2Environment.CreateAsync(
                    browserExecutableFolder: null,
                    userDataFolder: userDataFolder);

                await StudioWebView.EnsureCoreWebView2Async(env);

                var core = StudioWebView.CoreWebView2;
                string? devUrl = Environment.GetEnvironmentVariable("ZSTATION_DEV_URL");
                bool isDev = !string.IsNullOrWhiteSpace(devUrl);
#if DEBUG
                isDev = true;
#endif

                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDevToolsEnabled = isDev;
                core.Settings.IsZoomControlEnabled = false;

                _bridge = new ZStationBridge(this, core);
                _bridge.Attach();

                if (!string.IsNullOrWhiteSpace(devUrl))
                {
                    core.Navigate(devUrl);
                }
                else
                {
                    string webUiDir = WebUiAssetHelper.ExtractEmbeddedWebUi();
                    core.SetVirtualHostNameToFolderMapping(
                        "app.zstation.local",
                        webUiDir,
                        CoreWebView2HostResourceAccessKind.Allow);
                    core.Navigate("https://app.zstation.local/index.html");
                }
            }
            catch (WebView2RuntimeNotFoundException)
            {
                ZDialog.Show(
                    "Z-Station Studio cần Microsoft Edge WebView2 Runtime để hiển thị giao diện.\nVui lòng cài đặt Microsoft Edge WebView2 Evergreen Runtime từ Microsoft rồi mở lại ứng dụng.",
                    "Thiếu WebView2 Runtime",
                    ZDialogKind.Error,
                    owner: this);
            }
            catch (Exception ex)
            {
                ZDialog.Show(
                    $"Không thể khởi tạo giao diện WebView2:\n{ex.Message}",
                    "Lỗi khởi tạo",
                    ZDialogKind.Error,
                    owner: this);
            }
        }

        private void MainWindow_Closing(object? sender, CancelEventArgs e)
        {
            _monitorDebounceTimer?.Stop();
            _bridge?.Dispose();
            _bridge = null;
        }
    }
}
