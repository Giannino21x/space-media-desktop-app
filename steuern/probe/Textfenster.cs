// A window of our own with a WPF text field, for marke-lauf.cjs. WPF keeps an invisible system caret for screen readers.
// Without it only UI Automation is left, and there WPF tells wrong places on a scaled display.
//   textfenster.exe <percent>
// stdin: «haengen <ms>» (does not answer for so long) → «ok» · «setzen <0|1> <letter>» (1 = takes WPF's system caret away) → «ort x y height» (screen pixels) · ends with its stdin.
using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;

static class Textfenster {
  [DllImport("user32.dll")] static extern bool DestroyCaret();
  [STAThread]
  static void Main(string[] a) {
    double k = Int32.Parse(a[0]) / 100.0;
    var feld = new TextBox { AcceptsReturn = true, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(12), FontFamily = new FontFamily("Segoe UI"), Text = "Guten Tag Frau Brunner\r\nDie Offerte liegt bei.\r\n\r\nFreundliche Grüsse" };
    var w = new Window { Title = "SPACE Textfenster", Left = 60, Top = 60, Content = feld };
    w.Loaded += (s, e) => {
      double dpi = PresentationSource.FromVisual(w).CompositionTarget.TransformToDevice.M11;
      feld.FontSize = 15 * k / dpi; w.Width = 440 * k / dpi; w.Height = 260 * k / dpi;
    };
    w.ContentRendered += (s, e) => {
      Console.WriteLine("fenster " + new WindowInteropHelper(w).Handle.ToInt64());
      new Thread(() => {
        string z;
        while ((z = Console.ReadLine()) != null) {
          if (z.StartsWith("haengen ")) {
            int ms = Int32.Parse(z.Split(' ')[1]);
            w.Dispatcher.BeginInvoke((Action)(() => { Console.WriteLine("ok"); Thread.Sleep(ms); }));
            continue;
          }
          int stelle = Int32.Parse(z.Split(' ')[2]);
          bool weg = z.Split(' ')[1] == "1";
          w.Dispatcher.Invoke((Action)(() => { w.Activate(); Keyboard.Focus(feld); feld.CaretIndex = stelle; }));
          // After WPF has drawn, on the thread that owns the caret
          w.Dispatcher.Invoke((Action)(() => {
            if (weg) DestroyCaret();
            var r = feld.GetRectFromCharacterIndex(stelle);
            var p = feld.PointToScreen(r.TopLeft); var u = feld.PointToScreen(r.BottomLeft);
            if (weg) p = feld.PointToScreen(new Point(0, 0)); // then its edge
            Console.WriteLine("ort " + (int)Math.Round(p.X) + " " + (int)Math.Round(p.Y) + " " + (int)Math.Round(u.Y - p.Y));
          }), DispatcherPriority.ApplicationIdle);
        }
        Environment.Exit(0);
      }) { IsBackground = true }.Start();
    };
    new Application().Run(w);
  }
}
