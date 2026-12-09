using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using ShapePath = System.Windows.Shapes.Path;

namespace ZStationStudio.Controls
{
    public enum ZDialogKind { Info, Success, Warning, Danger, Question, Error }

    /// <summary>
    /// WinUI 3 Light-styled dialog replacing the native Windows MessageBox
    /// so confirmations/notifications match the Z-Station Studio Fluent UI.
    /// </summary>
    public class ZDialog : Window
    {
        public static bool IsDarkTheme { get; set; } = true;

        private static Color BgColor => IsDarkTheme ? Color.FromRgb(0x18, 0x18, 0x1B) : Color.FromRgb(0xFF, 0xFF, 0xFF);
        private static Color BorderColor => IsDarkTheme ? Color.FromArgb(0x1F, 0xFF, 0xFF, 0xFF) : Color.FromRgb(0xE2, 0xE5, 0xEA);
        private static Color TitleColor => IsDarkTheme ? Color.FromRgb(0xFA, 0xFA, 0xFA) : Color.FromRgb(0x1A, 0x1A, 0x1A);
        private static Color MsgColor => IsDarkTheme ? Color.FromRgb(0xA1, 0xA1, 0xAA) : Color.FromRgb(0x52, 0x58, 0x66);
        private static readonly Color AccentSkyTop = Color.FromRgb(0x38, 0xBD, 0xF8);
        private static readonly Color AccentBlueBot = Color.FromRgb(0x25, 0x63, 0xEB);
        private static readonly Color AccentBlue = Color.FromRgb(0x0E, 0xA5, 0xE9);
        private static readonly Color AccentBlueHover = Color.FromRgb(0x38, 0xBD, 0xF8);
        private static readonly Color RedTop = Color.FromRgb(0xF8, 0x71, 0x71);
        private static readonly Color Red = Color.FromRgb(0xDC, 0x26, 0x26);
        private static readonly Color RedHover = Color.FromRgb(0xEF, 0x44, 0x44);

        // Lucide icon paths
        private const string IconAlert = "M 21.73,18 L 13.73,4 a 2,2 0 0,0 -3.48,0 L 2.25,18 A 2,2 0 0,0 4,21 h 16 a 2,2 0 0,0 1.73,-3 Z M 12,9 v 4 M 12,17 h 0.01";
        private const string IconTrash = "M 3,6 H 21 M 19,6 V 20 A 2,2 0 0 1 17,22 H 7 A 2,2 0 0 1 5,20 V 6 M 8,6 V 4 A 2,2 0 0 1 10,2 H 14 A 2,2 0 0 1 16,4 V 6 M 10,11 V 17 M 14,11 V 17";
        private const string IconInfo = "M 2,12 a 10,10 0 1,0 20,0 a 10,10 0 1,0 -20,0 M 12,16 v -4 M 12,8 h 0.01";
        private const string IconCheck = "M 2,12 a 10,10 0 1,0 20,0 a 10,10 0 1,0 -20,0 M 9,12 l 2,2 l 4,-4";
        private const string IconHelp = "M 2,12 a 10,10 0 1,0 20,0 a 10,10 0 1,0 -20,0 M 9.09,9 a 3,3 0 0,1 5.83,1 c 0,2 -3,3 -3,3 M 12,17 h 0.01";
        private const string IconX = "M 2,12 a 10,10 0 1,0 20,0 a 10,10 0 1,0 -20,0 M 15,9 l -6,6 M 9,9 l 6,6";

        private bool _result;

        private ZDialog(Window? owner, string title, string message, ZDialogKind kind, string confirmText, string? cancelText)
        {
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            ResizeMode = ResizeMode.NoResize;
            ShowInTaskbar = false;
            SizeToContent = SizeToContent.WidthAndHeight;
            Title = title;

            if (owner != null && owner.IsLoaded)
            {
                Owner = owner;
                WindowStartupLocation = WindowStartupLocation.CenterOwner;
                FontFamily = owner.FontFamily;
            }
            else
            {
                WindowStartupLocation = WindowStartupLocation.CenterScreen;
                FontFamily = new FontFamily("Segoe UI Variable Text, Segoe UI, sans-serif");
            }

            // Rclone-Sync Tone Gradient per dialog kind
            (string iconData, Color gradTop, Color gradBot) = kind switch
            {
                ZDialogKind.Danger => (IconTrash, RedTop, Red),
                ZDialogKind.Warning => (IconAlert, Color.FromRgb(0xFB, 0xBF, 0x24), Color.FromRgb(0xF9, 0x73, 0x16)),
                ZDialogKind.Success => (IconCheck, Color.FromRgb(0x34, 0xD3, 0x99), Color.FromRgb(0x05, 0x96, 0x69)),
                ZDialogKind.Question => (IconHelp, AccentSkyTop, AccentBlueBot),
                ZDialogKind.Error => (IconX, RedTop, Red),
                _ => (IconInfo, AccentSkyTop, AccentBlueBot)
            };

            // ---- Header (Rclone-Sync glossy IconTile squircle) ----
            var iconCircle = new Border
            {
                Width = 40,
                Height = 40,
                CornerRadius = new CornerRadius(11),
                Background = new LinearGradientBrush(gradTop, gradBot, new Point(0, 0), new Point(0, 1)),
                BorderBrush = new SolidColorBrush(Color.FromArgb(0x4D, 0xFF, 0xFF, 0xFF)),
                BorderThickness = new Thickness(0, 1, 0, 0),
                Margin = new Thickness(0, 0, 14, 0),
                VerticalAlignment = VerticalAlignment.Top,
                Effect = new DropShadowEffect { BlurRadius = 10, ShadowDepth = 2, Opacity = 0.28, Direction = 270, Color = Colors.Black },
                Child = new ShapePath
                {
                    Data = Geometry.Parse(iconData),
                    Stroke = Brushes.White,
                    StrokeThickness = 2,
                    StrokeStartLineCap = PenLineCap.Round,
                    StrokeEndLineCap = PenLineCap.Round,
                    StrokeLineJoin = PenLineJoin.Round,
                    Stretch = Stretch.Uniform,
                    Width = 19,
                    Height = 19,
                    HorizontalAlignment = HorizontalAlignment.Center,
                    VerticalAlignment = VerticalAlignment.Center
                }
            };

            var titleBlock = new TextBlock
            {
                Text = title,
                FontSize = 16,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(TitleColor),
                Margin = new Thickness(0, 0, 0, 6),
                TextWrapping = TextWrapping.Wrap
            };

            var msgBlock = new TextBlock
            {
                Text = message,
                FontSize = 13.5,
                LineHeight = 20,
                Foreground = new SolidColorBrush(MsgColor),
                TextWrapping = TextWrapping.Wrap,
                MaxWidth = 340
            };

            var textStack = new StackPanel();
            textStack.Children.Add(titleBlock);
            textStack.Children.Add(msgBlock);

            var header = new DockPanel { Margin = new Thickness(0, 0, 0, 20) };
            DockPanel.SetDock(iconCircle, Dock.Left);
            header.Children.Add(iconCircle);
            header.Children.Add(textStack);

            // ---- Buttons ----
            var btnRow = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right };

            if (cancelText != null)
            {
                var cancel = CreateButton(cancelText, false, kind, () => Finish(false));
                cancel.Margin = new Thickness(0, 0, 8, 0);
                btnRow.Children.Add(cancel);
            }

            var confirm = CreateButton(confirmText, true, kind, () => Finish(true));
            btnRow.Children.Add(confirm);

            var body = new StackPanel();
            body.Children.Add(header);
            body.Children.Add(btnRow);

            var card = new Border
            {
                Background = new SolidColorBrush(BgColor),
                BorderBrush = new SolidColorBrush(BorderColor),
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(16),
                Padding = new Thickness(22, 20, 22, 20),
                Margin = new Thickness(24),
                MinWidth = 390,
                Child = body,
                Effect = new DropShadowEffect { BlurRadius = 32, ShadowDepth = 8, Opacity = 0.45, Color = Colors.Black },
                RenderTransformOrigin = new Point(0.5, 0.5),
                RenderTransform = new ScaleTransform(0.96, 0.96),
                Opacity = 0
            };
            card.MouseLeftButtonDown += (_, e) => { if (e.ButtonState == MouseButtonState.Pressed) try { DragMove(); } catch { } };

            Content = card;

            Loaded += (_, _) =>
            {
                var dur = TimeSpan.FromMilliseconds(140);
                var ease = new CubicEase { EasingMode = EasingMode.EaseOut };
                card.BeginAnimation(OpacityProperty, new DoubleAnimation(1, dur) { EasingFunction = ease });
                var st = (ScaleTransform)card.RenderTransform;
                st.BeginAnimation(ScaleTransform.ScaleXProperty, new DoubleAnimation(1, dur) { EasingFunction = ease });
                st.BeginAnimation(ScaleTransform.ScaleYProperty, new DoubleAnimation(1, dur) { EasingFunction = ease });
                Activate();
            };

            PreviewKeyDown += (_, e) =>
            {
                if (e.Key == Key.Escape) { Finish(cancelText == null); e.Handled = true; }
                else if (e.Key == Key.Enter && Keyboard.FocusedElement is not Button) { Finish(true); e.Handled = true; }
            };
        }

        private Button CreateButton(string text, bool primary, ZDialogKind kind, Action onClick)
        {
            bool redPrimary = primary && (kind == ZDialogKind.Danger || kind == ZDialogKind.Error);
            bool bluePrimary = primary && !redPrimary;

            Brush bgNormal, bgHoverBrush, borderNormal, borderHoverBrush;
            Color fg;
            if (redPrimary)
            {
                bgNormal = new LinearGradientBrush(RedTop, Red, new Point(0, 0), new Point(0, 1));
                bgHoverBrush = new LinearGradientBrush(Color.FromRgb(0xFC, 0xA5, 0xA5), RedHover, new Point(0, 0), new Point(0, 1));
                borderNormal = new SolidColorBrush(Color.FromArgb(0x4D, 0xFF, 0xFF, 0xFF));
                borderHoverBrush = new SolidColorBrush(Color.FromArgb(0x66, 0xFF, 0xFF, 0xFF));
                fg = Colors.White;
            }
            else if (bluePrimary)
            {
                bgNormal = new LinearGradientBrush(AccentSkyTop, AccentBlueBot, new Point(0, 0), new Point(0, 1));
                bgHoverBrush = new LinearGradientBrush(Color.FromRgb(0x7D, 0xD3, 0xFC), AccentBlue, new Point(0, 0), new Point(0, 1));
                borderNormal = new SolidColorBrush(Color.FromArgb(0x4D, 0xFF, 0xFF, 0xFF));
                borderHoverBrush = new SolidColorBrush(Color.FromArgb(0x66, 0xFF, 0xFF, 0xFF));
                fg = Colors.White;
            }
            else
            {
                if (IsDarkTheme)
                {
                    bgNormal = new SolidColorBrush(Color.FromArgb(0x14, 0xFF, 0xFF, 0xFF));
                    bgHoverBrush = new SolidColorBrush(Color.FromArgb(0x21, 0xFF, 0xFF, 0xFF));
                    borderNormal = new SolidColorBrush(Color.FromArgb(0x18, 0xFF, 0xFF, 0xFF));
                    borderHoverBrush = new SolidColorBrush(Color.FromArgb(0x2E, 0xFF, 0xFF, 0xFF));
                    fg = Color.FromRgb(0xF4, 0xF4, 0xF5);
                }
                else
                {
                    bgNormal = new SolidColorBrush(Color.FromRgb(0xF9, 0xF9, 0xF9));
                    bgHoverBrush = new SolidColorBrush(Color.FromRgb(0xF0, 0xF2, 0xF5));
                    borderNormal = new SolidColorBrush(Color.FromRgb(0xD1, 0xD5, 0xDB));
                    borderHoverBrush = new SolidColorBrush(Color.FromRgb(0x9C, 0xA3, 0xAF));
                    fg = Color.FromRgb(0x1A, 0x1A, 0x1A);
                }
            }

            var template = new ControlTemplate(typeof(Button));
            var borderFactory = new FrameworkElementFactory(typeof(Border));
            borderFactory.Name = "BtnBorder";
            borderFactory.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty));
            borderFactory.SetValue(Border.BorderBrushProperty, new TemplateBindingExtension(Control.BorderBrushProperty));
            borderFactory.SetValue(Border.BorderThicknessProperty, new TemplateBindingExtension(Control.BorderThicknessProperty));
            borderFactory.SetValue(Border.CornerRadiusProperty, new CornerRadius(10));
            borderFactory.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Control.PaddingProperty));

            var presenterFactory = new FrameworkElementFactory(typeof(ContentPresenter));
            presenterFactory.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            presenterFactory.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
            borderFactory.AppendChild(presenterFactory);
            template.VisualTree = borderFactory;

            var focusTrigger = new Trigger { Property = UIElement.IsKeyboardFocusedProperty, Value = true };
            focusTrigger.Setters.Add(new Setter(Border.BorderBrushProperty, new SolidColorBrush(AccentBlueHover), "BtnBorder"));
            focusTrigger.Setters.Add(new Setter(Border.BorderThicknessProperty, new Thickness(1.5), "BtnBorder"));
            template.Triggers.Add(focusTrigger);

            var btn = new Button
            {
                Content = text,
                Background = bgNormal,
                BorderBrush = borderNormal,
                BorderThickness = primary ? new Thickness(0, 1, 0, 0) : new Thickness(1),
                Padding = new Thickness(18, 8, 18, 8),
                MinWidth = 88,
                FontSize = 13,
                FontWeight = primary ? FontWeights.SemiBold : FontWeights.Medium,
                Foreground = new SolidColorBrush(fg),
                Cursor = Cursors.Hand,
                Focusable = true,
                IsTabStop = true,
                FocusVisualStyle = null,
                Template = template
            };

            btn.MouseEnter += (_, _) => { btn.Background = bgHoverBrush; btn.BorderBrush = borderHoverBrush; };
            btn.MouseLeave += (_, _) => { btn.Background = bgNormal; btn.BorderBrush = borderNormal; };
            // Stop DragMove on card from swallowing clicks
            btn.PreviewMouseLeftButtonDown += (_, e) => { e.Handled = false; };
            btn.MouseLeftButtonDown += (_, e) => { e.Handled = true; };
            btn.Click += (_, _) => onClick();
            return btn;
        }

        private void Finish(bool result)
        {
            _result = result;
            Close();
        }

        private static Window? ResolveOwner(Window? owner)
        {
            if (owner != null) return owner;
            var app = Application.Current;
            if (app == null) return null;
            foreach (Window w in app.Windows)
            {
                if (w.IsActive && w is not ZDialog) return w;
            }
            return app.MainWindow;
        }

        /// <summary>Shows a Yes/No confirmation. Returns true if confirmed.</summary>
        public static bool Confirm(string message, string title = "Xác nhận", ZDialogKind kind = ZDialogKind.Question,
                                   string confirmText = "Đồng ý", string cancelText = "Hủy", Window? owner = null)
        {
            var dlg = new ZDialog(ResolveOwner(owner), title, message, kind, confirmText, cancelText);
            dlg.ShowDialog();
            return dlg._result;
        }

        /// <summary>Shows an informational dialog with a single OK button.</summary>
        public static void Show(string message, string title = "Z-Station Studio", ZDialogKind kind = ZDialogKind.Info,
                                string okText = "OK", Window? owner = null)
        {
            var dlg = new ZDialog(ResolveOwner(owner), title, message, kind, okText, null);
            dlg.ShowDialog();
        }
    }
}
