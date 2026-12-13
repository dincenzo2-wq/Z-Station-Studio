using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace ZStationStudio.Controls
{
    /// <summary>
    /// Embedded WebView2 window for signing into the user's own Artlist account.
    /// Automatically captures the Bearer Authorization token from authenticated
    /// Artlist requests (including instant capture if the session is already signed in)
    /// and closes itself as soon as a fresh token is obtained.
    /// </summary>
    public sealed class ArtlistLoginWindow : Window
    {
        private const int DwmwaUseImmersiveDarkMode = 20;
        private const int DwmwaUseImmersiveDarkModeFallback = 19;
        private const int DwmwaCaptionColor = 35;

        [DllImport("dwmapi.dll", PreserveSig = true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        private readonly WebView2 _webView = new();
        private readonly TextBlock _statusText;
        private readonly TaskCompletionSource<string?> _tcs = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private bool _captured;

        public Task<string?> TokenTask => _tcs.Task;

        public ArtlistLoginWindow(Window? owner)
        {
            Title = "Đăng nhập Artlist — Tự động lấy Token";
            Width = 1040;
            Height = 720;
            MinWidth = 760;
            MinHeight = 520;
            WindowStartupLocation = owner != null ? WindowStartupLocation.CenterOwner : WindowStartupLocation.CenterScreen;
            if (owner != null) Owner = owner;
            Background = new SolidColorBrush(Color.FromRgb(0x12, 0x12, 0x14));

            var root = new Grid();
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

            var headerBorder = new Border
            {
                Background = new SolidColorBrush(Color.FromRgb(0x18, 0x18, 0x1C)),
                BorderBrush = new SolidColorBrush(Color.FromArgb(0x22, 0xFF, 0xFF, 0xFF)),
                BorderThickness = new Thickness(0, 0, 0, 1),
                Padding = new Thickness(14, 10, 14, 10)
            };

            var headerDock = new DockPanel { LastChildFill = true };

            var cancelBtn = new Button
            {
                Content = "Đóng",
                Padding = new Thickness(12, 5, 12, 5),
                Background = new SolidColorBrush(Color.FromRgb(0x2A, 0x2A, 0x30)),
                Foreground = Brushes.White,
                BorderThickness = new Thickness(0),
                Cursor = System.Windows.Input.Cursors.Hand
            };
            cancelBtn.Click += (_, _) => Close();
            DockPanel.SetDock(cancelBtn, Dock.Right);
            headerDock.Children.Add(cancelBtn);

            _statusText = new TextBlock
            {
                Text = "Đang mở Artlist... Nếu bạn đã đăng nhập sẵn, Token sẽ tự cập nhật sau vài giây; nếu chưa, hãy đăng nhập tài khoản Artlist của bạn.",
                Foreground = new SolidColorBrush(Color.FromRgb(0xD4, 0xD4, 0xDC)),
                FontSize = 12.5,
                VerticalAlignment = VerticalAlignment.Center,
                TextTrimming = TextTrimming.CharacterEllipsis,
                Margin = new Thickness(0, 0, 12, 0)
            };
            headerDock.Children.Add(_statusText);

            headerBorder.Child = headerDock;
            Grid.SetRow(headerBorder, 0);
            root.Children.Add(headerBorder);

            _webView.DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 18, 18, 20);
            Grid.SetRow(_webView, 1);
            root.Children.Add(_webView);

            Content = root;

            Loaded += OnLoaded;
            Closed += OnClosed;
        }

        protected override void OnSourceInitialized(EventArgs e)
        {
            base.OnSourceInitialized(e);
            try
            {
                IntPtr hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd == IntPtr.Zero) return;
                int useDark = 1;
                if (DwmSetWindowAttribute(hwnd, DwmwaUseImmersiveDarkMode, ref useDark, sizeof(int)) != 0)
                {
                    _ = DwmSetWindowAttribute(hwnd, DwmwaUseImmersiveDarkModeFallback, ref useDark, sizeof(int));
                }
                int captionColor = 0x00141212;
                _ = DwmSetWindowAttribute(hwnd, DwmwaCaptionColor, ref captionColor, sizeof(int));
            }
            catch { }
        }

        private async void OnLoaded(object sender, RoutedEventArgs e)
        {
            try
            {
                string userDataFolder = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Z-Station_Studio",
                    "WebView2Data");
                Directory.CreateDirectory(userDataFolder);

                var env = await CoreWebView2Environment.CreateAsync(
                    browserExecutableFolder: null,
                    userDataFolder: userDataFolder);

                await _webView.EnsureCoreWebView2Async(env);

                var core = _webView.CoreWebView2;
                core.AddWebResourceRequestedFilter("*artlist.io*", CoreWebView2WebResourceContext.All);
                core.WebResourceRequested += OnWebResourceRequested;
                core.Navigate("https://artlist.io/royalty-free-music");
            }
            catch (Exception ex)
            {
                _statusText.Text = $"Không thể khởi tạo trình duyệt đăng nhập: {ex.Message}";
            }
        }

        private void OnWebResourceRequested(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            if (_captured) return;
            try
            {
                string? auth = null;
                try { auth = e.Request.Headers.GetHeader("Authorization"); } catch { }
                if (string.IsNullOrWhiteSpace(auth)) return;

                string trimmed = auth.Trim();
                if (trimmed.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                {
                    trimmed = trimmed[7..].Trim();
                }

                // Artlist JWT tokens start with "eyJ" and are > 40 chars
                if (trimmed.StartsWith("eyJ", StringComparison.Ordinal) && trimmed.Length > 40)
                {
                    _captured = true;
                    _tcs.TrySetResult(trimmed);
                    _ = Dispatcher.BeginInvoke(() =>
                    {
                        _statusText.Text = "Đã lấy Artlist Token thành công! Đang đóng cửa sổ...";
                        Close();
                    });
                }
            }
            catch { }
        }

        private void OnClosed(object? sender, EventArgs e)
        {
            try
            {
                if (_webView.CoreWebView2 != null)
                {
                    _webView.CoreWebView2.WebResourceRequested -= OnWebResourceRequested;
                }
                _webView.Dispose();
            }
            catch { }
            _tcs.TrySetResult(null);
        }
    }
}
