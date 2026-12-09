using System;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;

namespace ZStationStudio.Controls
{
    public class WaveformControl : FrameworkElement
    {
        private float[]? _peaks;
        private double _duration;
        private double _currentTime;
        private double? _hoverX;

        public event Action<double>? SeekRequested;

        public float[]? Peaks
        {
            get => _peaks;
            set { _peaks = value; InvalidateVisual(); }
        }

        public double Duration
        {
            get => _duration;
            set { _duration = Math.Max(0.001, value); InvalidateVisual(); }
        }

        public double CurrentTime
        {
            get => _currentTime;
            set
            {
                if (Math.Abs(_currentTime - value) > 0.01)
                {
                    _currentTime = value;
                    InvalidateVisual();
                }
            }
        }

        private bool _isDarkTheme;
        public bool IsDarkTheme
        {
            get => _isDarkTheme;
            set
            {
                if (_isDarkTheme != value)
                {
                    _isDarkTheme = value;
                    InvalidateVisual();
                }
            }
        }

        // Visual Brushes (WinUI 3 Light & Studio Dark)
        private static readonly Brush LightBgBrush = new SolidColorBrush(Color.FromRgb(0xF4, 0xF6, 0xF9));
        private static readonly Brush LightUnplayedBrush = new SolidColorBrush(Color.FromRgb(0xCB, 0xD5, 0xE1));
        private static readonly Brush LightPlayedBrush = new SolidColorBrush(Color.FromRgb(0x00, 0x5F, 0xB8));
        private static readonly Brush LightSelectionBrush = new SolidColorBrush(Color.FromArgb(42, 0x00, 0x5F, 0xB8));
        private static readonly Pen LightInPen = new(new SolidColorBrush(Color.FromRgb(0x1E, 0x29, 0x3B)), 2.0);
        private static readonly Pen LightOutPen = new(new SolidColorBrush(Color.FromRgb(0x00, 0x5F, 0xB8)), 2.0);
        private static readonly Pen LightPlayheadPen = new(new SolidColorBrush(Color.FromRgb(0x0F, 0x17, 0x2A)), 2.0);
        private static readonly Pen LightHoverLinePen = new(new SolidColorBrush(Color.FromArgb(110, 0x00, 0x5F, 0xB8)), 1.0);
        private static readonly Brush LightHoverPillBg = new SolidColorBrush(Color.FromArgb(230, 0xFF, 0xFF, 0xFF));
        private static readonly Pen LightCenterLinePen = new(new SolidColorBrush(Color.FromArgb(25, 0x00, 0x00, 0x00)), 1.0);

        private static readonly Brush DarkBgBrush = new SolidColorBrush(Color.FromRgb(0x12, 0x12, 0x12));
        private static readonly Brush DarkUnplayedBrush = new SolidColorBrush(Color.FromRgb(0x30, 0x30, 0x36));
        private static readonly Brush DarkPlayedBrush = new LinearGradientBrush(
            Color.FromRgb(0x38, 0xBD, 0xF8),
            Color.FromRgb(0x25, 0x63, 0xEB),
            new Point(0, 0),
            new Point(0, 1));
        private static readonly Brush DarkSelectionBrush = new SolidColorBrush(Color.FromArgb(48, 0x0E, 0xA5, 0xE9));
        private static readonly Pen DarkInPen = new(new SolidColorBrush(Color.FromRgb(0x34, 0xD3, 0x99)), 2.0);
        private static readonly Pen DarkOutPen = new(new SolidColorBrush(Color.FromRgb(0x38, 0xBD, 0xF8)), 2.0);
        private static readonly Pen DarkPlayheadPen = new(new SolidColorBrush(Color.FromRgb(0x38, 0xBD, 0xF8)), 2.0);
        private static readonly Pen DarkHoverLinePen = new(new SolidColorBrush(Color.FromArgb(140, 0x38, 0xBD, 0xF8)), 1.0);
        private static readonly Brush DarkHoverPillBg = new SolidColorBrush(Color.FromRgb(0x20, 0x20, 0x24));
        private static readonly Pen DarkCenterLinePen = new(new SolidColorBrush(Color.FromArgb(24, 0xFF, 0xFF, 0xFF)), 1.0);

        private Brush BgBrush => _isDarkTheme ? DarkBgBrush : LightBgBrush;
        private Brush WaveformUnplayedBrush => _isDarkTheme ? DarkUnplayedBrush : LightUnplayedBrush;
        private Brush WaveformPlayedBrush => _isDarkTheme ? DarkPlayedBrush : LightPlayedBrush;
        private Brush SelectionOverlayBrush => _isDarkTheme ? DarkSelectionBrush : LightSelectionBrush;
        private Pen InPen => _isDarkTheme ? DarkInPen : LightInPen;
        private Pen OutPen => _isDarkTheme ? DarkOutPen : LightOutPen;
        private Pen PlayheadPen => _isDarkTheme ? DarkPlayheadPen : LightPlayheadPen;
        private Pen HoverLinePen => _isDarkTheme ? DarkHoverLinePen : LightHoverLinePen;
        private Brush HoverPillBg => _isDarkTheme ? DarkHoverPillBg : LightHoverPillBg;
        private Pen CenterLinePen => _isDarkTheme ? DarkCenterLinePen : LightCenterLinePen;

        static WaveformControl()
        {
            LightBgBrush.Freeze(); LightUnplayedBrush.Freeze(); LightPlayedBrush.Freeze(); LightSelectionBrush.Freeze();
            LightInPen.Freeze(); LightOutPen.Freeze(); LightPlayheadPen.Freeze(); LightHoverLinePen.Freeze();
            LightHoverPillBg.Freeze(); LightCenterLinePen.Freeze();

            DarkBgBrush.Freeze(); DarkUnplayedBrush.Freeze(); DarkPlayedBrush.Freeze(); DarkSelectionBrush.Freeze();
            DarkInPen.Freeze(); DarkOutPen.Freeze(); DarkPlayheadPen.Freeze(); DarkHoverLinePen.Freeze();
            DarkHoverPillBg.Freeze(); DarkCenterLinePen.Freeze();
        }

        public WaveformControl()
        {
            ClipToBounds = true;
            Cursor = Cursors.Hand;
            MouseDown += OnMouseDown;
            MouseMove += OnMouseMove;
            MouseUp += OnMouseUp;
            MouseLeave += OnMouseLeave;
        }

        private void OnMouseDown(object sender, MouseButtonEventArgs e)
        {
            if (e.LeftButton == MouseButtonState.Pressed && Duration > 0)
            {
                CaptureMouse();
                Point pt = e.GetPosition(this);
                double clickSec = Math.Clamp((pt.X / ActualWidth) * Duration, 0, Duration);
                SeekRequested?.Invoke(clickSec);
            }
        }

        private void OnMouseMove(object sender, MouseEventArgs e)
        {
            Point current = e.GetPosition(this);
            if (ActualWidth > 0 && Duration > 0)
            {
                _hoverX = Math.Clamp(current.X, 0, ActualWidth);
                InvalidateVisual();
            }

            if (IsMouseCaptured && Duration > 0)
            {
                double curSec = Math.Clamp((current.X / ActualWidth) * Duration, 0, Duration);
                SeekRequested?.Invoke(curSec);
            }
        }

        private void OnMouseLeave(object sender, MouseEventArgs e)
        {
            if (_hoverX.HasValue)
            {
                _hoverX = null;
                InvalidateVisual();
            }
        }

        private void OnMouseUp(object sender, MouseButtonEventArgs e)
        {
            if (IsMouseCaptured)
            {
                ReleaseMouseCapture();
            }
        }

        protected override void OnRender(DrawingContext dc)
        {
            double w = ActualWidth;
            double h = ActualHeight;
            if (w <= 0 || h <= 0) return;

            // 1. Background
            dc.DrawRectangle(BgBrush, null, new Rect(0, 0, w, h));

            double midY = h / 2.0;
            dc.DrawLine(CenterLinePen, new Point(0, midY), new Point(w, midY));

            if (_peaks == null || _peaks.Length == 0 || Duration <= 0)
            {
                // Draw subtle placeholder dots if no peaks
                return;
            }

            // 2. Waveform Bars
            int numBars = Math.Min(_peaks.Length, (int)(w / 2.0));
            if (numBars <= 0) numBars = _peaks.Length;

            double barWidth = Math.Max(1.0, w / numBars);
            double playheadX = (CurrentTime / Duration) * w;

            for (int i = 0; i < numBars; i++)
            {
                int peakIndex = (int)((i / (double)numBars) * _peaks.Length);
                float amp = _peaks[peakIndex];
                double barHeight = Math.Max(2.0, amp * (h * 0.85));
                double x = i * barWidth;
                double y = midY - (barHeight / 2.0);

                Brush brush = (x <= playheadX) ? WaveformPlayedBrush : WaveformUnplayedBrush;
                dc.DrawRectangle(brush, null, new Rect(x, y, Math.Max(1.0, barWidth - 1), barHeight));
            }

            // 3. Playhead Line
            if (playheadX >= 0 && playheadX <= w)
            {
                dc.DrawLine(PlayheadPen, new Point(playheadX, 0), new Point(playheadX, h));

                // Playhead top triangle
                var triangle = new PathGeometry();
                var figure = new PathFigure { StartPoint = new Point(playheadX - 4, 0), IsClosed = true };
                figure.Segments.Add(new LineSegment(new Point(playheadX + 4, 0), false));
                figure.Segments.Add(new LineSegment(new Point(playheadX, 6), false));
                triangle.Figures.Add(figure);
                dc.DrawGeometry(Brushes.White, null, triangle);
            }

            // 5. Hover Cursor Line & Timestamp Pill
            if (_hoverX.HasValue && _peaks != null && _peaks.Length > 0 && Duration > 0)
            {
                double hx = Math.Clamp(_hoverX.Value, 0, w);
                dc.DrawLine(HoverLinePen, new Point(hx, 0), new Point(hx, h));

                double hoverSec = (hx / w) * Duration;
                var ts = TimeSpan.FromSeconds(hoverSec);
                string timeLabel = ts.TotalHours >= 1
                    ? ts.ToString(@"h\:mm\:ss\.f")
                    : ts.ToString(@"mm\:ss\.f");

                var ft = new FormattedText(
                    timeLabel,
                    System.Globalization.CultureInfo.InvariantCulture,
                    FlowDirection.LeftToRight,
                    new Typeface("Consolas"),
                    10.5,
                    Brushes.White,
                    VisualTreeHelper.GetDpi(this).PixelsPerDip);

                double pillW = ft.Width + 10;
                double pillH = ft.Height + 4;
                double pillX = (hx + pillW + 8 <= w) ? hx + 6 : Math.Max(2, hx - pillW - 6);
                double pillY = h - pillH - 4;

                dc.DrawRoundedRectangle(HoverPillBg, null, new Rect(pillX, pillY, pillW, pillH), 3, 3);
                dc.DrawText(ft, new Point(pillX + 5, pillY + 2));
            }
        }

        private static void DrawFlag(DrawingContext dc, double x, double size, string text, Brush brush)
        {
            var formattedText = new FormattedText(
                text,
                System.Globalization.CultureInfo.InvariantCulture,
                FlowDirection.LeftToRight,
                new Typeface("Segoe UI Bold"),
                9,
                Brushes.White,
                1.0);

            double flagW = formattedText.Width + 6;
            double flagH = formattedText.Height + 2;
            double rectX = (text == "I") ? x : x - flagW;

            dc.DrawRoundedRectangle(brush, null, new Rect(rectX, 2, flagW, flagH), 3, 3);
            dc.DrawText(formattedText, new Point(rectX + 3, 3));
        }
    }
}
