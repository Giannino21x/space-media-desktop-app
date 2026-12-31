// Runs a program on a Windows desktop of its own that nobody sees: its windows have their own foreground and focus there and
// cannot take them from the person at the computer. The desktop goes with the last process on it.
// nebenan.exe <seconds> <output file> <program> [arguments]: ends with the exit code of the program, 124 = time is up.
// nebenan.exe wo: the name of the desktop it runs on.
// nebenan.exe lage <program> …: is the person away? Milliseconds since her last input, what Windows says about full screen, then
//   per program how many of its windows stand open on the screen. Numbers only, no title. Started and guarded by nebenan.cjs.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

static class Nebenan {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Start {
    public int Groesse; public string R1, Desktop, Titel; public int X, Y, B, H, Bz, Hz, Farbe, Flags; public short Zeigen, R2; public IntPtr R3, Ein, Aus, Fehler;
  }
  [StructLayout(LayoutKind.Sequential)] struct Prozess { public IntPtr P, T; public int Pid, Tid; }
  [StructLayout(LayoutKind.Sequential)] struct Sicherheit { public int Groesse; public IntPtr R; public int Erben; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktopW(string name, IntPtr a, IntPtr b, int flags, uint rechte, IntPtr s);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcessW(string app, StringBuilder zeile, IntPtr a, IntPtr b, bool erben, uint flags, IntPtr u, string ordner, ref Start s, out Prozess p);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateFileW(string name, uint zugriff, uint teilen, ref Sicherheit s, uint art, uint flags, IntPtr v);
  [DllImport("kernel32.dll")] static extern IntPtr CreateJobObjectW(IntPtr a, IntPtr name);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr p);
  [DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr job, uint code);
  [DllImport("kernel32.dll")] static extern int ResumeThread(IntPtr t);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out uint code);

  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint faden);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetUserObjectInformationW(IntPtr h, int was, StringBuilder name, int bytes, out int noetig);

  [StructLayout(LayoutKind.Sequential)] struct Letzte { public uint Groesse, Zeit; }
  [StructLayout(LayoutKind.Sequential)] struct Rand { public int L, O, R, U; }
  delegate bool Je(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Letzte l);
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int zustand);
  [DllImport("user32.dll")] static extern bool EnumWindows(Je f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rand r);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);

  static int Offen(string programm) {
    int n = 0;
    var pids = new System.Collections.Generic.HashSet<int>();
    foreach (var p in Process.GetProcessesByName(programm)) using (p) pids.Add(p.Id);
    EnumWindows((h, l) => {
      int pid; Rand r;
      GetWindowThreadProcessId(h, out pid);
      if (pids.Contains(pid) && IsWindowVisible(h) && !IsIconic(h) && GetWindowRect(h, out r) && r.R - r.L > 300 && r.U - r.O > 300) n++;
      return true;
    }, IntPtr.Zero);
    return n;
  }

  static int Main(string[] a) {
    if (a.Length > 0 && a[0] == "lage") {
      var e = new Letzte { Groesse = 8 };
      int zustand;
      if (!GetLastInputInfo(ref e) || SHQueryUserNotificationState(out zustand) != 0) return 3;
      var zeile = new StringBuilder().Append(unchecked((uint)Environment.TickCount - e.Zeit)).Append(' ').Append(zustand);
      for (int i = 1; i < a.Length; i++) zeile.Append(' ').Append(Offen(a[i]));
      Console.WriteLine(zeile);
      return 0;
    }
    if (a.Length == 1 && a[0] == "wo") {
      var n = new StringBuilder(128);
      int noetig;
      GetUserObjectInformationW(GetThreadDesktop(GetCurrentThreadId()), 2 /* name */, n, 256, out noetig);
      Console.WriteLine(n);
      return 0;
    }
    string name = "space-probe-" + System.Diagnostics.Process.GetCurrentProcess().Id;
    if (CreateDesktopW(name, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000 /* GENERIC_ALL */, IntPtr.Zero) == IntPtr.Zero) { Console.Error.WriteLine("Desktop: " + Marshal.GetLastWin32Error()); return 2; }
    var befehl = new StringBuilder();
    for (int i = 2; i < a.Length; i++) befehl.Append(i > 2 ? " " : "").Append('"').Append(a[i]).Append('"');
    var erben = new Sicherheit { Groesse = Marshal.SizeOf(typeof(Sicherheit)), Erben = 1 };
    var aus = CreateFileW(a[1], 0x40000000, 3, ref erben, 2, 0x80, IntPtr.Zero);
    var s = new Start { Desktop = "WinSta0\\" + name, Flags = 0x100, Aus = aus, Fehler = aus };
    s.Groesse = Marshal.SizeOf(typeof(Start));
    Prozess p;
    // Suspended until it is in the job: with the job everything it started ends too
    if (!CreateProcessW(null, befehl, IntPtr.Zero, IntPtr.Zero, true, 0x08000004 /* no console, suspended */, IntPtr.Zero, null, ref s, out p)) { Console.Error.WriteLine("Start: " + Marshal.GetLastWin32Error()); return 2; }
    var job = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
    AssignProcessToJobObject(job, p.P);
    ResumeThread(p.T);
    bool fertig = WaitForSingleObject(p.P, UInt32.Parse(a[0]) * 1000) == 0;
    uint code = 124;
    if (fertig) GetExitCodeProcess(p.P, out code);
    TerminateJobObject(job, 1);
    return (int)code;
  }
}
