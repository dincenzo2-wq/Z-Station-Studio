using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Win32;
using SpotifyDownloader.WinUI.Models;

namespace SpotifyDownloader.WinUI.Services;

public sealed class ConfigService
{
    private const string StartupRegKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string StartupAppName = "SpotifyDownloaderStudio";

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true
    };

    public AppConfig Current { get; private set; } = new();
    public string ConfigDirectory { get; private set; }
    public string ConfigFilePath => Path.Combine(ConfigDirectory, "config.json");

    public ConfigService()
    {
        ConfigDirectory = ResolveConfigDirectory();
    }

    private static string ResolveConfigDirectory()
    {
        var baseDir = AppContext.BaseDirectory;
        if (File.Exists(Path.Combine(baseDir, "config.json")) ||
            File.Exists(Path.Combine(baseDir, "spotdl.exe")))
        {
            return baseDir;
        }

        // Walk up to find workspace root during development (e.g. bin\x64\Debug\...)
        var dir = new DirectoryInfo(baseDir);
        for (int i = 0; i < 6 && dir?.Parent is not null; i++)
        {
            dir = dir.Parent;
            if (File.Exists(Path.Combine(dir.FullName, "config.json")) ||
                File.Exists(Path.Combine(dir.FullName, "spotdl.exe")) ||
                File.Exists(Path.Combine(dir.FullName, "app.py")))
            {
                return dir.FullName;
            }
        }

        return baseDir;
    }

    public AppConfig Load()
    {
        var defaultSpotdl = File.Exists(Path.Combine(ConfigDirectory, "spotdl.exe"))
            ? Path.Combine(ConfigDirectory, "spotdl.exe")
            : string.Empty;

        var defaultYtDlp = File.Exists(Path.Combine(ConfigDirectory, "yt-dlp.exe"))
            ? Path.Combine(ConfigDirectory, "yt-dlp.exe")
            : string.Empty;

        var musicDir = Environment.GetFolderPath(Environment.SpecialFolder.MyMusic);
        if (!Directory.Exists(musicDir))
        {
            musicDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
        }

        if (File.Exists(ConfigFilePath))
        {
            try
            {
                var json = File.ReadAllText(ConfigFilePath);
                var loaded = JsonSerializer.Deserialize<AppConfig>(json, JsonOptions);
                if (loaded is not null)
                {
                    loaded.Settings ??= new DownloadSettings();

                    if (string.IsNullOrWhiteSpace(loaded.ApiToken))
                    {
                        loaded.ApiToken = GenerateToken();
                    }

                    if (!File.Exists(loaded.SpotdlPath) && !string.IsNullOrEmpty(defaultSpotdl))
                    {
                        loaded.SpotdlPath = defaultSpotdl;
                    }

                    if (!File.Exists(loaded.YtDlpPath) && !string.IsNullOrEmpty(defaultYtDlp))
                    {
                        loaded.YtDlpPath = defaultYtDlp;
                    }

                    if (!Directory.Exists(loaded.SaveDirectory) && Directory.Exists(musicDir))
                    {
                        loaded.SaveDirectory = musicDir;
                    }

                    Current = loaded;
                    return Current;
                }
            }
            catch
            {
                // Fallback to defaults if config.json is corrupted
            }
        }

        Current = new AppConfig
        {
            SpotdlPath = defaultSpotdl,
            YtDlpPath = defaultYtDlp,
            SaveDirectory = musicDir,
            Language = "vi",
            ApiToken = GenerateToken(),
            Settings = new DownloadSettings()
        };

        Save();
        return Current;
    }

    public void Save()
    {
        try
        {
            var json = JsonSerializer.Serialize(Current, JsonOptions);
            File.WriteAllText(ConfigFilePath, json);
        }
        catch
        {
            // Ignore write errors in read-only locations
        }
    }

    public bool IsStartupEnabled()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(StartupRegKey, false);
            return key?.GetValue(StartupAppName) is not null;
        }
        catch
        {
            return false;
        }
    }

    public void SetStartupEnabled(bool enabled)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(StartupRegKey, true);
            if (key is null) return;

            if (enabled)
            {
                var exePath = Environment.ProcessPath;
                if (!string.IsNullOrEmpty(exePath))
                {
                    key.SetValue(StartupAppName, $"\"{exePath}\" --minimized");
                }
            }
            else
            {
                key.DeleteValue(StartupAppName, false);
            }
        }
        catch
        {
            // Ignore registry errors
        }
    }

    private static string GenerateToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(12);
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
