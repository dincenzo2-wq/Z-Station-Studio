using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using Microsoft.Web.WebView2.Core;
using ZStationStudio.Controls;
using ZStationStudio.WebHost;

namespace ZStationStudio
{
    public partial class MainWindow : Window
    {
        private const int DwmwaUseImmersiveDarkMode = 20;
        private const int DwmwaUseImmersiveDarkModeFallback = 19;
        private const int DwmwaCaptionColor = 35;

        [DllImport("dwmapi.dll", PreserveSig = true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        private ZStationBridge? _bridge;

        public MainWindow()
        {
            InitializeComponent();
            Loaded += MainWindow_Loaded;
            Closing += MainWindow_Closing;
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
            _bridge?.Dispose();
            _bridge = null;
        }
    }
}
