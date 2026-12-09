using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Z-Station Studio Setup")]
[assembly: AssemblyDescription("Z-Station Studio Automatic Installer (AppData Local Edition)")]
[assembly: AssemblyProduct("Z-Station Studio")]
[assembly: AssemblyVersion("2.0.0.0")]
[assembly: AssemblyFileVersion("2.0.0.0")]

namespace ZStationSetup
{
    [ComImport]
    [Guid("00021401-0000-0000-C000-000000000046")]
    internal class ShellLinkCom { }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("000214F9-0000-0000-C000-000000000046")]
    internal interface IShellLinkW
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszFile, int cch, IntPtr pfd, uint fFlags);
        void GetIDList(out IntPtr ppidl);
        void SetIDList(IntPtr pidl);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszName, int cch);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string pszName);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszDir, int cch);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string pszDir);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszArgs, int cch);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string pszArgs);
        void GetHotkey(out ushort pwHotkey);
        void SetHotkey(ushort wHotkey);
        void GetShowCmd(out int piShowCmd);
        void SetShowCmd(int iShowCmd);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszIconPath, int cch, out int piIcon);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int iIcon);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string pszPathRel, uint dwReserved);
        void Resolve(IntPtr hwnd, uint fFlags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string pszFile);
    }

    public class SetupForm : Form
    {
        private static readonly string InstallDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Z-Station_Studio");

        private readonly Label _titleLabel;
        private readonly Label _subTitleLabel;
        private readonly Label _statusLabel;
        private readonly Panel _progressTrack;
        private readonly Panel _progressFill;
        private readonly bool _silentMode;

        public SetupForm(bool silentMode)
        {
            _silentMode = silentMode;
            Text = "Z-Station Studio Setup";
            Size = new Size(500, 235);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            StartPosition = FormStartPosition.CenterScreen;
            MaximizeBox = false;
            MinimizeBox = false;
            BackColor = Color.FromArgb(15, 23, 42);
            ForeColor = Color.FromArgb(248, 250, 252);

            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { }

            _titleLabel = new Label
            {
                Text = "Z-STATION STUDIO",
                Font = new Font("Segoe UI", 16f, FontStyle.Bold),
                ForeColor = Color.FromArgb(56, 189, 248),
                AutoSize = false,
                Location = new Point(28, 24),
                Size = new Size(440, 34)
            };

            _subTitleLabel = new Label
            {
                Text = "Đang cài đặt vào: " + InstallDir,
                Font = new Font("Segoe UI", 9f, FontStyle.Regular),
                ForeColor = Color.FromArgb(148, 163, 184),
                AutoSize = false,
                Location = new Point(30, 60),
                Size = new Size(440, 22)
            };

            _statusLabel = new Label
            {
                Text = "Đang chuẩn bị giải nén phần mềm...",
                Font = new Font("Segoe UI", 9.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(226, 232, 240),
                AutoSize = false,
                Location = new Point(30, 102),
                Size = new Size(440, 24)
            };

            _progressTrack = new Panel
            {
                Location = new Point(30, 134),
                Size = new Size(424, 12),
                BackColor = Color.FromArgb(30, 41, 59)
            };

            _progressFill = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(10, 12),
                BackColor = Color.FromArgb(14, 165, 233)
            };

            _progressTrack.Controls.Add(_progressFill);
            Controls.Add(_titleLabel);
            Controls.Add(_subTitleLabel);
            Controls.Add(_statusLabel);
            Controls.Add(_progressTrack);

            Shown += async (s, e) => await RunInstallationAsync();
        }

        private void SetProgress(int percent, string message)
        {
            if (InvokeRequired)
            {
                BeginInvoke(new Action(() => SetProgress(percent, message)));
                return;
            }
            int clamped = Math.Max(2, Math.Min(100, percent));
            _progressFill.Width = (int)(_progressTrack.Width * (clamped / 100.0));
            _statusLabel.Text = message;
            Refresh();
        }

        private async Task RunInstallationAsync()
        {
            try
            {
                SetProgress(10, "Đang tạo thư mục AppData\\Local\\Z-Station_Studio...");
                await Task.Delay(150);

                await Task.Run(() =>
                {
                    // Close any running instance inside AppData\Local\Z-Station_Studio so files can be overwritten cleanly
                    try
                    {
                        string targetExeNorm = Path.Combine(InstallDir, "Z-Station_Studio.exe").ToLowerInvariant();
                        foreach (var proc in Process.GetProcessesByName("Z-Station_Studio"))
                        {
                            try
                            {
                                string procPath = proc.MainModule != null ? proc.MainModule.FileName : "";
                                if (!string.IsNullOrEmpty(procPath) && procPath.ToLowerInvariant() == targetExeNorm)
                                {
                                    proc.Kill();
                                    proc.WaitForExit(2000);
                                }
                            }
                            catch { }
                        }
                    }
                    catch { }

                    Directory.CreateDirectory(InstallDir);
                    Directory.CreateDirectory(Path.Combine(InstallDir, "UserData"));
                });

                SetProgress(35, "Đang giải nén phần mềm vào AppData\\Local\\Z-Station_Studio...");

                await Task.Run(() =>
                {
                    var asm = Assembly.GetExecutingAssembly();
                    using (Stream resStream = asm.GetManifestResourceStream("payload.zip"))
                    {
                        if (resStream == null)
                        {
                            throw new InvalidOperationException("Không tìm thấy gói dữ liệu cài đặt (payload.zip).");
                        }

                        using (var archive = new ZipArchive(resStream, ZipArchiveMode.Read))
                        {
                            int total = Math.Max(1, archive.Entries.Count);
                            int index = 0;
                            foreach (var entry in archive.Entries)
                            {
                                index++;
                                string destPath = Path.Combine(InstallDir, entry.FullName);
                                string destDir = Path.GetDirectoryName(destPath);
                                if (!string.IsNullOrEmpty(destDir))
                                {
                                    Directory.CreateDirectory(destDir);
                                }
                                if (!string.IsNullOrEmpty(entry.Name))
                                {
                                    entry.ExtractToFile(destPath, true);
                                }
                                int pct = 35 + (int)((index / (double)total) * 45);
                                SetProgress(pct, "Đang cài đặt: " + entry.Name + "...");
                            }
                        }
                    }

                    // Ensure standalone-install.flag is present so app runs 100% clean (no personal tags/folders)
                    File.WriteAllText(Path.Combine(InstallDir, "standalone-install.flag"), "standalone", Encoding.UTF8);
                });

                SetProgress(88, "Đang tạo biểu tượng ngoài màn hình Desktop & Start Menu...");

                string installedExe = Path.Combine(InstallDir, "Z-Station_Studio.exe");
                await Task.Run(() =>
                {
                    CreateShortcuts(installedExe);
                });

                SetProgress(100, "Cài đặt hoàn tất! Đang khởi động Z-Station Studio...");
                await Task.Delay(450);

                if (File.Exists(installedExe) && !_silentMode)
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = installedExe,
                        WorkingDirectory = InstallDir,
                        UseShellExecute = true
                    });
                }

                Close();
            }
            catch (Exception ex)
            {
                if (!_silentMode)
                {
                    MessageBox.Show(
                        "Lỗi khi cài đặt Z-Station Studio:\n" + ex.Message,
                        "Z-Station Studio Setup",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                }
                Close();
            }
        }

        private static void CreateShortcuts(string targetExe)
        {
            if (!File.Exists(targetExe)) return;

            // Start Menu shortcut
            try
            {
                string startMenu = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                string startLnk = Path.Combine(startMenu, "Z-Station Studio.lnk");
                SaveShortcut(startLnk, targetExe);
            }
            catch { }

            // Desktop shortcut (preserve owner's personal Dropbox shortcut if testing on owner's PC)
            try
            {
                string ownerDropboxExe = @"F:\Business Dropbox\Tran Vinh\Tài Nguyên Dựng Phim\DaVinci Resolve Studio\Z-Station_Studio\Z-Station_Studio.exe";
                string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                if (!File.Exists(ownerDropboxExe))
                {
                    string desktopLnk = Path.Combine(desktop, "Z-Station Studio.lnk");
                    SaveShortcut(desktopLnk, targetExe);
                }
            }
            catch { }
        }

        private static void SaveShortcut(string lnkPath, string targetExe)
        {
            var link = (IShellLinkW)new ShellLinkCom();
            link.SetPath(targetExe);
            link.SetWorkingDirectory(Path.GetDirectoryName(targetExe) ?? InstallDir);
            link.SetDescription("Z-Station Studio");
            link.SetIconLocation(targetExe, 0);
            var persist = (IPersistFile)link;
            persist.Save(lnkPath, true);
        }
    }

    internal static class SetupProgram
    {
        [STAThread]
        private static void Main(string[] args)
        {
            bool silent = false;
            if (args != null)
            {
                foreach (var a in args)
                {
                    if (string.Equals(a, "/silent", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(a, "/s", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(a, "--silent", StringComparison.OrdinalIgnoreCase))
                    {
                        silent = true;
                    }
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupForm(silent));
        }
    }
}
