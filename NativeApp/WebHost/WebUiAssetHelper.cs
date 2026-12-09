using System;
using System.IO;
using System.Linq;
using System.Reflection;

namespace ZStationStudio.WebHost
{
    public static class WebUiAssetHelper
    {
        private const string ResourcePrefixForward = "wwwroot/";
        private const string ResourcePrefixBackward = "wwwroot\\";

        public static string ExtractEmbeddedWebUi()
        {
            var asm = Assembly.GetExecutingAssembly();
            string versionToken = asm.ManifestModule.ModuleVersionId.ToString("N")[..12];

            string webUiRoot = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Z-Station_Studio",
                "WebUI");

            string targetDir = Path.Combine(webUiRoot, versionToken);
            string indexPath = Path.Combine(targetDir, "index.html");
            string stampPath = Path.Combine(targetDir, ".extracted.ok");

            string[] resourceNames = asm.GetManifestResourceNames()
                .Where(n => n.StartsWith(ResourcePrefixForward, StringComparison.OrdinalIgnoreCase)
                         || n.StartsWith(ResourcePrefixBackward, StringComparison.OrdinalIgnoreCase))
                .ToArray();

            if (resourceNames.Length == 0)
            {
                string? fallback = FindDevDistDirectory();
                if (!string.IsNullOrEmpty(fallback))
                {
                    return fallback;
                }

                throw new InvalidOperationException(
                    "Không tìm thấy tài nguyên giao diện nhúng (wwwroot/index.html) trong tệp thực thi.");
            }

            if (!File.Exists(stampPath) || !File.Exists(indexPath))
            {
                Directory.CreateDirectory(targetDir);
                string normalizedTargetRoot = Path.GetFullPath(targetDir)
                    .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                    + Path.DirectorySeparatorChar;

                foreach (string resName in resourceNames)
                {
                    string rel = resName.StartsWith(ResourcePrefixForward, StringComparison.OrdinalIgnoreCase)
                        ? resName[ResourcePrefixForward.Length..]
                        : resName[ResourcePrefixBackward.Length..];

                    rel = rel.Replace('/', Path.DirectorySeparatorChar)
                             .Replace('\\', Path.DirectorySeparatorChar)
                             .TrimStart(Path.DirectorySeparatorChar);

                    if (string.IsNullOrWhiteSpace(rel) || rel.Contains("..", StringComparison.Ordinal))
                    {
                        continue;
                    }

                    string destPath = Path.GetFullPath(Path.Combine(targetDir, rel));
                    if (!destPath.StartsWith(normalizedTargetRoot, StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    string? parentDir = Path.GetDirectoryName(destPath);
                    if (!string.IsNullOrEmpty(parentDir))
                    {
                        Directory.CreateDirectory(parentDir);
                    }

                    using Stream? resStream = asm.GetManifestResourceStream(resName);
                    if (resStream == null) continue;

                    string tempPath = destPath + ".tmp";
                    using (var fs = new FileStream(tempPath, FileMode.Create, FileAccess.Write, FileShare.None))
                    {
                        resStream.CopyTo(fs);
                    }

                    File.Move(tempPath, destPath, overwrite: true);
                }

                if (!File.Exists(indexPath))
                {
                    throw new InvalidOperationException("Giải nén WebUI thất bại: thiếu index.html.");
                }

                File.WriteAllText(stampPath, versionToken);
            }

            PruneOldVersions(webUiRoot, versionToken);
            return targetDir;
        }

        private static string? FindDevDistDirectory()
        {
            try
            {
                var dir = new DirectoryInfo(AppContext.BaseDirectory);
                for (int i = 0; i < 6 && dir != null; i++)
                {
                    string candidate = Path.Combine(dir.FullName, "frontend", "dist");
                    if (File.Exists(Path.Combine(candidate, "index.html")))
                    {
                        return candidate;
                    }
                    dir = dir.Parent;
                }
            }
            catch
            {
            }

            return null;
        }

        private static void PruneOldVersions(string webUiRoot, string keepToken)
        {
            try
            {
                if (!Directory.Exists(webUiRoot)) return;
                foreach (string dir in Directory.GetDirectories(webUiRoot))
                {
                    string name = Path.GetFileName(dir);
                    if (!string.Equals(name, keepToken, StringComparison.OrdinalIgnoreCase))
                    {
                        try
                        {
                            Directory.Delete(dir, recursive: true);
                        }
                        catch
                        {
                        }
                    }
                }
            }
            catch
            {
            }
        }
    }
}
