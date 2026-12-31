// The hand of the one run with real input (ein-lauf.cjs): moves the pointer, clicks and types as a person does, but only
// where a window of the run is. Before every press it asks Windows which window the press would reach, and refuses for any
// other one. The person comes first: at her own first click, key or real movement it lets go of everything and does
// nothing more («person» on stdout).
//
// One request per line, one answer per line: «<nr> <command> …» → «<nr> ja …» or «<nr> nein <reason>». On its own it says
// «person», and «vorne <handle>» whenever another window comes to the front. Titles and contents never leave it, except
// the calculator's display (`rechner`), for a calculator of the run.
// In a window of the person's own (`gast`) it does one thing: one click, and only where Windows shows the pointer for text, so
// never on a button or a link. No key ever goes there.
// What it holds it lets go by itself: after five seconds without a new request, when the run says `schluss`, and when the run is gone.
//   hand.exe          real input
//   hand.exe trocken [ms]  the same checks, no input at all (invisible desktop); ms instead of the five seconds
//   hand.exe los      lets go of every key and button a hand may still hold, then ends: before and after a run is ended by force
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

static class Hand {
  delegate bool Je(IntPtr h, IntPtr l);
  delegate IntPtr Haken(int code, IntPtr w, IntPtr l);
  delegate void Melder(IntPtr haken, uint art, IntPtr fenster, int objekt, int kind, uint faden, uint zeit);
  [StructLayout(LayoutKind.Sequential)] struct Punkt { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct Nachricht { public IntPtr H; public uint M; public IntPtr W, L; public uint Zeit; public Punkt P; }
  [StructLayout(LayoutKind.Sequential)] struct Maus { public int X, Y; public uint Daten, Flags, Zeit; public IntPtr Extra; }
  [StructLayout(LayoutKind.Sequential)] struct Tastatur { public ushort Vk, Scan; public uint Flags, Zeit; public IntPtr Extra; }
  [StructLayout(LayoutKind.Explicit)] struct Teil { [FieldOffset(0)] public Maus M; [FieldOffset(0)] public Tastatur T; }
  [StructLayout(LayoutKind.Sequential)] struct Eingabe { public uint Art; public Teil T; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Je f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Je f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr h, IntPtr nach, string klasse, string titel);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int wie);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr nach, int x, int y, int b, int ho, uint f);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Punkt p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint was);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out Punkt p);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int n);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint c, uint art);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, Eingabe[] e, int groesse);
  [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int art, Haken f, IntPtr modul, uint faden);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint von, uint bis, IntPtr modul, Melder m, uint prozess, uint faden, uint flags);
  [DllImport("user32.dll")] static extern int GetMessage(out Nachricht n, IntPtr h, uint a, uint b);
  [StructLayout(LayoutKind.Sequential)] struct Zeiger { public int Groesse, Flags; public IntPtr Bild; public Punkt P; }
  [StructLayout(LayoutKind.Sequential)] struct Letzte { public uint Groesse, Zeit; }
  [StructLayout(LayoutKind.Sequential)] struct Rand { public int L, O, R, U; }
  [DllImport("user32.dll")] static extern bool GetCursorInfo(ref Zeiger z);
  [DllImport("user32.dll")] static extern IntPtr LoadCursor(IntPtr modul, IntPtr name);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Letzte l);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rand r);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);

  sealed class Nein : Exception { public Nein(string grund) : base(grund) { } }

  static bool trocken;
  static volatile bool person;
  static readonly object Schloss = new object();
  static readonly HashSet<long> Erlaubt = new HashSet<long>();
  static readonly HashSet<long> Gaeste = new HashSet<long>();
  static readonly HashSet<int> Prozesse = new HashSet<int>();
  // What is held right now: it is let go whatever happens
  static readonly List<ushort> Gehalten = new List<ushort>();
  static bool tasteLinks;
  static int grenze = 5000, zuletzt = Environment.TickCount;
  static Timer wache;
  static Punkt gedacht;
  static readonly Haken mausHaken = MausHaken, tastenHaken = TastenHaken;
  static readonly Melder vorneMelder = (k, a, f, o, c, t, z) => Sagen("vorne " + f.ToInt64());
  static double weg;
  static int bewegt;
  static bool hatLetzten;

  static void Sagen(string s) { lock (Console.Out) Console.Out.WriteLine(s); }

  // ---- the person ----

  static void Person() {
    if (person) return;
    person = true;
    ThreadPool.QueueUserWorkItem(x => { Loslassen(); Sagen("person"); });
  }
  static IntPtr MausHaken(int code, IntPtr w, IntPtr l) {
    if (code >= 0) {
      var m = (Maus)Marshal.PtrToStructure(l, typeof(Maus)); // the first fields are those of MSLLHOOKSTRUCT: point, data, flags
      bool eigene = (m.Flags & 1) != 0;
      if (!eigene) {
        if (w.ToInt64() != 0x200) Person();
        else {
          // A desk that shakes is no person, nor is a single jump (the helper puts the pointer back): 40 px in at least 6 events
          Punkt jetzt; GetCursorPos(out jetzt);
          if (hatLetzten) weg += Math.Abs(m.X - jetzt.X) + Math.Abs(m.Y - jetzt.Y);
          hatLetzten = true;
          if (++bewegt >= 6 && weg > 40) Person();
        }
      }
    }
    return CallNextHookEx(IntPtr.Zero, code, w, l);
  }
  static IntPtr TastenHaken(int code, IntPtr w, IntPtr l) {
    if (code >= 0 && (Marshal.ReadInt32(l, 8) & 0x10) == 0) Person();
    return CallNextHookEx(IntPtr.Zero, code, w, l);
  }

  // ---- windows ----

  static string Name(int pid) { try { using (var p = Process.GetProcessById(pid)) return p.ProcessName; } catch (Exception) { return ""; } }
  static int Pid(IntPtr h) { int p; GetWindowThreadProcessId(h, out p); return p; }
  static bool Ist(IntPtr h, string programm) { return Name(Pid(h)).Equals(programm, StringComparison.OrdinalIgnoreCase); }
  static bool Darf(IntPtr h) { return h != IntPtr.Zero && (Erlaubt.Contains(h.ToInt64()) || Prozesse.Contains(Pid(h))); }

  /// Windows of a program: visible ones, or with `teil` those whose title holds it. Started without a console window
  /// (starten.cjs), a program may keep its first window hidden until `legen` shows it. An app of the Store sits in a frame of Windows
  static List<long> Suchen(string programm, string teil) {
    var r = new List<long>();
    EnumWindows((h, l) => {
      if (teil == "" && !IsWindowVisible(h)) return true;
      var s = new StringBuilder(512);
      GetClassName(h, s, 512);
      bool ja = false;
      if (s.ToString() == "ApplicationFrameWindow") EnumChildWindows(h, (k, x) => { if (Ist(k, programm)) ja = true; return !ja; }, IntPtr.Zero);
      else ja = s.ToString() != "Windows.UI.Core.CoreWindow" && Ist(h, programm);
      if (ja && teil != "") { GetWindowText(h, s, 512); ja = s.ToString().Contains(teil); }
      if (ja) r.Add(h.ToInt64());
      return true;
    }, IntPtr.Zero);
    return r;
  }
  static IntPtr Fenster(string s) {
    long n;
    if (!Int64.TryParse(s, out n) || !Darf(new IntPtr(n))) throw new Nein("fremd");
    return new IntPtr(n);
  }

  // ---- input ----

  static void Frei() { if (person) throw new Nein("person"); }
  static void Senden(params Eingabe[] e) {
    Frei();
    if (trocken) return;
    if (SendInput((uint)e.Length, e, Marshal.SizeOf(typeof(Eingabe))) != e.Length) throw new Nein("gesperrt");
  }
  static Eingabe Taste(ushort vk, bool hoch) {
    bool weit = vk == 0xA3 || vk == 0x2E || (vk >= 0x21 && vk <= 0x28);
    return new Eingabe { Art = 1, T = new Teil { T = new Tastatur { Vk = vk, Scan = (ushort)MapVirtualKey(vk, 0), Flags = (weit ? 1u : 0) | (hoch ? 2u : 0) } } };
  }
  static Eingabe Zeichen(char c, bool hoch) { return new Eingabe { Art = 1, T = new Teil { T = new Tastatur { Scan = c, Flags = 4u | (hoch ? 2u : 0) } } }; }
  static Eingabe Knopf(uint f) { return new Eingabe { Art = 0, T = new Teil { M = new Maus { Flags = f } } }; }
  static bool Getauscht { get { return GetSystemMetrics(23) != 0; } }

  static void Loslassen() {
    lock (Schloss) {
      var l = new List<Eingabe>();
      foreach (var vk in Gehalten) l.Add(Taste(vk, true));
      if (tasteLinks) l.Add(Knopf(Getauscht ? 0x10u : 0x4u));
      Gehalten.Clear(); tasteLinks = false;
      if (l.Count > 0 && !trocken) SendInput((uint)l.Count, l.ToArray(), Marshal.SizeOf(typeof(Eingabe)));
    }
  }

  static void LangeNichts() {
    lock (Schloss) if ((Gehalten.Count > 0 || tasteLinks) && unchecked(Environment.TickCount - zuletzt) > grenze) Loslassen();
  }
  /// Another hand may hang or be gone: what is down now, of the keys it uses, goes up
  static void AllesLos() {
    foreach (var vk in new ushort[] { 0xA0, 0xA2, 0xA3, 0xA4, 0x5A, 0x1B, 0x0D }) if ((GetAsyncKeyState(vk) & 0x8000) != 0) Gehalten.Add(vk);
    tasteLinks = (GetAsyncKeyState(Getauscht ? 2 : 1) & 0x8000) != 0;
    Loslassen();
  }

  static Punkt Ort() { Punkt p; if (trocken) return gedacht; GetCursorPos(out p); return p; }
  /// The window a click would reach now
  static IntPtr Unter() {
    var h = GetAncestor(WindowFromPoint(Ort()), 2 /* GA_ROOT */);
    if (!Darf(h)) { var k = new StringBuilder(200); GetClassName(h, k, 200); throw new Nein("fremd " + k); } // only the kind of window, never its title
    return h;
  }
  static IntPtr Gast(string s) {
    long n;
    if (!Int64.TryParse(s, out n) || !Gaeste.Contains(n)) throw new Nein("fremd");
    return new IntPtr(n);
  }
  /// Over that window of the person's, and over text in it?
  static bool UeberText(IntPtr gast) {
    if (GetAncestor(WindowFromPoint(Ort()), 2) != gast) return false;
    if (trocken) return true;
    var z = new Zeiger { Groesse = Marshal.SizeOf(typeof(Zeiger)) };
    return GetCursorInfo(ref z) && z.Flags == 1 && z.Bild == LoadCursor(IntPtr.Zero, new IntPtr(32513) /* IDC_IBEAM */);
  }
  /// The window a key would reach now. On an invisible desktop none is in front
  static void Vorne() { if (!trocken && !Darf(GetForegroundWindow())) throw new Nein("fremd-vorne"); }

  static void Links(bool runter) {
    lock (Schloss) { Senden(Knopf(runter ? (Getauscht ? 0x8u : 0x2u) : (Getauscht ? 0x10u : 0x4u))); tasteLinks = runter; }
  }
  static void Gleiten(int x, int y, int ms) {
    var von = Ort();
    int n = Math.Max(1, ms / 8);
    for (int i = 1; i <= n; i++) {
      Frei();
      double p = (double)i / n, e = p < 0.5 ? 4 * p * p * p : 1 - Math.Pow(-2 * p + 2, 3) / 2;
      gedacht = new Punkt { X = (int)Math.Round(von.X + (x - von.X) * e), Y = (int)Math.Round(von.Y + (y - von.Y) * e) };
      if (!trocken) {
        // A real movement (SetCursorPos alone raises no event for those who hook the mouse); absolute over all screens
        int l = GetSystemMetrics(76), o = GetSystemMetrics(77), b = GetSystemMetrics(78), h = GetSystemMetrics(79);
        Senden(new Eingabe { Art = 0, T = new Teil { M = new Maus { X = (int)(((gedacht.X - l) * 65536L + 32768) / b), Y = (int)(((gedacht.Y - o) * 65536L + 32768) / h), Flags = 0xC001 } } });
      }
      Thread.Sleep(8);
    }
  }

  static string Tun(string befehl, string[] a) {
    switch (befehl) {
      case "darf": foreach (var s in a) Erlaubt.Add(Int64.Parse(s)); return "";
      case "prozesse": foreach (var s in a) Prozesse.Add(Int32.Parse(s)); return "";
      case "gast": foreach (var s in a) Gaeste.Add(Int64.Parse(s)); return "";
      case "gastrand": { Rand r; if (IsIconic(Gast(a[0])) || !GetWindowRect(Gast(a[0]), out r)) throw new Nein("klein"); return r.L + " " + r.O + " " + (r.R - r.L) + " " + (r.U - r.O); }
      case "textklick": {
        var g = Gast(a[0]);
        if (!UeberText(g)) return "0";
        Thread.Sleep(80); // still so, not only on the way there
        if (!UeberText(g)) return "0";
        Links(true); Thread.Sleep(60); Links(false);
        return "1";
      }
      case "ruhe": { var l = new Letzte { Groesse = 8 }; GetLastInputInfo(ref l); return unchecked((uint)Environment.TickCount - l.Zeit).ToString(); }
      case "laeuft": { var p = Process.GetProcessesByName(a[0]); foreach (var x in p) x.Dispose(); return p.Length > 0 ? "1" : "0"; }
      case "suchen": return String.Join(" ", Suchen(a[0], a.Length > 1 ? a[1] : ""));
      case "legen": {
        var h = Fenster(a[0]);
        if (IsIconic(h) || IsZoomed(h) || !IsWindowVisible(h)) ShowWindow(h, 4 /* SHOWNOACTIVATE: restored */);
        SetWindowPos(h, IntPtr.Zero, Int32.Parse(a[1]), Int32.Parse(a[2]), Int32.Parse(a[3]), Int32.Parse(a[4]), 0x14 /* not activated, order kept */ | (a[3] == "0" ? 1u : 0) /* size kept */);
        return "";
      }
      case "heben": { // above every other plain window, without the keyboard: something of the machine may lie over it
        var h = Fenster(a[0]);
        SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x13); SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x13);
        return "";
      }
      case "schliessen": { // with a title: only while the window still shows that file. Word and Excel never without one: the person's may be open in the same program
        var h = Fenster(a[0]);
        if (a.Length < 2 && (Ist(h, "WINWORD") || Ist(h, "EXCEL"))) throw new Nein("ohne-titel");
        if (a.Length > 1) { var s = new StringBuilder(512); GetWindowText(h, s, 512); if (!s.ToString().Contains(a[1])) throw new Nein("anders"); }
        PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero);
        return "";
      }
      case "laenge": { // how much stands in a classic editor of the run, never what
        var feld = FindWindowEx(Fenster(a[0]), IntPtr.Zero, "Edit", null);
        if (feld == IntPtr.Zero) throw new Nein("kein-feld");
        return SendMessage(feld, 0x0E /* WM_GETTEXTLENGTH */, IntPtr.Zero, IntPtr.Zero).ToInt64().ToString();
      }
      case "rechner": {
        var h = Fenster(a[0]);
        var e = AutomationElement.FromHandle(h).FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.AutomationIdProperty, "CalculatorResults"));
        // Windows Server has the old one: its display is a text with a number for an id
        if (e == null && Suchen("win32calc", "").Contains(h.ToInt64()))
          foreach (var id in new[] { "150", "158" }) if (e == null) e = AutomationElement.FromHandle(h).FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.AutomationIdProperty, id));
        if (e == null || !(Suchen("CalculatorApp", "").Contains(h.ToInt64()) || Suchen("win32calc", "").Contains(h.ToInt64()))) throw new Nein("kein-rechner");
        return e.Current.Name;
      }
      case "vorne": { var h = GetForegroundWindow(); return Darf(h) ? h.ToInt64().ToString() : "0"; }
      case "wer": { var h = GetForegroundWindow(); var k = new StringBuilder(200); GetClassName(h, k, 200); return Name(Pid(h)) + " " + k; } // program and kind of the window in front, never its title
      case "unter": return Unter().ToInt64().ToString();
      case "maus": Gleiten(Int32.Parse(a[0]), Int32.Parse(a[1]), Int32.Parse(a[2])); return "";
      case "klick": { var h = Unter(); Links(true); Thread.Sleep(60); Links(false); return h.ToInt64().ToString(); }
      case "runter": { var h = Unter(); Links(true); return h.ToInt64().ToString(); }
      case "hoch": Links(false); return "";
      case "halten": Vorne(); lock (Schloss) foreach (var s in a) { var vk = UInt16.Parse(s); Senden(Taste(vk, false)); Gehalten.Add(vk); } return "";
      case "loslassen": Loslassen(); return "";
      case "schluss": person = true; Loslassen(); return ""; // the run is over: from here on no input, as if the person had come
      case "haelt": lock (Schloss) return (Gehalten.Count + (tasteLinks ? 1 : 0)).ToString();
      case "tasten": {
        Vorne();
        lock (Schloss) foreach (var s in a) { var vk = UInt16.Parse(s); Senden(Taste(vk, false)); Gehalten.Add(vk); }
        Thread.Sleep(40);
        Loslassen();
        return "";
      }
      case "text": foreach (char c in Encoding.UTF8.GetString(Convert.FromBase64String(a[0]))) { Vorne(); Senden(Zeichen(c, false), Zeichen(c, true)); Thread.Sleep(28); } return "";
      default: throw new Nein("befehl");
    }
  }

  [MTAThread]
  static int Main(string[] arg) {
    if (arg.Length == 1 && arg[0] == "los") { AllesLos(); return 0; }
    trocken = arg.Length > 0 && arg[0] == "trocken";
    if (trocken && arg.Length > 1) grenze = Int32.Parse(arg[1]);
    wache = new Timer(x => LangeNichts(), null, 100, 100);
    Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true });
    var ein = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
    var modul = GetModuleHandle(null);
    if (!trocken && (SetWindowsHookEx(14, mausHaken, modul, 0) == IntPtr.Zero || SetWindowsHookEx(13, tastenHaken, modul, 0) == IntPtr.Zero)) return 3;
    SetWinEventHook(3, 3, IntPtr.Zero, vorneMelder, 0, 0, 0);
    new Thread(() => {
      string z;
      while ((z = ein.ReadLine()) != null) {
        var t = z.Split(' ');
        zuletzt = Environment.TickCount;
        try { Sagen((t[0] + " ja " + Tun(t[1], t.Length > 2 ? new List<string>(t).GetRange(2, t.Length - 2).ToArray() : new string[0])).TrimEnd()); }
        catch (Nein n) { Loslassen(); Sagen(t[0] + " nein " + n.Message); }
        catch (Exception e) { Loslassen(); Sagen(t[0] + " nein " + e.GetType().Name); }
      }
      Loslassen();
      Environment.Exit(0);
    }) { IsBackground = true }.Start();
    Nachricht m;
    while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { }
    return 0;
  }
}
