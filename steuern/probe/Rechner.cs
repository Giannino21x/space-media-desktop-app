// For ein-zug.cjs: finds, reads and closes the Windows calculator, and nothing else. It never prints the title or the
// content of another window: only handles of calculator windows leave it.
//   rechner.exe suchen          → one handle per line
//   rechner.exe lesen <h>       → what the display says («Die Anzeige lautet 4»)
//   rechner.exe schliessen <h>  → asks this one window to close
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Automation;

static class Rechner {
  delegate bool Je(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Je f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Je f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);

  static bool VonRechner(IntPtr h) {
    int pid;
    GetWindowThreadProcessId(h, out pid);
    try { using (var p = Process.GetProcessById(pid)) return p.ProcessName.Equals("CalculatorApp", StringComparison.OrdinalIgnoreCase); } catch (ArgumentException) { return false; }
  }

  /// A frame of Windows (ApplicationFrameWindow) that holds the calculator, or a window of the calculator itself
  static bool IstRechner(IntPtr h) {
    if (!IsWindowVisible(h)) return false;
    var s = new StringBuilder(64);
    GetClassName(h, s, 64);
    if (s.ToString() != "ApplicationFrameWindow") return VonRechner(h) && s.ToString() != "Windows.UI.Core.CoreWindow";
    bool ja = false;
    EnumChildWindows(h, (k, l) => { if (VonRechner(k)) ja = true; return !ja; }, IntPtr.Zero);
    return ja;
  }

  static int Main(string[] a) {
    Console.OutputEncoding = new UTF8Encoding(false);
    if (a.Length == 1 && a[0] == "suchen") {
      EnumWindows((h, l) => { if (IstRechner(h)) Console.WriteLine(h.ToInt64()); return true; }, IntPtr.Zero);
      return 0;
    }
    long n;
    if (a.Length != 2 || !long.TryParse(a[1], out n) || !IstRechner(new IntPtr(n))) return 2;
    var f = new IntPtr(n);
    if (a[0] == "schliessen") return PostMessage(f, 0x10, IntPtr.Zero, IntPtr.Zero) ? 0 : 1;
    if (a[0] != "lesen") return 2;
    var e = AutomationElement.FromHandle(f).FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.AutomationIdProperty, "CalculatorResults"));
    if (e == null) return 1;
    Console.WriteLine(e.Current.Name);
    return 0;
  }
}
