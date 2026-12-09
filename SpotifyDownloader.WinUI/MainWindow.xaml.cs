using System.Windows.Input;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using SpotifyDownloader.WinUI.Views;

namespace SpotifyDownloader.WinUI;

public sealed partial class MainWindow : Window
{
    private bool _isExiting;

    public ICommand ShowWindowCommand { get; }

    public MainWindow()
    {
        ShowWindowCommand = new RelayCommand(RestoreFromTray);
        InitializeComponent();

        ExtendsContentIntoTitleBar = true;
        SetTitleBar(AppTitleBar);

        AppWindow.Resize(new Windows.Graphics.SizeInt32(1140, 760));
        AppWindow.Closing += OnAppWindowClosing;
        App.ApiServer.ShowWindowRequested += () => DispatcherQueue.TryEnqueue(RestoreFromTray);

        ContentFrame.Navigate(typeof(DownloaderPage));
    }

    private void OnNavSelectionChanged(NavigationView sender, NavigationViewSelectionChangedEventArgs args)
    {
        if (args.IsSettingsSelected)
        {
            ContentFrame.Navigate(typeof(SettingsPage));
            return;
        }

        if (args.SelectedItemContainer?.Tag is string tag && tag == "downloader")
        {
            ContentFrame.Navigate(typeof(DownloaderPage));
        }
    }

    private void OnAppWindowClosing(AppWindow sender, AppWindowClosingEventArgs args)
    {
        if (_isExiting) return;

        args.Cancel = true;
        AppWindow.Hide();
    }

    private void RestoreFromTray()
    {
        AppWindow.Show();
        Activate();
    }

    private void OnTrayOpenClick(object sender, RoutedEventArgs e) => RestoreFromTray();

    private void OnTrayExitClick(object sender, RoutedEventArgs e)
    {
        _isExiting = true;
        App.ApiServer.Dispose();
        TrayIcon.Dispose();
        Close();
    }

    private sealed class RelayCommand(Action execute) : ICommand
    {
        public event EventHandler? CanExecuteChanged { add { } remove { } }
        public bool CanExecute(object? parameter) => true;
        public void Execute(object? parameter) => execute();
    }
}
