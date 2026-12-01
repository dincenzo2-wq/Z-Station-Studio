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

        private static Color BgColor => IsDarkTheme ? Color.FromRgb(0x27, 0x27, 0x27) : Color.FromRgb(0xFF, 0xFF, 0xFF);
        private static Color BorderColor => IsDarkTheme ? Color.FromArgb(0x22, 0xFF, 0xFF, 0xFF) : Color.FromRgb(0xE2, 0xE5, 0xEA);
        private static Color TitleColor => IsDarkTheme ? Color.FromRgb(0xFF, 0xFF, 0xFF) : Color.FromRgb(0x1A, 0x1A, 0x1A);
        private static Color MsgColor => IsDarkTheme ? Color.FromArgb(0xC5, 0xFF, 0xFF, 0xFF) : Color.FromRgb(0x52, 0x58, 0x66);
        private static readonly Color AccentBlue = Color.FromRgb(0x00, 0x5F, 0xB8);
        private static readonly Color AccentBlueHover = Color.FromRgb(0x00, 0x52, 0xA3);
        private static readonly Color Red = Color.FromRgb(0xC4, 0x2B, 0x1C);
        private static readonly Color RedHover = Color.FromRgb(0xA8, 0x22, 0x15);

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

            (string iconData, Color accent) = kind switch
            {
                ZDialogKind.Danger => (IconTrash, Red),
                ZDialogKind.Warning => (IconAlert, Color.FromRgb(0x9D, 0x5D, 0x00)),
                ZDialogKind.Success => (IconCheck, Color.FromRgb(0x0F, 0x7B, 0x0F)),
                ZDialogKind.Question => (IconHelp, AccentBlue),
                ZDialogKind.Error => (IconX, Red),
                _ => (IconInfo, AccentBlue)
            };

            // ---- Header ----
            var iconCircle = new Border
            {
                Width = 36,
                Height = 36,
                CornerRadius = new CornerRadius(18),
                Background = new SolidColorBrush(Color.FromArgb(0x26, accent.R, accent.G, accent.B)),
                Margin = new Thickness(0, 0, 12, 0),
                VerticalAlignment = VerticalAlignment.Top,
                Child = new ShapePath
                {
                    Data = Geometry.Parse(iconData),
                    Stroke = new SolidColorBrush(accent),
                    StrokeThickness = 2,
                    StrokeStartLineCap = PenLineCap.Round,
                    StrokeEndLineCap = PenLineCap.Round,
                    StrokeLineJoin = PenLineJoin.Round,
                    Stretch = Stretch.Uniform,
                    Width = 18,
                    Height = 18,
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
                CornerRadius = new CornerRadius(8),
                Padding = new Thickness(20, 18, 20, 18),
                Margin = new Thickness(24),
                MinWidth = 380,
                Child = body,
                Effect = new DropShadowEffect { BlurRadius = 28, ShadowDepth = 6, Opacity = 0.22, Color = Colors.Black },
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

            Color bg, bgHover, border, borderHover, fg;
            if (redPrimary)
            {
                bg = Red; bgHover = RedHover; border = Red; borderHover = RedHover; fg = Colors.White;
            }
            else if (bluePrimary)
            {
                bg = AccentBlue; bgHover = AccentBlueHover; border = AccentBlue; borderHover = AccentBlueHover; fg = Colors.White;
            }
            else
            {
                if (IsDarkTheme)
                {
                    bg = Color.FromRgb(0x34, 0x37, 0x3F); bgHover = Color.FromRgb(0x41, 0x45, 0x4F);
                    border = Color.FromRgb(0x4A, 0x4F, 0x5A); borderHover = Color.FromRgb(0x64, 0x6A, 0x78);
                    fg = Color.FromRgb(0xF3, 0xF4, 0xF6);
                }
                else
                {
                    bg = Color.FromRgb(0xF9, 0xF9, 0xF9); bgHover = Color.FromRgb(0xF0, 0xF2, 0xF5);
                    border = Color.FromRgb(0xD1, 0xD5, 0xDB); borderHover = Color.FromRgb(0x9C, 0xA3, 0xAF);
                    fg = Color.FromRgb(0x1A, 0x1A, 0x1A);
                }
            }

            var bgBrush = new SolidColorBrush(bg);
            var borderBrush = new SolidColorBrush(border);

            var template = new ControlTemplate(typeof(Button));
            var borderFactory = new FrameworkElementFactory(typeof(Border));
            borderFactory.Name = "BtnBorder";
            borderFactory.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty));
            borderFactory.SetValue(Border.BorderBrushProperty, new TemplateBindingExtension(Control.BorderBrushProperty));
            borderFactory.SetValue(Border.BorderThicknessProperty, new TemplateBindingExtension(Control.BorderThicknessProperty));
            borderFactory.SetValue(Border.CornerRadiusProperty, new CornerRadius(4));
            borderFactory.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Control.PaddingProperty));

            var presenterFactory = new FrameworkElementFactory(typeof(ContentPresenter));
            presenterFactory.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            presenterFactory.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
            borderFactory.AppendChild(presenterFactory);
            template.VisualTree = borderFactory;

            var focusTrigger = new Trigger { Property = UIElement.IsKeyboardFocusedProperty, Value = true };
            focusTrigger.Setters.Add(new Setter(Border.BorderBrushProperty, Brushes.White, "BtnBorder"));
            focusTrigger.Setters.Add(new Setter(Border.BorderThicknessProperty, new Thickness(1.5), "BtnBorder"));
            template.Triggers.Add(focusTrigger);

            var btn = new Button
            {
                Content = text,
                Background = bgBrush,
                BorderBrush = borderBrush,
                BorderThickness = new Thickness(1),
                Padding = new Thickness(18, 7, 18, 7),
                MinWidth = 84,
                FontSize = 13,
                FontWeight = primary ? FontWeights.Bold : FontWeights.SemiBold,
                Foreground = new SolidColorBrush(fg),
                Cursor = Cursors.Hand,
                Focusable = true,
                IsTabStop = true,
                FocusVisualStyle = null,
                Template = template
            };

            btn.MouseEnter += (_, _) => { bgBrush.Color = bgHover; borderBrush.Color = borderHover; };
            btn.MouseLeave += (_, _) => { bgBrush.Color = bg; borderBrush.Color = border; };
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
