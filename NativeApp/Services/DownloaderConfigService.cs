using System;
using System.IO;
using System.Security.Cryptography;
using System.Text.Json;
using ZStationStudio.Models;

namespace ZStationStudio.Services
{
    public sealed class DownloaderConfigService
    {
        private static readonly JsonSerializerOptions JsonOptions = new()
        {
            WriteIndented = true,
            PropertyNameCaseInsensitive = true
        };

        public DownloaderConfig Current { get; private set; } = new();
        public string ConfigDirectory { get; }
        public string ToolsDirectory { get; }
        public string ConfigFilePath => Path.Combine(ConfigDirectory, "downloader-config.json");

        public DownloaderConfigService()
        {
            ConfigDirectory = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "Z-station");
            ToolsDirectory = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Z-Station_Studio",
                "Tools");

            try { Directory.CreateDirectory(ConfigDirectory); } catch { }
            try { Directory.CreateDirectory(ToolsDirectory); } catch { }
        }

        public DownloaderConfig Load()
        {
            string defaultSpotdl = FindExistingExecutable("spotdl.exe");
            string defaultYtDlp = FindExistingExecutable("yt-dlp.exe");

            string musicDir = Environment.GetFolderPath(Environment.SpecialFolder.MyMusic);
            if (!Directory.Exists(musicDir))
            {
                musicDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
            }
            if (!Directory.Exists(musicDir))
            {
                musicDir = ConfigDirectory;
            }

            if (File.Exists(ConfigFilePath))
            {
                try
                {
                    string json = File.ReadAllText(ConfigFilePath);
                    var loaded = JsonSerializer.Deserialize<DownloaderConfig>(json, JsonOptions);
                    if (loaded is not null)
                    {
                        loaded.Settings ??= new DownloaderSettings();

                        if (string.IsNullOrWhiteSpace(loaded.ApiToken))
                        {
                            loaded.ApiToken = GenerateToken();
                        }

                        if ((string.IsNullOrWhiteSpace(loaded.SpotdlPath) || !File.Exists(loaded.SpotdlPath))
                            && !string.IsNullOrEmpty(defaultSpotdl))
                        {
                            loaded.SpotdlPath = defaultSpotdl;
                        }

                        if ((string.IsNullOrWhiteSpace(loaded.YtDlpPath) || !File.Exists(loaded.YtDlpPath))
                            && !string.IsNullOrEmpty(defaultYtDlp))
                        {
                            loaded.YtDlpPath = defaultYtDlp;
                        }

                        if (string.IsNullOrWhiteSpace(loaded.SaveDirectory) || !Directory.Exists(loaded.SaveDirectory))
                        {
                            loaded.SaveDirectory = musicDir;
                        }

                        Current = loaded;
                        return Current;
                    }
                }
                catch
                {
                }
            }

            Current = new DownloaderConfig
            {
                SpotdlPath = defaultSpotdl,
                YtDlpPath = defaultYtDlp,
                SaveDirectory = musicDir,
                Language = "vi",
                ApiToken = GenerateToken(),
                AutoImportToBin = true,
                Settings = new DownloaderSettings()
            };

            Save();
            return Current;
        }

        public void Save()
        {
            try
            {
                Directory.CreateDirectory(ConfigDirectory);
                string json = JsonSerializer.Serialize(Current, JsonOptions);
                File.WriteAllText(ConfigFilePath, json);
            }
            catch
            {
            }
        }

        public string FindExistingExecutable(string exeName)
        {
            string[] candidates =
            {
                Path.Combine(ToolsDirectory, exeName),
                Path.Combine(AppContext.BaseDirectory, exeName),
                Path.Combine(ConfigDirectory, exeName)
            };

            foreach (string c in candidates)
            {
                if (File.Exists(c)) return c;
            }

            return string.Empty;
        }

        private static string GenerateToken()
        {
            byte[] bytes = RandomNumberGenerator.GetBytes(12);
            return Convert.ToHexString(bytes).ToLowerInvariant();
        }
    }
}
