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
using ZStationStudio.Services;

namespace ZStationStudio.Controls
{
    /// <summary>
    /// Artlist sign-in window. By default it launches a real Chrome/Edge window
    /// (dedicated profile) and captures the Bearer Authorization token through the
    /// DevTools Protocol. An embedded WebView2 mode is kept as a fallback.
    /// </summary>
    public sealed class ArtlistLoginWindow : Window
    {
        private const int DwmwaUseImmersiveDarkMode = 20;
        private const int DwmwaUseImmersiveDarkModeFallback = 19;
        private const int DwmwaCaptionColor = 35;
        private const string EmbeddedUrl = "https://artlist.io/royalty-free-music";

        [DllImport("dwmapi.dll", PreserveSig = true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        private readonly WebView2 _webView = new();
        private readonly TextBlock _statusText;
        private readonly TextBlock _externalStatusText;
        private readonly Border _urlBarBorder;
        private readonly Border _externalPanel;
        private readonly Button _switchExternalBtn;
        private readonly TaskCompletionSource<string?> _tcs = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private ArtlistExternalLogin? _externalLogin;
        private bool _captured;
        private bool _embeddedStarted;
        private bool _externalMode = true;

        public Task<string?> TokenTask => _tcs.Task;

        public ArtlistLoginWindow(Window? owner)
        {
            Title = "Đăng nhập Artlist — Tự động lấy Token";
            Width = 720;
            Height = 440;
            MinWidth = 560;
            MinHeight = 340;
            WindowStartupLocation = owner != null ? WindowStartupLocation.CenterOwner : WindowStartupLocation.CenterScreen;
            if (owner != null) Owner = owner;
            Background = new SolidColorBrush(Color.FromRgb(0x12, 0x12, 0x14));

            var root = new Grid();
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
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

            _switchExternalBtn = new Button
            {
                Content = "Mở Chrome/Edge",
                Padding = new Thickness(12, 5, 12, 5),
                Margin = new Thickness(0, 0, 8, 0),
                Background = new SolidColorBrush(Color.FromRgb(0x1E, 0xD7, 0x60)),
                Foreground = Brushes.Black,
                FontWeight = FontWeights.Bold,
                BorderThickness = new Thickness(0),
                Cursor = System.Windows.Input.Cursors.Hand,
                Visibility = Visibility.Collapsed
            };
            _switchExternalBtn.Click += (_, _) => SwitchToExternal();
            DockPanel.SetDock(_switchExternalBtn, Dock.Right);
            headerDock.Children.Add(_switchExternalBtn);

            _statusText = new TextBlock
            {
                Text = "Đang mở trình duyệt để đăng nhập Artlist...",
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

            // Address / Email Verification Link Bar (embedded WebView2 mode only)
            var urlBarBorder = new Border
            {
                Background = new SolidColorBrush(Color.FromRgb(0x14, 0x14, 0x17)),
                BorderBrush = new SolidColorBrush(Color.FromArgb(0x18, 0xFF, 0xFF, 0xFF)),
                BorderThickness = new Thickness(0, 0, 0, 1),
                Padding = new Thickness(14, 7, 14, 7),
                Visibility = Visibility.Collapsed
            };
            _urlBarBorder = urlBarBorder;
            var urlDock = new DockPanel { LastChildFill = true };

            var goBtn = new Button
            {
                Content = "Mở link",
                Padding = new Thickness(12, 4, 12, 4),
                Margin = new Thickness(8, 0, 0, 0),
                Background = new SolidColorBrush(Color.FromRgb(0x1E, 0xD7, 0x60)),
                Foreground = Brushes.Black,
                FontWeight = FontWeights.Bold,
                FontSize = 12,
                BorderThickness = new Thickness(0),
                Cursor = System.Windows.Input.Cursors.Hand
            };
            DockPanel.SetDock(goBtn, Dock.Right);
            urlDock.Children.Add(goBtn);

            var urlBox = new TextBox
            {
                Background = new SolidColorBrush(Color.FromRgb(0x20, 0x20, 0x26)),
                Foreground = Brushes.White,
                CaretBrush = Brushes.White,
                BorderBrush = new SolidColorBrush(Color.FromArgb(0x28, 0xFF, 0xFF, 0xFF)),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(10, 4, 10, 4),
                FontSize = 12,
                VerticalContentAlignment = VerticalAlignment.Center,
                ToolTip = "Dán link xác thực từ Gmail (chuột phải link trong mail → Copy link address) rồi bấm Mở link"
            };
            urlDock.Children.Add(urlBox);

            Action navigateToBox = () =>
            {
                string raw = (urlBox.Text ?? string.Empty).Trim();
                if (string.IsNullOrEmpty(raw)) return;
                if (!raw.StartsWith("http://", StringComparison.OrdinalIgnoreCase) &&
                    !raw.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                {
                    raw = "https://" + raw;
                }
                try
                {
                    _webView.CoreWebView2?.Navigate(raw);
                }
                catch { }
            };
            goBtn.Click += (_, _) => navigateToBox();
            urlBox.KeyDown += (_, ke) =>
            {
                if (ke.Key == System.Windows.Input.Key.Enter)
                {
                    navigateToBox();
                    ke.Handled = true;
                }
            };

            urlBarBorder.Child = urlDock;
            Grid.SetRow(urlBarBorder, 1);
            root.Children.Add(urlBarBorder);

            // External browser status panel (default mode)
            var panelStack = new StackPanel
            {
                VerticalAlignment = VerticalAlignment.Center,
                HorizontalAlignment = HorizontalAlignment.Center,
                MaxWidth = 560,
                Margin = new Thickness(24)
            };

            var extTitle = new TextBlock
            {
                Text = "Đăng nhập Artlist bằng trình duyệt",
                Foreground = Brushes.White,
                FontSize = 18,
                FontWeight = FontWeights.SemiBold,
                HorizontalAlignment = HorizontalAlignment.Center,
                Margin = new Thickness(0, 0, 0, 12)
            };

            _externalStatusText = new TextBlock
            {
                Text = "Đang mở Google Chrome / Microsoft Edge...",
                Foreground = new SolidColorBrush(Color.FromRgb(0xD4, 0xD4, 0xDC)),
                FontSize = 13,
                TextWrapping = TextWrapping.Wrap,
                TextAlignment = TextAlignment.Center,
                LineHeight = 20,
                Margin = new Thickness(0, 0, 0, 10)
            };

            var extHint = new TextBlock
            {
                Text = "Trong cửa sổ Chrome/Edge vừa mở: bấm Sign in (hoặc Start Free Now) → đăng nhập bằng Google, Facebook hoặc email. Không cần tìm hay copy token — app tự bắt khi bạn đăng nhập xong rồi tự đóng cửa sổ. Nếu email có link xác thực, dán trực tiếp vào thanh địa chỉ của trình duyệt đó.",
                Foreground = new SolidColorBrush(Color.FromRgb(0x9A, 0x9A, 0xA6)),
                FontSize = 12.5,
                TextWrapping = TextWrapping.Wrap,
                TextAlignment = TextAlignment.Center,
                LineHeight = 19,
                Margin = new Thickness(0, 0, 0, 18)
            };

            var btnStack = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                HorizontalAlignment = HorizontalAlignment.Center
            };

            var retryExternalBtn = new Button
            {
                Content = "Mở lại trình duyệt",
                Padding = new Thickness(14, 6, 14, 6),
                Background = new SolidColorBrush(Color.FromRgb(0x1E, 0xD7, 0x60)),
                Foreground = Brushes.Black,
                FontWeight = FontWeights.Bold,
                FontSize = 12.5,
                BorderThickness = new Thickness(0),
                Cursor = System.Windows.Input.Cursors.Hand
            };
            retryExternalBtn.Click += (_, _) => StartExternalAsync();

            var useEmbeddedBtn = new Button
            {
                Content = "Dùng cửa sổ nhúng",
                Padding = new Thickness(14, 6, 14, 6),
                Margin = new Thickness(10, 0, 0, 0),
                Background = new SolidColorBrush(Color.FromRgb(0x2A, 0x2A, 0x30)),
                Foreground = Brushes.White,
                FontSize = 12.5,
                BorderThickness = new Thickness(0),
                Cursor = System.Windows.Input.Cursors.Hand
            };
            useEmbeddedBtn.Click += (_, _) => SwitchToEmbeddedAsync();

            btnStack.Children.Add(retryExternalBtn);
            btnStack.Children.Add(useEmbeddedBtn);

            panelStack.Children.Add(extTitle);
            panelStack.Children.Add(_externalStatusText);
            panelStack.Children.Add(extHint);
            panelStack.Children.Add(btnStack);

            _externalPanel = new Border
            {
                Background = new SolidColorBrush(Color.FromRgb(0x12, 0x12, 0x14)),
                Child = panelStack
            };
            Grid.SetRow(_externalPanel, 2);
            root.Children.Add(_externalPanel);

            _webView.DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 18, 18, 20);
            _webView.Visibility = Visibility.Collapsed;
            _webView.NavigationStarting += (_, navArgs) =>
            {
                if (!string.IsNullOrWhiteSpace(navArgs.Uri))
                {
                    urlBox.Text = navArgs.Uri;
                }
            };
            Grid.SetRow(_webView, 2);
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

        private void OnLoaded(object sender, RoutedEventArgs e)
        {
            StartExternalAsync();
        }

        private async void StartExternalAsync()
        {
            try
            {
                if (_captured) return;
                await StopExternalLoginAsync();

                ApplyExternalLayout();
                _statusText.Text = "Đang mở trình duyệt để đăng nhập Artlist...";
                _externalStatusText.Text = "Đang mở Google Chrome / Microsoft Edge...";

                var login = new ArtlistExternalLogin();
                login.StatusChanged += OnExternalStatusChanged;
                _externalLogin = login;

                bool started = await login.StartAsync();
                if (!started || _captured || !ReferenceEquals(_externalLogin, login)) return;

                string? token = await login.TokenTask;
                if (_captured || !ReferenceEquals(_externalLogin, login)) return;
                if (string.IsNullOrWhiteSpace(token)) return;

                _captured = true;
                _tcs.TrySetResult(token);
                _statusText.Text = "Đã lấy Artlist Token thành công! Đang đóng cửa sổ...";
                _externalStatusText.Text = "Đã lấy Artlist Token thành công!";
                Close();
            }
            catch (Exception ex)
            {
                _externalStatusText.Text = $"Lỗi đăng nhập bằng trình duyệt: {ex.Message}";
            }
        }

        private async Task StopExternalLoginAsync()
        {
            ArtlistExternalLogin? old = _externalLogin;
            if (old == null) return;
            _externalLogin = null;
            old.StatusChanged -= OnExternalStatusChanged;
            try { await old.DisposeAsync(); } catch { }
        }

        private void OnExternalStatusChanged(string message)
        {
            try
            {
                Dispatcher.BeginInvoke(() =>
                {
                    if (_captured || !_externalMode) return;
                    _statusText.Text = message;
                    _externalStatusText.Text = message;
                });
            }
            catch { }
        }

        private void ApplyExternalLayout()
        {
            _externalMode = true;
            Width = 720;
            Height = 440;
            MinWidth = 560;
            MinHeight = 340;
            _externalPanel.Visibility = Visibility.Visible;
            _webView.Visibility = Visibility.Collapsed;
            _urlBarBorder.Visibility = Visibility.Collapsed;
            _switchExternalBtn.Visibility = Visibility.Collapsed;
        }

        private async void SwitchToEmbeddedAsync()
        {
            if (_captured) return;
            if (_externalMode)
            {
                await StopExternalLoginAsync();
            }

            _externalMode = false;
            Width = 1040;
            Height = 720;
            MinWidth = 760;
            MinHeight = 520;
            _externalPanel.Visibility = Visibility.Collapsed;
            _webView.Visibility = Visibility.Visible;
            _urlBarBorder.Visibility = Visibility.Visible;
            _switchExternalBtn.Visibility = Visibility.Visible;
            _statusText.Text = "Đăng nhập Artlist — Nếu có mail xác thực, chuột phải link trong mail → Copy link rồi dán vào ô bên dưới.";

            await StartEmbeddedAsync();
        }

        private async void SwitchToExternal()
        {
            if (_captured || _externalMode) return;
            await StopExternalLoginAsync();
            StartExternalAsync();
        }

        private async Task StartEmbeddedAsync()
        {
            if (_embeddedStarted) return;
            _embeddedStarted = true;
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
                core.Navigate(EmbeddedUrl);
            }
            catch (Exception ex)
            {
                _embeddedStarted = false;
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
                if (_externalLogin != null)
                {
                    ArtlistExternalLogin ext = _externalLogin;
                    _externalLogin = null;
                    ext.StatusChanged -= OnExternalStatusChanged;
                    _ = ext.DisposeAsync();
                }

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
