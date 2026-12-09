using System.Diagnostics;
using System.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using SpotifyDownloader.WinUI.Services;
using Windows.ApplicationModel.DataTransfer;
using Windows.System;

namespace SpotifyDownloader.WinUI.Views;

public sealed partial class DownloaderPage : Page
{
    private readonly StringBuilder _logBuilder = new();
    private MediaSource _currentSource = MediaSource.Spotify;
    private bool _isLoadingSettings;

    public DownloaderPage()
    {
        InitializeComponent();
        LoadSettingsToUi();
        UpdateMusicbedStatusUi();
        App.ApiServer.ExternalLogReceived += (msg, level) => DispatcherQueue.TryEnqueue(() => AppendLog(msg, level));
        AppendLog($"Hệ thống WinUI 3 Studio đã sẵn sàng (Extension API: http://127.0.0.1:{App.ApiServer.Port}).", "system");
    }

    private void LoadSettingsToUi()
    {
        _isLoadingSettings = true;
        var s = App.ConfigService.Current.Settings;

        SelectComboByTag(SpotFormatBox, s.Format);
        SelectComboByTag(SpotBitrateBox, s.Bitrate);
        SelectComboByTag(SpotOverwriteBox, s.Overwrite);
        ChkLyrics.IsChecked = s.Lyrics;
        ChkRestrict.IsChecked = s.Restrict;
        ChkExplicit.IsChecked = s.Explicit;
        SelectComboByTag(ArtlistFormatBox, s.ArtlistFormat);
        SelectComboByTag(ArtlistOverwriteBox, s.ArtlistOverwrite);

        _isLoadingSettings = false;
    }

    private static void SelectComboByTag(ComboBox combo, string tag)
    {
        foreach (var item in combo.Items.OfType<ComboBoxItem>())
        {
            if (string.Equals(item.Tag?.ToString(), tag, StringComparison.OrdinalIgnoreCase))
            {
                combo.SelectedItem = item;
                return;
            }
        }
    }

    private void OnSourceChanged(SelectorBar sender, SelectorBarSelectionChangedEventArgs args)
    {
        if (sender.SelectedItem?.Tag is not string tag) return;

        _currentSource = tag switch
        {
            "youtube" => MediaSource.YouTube,
            "artlist" => MediaSource.Artlist,
            "musicbed" => MediaSource.Musicbed,
            _ => MediaSource.Spotify
        };

        SpotifyAdvPanel.Visibility = _currentSource == MediaSource.Spotify ? Visibility.Visible : Visibility.Collapsed;
        YouTubeAdvPanel.Visibility = _currentSource == MediaSource.YouTube ? Visibility.Visible : Visibility.Collapsed;
        ArtlistAdvPanel.Visibility = _currentSource == MediaSource.Artlist ? Visibility.Visible : Visibility.Collapsed;
        MusicbedLoginBanner.Visibility = _currentSource == MediaSource.Musicbed ? Visibility.Visible : Visibility.Collapsed;

        switch (_currentSource)
        {
            case MediaSource.YouTube:
                UrlLabel.Text = "LIÊN KẾT YOUTUBE (VIDEO, SHORTS, PLAYLIST)";
                UrlTextBox.PlaceholderText = "https://www.youtube.com/watch?v=...";
                break;
            case MediaSource.Artlist:
                UrlLabel.Text = "LIÊN KẾT ARTLIST (BÀI HÁT / HIỆU ỨNG SFX)";
                UrlTextBox.PlaceholderText = "https://artlist.io/royalty-free-music/song/...";
                break;
            case MediaSource.Musicbed:
                UrlLabel.Text = "LIÊN KẾT MUSICBED (BÀI HÁT)";
                UrlTextBox.PlaceholderText = "https://www.musicbed.com/songs/...";
                break;
            default:
                UrlLabel.Text = "LIÊN KẾT SPOTIFY (BÀI HÁT, PLAYLIST, ALBUM, NGHỆ SĨ)";
                UrlTextBox.PlaceholderText = "https://open.spotify.com/track/...";
                break;
        }
    }

    private void OnUrlTextChanged(object sender, TextChangedEventArgs e)
    {
        var val = UrlTextBox.Text.Trim();
        ClearUrlButton.Visibility = string.IsNullOrEmpty(val) ? Visibility.Collapsed : Visibility.Visible;

        var lower = val.ToLowerInvariant();
        if (lower.Contains("youtube.com") || lower.Contains("youtu.be"))
        {
            if (_currentSource != MediaSource.YouTube) SourceSelector.SelectedItem = TabYouTube;
        }
        else if (lower.Contains("spotify.com"))
        {
            if (_currentSource != MediaSource.Spotify) SourceSelector.SelectedItem = TabSpotify;
        }
        else if (lower.Contains("artlist.io"))
        {
            if (_currentSource != MediaSource.Artlist) SourceSelector.SelectedItem = TabArtlist;
        }
        else if (lower.Contains("musicbed.com"))
        {
            if (_currentSource != MediaSource.Musicbed) SourceSelector.SelectedItem = TabMusicbed;
        }
    }

    private void OnUrlKeyDown(object sender, KeyRoutedEventArgs e)
    {
        if (e.Key == VirtualKey.Enter)
        {
            e.Handled = true;
            OnDownloadClick(sender, new RoutedEventArgs());
        }
    }

    private async void OnPasteUrlClick(object sender, RoutedEventArgs e)
    {
        var content = Clipboard.GetContent();
        if (content.Contains(StandardDataFormats.Text))
        {
            var text = await content.GetTextAsync();
            if (!string.IsNullOrWhiteSpace(text))
            {
                UrlTextBox.Text = text.Trim();
                UrlTextBox.Focus(FocusState.Programmatic);
            }
        }
    }

    private void OnClearUrlClick(object sender, RoutedEventArgs e)
    {
        UrlTextBox.Text = string.Empty;
        UrlTextBox.Focus(FocusState.Programmatic);
    }

    private void OnYtModeChanged(object sender, SelectionChangedEventArgs e)
    {
        if (YtModeBox.SelectedItem is ComboBoxItem item && YtQualityBox is not null)
        {
            YtQualityBox.Visibility = item.Tag?.ToString() == "mp4" ? Visibility.Visible : Visibility.Collapsed;
        }
    }

    private void OnSettingChanged(object sender, RoutedEventArgs e)
    {
        if (_isLoadingSettings) return;

        var s = App.ConfigService.Current.Settings;
        s.Format = (SpotFormatBox.SelectedItem as ComboBoxItem)?.Tag?.ToString() ?? "mp3";
        s.Bitrate = (SpotBitrateBox.SelectedItem as ComboBoxItem)?.Tag?.ToString() ?? "auto";
        s.Overwrite = (SpotOverwriteBox.SelectedItem as ComboBoxItem)?.Tag?.ToString() ?? "skip";
        s.Lyrics = ChkLyrics.IsChecked ?? true;
        s.Restrict = ChkRestrict.IsChecked ?? false;
        s.Explicit = ChkExplicit.IsChecked ?? false;
        s.ArtlistFormat = (ArtlistFormatBox.SelectedItem as ComboBoxItem)?.Tag?.ToString() ?? "aac";
        s.ArtlistOverwrite = (ArtlistOverwriteBox.SelectedItem as ComboBoxItem)?.Tag?.ToString() ?? "skip";

        App.ConfigService.Save();
    }

    private void UpdateMusicbedStatusUi()
    {
        var hasCookies = App.ConfigService.Current.MusicbedCookies is { Count: > 0 };
        var hasToken = !string.IsNullOrWhiteSpace(App.ConfigService.Current.Settings.MusicbedToken);
        if (hasCookies || hasToken)
        {
            MusicbedStatusText.Text = "Đã xác thực phiên Musicbed (Hỗ trợ bản Full)";
            MusicbedLogoutBtn.Visibility = hasCookies ? Visibility.Visible : Visibility.Collapsed;
        }
        else
        {
            MusicbedStatusText.Text = "Chưa đăng nhập (Tự tìm bản Full hoặc demo 30s)";
            MusicbedLogoutBtn.Visibility = Visibility.Collapsed;
        }
    }

    private void OnMusicbedLoginClick(object sender, RoutedEventArgs e)
    {
        var loginWin = new MusicbedLoginWindow();
        loginWin.SessionSaved += saved => DispatcherQueue.TryEnqueue(() =>
        {
            UpdateMusicbedStatusUi();
            AppendLog(saved ? "Đã lưu phiên đăng nhập Musicbed thành công!" : "Không lấy được cookie Musicbed.", saved ? "success" : "error");
        });
        loginWin.Activate();
    }

    private void OnMusicbedLogoutClick(object sender, RoutedEventArgs e)
    {
        App.ConfigService.Current.MusicbedCookies = null;
        App.ConfigService.Save();
        UpdateMusicbedStatusUi();
        AppendLog("Đã đăng xuất phiên Musicbed.", "system");
    }

    private async void OnDownloadClick(object sender, RoutedEventArgs e)
    {
        if (App.DownloadService.IsDownloading) return;

        var url = UrlTextBox.Text.Trim();
        if (string.IsNullOrWhiteSpace(url))
        {
            AppendLog("Vui lòng nhập liên kết trước khi tải.", "error");
            return;
        }

        DownloadButton.IsEnabled = false;
        DownloadBtnText.Text = "Đang tải...";
        DownloadProgressBar.Visibility = Visibility.Visible;

        var ytMode = (YtModeBox.SelectedItem as ComboBoxItem)?.Tag?.ToString() ?? "mp3";
        var ytQuality = (YtQualityBox.SelectedItem as ComboBoxItem)?.Tag?.ToString() ?? "best";
        var artFormat = (ArtlistFormatBox.SelectedItem as ComboBoxItem)?.Tag?.ToString() ?? "aac";
        var artOverwrite = (ArtlistOverwriteBox.SelectedItem as ComboBoxItem)?.Tag?.ToString() ?? "skip";

        var req = new DownloadRequest
        {
            Source = _currentSource,
            Url = url,
            YouTubeMode = ytMode,
            YouTubeQuality = ytQuality,
            ArtlistFormat = artFormat,
            ArtlistOverwrite = artOverwrite
        };

        try
        {
            await App.DownloadService.RunDownloadAsync(
                req,
                App.ConfigService.Current,
                App.ConfigService.ConfigDirectory,
                (msg, level) => DispatcherQueue.TryEnqueue(() => AppendLog(msg, level)));
        }
        catch (Exception ex)
        {
            AppendLog($"Lỗi thực thi: {ex.Message}", "error");
        }
        finally
        {
            DownloadButton.IsEnabled = true;
            DownloadBtnText.Text = "Tải Nhạc Ngay";
            DownloadProgressBar.Visibility = Visibility.Collapsed;
        }
    }

    private void OnOpenSaveFolderClick(object sender, RoutedEventArgs e)
    {
        var dir = App.ConfigService.Current.SaveDirectory;
        if (Directory.Exists(dir))
        {
            Process.Start(new ProcessStartInfo { FileName = dir, UseShellExecute = true });
        }
        else
        {
            AppendLog("Thư mục lưu nhạc chưa tồn tại.", "error");
        }
    }

    private void OnCopyLogClick(object sender, RoutedEventArgs e)
    {
        var text = _logBuilder.ToString().Trim();
        if (string.IsNullOrEmpty(text)) return;

        var pkg = new DataPackage();
        pkg.SetText(text);
        Clipboard.SetContent(pkg);

        CopyLogText.Text = "Đã chép";
        DispatcherQueue.TryEnqueue(async () =>
        {
            await Task.Delay(1500);
            CopyLogText.Text = "Copy";
        });
    }

    private void OnClearLogClick(object sender, RoutedEventArgs e)
    {
        _logBuilder.Clear();
        ConsoleTextBlock.Text = string.Empty;
    }

    private void AppendLog(string message, string level)
    {
        var prefix = level switch
        {
            "error" => "[ERR]",
            "success" => "[OK ]",
            "system" => "[SYS]",
            _ => "[LOG]"
        };

        var line = $"{DateTime.Now:HH:mm:ss} {prefix} {message}";
        _logBuilder.AppendLine(line);
        ConsoleTextBlock.Text = _logBuilder.ToString();
        ConsoleScrollViewer.UpdateLayout();
        ConsoleScrollViewer.ChangeView(null, ConsoleScrollViewer.ScrollableHeight, null);
    }
}
