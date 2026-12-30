// The shell's own question window (pc-frage.js) from outside, on the invisible desktop: says what stands in it and presses
// one of its buttons with BM_CLICK (UI Automation would send a key first). Only a window of the given process with exactly
// this title; no mouse, no keys.
//   fragefenster.exe <pid> <title> [button]     stdout: one line per text, base64; exit 3 = no such window within 5 s
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

static class Fragefenster {
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);

  static int Main(string[] a) {
    var gesucht = new AndCondition(
      new PropertyCondition(AutomationElement.ProcessIdProperty, Int32.Parse(a[0])),
      new PropertyCondition(AutomationElement.ClassNameProperty, "#32770"),
      new PropertyCondition(AutomationElement.NameProperty, a[1]));
    AutomationElement f = null;
    var uhr = Stopwatch.StartNew();
    while (f == null && uhr.ElapsedMilliseconds < 5000) { f = AutomationElement.RootElement.FindFirst(TreeScope.Children, gesucht); if (f == null) Thread.Sleep(50); }
    if (f == null) return 3;
    AutomationElement knopf = null;
    foreach (AutomationElement e in f.FindAll(TreeScope.Descendants, Condition.TrueCondition)) {
      var name = e.Current.Name ?? "";
      if (name != "") Console.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(name)));
      if (a.Length > 2 && name == a[2] && e.Current.ControlType == ControlType.Button) knopf = e;
    }
    if (a.Length < 3) return 0;
    if (knopf == null || knopf.Current.NativeWindowHandle == 0) return 4;
    PostMessage(new IntPtr(knopf.Current.NativeWindowHandle), 0xF5, IntPtr.Zero, IntPtr.Zero);
    return 0;
  }
}
