using System.Text.Json.Serialization;

namespace SpotifyDownloader.WinUI.Models;

public sealed class AppConfig
{
    [JsonPropertyName("spotdl_path")]
    public string SpotdlPath { get; set; } = string.Empty;

    [JsonPropertyName("yt_dlp_path")]
    public string YtDlpPath { get; set; } = string.Empty;

    [JsonPropertyName("save_directory")]
    public string SaveDirectory { get; set; } = string.Empty;

    [JsonPropertyName("language")]
    public string Language { get; set; } = "vi";

    [JsonPropertyName("api_token")]
    public string ApiToken { get; set; } = string.Empty;

    [JsonPropertyName("musicbed_cookies")]
    public Dictionary<string, string>? MusicbedCookies { get; set; }

    [JsonPropertyName("settings")]
    public DownloadSettings Settings { get; set; } = new();
}

public sealed class DownloadSettings
{
    [JsonPropertyName("format")]
    public string Format { get; set; } = "mp3";

    [JsonPropertyName("bitrate")]
    public string Bitrate { get; set; } = "auto";

    [JsonPropertyName("overwrite")]
    public string Overwrite { get; set; } = "skip";

    [JsonPropertyName("lyrics")]
    public bool Lyrics { get; set; } = true;

    [JsonPropertyName("restrict")]
    public bool Restrict { get; set; } = false;

    [JsonPropertyName("explicit")]
    public bool Explicit { get; set; } = false;

    [JsonPropertyName("artlist_format")]
    public string ArtlistFormat { get; set; } = "aac";

    [JsonPropertyName("artlist_overwrite")]
    public string ArtlistOverwrite { get; set; } = "skip";

    [JsonPropertyName("artlist_token")]
    public string ArtlistToken { get; set; } = string.Empty;

    [JsonPropertyName("musicbed_token")]
    public string MusicbedToken { get; set; } = string.Empty;
}
