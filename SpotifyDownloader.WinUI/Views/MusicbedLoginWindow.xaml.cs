using Microsoft.UI.Xaml;

namespace SpotifyDownloader.WinUI.Views;

public sealed partial class MusicbedLoginWindow : Window
{
    public event Action<bool>? SessionSaved;

    public MusicbedLoginWindow()
    {
        InitializeComponent();
        AppWindow.Resize(new Windows.Graphics.SizeInt32(980, 720));
    }

    private async void OnSaveSessionClick(object sender, RoutedEventArgs e)
    {
        try
        {
            await LoginWebView.EnsureCoreWebView2Async();
            var cookies = await LoginWebView.CoreWebView2.CookieManager.GetCookiesAsync("https://www.musicbed.com");
            var dict = new Dictionary<string, string>();
            foreach (var c in cookies)
            {
                dict[c.Name] = c.Value;
            }

            if (dict.Count > 0)
            {
                App.ConfigService.Current.MusicbedCookies = dict;
                App.ConfigService.Save();
                SessionSaved?.Invoke(true);
            }
            else
            {
                SessionSaved?.Invoke(false);
            }
        }
        catch
        {
            SessionSaved?.Invoke(false);
        }

        Close();
    }
}
