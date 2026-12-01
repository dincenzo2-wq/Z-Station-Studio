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
        private double _inPosition;
        private double _outPosition;
        private bool _isDraggingRange;
        private Point _dragStartPoint;
        private double? _hoverX;

        public event Action<double>? SeekRequested;
        public event Action<double, double>? RangeSelected;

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

        public double InPosition
        {
            get => _inPosition;
            set { _inPosition = Math.Max(0, value); InvalidateVisual(); }
        }

        public double OutPosition
        {
            get => _outPosition;
            set { _outPosition = Math.Max(0, value); InvalidateVisual(); }
        }

        public bool HasSelection => OutPosition > InPosition;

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

        private static readonly Brush DarkBgBrush = new SolidColorBrush(Color.FromRgb(0x1C, 0x1C, 0x1C));
        private static readonly Brush DarkUnplayedBrush = new SolidColorBrush(Color.FromArgb(0x45, 0xFF, 0xFF, 0xFF));
        private static readonly Brush DarkPlayedBrush = new SolidColorBrush(Color.FromRgb(0x60, 0xCD, 0xFF));
        private static readonly Brush DarkSelectionBrush = new SolidColorBrush(Color.FromArgb(48, 0x60, 0xCD, 0xFF));
        private static readonly Pen DarkInPen = new(new SolidColorBrush(Color.FromRgb(0xFF, 0xFF, 0xFF)), 2.0);
        private static readonly Pen DarkOutPen = new(new SolidColorBrush(Color.FromRgb(0x60, 0xCD, 0xFF)), 2.0);
        private static readonly Pen DarkPlayheadPen = new(new SolidColorBrush(Color.FromRgb(0xFF, 0xFF, 0xFF)), 2.0);
        private static readonly Pen DarkHoverLinePen = new(new SolidColorBrush(Color.FromArgb(130, 0x60, 0xCD, 0xFF)), 1.0);
        private static readonly Brush DarkHoverPillBg = new SolidColorBrush(Color.FromArgb(230, 0x2C, 0x2C, 0x2C));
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
                _dragStartPoint = e.GetPosition(this);
                double clickSec = Math.Clamp((_dragStartPoint.X / ActualWidth) * Duration, 0, Duration);

                if (Keyboard.IsKeyDown(Key.LeftShift) || Keyboard.IsKeyDown(Key.RightShift))
                {
                    _isDraggingRange = true;
                }
                else
                {
                    SeekRequested?.Invoke(clickSec);
                }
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
                double startSec = Math.Clamp((_dragStartPoint.X / ActualWidth) * Duration, 0, Duration);
                double curSec = Math.Clamp((current.X / ActualWidth) * Duration, 0, Duration);

                if (Math.Abs(current.X - _dragStartPoint.X) > 4)
                {
                    _isDraggingRange = true;
                    double min = Math.Min(startSec, curSec);
                    double max = Math.Max(startSec, curSec);
                    InPosition = min;
                    OutPosition = max;
                    RangeSelected?.Invoke(min, max);
                }
                else if (!_isDraggingRange)
                {
                    SeekRequested?.Invoke(curSec);
                }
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
                _isDraggingRange = false;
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

            // 3. Selection Range (In / Out)
            if (HasSelection)
            {
                double inX = (InPosition / Duration) * w;
                double outX = (OutPosition / Duration) * w;
                double rangeW = Math.Max(1, outX - inX);

                dc.DrawRectangle(SelectionOverlayBrush, null, new Rect(inX, 0, rangeW, h));
                dc.DrawLine(InPen, new Point(inX, 0), new Point(inX, h));
                dc.DrawLine(OutPen, new Point(outX, 0), new Point(outX, h));

                // Draw small [I] and [O] flags
                DrawFlag(dc, inX, 14, "I", InPen.Brush);
                DrawFlag(dc, outX, 14, "O", OutPen.Brush);
            }

            // 4. Playhead Line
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
