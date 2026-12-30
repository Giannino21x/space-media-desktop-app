// The helper inside the process of a test window: only there Windows reports on an invisible desktop that somebody makes a
// window active (from another process it silently refuses). Runs the very file that ships. stdin and stdout belong to the
// helper; «wechsel» on stderr for every window that becomes the active one.
using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

static class Vordergrund {
  delegate void Melder(IntPtr haken, uint art, IntPtr fenster, int objekt, int kind, uint faden, uint zeit);
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint von, uint bis, IntPtr modul, Melder m, uint prozess, uint faden, uint flags);
  static readonly Melder melder = (k, a, f, o, c, t, z) => Console.Error.WriteLine("wechsel");

  [STAThread]
  static void Main(string[] a) {
    var fehler = new StreamWriter(Console.OpenStandardError()) { AutoFlush = true };
    Console.SetError(fehler);
    Console.SetOut(fehler);
    SetWinEventHook(3, 3, IntPtr.Zero, melder, 0, 0, 0); // EVENT_SYSTEM_FOREGROUND
    var f = Testfenster.Zeigen();
    f.Shown += (s, e) => {
      var helfer = new Thread(() => { Assembly.LoadFrom(a[0]).EntryPoint.Invoke(null, null); Environment.Exit(0); }) { IsBackground = true };
      helfer.SetApartmentState(ApartmentState.MTA);
      helfer.Start();
    };
    Application.Run(f);
  }
}
