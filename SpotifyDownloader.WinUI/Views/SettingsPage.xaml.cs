using System.Diagnostics;
using Microsoft.UI;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.ApplicationModel.DataTransfer;
using Windows.Storage.Pickers;
using WinRT.Interop;

namespace SpotifyDownloader.WinUI.Views;

public sealed partial class SettingsPage : Page
{
    private bool _isLoading;

    public SettingsPage()
    {
        InitializeComponent();
        LoadConfigToUi();
    }

    private void LoadConfigToUi()
    {
        _isLoading = true;
        var cfg = App.ConfigService.Current;

        SaveDirBox.Text = cfg.SaveDirectory;
        SpotdlPathBox.Text = cfg.SpotdlPath;
        YtdlpPathBox.Text = cfg.YtDlpPath;
        ApiTokenBox.Text = cfg.ApiToken;
        ArtlistTokenBox.Password = cfg.Settings.ArtlistToken;
        MusicbedTokenBox.Password = cfg.Settings.MusicbedToken;
        StartupToggle.IsOn = App.ConfigService.IsStartupEnabled();

        UpdatePathStatuses();
        _isLoading = false;
    }

    private void UpdatePathStatuses()
    {
        SetStatusBadge(SpotdlStatusText, File.Exists(SpotdlPathBox.Text.Trim()));
        SetStatusBadge(YtdlpStatusText, File.Exists(YtdlpPathBox.Text.Trim()));
    }

    private static void SetStatusBadge(TextBlock target, bool exists)
    {
        if (exists)
        {
            target.Text = "● Hợp lệ";
            target.Foreground = new SolidColorBrush(Colors.LightGreen);
        }
        else
        {
            target.Text = "● Chưa tìm thấy file";
            target.Foreground = new SolidColorBrush(Colors.IndianRed);
        }
    }

    private static string CleanPath(string raw) => raw.Trim().Trim('"', '\'');

    private void OnPathLostFocus(object sender, RoutedEventArgs e)
    {
        if (_isLoading) return;

        SaveDirBox.Text = CleanPath(SaveDirBox.Text);
        SpotdlPathBox.Text = CleanPath(SpotdlPathBox.Text);
        YtdlpPathBox.Text = CleanPath(YtdlpPathBox.Text);

        App.ConfigService.Current.SaveDirectory = SaveDirBox.Text;
        App.ConfigService.Current.SpotdlPath = SpotdlPathBox.Text;
        App.ConfigService.Current.YtDlpPath = YtdlpPathBox.Text;
        App.ConfigService.Save();

        UpdatePathStatuses();
    }

    private void OnTokenLostFocus(object sender, RoutedEventArgs e)
    {
        if (_isLoading) return;

        App.ConfigService.Current.Settings.ArtlistToken = ArtlistTokenBox.Password.Trim();
        App.ConfigService.Current.Settings.MusicbedToken = MusicbedTokenBox.Password.Trim();
        App.ConfigService.Save();
    }

    private async void OnBrowseSaveDirClick(object sender, RoutedEventArgs e)
    {
        var picker = new FolderPicker();
        picker.FileTypeFilter.Add("*");
        InitializePicker(picker);

        var folder = await picker.PickSingleFolderAsync();
        if (folder is not null)
        {
            SaveDirBox.Text = folder.Path;
            App.ConfigService.Current.SaveDirectory = folder.Path;
            App.ConfigService.Save();
        }
    }

    private void OnOpenSaveDirClick(object sender, RoutedEventArgs e)
    {
        var dir = SaveDirBox.Text.Trim();
        if (Directory.Exists(dir))
        {
            Process.Start(new ProcessStartInfo { FileName = dir, UseShellExecute = true });
        }
    }

    private async void OnBrowseSpotdlClick(object sender, RoutedEventArgs e)
    {
        var path = await PickExeAsync();
        if (path is not null)
        {
            SpotdlPathBox.Text = path;
            App.ConfigService.Current.SpotdlPath = path;
            App.ConfigService.Save();
            UpdatePathStatuses();
        }
    }

    private async void OnBrowseYtdlpClick(object sender, RoutedEventArgs e)
    {
        var path = await PickExeAsync();
        if (path is not null)
        {
            YtdlpPathBox.Text = path;
            App.ConfigService.Current.YtDlpPath = path;
            App.ConfigService.Save();
            UpdatePathStatuses();
        }
    }

    private static async Task<string?> PickExeAsync()
    {
        var picker = new FileOpenPicker();
        picker.FileTypeFilter.Add(".exe");
        picker.FileTypeFilter.Add("*");
        InitializePicker(picker);

        var file = await picker.PickSingleFileAsync();
        return file?.Path;
    }

    private static void InitializePicker(object picker)
    {
        if (App.MainWindow is not null)
        {
            var hwnd = WindowNative.GetWindowHandle(App.MainWindow);
            InitializeWithWindow.Initialize(picker, hwnd);
        }
    }

    private void OnCopyApiTokenClick(object sender, RoutedEventArgs e)
    {
        if (string.IsNullOrEmpty(ApiTokenBox.Text)) return;

        var pkg = new DataPackage();
        pkg.SetText(ApiTokenBox.Text);
        Clipboard.SetContent(pkg);

        CopyTokenButton.Content = "Đã chép";
        DispatcherQueue.TryEnqueue(async () =>
        {
            await Task.Delay(1500);
            CopyTokenButton.Content = "Sao chép";
        });
    }

    private void OnStartupToggled(object sender, RoutedEventArgs e)
    {
        if (_isLoading) return;
        App.ConfigService.SetStartupEnabled(StartupToggle.IsOn);
    }
}
