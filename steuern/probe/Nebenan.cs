// Runs a program on a Windows desktop of its own that nobody sees: its windows have their own foreground and focus there and
// cannot take them from the person at the computer. The desktop goes with the last process on it.
// nebenan.exe <seconds> <output file> <program> [arguments]: ends with the exit code of the program, 124 = time is up.
// nebenan.exe wo: the name of the desktop it runs on.
// nebenan.exe lage <program> …: is the person away? Milliseconds since her last input, what Windows says about full screen, how much
//   speaks for a call (programs that hold the microphone or the camera, sound of Teams; -1 = Windows did not say), then per program how many of its windows
//   stand open on the screen. Numbers only, no name, no title; nothing is listened to. Started and guarded by nebenan.cjs.
// nebenan.exe anruf: only that number for a call, once a second, until its input is closed.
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

  // ---- a call ----

  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Geraete { }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IGeraete { void EnumAudioEndpoints(int richtung, int welche, out IListe l); }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IListe { void GetCount(out int n); void Item(int i, out IGeraet g); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IGeraet { void Activate(ref Guid art, int wo, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISitzungen { void Leer1(); void Leer2(); void GetSessionEnumerator(out ISitzungsliste l); }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISitzungsliste { void GetCount(out int n); void GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
  [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISitzung { void GetState(out int z); void L1(); void L2(); void L3(); void L4(); void L5(); void L6(); void L7(); void L8(); void L9(); void L10(); [PreserveSig] int GetProcessId(out int pid); }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Eintrag { public int Groesse, U1, Pid; public IntPtr U2; public int U3, U4, Eltern, U5, U6; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Datei; }
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint was, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr h, ref Eintrag e);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr h, ref Eintrag e);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

  /// Programs that hold the microphone or the camera right now: Windows keeps start and end of each use
  static int Halten(Microsoft.Win32.RegistryKey k) {
    int n = 0;
    if (k == null) return 0;
    object von = k.GetValue("LastUsedTimeStart"), bis = k.GetValue("LastUsedTimeStop");
    if (von is long && bis is long && (long)von > 0 && (long)bis == 0) {
      // A program that crashed never wrote its end: a desktop program counts only while it runs
      string exe = k.Name.Contains("\\NonPackaged\\") ? System.IO.Path.GetFileNameWithoutExtension(k.Name.Substring(k.Name.LastIndexOf('#') + 1)) : null;
      if (exe == null || Process.GetProcessesByName(exe).Length > 0) n++;
    }
    foreach (var name in k.GetSubKeyNames()) using (var u = k.OpenSubKey(name)) n += Halten(u);
    return n;
  }
  /// Sound going out of Teams, or of a program it started: in a call there is one all the time, also with the microphone off
  static int TeamsTon() {
    var eltern = new System.Collections.Generic.Dictionary<int, Eintrag>();
    var h = CreateToolhelp32Snapshot(2, 0);
    var e = new Eintrag { Groesse = Marshal.SizeOf(typeof(Eintrag)) };
    for (bool da = Process32FirstW(h, ref e); da; da = Process32NextW(h, ref e)) eltern[e.Pid] = e;
    CloseHandle(h);
    int n = 0, zahl;
    IListe geraete;
    ((IGeraete)new Geraete()).EnumAudioEndpoints(0 /* out */, 1 /* active */, out geraete);
    geraete.GetCount(out zahl);
    for (int i = 0; i < zahl; i++) {
      IGeraet g; object o; ISitzungsliste l; int m;
      var art = typeof(ISitzungen).GUID;
      geraete.Item(i, out g);
      g.Activate(ref art, 23, IntPtr.Zero, out o);
      ((ISitzungen)o).GetSessionEnumerator(out l);
      l.GetCount(out m);
      for (int j = 0; j < m; j++) {
        object s; int zustand, pid;
        l.GetSession(j, out s);
        ((ISitzung)s).GetState(out zustand);
        ((ISitzung)s).GetProcessId(out pid);
        if (zustand != 1) continue;
        for (int tiefe = 0; tiefe < 8 && eltern.TryGetValue(pid, out e); tiefe++, pid = e.Eltern) if (e.Datei.Equals("ms-teams.exe", StringComparison.OrdinalIgnoreCase)) { n++; break; }
      }
    }
    return n;
  }
  static int Anruf() {
    try {
      int n = TeamsTon();
      foreach (var was in new[] { "microphone", "webcam" })
        using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\" + was)) { if (k == null) return -1; n += Halten(k); }
      return n;
    } catch (Exception) { return -1; }
  }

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
      var zeile = new StringBuilder().Append(unchecked((uint)Environment.TickCount - e.Zeit)).Append(' ').Append(zustand).Append(' ').Append(Anruf());
      for (int i = 1; i < a.Length; i++) zeile.Append(' ').Append(Offen(a[i]));
      Console.WriteLine(zeile);
      return 0;
    }
    if (a.Length == 1 && a[0] == "anruf") {
      new System.Threading.Thread(() => { while (Console.In.ReadLine() != null) { } Environment.Exit(0); }) { IsBackground = true }.Start();
      for (;; System.Threading.Thread.Sleep(1000)) { Console.WriteLine(Anruf()); Console.Out.Flush(); }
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
