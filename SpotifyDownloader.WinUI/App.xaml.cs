using Microsoft.UI.Xaml;
using SpotifyDownloader.WinUI.Services;

namespace SpotifyDownloader.WinUI;

public partial class App : Application
{
    public static Window? MainWindow { get; private set; }
    public static ConfigService ConfigService { get; } = new();
    public static DownloadService DownloadService { get; } = new();
    public static LocalApiServer ApiServer { get; } = new(ConfigService, DownloadService);

    public App()
    {
        InitializeComponent();
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        ConfigService.Load();

        if (LocalApiServer.TryFocusExistingInstance(ConfigService.ConfigDirectory))
        {
            Exit();
            return;
        }

        ApiServer.Start();
        MainWindow = new MainWindow();

        var cmdArgs = Environment.GetCommandLineArgs();
        if (!cmdArgs.Contains("--minimized", StringComparer.OrdinalIgnoreCase))
        {
            MainWindow.Activate();
        }
    }
}
