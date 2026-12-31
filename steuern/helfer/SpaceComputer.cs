// The Windows helper of «Computer steuern»: reads the controls of one window through UI Automation, takes a picture of that
// window and sends clicks and keys to it. A process of its own, because one app that does not answer can block UI
// Automation for good; stopping it ends every step at once.
//
// Reading the controls and checking them again before a press follow Opensky's windows-helper.cs (MIT, Copyright (c) 2026
// Saad Kamal and Opensky contributors, LIZENZEN-DRITTE.md).
//
// One JSON request per line on stdin, one answer per line on stdout, ends with stdin. It opens no file and no connection
// and writes no log; an error answers a fixed code, never the text of another app. Held here, whatever the caller asks:
//   - never a window of the app itself (the bot could press its own approval) and never one outside `begrenzen`
//   - real input only while the target window is in front, checked before every single event
//   - never a key or a value into a password field, and no key while the focused control cannot be read
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Automation.Text;

[assembly: AssemblyTitle("SPACE Computer steuern")]
[assembly: AssemblyProduct("SPACE Engine")]
[assembly: AssemblyCompany("SPACE Media")]
[assembly: AssemblyVersion("1.0.0.0")]

/// A refusal with a code the shell knows (steuern/helfer.js); never carries text from the screen.
public sealed class Nein : Exception {
  public readonly string Grund;
  public Nein(string grund) { Grund = grund; }
}

static class Win {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct Punkt { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct Faden { public int cb, flags; public IntPtr aktiv, fokus, fang, menue, zug, marke; public Rect rMarke; }
  [StructLayout(LayoutKind.Sequential)] public struct Maus { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] public struct Taste { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] public struct Teil { [FieldOffset(0)] public Maus m; [FieldOffset(0)] public Taste t; }
  [StructLayout(LayoutKind.Sequential)] public struct Eingabe { public uint art; public Teil u; }

  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder b, int n);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint was);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Punkt p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern uint RealGetWindowClassW(IntPtr h, StringBuilder name, uint zeichen);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] public static extern bool GetGUIThreadInfo(uint thread, ref Faden f);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref Punkt p);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr m, int art, out uint x, out uint y);
  [DllImport("oleacc.dll")] public static extern int AccessibleObjectFromWindow(IntPtr h, uint id, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out Accessibility.IAccessible a);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern uint SendInput(uint n, Eingabe[] e, int size);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out Punkt p);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern IntPtr GetKeyboardLayout(uint thread);
  [DllImport("user32.dll")] public static extern uint MapVirtualKeyExW(uint c, uint t, IntPtr layout);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vk);
  [DllImport("user32.dll")] public static extern IntPtr GetThreadDpiAwarenessContext();
  [DllImport("user32.dll")] public static extern bool AreDpiAwarenessContextsEqual(IntPtr a, IntPtr b);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out Rect r, int size);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
}

/// One top-level window, named by handle, process and the start of that process: a reused handle is another window.
sealed class Fenster {
  public readonly IntPtr H;
  public readonly int Pid;
  public readonly string Id, Programm;

  Fenster(IntPtr h, int pid, string programm, long start) {
    H = h; Pid = pid; Programm = programm;
    Id = h.ToInt64() + ":" + pid + ":" + start;
  }

  /// null = no usable window (gone, hidden, blocked by a dialog, or its process may not be read)
  public static Fenster Von(IntPtr h) {
    int pid;
    if (h == IntPtr.Zero || !Win.IsWindow(h) || !Win.IsWindowVisible(h) || Win.IsIconic(h)) return null;
    if (Win.GetWindowThreadProcessId(h, out pid) == 0 || pid <= 0) return null;
    try {
      using (var p = Process.GetProcessById(pid)) {
        long start;
        // The start time of an elevated process cannot be read: such a window takes no input from us anyway
        try { start = p.StartTime.Ticks; } catch (Exception) { return null; }
        return new Fenster(h, pid, p.ProcessName.ToLowerInvariant(), start);
      }
    } catch (Exception) { return null; }
  }

  public bool Vorne { get { return Win.GetForegroundWindow() == H; } }

  /// The visible frame in physical pixels (without the invisible resize border)
  public Rectangle Rahmen() {
    Win.Rect r;
    if (Win.DwmGetWindowAttribute(H, 9, out r, Marshal.SizeOf(typeof(Win.Rect))) != 0 && !Win.GetWindowRect(H, out r)) throw new Nein("fenster-weg");
    return Rectangle.FromLTRB(r.L, r.T, r.R, r.B);
  }
}

sealed class Element {
  public string id, rolle, name;
  public int x, y, breite, hoehe;
  public bool? zustand;
  public bool drueckbar, setzbar, geschuetzt;

  public bool Gleich(Element o) {
    return o != null && id == o.id && rolle == o.rolle && name == o.name && x == o.x && y == o.y &&
      breite == o.breite && hoehe == o.hoehe && zustand == o.zustand && geschuetzt == o.geschuetzt;
  }
}

static class Programm {
  const int MaxElemente = 160, MaxKnoten = 2500, MaxTiefe = 40, MaxBaumMs = 1500, MaxName = 120, MaxText = 600, MaxBildKante = 1400,
    MaxUnterMs = 1000, MaxGezeigtText = 2000, MaxAusschnittKante = 1024;
  // Marks our own events for anyone who hooks the input
  static readonly IntPtr Marke = new IntPtr(0x53504345);
  static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
  static readonly TreeWalker Weg = TreeWalker.ControlViewWalker;
  static readonly CacheRequest Cache = CacheAnlegen();
  // What else a program says about a field, and its value in the same round trip
  static readonly CacheRequest FeldCache = CacheAnlegen(AutomationElement.AutomationIdProperty, AutomationElement.HelpTextProperty,
    AutomationElement.ItemTypeProperty, AutomationElement.IsTextPatternAvailableProperty, ValuePattern.ValueProperty);
  // The controls of the last `baum`, by id, and the window they belong to
  static readonly Dictionary<string, KeyValuePair<AutomationElement, Element>> Gesehen = new Dictionary<string, KeyValuePair<AutomationElement, Element>>();
  static string gesehenIn = "";
  static readonly HashSet<int> Eigene = new HashSet<int>();
  // `begrenzen`: from then on only these windows; it can never be widened again in this process
  static HashSet<long> nur;
  // `hinten` of the first `begrenzen` (probes with their own window on a desktop where none can be in front): `setzen` works
  // behind too. Without a limit to named windows it does not exist; the app never sends it.
  static bool hinten;

  static CacheRequest CacheAnlegen(params AutomationProperty[] dazu) {
    var c = new CacheRequest();
    foreach (var p in new AutomationProperty[] {
      AutomationElement.ControlTypeProperty, AutomationElement.ProcessIdProperty, AutomationElement.IsPasswordProperty,
      AutomationElement.IsOffscreenProperty, AutomationElement.IsEnabledProperty, AutomationElement.BoundingRectangleProperty,
      AutomationElement.NameProperty, AutomationElement.IsTogglePatternAvailableProperty,
      AutomationElement.IsInvokePatternAvailableProperty, AutomationElement.IsSelectionItemPatternAvailableProperty,
      AutomationElement.IsExpandCollapsePatternAvailableProperty, AutomationElement.IsValuePatternAvailableProperty,
    }) c.Add(p);
    foreach (var p in dazu) c.Add(p);
    return c;
  }

  [MTAThread]
  static int Main() {
    // PER_MONITOR_AWARE_V2 comes from SpaceComputer.manifest; with anything else every place on the screen would be wrong
    if (!Win.AreDpiAwarenessContextsEqual(Win.GetThreadDpiAwarenessContext(), new IntPtr(-4))) return 2;
    var aus = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
    var ein = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
    string zeile;
    while ((zeile = ein.ReadLine()) != null) {
      object id = null;
      var antwort = new Dictionary<string, object>();
      try {
        var a = Json.Deserialize<Dictionary<string, object>>(zeile);
        a.TryGetValue("id", out id);
        antwort["wert"] = Ausfuehren(a);
        antwort["ok"] = true;
      } catch (Nein n) {
        antwort.Clear(); antwort["ok"] = false; antwort["grund"] = n.Grund;
      } catch (ElementNotAvailableException) {
        antwort.Clear(); antwort["ok"] = false; antwort["grund"] = "element-weg";
      } catch (Exception) {
        // The reason could quote another app: only that it failed
        antwort.Clear(); antwort["ok"] = false; antwort["grund"] = "fehler";
      }
      antwort["id"] = id;
      aus.WriteLine(Json.Serialize(antwort));
    }
    return 0;
  }

  static object Ausfuehren(Dictionary<string, object> a) {
    switch (Text(a, "befehl")) {
      case "start": return Start(a);
      case "begrenzen": return Begrenzen(a);
      case "fenster": return FensterListe();
      case "vorne": return Vorne();
      case "fokus": return Fokus(Ziel(a));
      case "baum": return Baum(Ziel(a));
      case "umgebung": return Umgebung(Ziel(a), a);
      case "bild": return Bild(Ziel(a));
      case "schreibmarke": return Schreibmarke(a);
      case "unter": return Unter(a);
      case "gezeigtes": return Gezeigtes(Ziel(a), a);
      case "druecken": return Druecken(Ziel(a), a);
      case "setzen": return Setzen(Ziel(a), a);
      case "holen": return Holen(Ziel(a));
      case "klicken": return Klicken(Ziel(a), a);
      case "scrollen": return Scrollen(Ziel(a), a);
      case "tippen": return Tippen(Ziel(a), a);
      case "taste": return Tasten(Ziel(a), a);
      default: throw new Nein("unbekannt");
    }
  }

  // ---- arguments ----

  static string Text(Dictionary<string, object> a, string k) {
    object v;
    return a.TryGetValue(k, out v) ? v as string ?? "" : "";
  }
  static int Zahl(Dictionary<string, object> a, string k) {
    object v;
    if (!a.TryGetValue(k, out v) || !(v is int)) throw new Nein("angaben");
    return (int)v;
  }
  static bool Ja(Dictionary<string, object> a, string k) {
    object v;
    return a.TryGetValue(k, out v) && v is bool && (bool)v;
  }

  // ---- windows ----

  /// First request: the process ids of the app itself. Without it nothing else runs.
  static object Start(Dictionary<string, object> a) {
    object v;
    if (Eigene.Count > 0) throw new Nein("schon-gestartet");
    var liste = a.TryGetValue("eigene", out v) ? v as System.Collections.ArrayList : null;
    if (liste == null || liste.Count == 0) throw new Nein("angaben");
    foreach (var p in liste) if (p is int && (int)p > 0) Eigene.Add((int)p);
    if (Eigene.Count != liste.Count) { Eigene.Clear(); throw new Nein("angaben"); }
    return true;
  }

  static object Begrenzen(Dictionary<string, object> a) {
    var neu = new HashSet<long>();
    foreach (var teil in Text(a, "fenster").Split(',')) {
      long h;
      if (!long.TryParse(teil, out h) || h == 0) throw new Nein("angaben");
      neu.Add(h);
    }
    if (nur == null) { nur = neu; hinten = Ja(a, "hinten"); } else nur.IntersectWith(neu);
    return true;
  }

  static bool Erlaubt(Fenster f) {
    return f != null && Eigene.Count > 0 && !Eigene.Contains(f.Pid) && (nur == null || nur.Contains(f.H.ToInt64()));
  }

  static Fenster Ziel(Dictionary<string, object> a) {
    string id = Text(a, "fenster");
    long h;
    if (Eigene.Count == 0 || !long.TryParse(id.Split(':')[0], out h)) throw new Nein("angaben");
    var f = Fenster.Von(new IntPtr(h));
    if (f == null || f.Id != id) throw new Nein("fenster-weg");
    if (!Erlaubt(f)) throw new Nein("nicht-erlaubt");
    return f;
  }

  static object Beschreiben(Fenster f) {
    var r = f.Rahmen();
    return new { id = f.Id, programm = f.Programm, x = r.X, y = r.Y, breite = r.Width, hoehe = r.Height, vorne = f.Vorne };
  }

  /// The windows a person sees as windows. No titles: they are content.
  static object FensterListe() {
    var liste = new List<object>();
    Win.EnumWindows((h, l) => {
      if (!Win.IsWindowVisible(h) || (Win.GetWindowLongW(h, -20) & 0x80) != 0) return true;
      int verhuellt;
      if (Win.DwmGetWindowAttribute(h, 14, out verhuellt, 4) == 0 && verhuellt != 0) return true;
      var f = Fenster.Von(h);
      if (!Erlaubt(f)) return true;
      // No exception may leave a callback of Windows: a window that just closed is left out
      try { var r = f.Rahmen(); if (r.Width > 0 && r.Height > 0) liste.Add(Beschreiben(f)); } catch (Nein) { }
      return liste.Count < 100;
    }, IntPtr.Zero);
    return liste;
  }

  /// The window in front; null = none we may use (our own, the lock screen, an elevated one)
  static object Vorne() {
    var f = Fenster.Von(Win.GetForegroundWindow());
    return Erlaubt(f) ? Beschreiben(f) : null;
  }

  // ---- where the next letter goes ----

  /// The place the dictated words will land: the caret of the field with the keyboard, else the edge of that field, else
  /// the middle of the window in front. A place only: no text, no name, nothing of the control. It presses, activates and
  /// changes nothing, so it also answers for the app's own window (she dictates into the app too). null = nothing usable.
  static object Schreibmarke(Dictionary<string, object> a) {
    var uhr = Stopwatch.StartNew();
    if (Eigene.Count == 0) throw new Nein("angaben");
    IntPtr h = Win.GetForegroundWindow();
    // A named window only for probes on a desktop where none can be in front (`begrenzen` with `hinten`)
    bool vorne = !a.ContainsKey("fenster");
    if (!vorne) { if (!hinten) throw new Nein("nicht-erlaubt"); h = Ziel(a).H; }
    var f = Fenster.Von(h);
    if (f == null || (nur != null && !nur.Contains(h.ToInt64()))) return null;
    // What Windows knows itself, without asking the program
    var rahmen = f.Rahmen();
    int pid;
    var g = new Win.Faden { cb = Marshal.SizeOf(typeof(Win.Faden)) };
    if (!Win.GetGUIThreadInfo(Win.GetWindowThreadProcessId(h, out pid), ref g)) g.fokus = g.marke = IntPtr.Zero;
    bool browser = VonChrome(h) || VonChrome(g.fokus); // some programs only hold a browser in a window of their own
    Rectangle? feld = null;
    // In a browser the window with the focus is the whole page, not a field
    if (!browser && g.fokus != IntPtr.Zero && g.fokus != h) { Win.Rect r; if (Win.GetWindowRect(g.fokus, out r)) feld = Rectangle.FromLTRB(r.L, r.T, r.R, r.B); }
    var m = SystemMarke(g);
    if (Passt(m, feld, rahmen)) return Ort("marke", "system", m.Value);

    // The rest asks the program, which may not answer: aside, and only until the time is up. A question that still hangs
    // from before blocks UI Automation for the next one too, then nobody is asked again: a young one about the same field is
    // waited for once more, that is how asking again gets its answer (marke.js)
    var s = new Stand { Feld = feld, Fenster = h, Fokus = g.fokus };
    bool laeuft = fragt != null && fragt.IsAlive;
    if (laeuft && gefragt.Fenster == h && gefragt.Fokus == g.fokus && gefragt.Seit.ElapsedMilliseconds < JungMs) {
      s = gefragt;
      fragt.Join((int)Math.Max(1, MaxMarkeMs - uhr.ElapsedMilliseconds));
    } else if (!laeuft) {
      gefragt = s;
      fragt = new Thread(() => { try { ProgrammFragen(s, vorne, browser, h, g.fokus, rahmen); } catch (Exception) { /* what is known so far */ } }) { IsBackground = true };
      fragt.SetApartmentState(ApartmentState.MTA);
      fragt.Start();
      fragt.Join((int)Math.Max(1, MaxMarkeMs - uhr.ElapsedMilliseconds));
    }
    lock (s) {
      if (s.Marke != null) return Ort("marke", s.Quelle, s.Marke.Value);
      feld = s.Feld;
    }
    if (feld != null) {
      var k = Rectangle.Intersect(feld.Value, rahmen);
      // Its edge where the first line begins, not the middle of a whole page
      if (k.Width > 0 && k.Height > 0) return Ort("feld", "", new Rectangle(k.X, k.Y, 0, Math.Min(k.Height, 28 * Dpi(h) / 96)));
    }
    return Ort("fenster", "", new Rectangle(rahmen.X + rahmen.Width / 2, rahmen.Y + rahmen.Height / 2, 0, 0));
  }

  static bool VonChrome(IntPtr h) {
    var k = new StringBuilder(64);
    return h != IntPtr.Zero && Win.GetClassName(h, k, 64) > 0 && k.ToString().StartsWith("Chrome_");
  }

  const int MaxMarkeMs = 120; // the whole command stays under 150 ms
  const int JungMs = 500; // older than that the caret has long been elsewhere
  static Thread fragt;
  static Stand gefragt;
  sealed class Stand { public Rectangle? Feld, Marke; public string Quelle; public IntPtr Fenster, Fokus; public readonly Stopwatch Seit = Stopwatch.StartNew(); }

  static void ProgrammFragen(Stand s, bool vorne, bool browser, IntPtr h, IntPtr fokus, Rectangle rahmen) {
    var m = fokus == IntPtr.Zero ? null : GemeldeteMarke(fokus);
    if (!Passt(m, s.Feld, rahmen) && fokus != h) m = GemeldeteMarke(h);
    if (Passt(m, s.Feld, rahmen)) { lock (s) { s.Marke = m; s.Quelle = "gemeldet"; } return; }
    // Chrome, Edge and their kin report a caret whenever a text field has one. UI Automation would tell nothing more, but it
    // makes them describe the whole page from then on: pages then draw about a third slower (measured, marke-lauf.cjs)
    if (browser) return;
    var e = vorne ? AutomationElement.FocusedElement : FokusIn(h);
    if (e == null) return;
    var b = e.Current.BoundingRectangle;
    object muster;
    bool text = e.TryGetCurrentPattern(TextPattern.Pattern, out muster);
    if (!b.IsEmpty && b.Width > 0 && b.Height > 0 && Ganz(b).IntersectsWith(rahmen) && (text || Rolle(e.Current.ControlType) == "feld")) lock (s) s.Feld = Ganz(b);
    // Windows' own edit fields have a system caret; asked for a range here some would activate their window (`Klassisch`)
    if (!text || Klassisch(e)) return;
    // WPF tells the places of its text without the scale of Windows (measured at 200 %: half the way): its own caret or the edge
    if (e.Current.FrameworkId == "WPF" && Dpi(h) != 96) return;
    m = TextMarke((TextPattern)muster, s.Feld);
    if (Passt(m, s.Feld, rahmen)) lock (s) { s.Marke = m; s.Quelle = "text"; }
  }

  static object Ort(string art, string quelle, Rectangle r) { return new { art = art, quelle = quelle, x = r.X, y = r.Y + r.Height / 2, hoehe = r.Height }; }

  static int Dpi(IntPtr h) {
    uint x, y;
    return Win.GetDpiForMonitor(Win.MonitorFromWindow(h, 2), 0, out x, out y) == 0 && x > 0 ? (int)x : 96;
  }

  /// A caret scrolled out of its field, or left over from another one, is none
  static bool Passt(Rectangle? m, Rectangle? feld, Rectangle rahmen) {
    if (m == null || m.Value.Height < 2) return false;
    var p = new Point(m.Value.X, m.Value.Y + m.Value.Height / 2);
    var r = feld == null ? rahmen : Rectangle.Intersect(feld.Value, rahmen);
    r.Inflate(4, 4);
    return r.Contains(p);
  }

  /// The caret Windows itself draws. Its place comes in the pixels of its window: a window that Windows enlarges has others
  static Rectangle? SystemMarke(Win.Faden g) {
    if (g.marke == IntPtr.Zero || g.rMarke.B <= g.rMarke.T) return null;
    var o = new Win.Punkt();
    if (!Win.ClientToScreen(g.marke, ref o)) return null;
    double k = Dpi(g.marke) / (double)Math.Max(96u, Win.GetDpiForWindow(g.marke));
    return new Rectangle(o.X + (int)Math.Round(g.rMarke.L * k), o.Y + (int)Math.Round(g.rMarke.T * k), 0, (int)Math.Round((g.rMarke.B - g.rMarke.T) * k));
  }

  /// The caret a program draws itself and reports to screen readers (browsers, Word)
  static Rectangle? GemeldeteMarke(IntPtr h) {
    try {
      var iid = new Guid("618736E0-3C3D-11CF-810C-00AA00389B71");
      Accessibility.IAccessible a;
      if (Win.AccessibleObjectFromWindow(h, 0xFFFFFFF8, ref iid, out a) != 0 || a == null) return null; // OBJID_CARET
      // A program that has put its caret away may still know the last place
      if ((Convert.ToInt32(a.get_accState(0)) & 0x8000) != 0) return null; // STATE_SYSTEM_INVISIBLE
      int x, y, b, hoehe;
      a.accLocation(out x, out y, out b, out hoehe, 0);
      return hoehe > 0 ? new Rectangle(x, y, 0, hoehe) : (Rectangle?)null;
    } catch (Exception) { return null; }
  }

  /// The start of the selection (the pasted words replace it). A range without a letter has no place of its own: then the
  /// left edge of the next letter, or the right edge of the one before. On an empty line neither has a place: as many lines
  /// below the last letter as there are breaks between. Never ExpandToEnclosingUnit.
  static Rectangle? TextMarke(TextPattern t, Rectangle? feld) {
    var wahl = t.GetSelection();
    if (wahl.Length == 0) return null;
    var r = wahl[0].Clone();
    foreach (var z in r.GetBoundingRectangles()) if (z.Height >= 2) return new Rectangle((int)Math.Round(z.X), (int)Math.Round(z.Y), 0, (int)Math.Round(z.Height));
    var nach = r.Clone();
    if (nach.MoveEndpointByUnit(TextPatternRangeEndpoint.End, TextUnit.Character, 1) != 0)
      foreach (var z in nach.GetBoundingRectangles()) if (z.Height >= 2) return new Rectangle((int)Math.Round(z.X), (int)Math.Round(z.Y), 0, (int)Math.Round(z.Height));
    for (int zeilen = 0; zeilen < 4 && r.MoveEndpointByUnit(TextPatternRangeEndpoint.Start, TextUnit.Character, -1) != 0; zeilen++) {
      var alle = r.GetBoundingRectangles();
      for (int i = alle.Length - 1; i >= 0; i--) if (alle[i].Height >= 2) {
        int hoehe = (int)Math.Round(alle[i].Height), y = (int)Math.Round(alle[i].Y);
        if (zeilen == 0) return new Rectangle((int)Math.Round(alle[i].Right), y, 0, hoehe);
        return feld == null ? (Rectangle?)null : new Rectangle(feld.Value.X + hoehe / 3, y + zeilen * hoehe, 0, hoehe);
      }
    }
    return null;
  }

  /// Only for probes: the control with the keyboard inside a window that is not in front
  static AutomationElement FokusIn(IntPtr h) {
    var e = AutomationElement.FromHandle(h);
    return e.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.HasKeyboardFocusProperty, true)) ?? e;
  }

  static object Holen(Fenster f) {
    if (f.Vorne) return true;
    Win.SetForegroundWindow(f.H);
    for (int i = 0; i < 20 && !f.Vorne; i++) Thread.Sleep(15);
    if (!f.Vorne) throw new Nein("nicht-vorne");
    return true;
  }

  // ---- reading controls ----

  static string Rolle(ControlType t) {
    if (t == ControlType.Button || t == ControlType.SplitButton) return "knopf";
    if (t == ControlType.Hyperlink) return "link";
    if (t == ControlType.CheckBox) return "haken";
    if (t == ControlType.RadioButton) return "wahl";
    if (t == ControlType.TabItem) return "reiter";
    if (t == ControlType.MenuItem) return "menue";
    if (t == ControlType.ListItem || t == ControlType.TreeItem || t == ControlType.DataItem) return "eintrag";
    if (t == ControlType.ComboBox) return "auswahl";
    if (t == ControlType.Edit || t == ControlType.Document || t == ControlType.Spinner) return "feld";
    return null;
  }

  static string IdVon(AutomationElement e) {
    var id = e.GetRuntimeId();
    if (id == null || id.Length == 0) throw new Nein("element-weg");
    return String.Join(".", id);
  }

  static bool Kann(AutomationElement e, AutomationProperty p) { return e.GetCachedPropertyValue(p) as bool? == true; }

  static bool? Zustand(AutomationElement e, string rolle) {
    if (Kann(e, AutomationElement.IsTogglePatternAvailableProperty)) {
      var v = e.GetCurrentPropertyValue(TogglePattern.ToggleStateProperty, true);
      if (v is ToggleState) return (ToggleState)v == ToggleState.On ? true : (ToggleState)v == ToggleState.Off ? false : (bool?)null;
    }
    if ((rolle == "wahl" || rolle == "reiter" || rolle == "eintrag") && Kann(e, AutomationElement.IsSelectionItemPatternAvailableProperty))
      return e.GetCurrentPropertyValue(SelectionItemPattern.IsSelectedProperty, true) as bool?;
    return null;
  }

  /// `e` with fresh cache. Never its value: what stands in a field reaches the bot only in the picture.
  static Element Lesen(AutomationElement e) {
    var c = e.Cached;
    string rolle = Rolle(c.ControlType);
    var b = c.BoundingRectangle;
    if (rolle == null || !c.IsEnabled || c.IsOffscreen || b.IsEmpty || b.Width < 1 || b.Height < 1) return null;
    string name = (c.Name ?? "").Trim();
    if (name.Length > MaxName) name = name.Substring(0, MaxName);
    return new Element {
      id = IdVon(e), rolle = rolle, name = name, zustand = Zustand(e, rolle), geschuetzt = c.IsPassword,
      x = (int)Math.Round(b.X), y = (int)Math.Round(b.Y), breite = (int)Math.Round(b.Width), hoehe = (int)Math.Round(b.Height),
      drueckbar = rolle != "feld" && (Kann(e, AutomationElement.IsInvokePatternAvailableProperty) || Kann(e, AutomationElement.IsTogglePatternAvailableProperty) ||
        Kann(e, AutomationElement.IsSelectionItemPatternAvailableProperty) || Kann(e, AutomationElement.IsExpandCollapsePatternAvailableProperty)),
      setzbar = rolle == "feld" && !c.IsPassword && Kann(e, AutomationElement.IsValuePatternAvailableProperty),
    };
  }

  static object Baum(Fenster f) {
    Gesehen.Clear();
    gesehenIn = f.Id;
    var liste = new List<Element>();
    var uhr = Stopwatch.StartNew();
    int knoten = 0;
    bool gekuerzt = false;
    Besuchen(AutomationElement.FromHandle(f.H), 0, liste, uhr, ref knoten, ref gekuerzt);
    return new { fenster = Beschreiben(f), elemente = liste, gekuerzt = gekuerzt };
  }

  static void Besuchen(AutomationElement eltern, int tiefe, List<Element> liste, Stopwatch uhr, ref int knoten, ref bool gekuerzt) {
    if (tiefe >= MaxTiefe) { gekuerzt = true; return; }
    for (var e = Weg.GetFirstChild(eltern, Cache); e != null; e = Weg.GetNextSibling(e, Cache)) {
      if (++knoten > MaxKnoten || liste.Count >= MaxElemente || uhr.ElapsedMilliseconds > MaxBaumMs) gekuerzt = true;
      if (gekuerzt) return;
      if (Eigene.Contains(e.Cached.ProcessId)) continue;
      var g = Lesen(e);
      if (g != null && !Gesehen.ContainsKey(g.id)) { liste.Add(g); Gesehen[g.id] = new KeyValuePair<AutomationElement, Element>(e, g); }
      Besuchen(e, tiefe + 1, liste, uhr, ref knoten, ref gekuerzt);
      if (gekuerzt) return;
    }
  }

  /// What a neutral button («OK», «Weiter») stands beside: the title of the window or dialog around it and the labels in
  /// there, the nearest first. Only for the shell's own question (regeln.js), it goes no further. Labels only, never what
  /// stands in a field. `ganz` = false: not everything was read.
  static object Umgebung(Fenster f, Dictionary<string, object> a) {
    string id = Text(a, "element");
    KeyValuePair<AutomationElement, Element> g;
    AutomationElement knopf = null;
    if (gesehenIn == f.Id && Gesehen.TryGetValue(id, out g)) knopf = g.Key;
    else { var fokus = AutomationElement.FocusedElement; if (fokus != null && IdVon(fokus) == id) knopf = fokus; }
    if (knopf == null) throw new Nein("element-weg");
    var b = knopf.Current.BoundingRectangle;
    if (b.IsEmpty) throw new Nein("element-weg");

    var oben = AutomationElement.FromHandle(f.H);
    AutomationElement rahmen = null;
    bool drin = false;
    var e = knopf;
    for (int i = 0; i < MaxTiefe + 20 && e != null && !drin; i++) {
      drin = Automation.Compare(e, oben);
      if (rahmen == null && (drin || e.Current.ControlType == ControlType.Window)) rahmen = e;
      e = Weg.GetParent(e);
    }
    if (!drin) throw new Nein("element-weg");
    object modal = rahmen.GetCurrentPropertyValue(WindowPattern.IsModalProperty, true);
    // A window inside the window is a dialog too, unless it can be made small or large: that is a document in its program
    bool innen = !Automation.Compare(rahmen, oben) && !true.Equals(rahmen.GetCurrentPropertyValue(WindowPattern.CanMinimizeProperty)) && !true.Equals(rahmen.GetCurrentPropertyValue(WindowPattern.CanMaximizeProperty));
    bool dialog = innen || Win.GetWindow(f.H, 4) != IntPtr.Zero || rahmen.Current.ClassName == "#32770" || (modal is bool && (bool)modal);
    // Enter in a field: in an ordinary window nothing is read
    if (!dialog && a.ContainsKey("nurDialog") && true.Equals(a["nurDialog"])) return new { titel = "", text = "", dialog = false, ganz = true };

    var texte = new List<KeyValuePair<double, string>>();
    var uhr = Stopwatch.StartNew();
    int knoten = 0;
    bool ganz = true;
    Texte(rahmen, 0, b, texte, uhr, ref knoten, ref ganz);
    texte.Sort((p, q) => p.Key.CompareTo(q.Key));
    var alles = new StringBuilder();
    foreach (var t in texte) {
      if (alles.Length >= MaxText) break;
      alles.Append(t.Value).Append('\n');
    }
    string titel = rahmen.Current.Name ?? "", text = alles.ToString();
    return new { titel = titel.Length > MaxText ? titel.Substring(0, MaxText) : titel, text = text.Length > MaxText ? text.Substring(0, MaxText) : text, dialog = dialog, ganz = ganz };
  }

  static void Texte(AutomationElement eltern, int tiefe, System.Windows.Rect knopf, List<KeyValuePair<double, string>> texte, Stopwatch uhr, ref int knoten, ref bool ganz) {
    if (tiefe >= MaxTiefe) { ganz = false; return; }
    for (var e = Weg.GetFirstChild(eltern, Cache); e != null; e = Weg.GetNextSibling(e, Cache)) {
      if (++knoten > MaxKnoten || uhr.ElapsedMilliseconds > MaxBaumMs) ganz = false;
      if (!ganz) return;
      var c = e.Cached;
      if (Eigene.Contains(c.ProcessId)) continue;
      var r = c.BoundingRectangle;
      if (c.ControlType == ControlType.Text && !c.IsPassword && !c.IsOffscreen && !r.IsEmpty && !String.IsNullOrWhiteSpace(c.Name)) {
        double dx = Math.Max(0, Math.Max(r.Left - knopf.Right, knopf.Left - r.Right)), dy = Math.Max(0, Math.Max(r.Top - knopf.Bottom, knopf.Top - r.Bottom));
        texte.Add(new KeyValuePair<double, string>(dx * dx + dy * dy, c.Name.Trim()));
      }
      Texte(e, tiefe + 1, knopf, texte, uhr, ref knoten, ref ganz);
      if (!ganz) return;
    }
  }

  /// The control with the keyboard in this window; null = none that can be read
  static Element FokusElement(Fenster f) {
    if (!f.Vorne) return null;
    var e = AutomationElement.FocusedElement;
    if (e == null) return null;
    e = e.GetUpdatedCache(Cache);
    var c = e.Cached;
    // It must sit in this window, not in one that just came up
    var oben = e;
    for (int i = 0; i < MaxTiefe + 20 && oben != null; i++) {
      if (oben.Current.NativeWindowHandle != 0 && Win.GetAncestor(new IntPtr(oben.Current.NativeWindowHandle), 2) == f.H) {
        var b = c.BoundingRectangle;
        if (b.IsEmpty) b = new System.Windows.Rect(0, 0, 0, 0);
        return new Element {
          id = IdVon(e), rolle = Rolle(c.ControlType) ?? "", name = Kurz(c.Name), geschuetzt = c.IsPassword,
          x = (int)Math.Round(b.X), y = (int)Math.Round(b.Y), breite = (int)Math.Round(b.Width), hoehe = (int)Math.Round(b.Height),
        };
      }
      oben = Weg.GetParent(oben);
    }
    return null;
  }
  static string Kurz(string s) { s = (s ?? "").Trim(); return s.Length > MaxName ? s.Substring(0, MaxName) : s; }
  static object Fokus(Fenster f) { return FokusElement(f); }

  // ---- the picture: this window only, never what lies over or beside it; only over stdout, never a file ----

  static object Bild(Fenster f) { return Aufnehmen(f, null, null, MaxBildKante); }

  /// `ausschnitt` and `schwarz` in places on the screen; null = all of the window, nothing blackened
  static object Aufnehmen(Fenster f, Rectangle? ausschnitt, List<Rectangle> schwarz, int maxKante) {
    Win.Rect aussen;
    if (!Win.GetWindowRect(f.H, out aussen)) throw new Nein("fenster-weg");
    int b = aussen.R - aussen.L, h = aussen.B - aussen.T;
    if (b < 1 || h < 1 || (long)b * h > 64L * 1000 * 1000) throw new Nein("bild");
    var teil = Rectangle.Intersect(ausschnitt ?? new Rectangle(aussen.L, aussen.T, b, h), new Rectangle(aussen.L, aussen.T, b, h));
    if (teil.Width < 1 || teil.Height < 1) throw new Nein("bild");
    using (var voll = new Bitmap(b, h, PixelFormat.Format32bppRgb)) {
      using (var g = Graphics.FromImage(voll)) {
        var dc = g.GetHdc();
        bool ok;
        try { ok = Win.PrintWindow(f.H, dc, 2 /* PW_RENDERFULLCONTENT */); } finally { g.ReleaseHdc(dc); }
        if (!ok) throw new Nein("bild");
        // Before it is made smaller: nothing of the field may run into its neighbours
        if (schwarz != null) foreach (var r in schwarz) g.FillRectangle(Brushes.Black, r.X - aussen.L - 3, r.Y - aussen.T - 3, r.Width + 6, r.Height + 6);
      }
      double faktor = Math.Min(1.0, (double)maxKante / Math.Max(teil.Width, teil.Height));
      int kb = Math.Max(1, (int)Math.Round(teil.Width * faktor)), kh = Math.Max(1, (int)Math.Round(teil.Height * faktor));
      using (var klein = new Bitmap(kb, kh, PixelFormat.Format24bppRgb)) {
        using (var g = Graphics.FromImage(klein)) {
          g.InterpolationMode = InterpolationMode.HighQualityBicubic;
          g.DrawImage(voll, new Rectangle(0, 0, kb, kh), new Rectangle(teil.X - aussen.L, teil.Y - aussen.T, teil.Width, teil.Height), GraphicsUnit.Pixel);
        }
        using (var s = new MemoryStream()) {
          klein.Save(s, ImageFormat.Png);
          // x/y/faktor: a point of the picture is x + px / faktor on the screen
          return new { mime = "image/png", daten = Convert.ToBase64String(s.ToArray()), breite = kb, hoehe = kh, x = teil.X, y = teil.Y, faktor = faktor };
        }
      }
    }
  }

  // ---- what the person points at (read only) ----

  // The element of the last `unter`: `gezeigtes` reads this one and no other
  static AutomationElement gezeigt;
  static string gezeigtId = "", gezeigtIn = "";

  /// The window a person sees at this point. `maske`: our own see-through windows, they are looked past. Any other window
  /// of ours, one of an elevated program or one we may not use ends the search: never what lies hidden behind it.
  static Fenster FensterBei(int x, int y, Dictionary<string, object> a) {
    foreach (var w in VonOben(a)) {
      if (!w.Value.Contains(x, y)) continue;
      var f = Fenster.Von(w.Key);
      return Erlaubt(f) ? f : null;
    }
    return null;
  }

  /// The windows on the screen from the top down, without the masks and what lets every click through. After `begrenzen`
  /// only the allowed ones: a test window is looked at as if nothing lay over it.
  static List<KeyValuePair<IntPtr, Rectangle>> VonOben(Dictionary<string, object> a) {
    var maske = new HashSet<string>(Text(a, "maske").Split(','));
    var liste = new List<KeyValuePair<IntPtr, Rectangle>>();
    Win.EnumWindows((h, l) => {
      if (!Win.IsWindowVisible(h) || Win.IsIconic(h) || (nur != null && !nur.Contains(h.ToInt64()))) return true;
      int verhuellt;
      if (Win.DwmGetWindowAttribute(h, 14, out verhuellt, 4) == 0 && verhuellt != 0) return true;
      Win.Rect r;
      if (Win.DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(Win.Rect))) != 0 && !Win.GetWindowRect(h, out r)) return true;
      if (r.R <= r.L || r.B <= r.T) return true;
      int pid;
      Win.GetWindowThreadProcessId(h, out pid);
      if (Eigene.Contains(pid) ? maske.Contains(h.ToInt64().ToString()) : (Win.GetWindowLongW(h, -20) & 0x20 /* click-through */) != 0) return true;
      liste.Add(new KeyValuePair<IntPtr, Rectangle>(h, Rectangle.FromLTRB(r.L, r.T, r.R, r.B)));
      return true;
    }, IntPtr.Zero);
    return liste;
  }

  /// What lies over this window: the person does not see what is under it, so it is not shown either
  static List<Rectangle> Verdeckt(Fenster f, Dictionary<string, object> a) {
    var liste = new List<Rectangle>();
    foreach (var w in VonOben(a)) { if (w.Key == f.H) return liste; liste.Add(w.Value); }
    throw new Nein("fenster-weg");
  }

  static Rectangle Ganz(System.Windows.Rect r) {
    return r.IsEmpty ? Rectangle.Empty : new Rectangle((int)Math.Round(r.X), (int)Math.Round(r.Y), (int)Math.Round(r.Width), (int)Math.Round(r.Height));
  }

  /// Fields whose content never leaves the helper: password fields, those the shell names (`feldMuster`, regeln.js) by
  /// label, hint, type or id, and any field that holds something like a card number or an IBAN, whatever it is called
  static Regex Feldmuster(Dictionary<string, object> a) {
    var m = Text(a, "feldMuster");
    if (m == "" || m.Length > 4000) throw new Nein("angaben");
    return new Regex(m, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100));
  }
  static bool IstFeld(ControlType t) { return Rolle(t) == "feld" || t == ControlType.ComboBox; }
  static bool Geschuetzt(AutomationElement e, Regex muster) {
    if (e.Cached.IsPassword) return true;
    if (!IstFeld(e.Cached.ControlType) || e.Cached.ControlType == ControlType.Document) return false;
    return FeldGeschuetzt(e.GetUpdatedCache(FeldCache), muster);
  }
  /// `e` read with FeldCache
  static bool FeldGeschuetzt(AutomationElement e, Regex muster) {
    var c = e.Cached;
    if (c.IsPassword) return true;
    // Some programs report the value as the name, and a hint may be a sample number
    foreach (var t in new[] { c.Name, c.HelpText, c.ItemType }) if (muster.IsMatch(t ?? "") || Zahlungsnummer(t)) return true;
    // cardCvc → card Cvc: the short words of the pattern stand alone
    if (muster.IsMatch(Regex.Replace(c.AutomationId ?? "", @"(?<=\p{Ll})(?=\p{Lu})", " "))) return true;
    var wert = e.GetCachedPropertyValue(ValuePattern.ValueProperty) as string;
    if (String.IsNullOrEmpty(wert) && !Kann(e, AutomationElement.IsValuePatternAvailableProperty) && Kann(e, AutomationElement.IsTextPatternAvailableProperty)) {
      try { wert = ((TextPattern)e.GetCurrentPattern(TextPattern.Pattern)).DocumentRange.GetText(64); } catch (InvalidOperationException) { }
    }
    return Zahlungsnummer(wert);
  }
  /// The whole text looks like a card number (its check digit fits, or it is written in the groups of a card) or an IBAN.
  /// The value is only looked at here: it goes into no answer and no error.
  static bool Zahlungsnummer(string s) {
    s = (s ?? "").Trim();
    if (s.Length < 13 || s.Length > 60) return false;
    if (Regex.IsMatch(s, @"^\d{4}([ -])\d{4}\1\d{4}\1\d{1,7}$|^\d{4}([ -])\d{6}\2\d{4,5}$")) return true;
    var z = Regex.Replace(s, @"[\s.\-]", "");
    if (Regex.IsMatch(z, @"^[A-Za-z]{2}\d{2}[A-Za-z0-9]{11,30}$")) return true;
    if (!Regex.IsMatch(z, @"^[0-9]{13,19}$")) return false;
    int summe = 0;
    for (int i = 0; i < z.Length; i++) { int d = z[z.Length - 1 - i] - '0'; if (i % 2 == 1 && (d *= 2) > 9) d -= 9; summe += d; }
    return summe % 10 == 0;
  }

  static string ZeigeRolle(ControlType t) {
    return t == ControlType.Text ? "text" : t == ControlType.Image ? "bild" : Rolle(t);
  }

  /// The way from a window down to what lies at a point. Smallest first; an empty surface is left again for the next one
  /// at the same place: Chromium lays an empty window of the same size over every page.
  sealed class Suche {
    internal System.Windows.Point Punkt;
    internal Regex Muster;
    internal int Frist;
    internal bool Geschuetzt; // a protected field was on any way tried
    readonly Stopwatch uhr = Stopwatch.StartNew();
    int knoten;
    bool Zu { get { return knoten > MaxKnoten || uhr.ElapsedMilliseconds > Frist; } }

    internal List<AutomationElement> Ab(AutomationElement e, int tiefe) {
      var bester = new List<AutomationElement>();
      if (tiefe >= MaxTiefe || Zu) return bester;
      // One request per level: asking for one sibling after the other takes far too long on a web page
      AutomationElementCollection kinder;
      using (Cache.Activate()) kinder = e.FindAll(TreeScope.Children, Automation.ControlViewCondition);
      var hier = new List<KeyValuePair<double, AutomationElement>>();
      foreach (AutomationElement k in kinder) {
        if (++knoten > MaxKnoten) break;
        var c = k.Cached;
        if (Eigene.Contains(c.ProcessId) || c.IsOffscreen) continue;
        var r = c.BoundingRectangle;
        // Some containers of web pages have no area of their own: they come last
        if (r.IsEmpty || r.Width < 1 || r.Height < 1) hier.Add(new KeyValuePair<double, AutomationElement>(Double.MaxValue, k));
        else if (r.Contains(Punkt)) hier.Add(new KeyValuePair<double, AutomationElement>(r.Width * r.Height, k));
      }
      hier.Reverse(); // of two alike the later one lies on top; the sort below keeps the order
      foreach (var k in System.Linq.Enumerable.OrderBy(hier, z => z.Key)) {
        if (Programm.Geschuetzt(k.Value, Muster)) Geschuetzt = true;
        var weg = new List<AutomationElement> { k.Value };
        weg.AddRange(Ab(k.Value, tiefe + 1));
        var ende = weg[weg.Count - 1].Cached;
        bool etwas = !ende.BoundingRectangle.IsEmpty && ZeigeRolle(ende.ControlType) != null;
        if (etwas) return weg;
        if (bester.Count == 0) bester = weg;
        if (Zu) break;
      }
      return bester;
    }
  }

  /// The element at a point: { fenster, element } or null. Walks down from the window, because the topmost thing at the
  /// point is our own mask. No text here: only what the frame and its label need.
  static object Unter(Dictionary<string, object> a) {
    int x = Zahl(a, "x"), y = Zahl(a, "y");
    var muster = Feldmuster(a);
    gezeigt = null; gezeigtId = gezeigtIn = "";
    var f = FensterBei(x, y, a);
    if (f == null) return null;
    var suche = new Suche { Punkt = new System.Windows.Point(x, y), Muster = muster, Frist = Math.Max(50, Math.Min(MaxUnterMs, Zahl(a, "frist"))) };
    var pfad = suche.Ab(AutomationElement.FromHandle(f.H), 0);
    bool geschuetzt = suche.Geschuetzt;
    // The word inside a button means the button
    int w = pfad.Count - 1;
    while (w >= 0 && pfad[w].Cached.BoundingRectangle.IsEmpty) w--;
    if (w >= 0 && (pfad[w].Cached.ControlType == ControlType.Text || pfad[w].Cached.ControlType == ControlType.Image))
      for (int i = w - 1; i >= 0 && i >= w - 3; i--) { var r = Rolle(pfad[i].Cached.ControlType); if (r != null && r != "feld") { w = i; break; } }
    if (w < 0 || ZeigeRolle(pfad[w].Cached.ControlType) == null) return new { fenster = Beschreiben(f), element = (object)null, geschuetzt = geschuetzt };

    var ziel = pfad[w];
    var flaeche = Ganz(ziel.Cached.BoundingRectangle);
    bool absatz = false;
    if (!geschuetzt) {
      string text;
      var p = Absatz(ziel, x, y, out text);
      if (p != null) { flaeche = p.Value; absatz = true; }
      // A whole page is no element: then the surroundings of the pointer count
      else if (ziel.Cached.ControlType == ControlType.Document && !Klassisch(ziel)) return new { fenster = Beschreiben(f), element = (object)null, geschuetzt = false };
    }
    gezeigt = ziel; gezeigtId = IdVon(ziel); gezeigtIn = f.Id;
    return new {
      fenster = Beschreiben(f), geschuetzt = geschuetzt,
      element = (object)new { id = gezeigtId, rolle = absatz ? "absatz" : ZeigeRolle(ziel.Cached.ControlType), x = flaeche.X, y = flaeche.Y, breite = flaeche.Width, hoehe = flaeche.Height },
    };
  }

  /// An edit field of Windows itself (Edit, RichEdit and what is built on them). For those the UI Automation library asks
  /// for a paragraph by ACTIVATING the window (ExpandToEnclosingUnit, measured 24.12.2026): never there. The field counts
  /// as a whole; reading its text and its visible part does not activate anything (steuern/probe/vordergrund-lauf.cjs).
  static bool Klassisch(AutomationElement e) {
    int h = e.Current.NativeWindowHandle;
    if (h == 0) return false;
    var n = new StringBuilder(256);
    Win.RealGetWindowClassW(new IntPtr(h), n, 256);
    return n.ToString().IndexOf("edit", StringComparison.OrdinalIgnoreCase) >= 0 || e.Current.ClassName.IndexOf("edit", StringComparison.OrdinalIgnoreCase) >= 0;
  }

  /// The paragraph at a point of a larger text (Word, a web page); null = none there
  static Rectangle? Absatz(AutomationElement e, int x, int y, out string text) {
    text = "";
    object m;
    if (Klassisch(e) || Rolle(e.Cached.ControlType) != "feld" || e.Cached.BoundingRectangle.Height < 60 || !e.TryGetCurrentPattern(TextPattern.Pattern, out m)) return null;
    try {
      var r = ((TextPattern)m).RangeFromPoint(new System.Windows.Point(x, y));
      if (r == null) return null;
      r.ExpandToEnclosingUnit(TextUnit.Paragraph);
      var flaeche = Rectangle.Empty;
      foreach (var z in r.GetBoundingRectangles()) { var q = Ganz(z); if (q.Width > 0 && q.Height > 0) flaeche = flaeche.IsEmpty ? q : Rectangle.Union(flaeche, q); }
      if (flaeche.IsEmpty) return null;
      flaeche = Rectangle.Intersect(flaeche, Ganz(e.Cached.BoundingRectangle));
      var nah = flaeche; nah.Inflate(12, 12);
      if (!nah.Contains(x, y)) return null;
      text = (r.GetText(MaxGezeigtText) ?? "").Trim();
      return text == "" ? (Rectangle?)null : flaeche;
    } catch (Exception) { return null; }
  }

  static readonly Condition FelderBedingung = new OrCondition(
    new PropertyCondition(AutomationElement.IsPasswordProperty, true), new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Spinner), new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ComboBox));

  /// Every protected field of the window, wherever it stands. Fails it, nothing is shown at all.
  static List<Rectangle> SchwarzeFelder(Fenster f, Regex muster) {
    var liste = new List<Rectangle>();
    AutomationElementCollection alle;
    using (FeldCache.Activate()) alle = AutomationElement.FromHandle(f.H).FindAll(TreeScope.Descendants, FelderBedingung);
    foreach (AutomationElement e in alle) {
      if (!FeldGeschuetzt(e, muster)) continue;
      var r = Ganz(e.Cached.BoundingRectangle);
      if (r.Width > 0 && r.Height > 0) liste.Add(r);
    }
    return liste;
  }

  static string WertVon(AutomationElement e) {
    object m;
    if (e.TryGetCurrentPattern(ValuePattern.Pattern, out m)) return (((ValuePattern)m).Current.Value ?? "").Trim();
    // A field with several lines: what is scrolled out of sight is not shown
    if (!e.TryGetCurrentPattern(TextPattern.Pattern, out m)) return "";
    var text = new StringBuilder();
    foreach (var r in ((TextPattern)m).GetVisibleRanges()) if (text.Length < MaxGezeigtText) text.Append(r.GetText(MaxGezeigtText - text.Length));
    return text.ToString().Trim();
  }

  /// The labels and the contents of fields inside `flaeche`, as a person reads them. Nothing that touches a black field.
  static string TexteIn(AutomationElement wurzel, Rectangle flaeche, List<Rectangle> schwarz, List<Rectangle> verdeckt) {
    AutomationElementCollection alle;
    var bedingung = new OrCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text), new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
      new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button), new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Hyperlink),
      new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Document), new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.DataItem), new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem));
    using (Cache.Activate()) alle = wurzel.FindAll(TreeScope.Subtree, bedingung);
    var funde = new List<KeyValuePair<Rectangle, string>>();
    foreach (AutomationElement e in alle) {
      var c = e.Cached;
      var r = Ganz(c.BoundingRectangle);
      if (c.IsPassword || c.IsOffscreen || Eigene.Contains(c.ProcessId) || r.Width < 1 || r.Height < 1 || !r.IntersectsWith(flaeche) || Beruehrt(r, schwarz) || Beruehrt(r, verdeckt)) continue;
      if (c.ControlType == ControlType.Document && !Klassisch(e)) continue; // a whole page: its parts come by themselves
      var t = c.ControlType == ControlType.Edit || c.ControlType == ControlType.Document ? WertVon(e) : (c.Name ?? "").Trim();
      if (t.Length > 0) funde.Add(new KeyValuePair<Rectangle, string>(r, t));
      if (funde.Count >= 400) break;
    }
    funde.Sort((p, q) => Math.Abs(p.Key.Y - q.Key.Y) > 6 ? p.Key.Y.CompareTo(q.Key.Y) : p.Key.X.CompareTo(q.Key.X));
    var text = new StringBuilder();
    string davor = "";
    foreach (var z in funde) {
      if (text.Length >= MaxGezeigtText) break;
      if (z.Value == davor) continue; // a button and the word on it
      text.Append(z.Value).Append('\n');
      davor = z.Value;
    }
    return text.ToString().Trim();
  }
  static bool Beruehrt(Rectangle r, List<Rectangle> schwarz) { foreach (var s in schwarz) if (s.IntersectsWith(r)) return true; return false; }

  /// What the person chose: the element of the last `unter`, a `bereich`, or (neither) the surroundings of the point.
  /// → { programm, rolle, name, text, bild }. Protected fields are black in the picture and missing in the text.
  static object Gezeigtes(Fenster f, Dictionary<string, object> a) {
    int x = Zahl(a, "x"), y = Zahl(a, "y");
    var muster = Feldmuster(a);
    string id = Text(a, "element"), rolle = "", name = "", text;
    var schwarz = SchwarzeFelder(f, muster);
    var verdeckt = Verdeckt(f, a);
    Rectangle flaeche, ausschnitt;
    var wurzel = AutomationElement.FromHandle(f.H);
    if (id != "") {
      if (gezeigt == null || gezeigtId != id || gezeigtIn != f.Id) throw new Nein("element-weg");
      var e = gezeigt.GetUpdatedCache(Cache);
      if (Geschuetzt(e, muster)) throw new Nein("geschuetzt");
      flaeche = Ganz(e.Cached.BoundingRectangle);
      rolle = ZeigeRolle(e.Cached.ControlType) ?? "";
      // The name of a row or a group may be made of what stands in it: with a black or covered part in it, no name at all.
      // A field that reports its value as its name has none either.
      if (!Beruehrt(flaeche, schwarz) && !Beruehrt(flaeche, verdeckt) && !(IstFeld(e.Cached.ControlType) && (e.Cached.Name ?? "").Trim() == WertVon(e))) name = Kurz(e.Cached.Name);
      var absatz = Absatz(e, x, y, out text);
      if (absatz != null) { flaeche = absatz.Value; rolle = "absatz"; }
      else if (e.Cached.ControlType == ControlType.Document && !Klassisch(e)) throw new Nein("element-weg"); // its value would be the address of the page
      else text = rolle == "feld" ? WertVon(e) : TexteIn(e, flaeche, schwarz, verdeckt);
      if (Beruehrt(flaeche, schwarz) && (rolle == "absatz" || rolle == "feld")) throw new Nein("geschuetzt");
      ausschnitt = flaeche; ausschnitt.Inflate(24, 24);
      if (ausschnitt.Width < 480) ausschnitt.Inflate((480 - ausschnitt.Width) / 2, 0);
      if (ausschnitt.Height < 300) ausschnitt.Inflate(0, (300 - ausschnitt.Height) / 2);
    } else {
      flaeche = a.ContainsKey("breite") ? new Rectangle(Zahl(a, "links"), Zahl(a, "oben"), Zahl(a, "breite"), Zahl(a, "hoehe")) : new Rectangle(x - 320, y - 200, 640, 400);
      if (flaeche.Width < 1 || flaeche.Height < 1) throw new Nein("angaben");
      ausschnitt = flaeche;
      text = TexteIn(wurzel, flaeche, schwarz, verdeckt);
    }
    var allesSchwarz = new List<Rectangle>(schwarz);
    allesSchwarz.AddRange(verdeckt);
    var bild = Aufnehmen(f, ausschnitt, allesSchwarz, MaxAusschnittKante);
    // Scrolled in between: the black would lie beside the field
    var danach = SchwarzeFelder(f, muster);
    if (danach.Count != schwarz.Count) throw new Nein("bewegt");
    for (int i = 0; i < danach.Count; i++) if (danach[i] != schwarz[i]) throw new Nein("bewegt");
    if (text.Length > MaxGezeigtText) text = text.Substring(0, MaxGezeigtText);
    return new { programm = f.Programm, rolle = rolle, name = name, text = text, bild = bild };
  }

  // ---- UI Automation patterns: no mouse ----

  /// The control of the last `baum`, checked again: same control, same name, same place, same state
  static AutomationElement Nochmals(Fenster f, Dictionary<string, object> a, out Element jetzt) {
    KeyValuePair<AutomationElement, Element> gesehen;
    if (gesehenIn != f.Id || !Gesehen.TryGetValue(Text(a, "element"), out gesehen)) throw new Nein("element-weg");
    var e = gesehen.Key.GetUpdatedCache(Cache);
    jetzt = Lesen(e);
    if (jetzt == null) throw new Nein("element-weg");
    // `name` is what the shell checked and showed in the question
    if (!jetzt.Gleich(gesehen.Value) || jetzt.name != Text(a, "name")) throw new Nein("element-anders");
    return e;
  }

  /// Without the mouse, but not without the focus: for classic buttons Windows' own Invoke brings the window forward and may
  /// even send a key (WindowsButton.Invoke → Misc.SetFocus). So it counts as input: only in the window in front.
  static object Druecken(Fenster f, Dictionary<string, object> a) {
    VorneOderNein(f);
    KeineTasteGehalten();
    Element jetzt;
    var e = Nochmals(f, a, out jetzt);
    if (!jetzt.drueckbar || jetzt.geschuetzt) throw new Nein("nicht-drueckbar");
    object p;
    if (e.TryGetCurrentPattern(InvokePattern.Pattern, out p)) ((InvokePattern)p).Invoke();
    else if (e.TryGetCurrentPattern(TogglePattern.Pattern, out p)) ((TogglePattern)p).Toggle();
    else if (e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out p)) ((SelectionItemPattern)p).Select();
    else if (e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out p)) {
      var x = (ExpandCollapsePattern)p;
      if (x.Current.ExpandCollapseState == ExpandCollapseState.Expanded) x.Collapse(); else x.Expand();
    } else throw new Nein("nicht-drueckbar");
    return true;
  }

  /// No key and no mouse, but the window of the field becomes active: only in the window in front as well
  static object Setzen(Fenster f, Dictionary<string, object> a) {
    if (!hinten) VorneOderNein(f);
    Element jetzt;
    var e = Nochmals(f, a, out jetzt);
    if (jetzt.geschuetzt) throw new Nein("geschuetzt");
    object p;
    if (!jetzt.setzbar || !e.TryGetCurrentPattern(ValuePattern.Pattern, out p) || ((ValuePattern)p).Current.IsReadOnly) throw new Nein("nicht-setzbar");
    ((ValuePattern)p).SetValue(Text(a, "text"));
    return true;
  }

  // ---- real input: only while the window is in front ----

  static void VorneOderNein(Fenster f) { if (!f.Vorne || !Win.IsWindowEnabled(f.H)) throw new Nein("nicht-vorne"); }

  static void Senden(params Win.Eingabe[] e) {
    if (Win.SendInput((uint)e.Length, e, Marshal.SizeOf(typeof(Win.Eingabe))) != e.Length) throw new Nein("eingabe-gesperrt");
  }

  static Win.Eingabe MausEreignis(int x, int y, uint flags, int data) {
    // Absolute place on the virtual desktop, so the click carries its own position
    int l = Win.GetSystemMetrics(76), o = Win.GetSystemMetrics(77), b = Win.GetSystemMetrics(78), h = Win.GetSystemMetrics(79);
    var e = new Win.Eingabe { art = 0 };
    e.u.m = new Win.Maus {
      dx = (int)Math.Ceiling((x - l) * 65536.0 / b), dy = (int)Math.Ceiling((y - o) * 65536.0 / h),
      data = unchecked((uint)data), flags = flags | 0x0001 | 0x8000 | 0x4000, extra = Marke,
    };
    return e;
  }

  /// The point lies on this window and nothing (our pill, a notification) covers it there
  static void PunktPruefen(Fenster f, int x, int y) {
    VorneOderNein(f);
    if (Win.GetAncestor(Win.WindowFromPoint(new Win.Punkt { X = x, Y = y }), 2) != f.H) throw new Nein("verdeckt");
  }

  static object Klicken(Fenster f, Dictionary<string, object> a) {
    int x = Zahl(a, "x"), y = Zahl(a, "y");
    // Windows swaps the buttons for left-handed people after SendInput
    bool rechts = Ja(a, "rechts") != (Win.GetSystemMetrics(23) != 0);
    KeineTasteGehalten();
    Win.Punkt vorher;
    bool zurueck = Win.GetCursorPos(out vorher);
    PunktPruefen(f, x, y);
    uint runter = rechts ? 0x0008u : 0x0002u, hoch = rechts ? 0x0010u : 0x0004u;
    var l = new List<Win.Eingabe>();
    for (int i = 0; i < (Ja(a, "doppelt") ? 2 : 1); i++) { l.Add(MausEreignis(x, y, runter, 0)); l.Add(MausEreignis(x, y, hoch, 0)); }
    Senden(l.ToArray());
    // The person's pointer goes back once the app has taken the click
    Thread.Sleep(40);
    if (zurueck) Win.SetCursorPos(vorher.X, vorher.Y);
    return true;
  }

  static object Scrollen(Fenster f, Dictionary<string, object> a) {
    int x = Zahl(a, "x"), y = Zahl(a, "y"), rasten = Zahl(a, "rasten");
    if (rasten == 0 || Math.Abs(rasten) > 20) throw new Nein("angaben");
    for (int i = 0; i < Math.Abs(rasten); i++) {
      PunktPruefen(f, x, y);
      Senden(MausEreignis(x, y, 0x0800, rasten > 0 ? -120 : 120));
      Thread.Sleep(15);
    }
    return true;
  }

  static Win.Eingabe TastenEreignis(ushort vk, ushort scan, uint flags) {
    var e = new Win.Eingabe { art = 1 };
    e.u.t = new Win.Taste { vk = vk, scan = scan, flags = flags, extra = Marke };
    return e;
  }

  /// A person holding Ctrl, Alt, Shift or Windows would turn our keys into a shortcut
  static void KeineTasteGehalten() {
    foreach (int vk in new[] { 0x10, 0x11, 0x12, 0x5B, 0x5C }) if ((Win.GetAsyncKeyState(vk) & 0x8000) != 0) throw new Nein("taste-gehalten");
  }

  static string FeldPruefen(Fenster f) {
    VorneOderNein(f);
    var e = FokusElement(f);
    if (e == null) throw new Nein("kein-feld");
    if (e.geschuetzt) throw new Nein("geschuetzt");
    return e.id;
  }

  /// `element`: the focused control the shell checked; the text stops as soon as the keyboard goes anywhere else
  static object Tippen(Fenster f, Dictionary<string, object> a) {
    string text = Text(a, "text"), feld = Text(a, "element");
    if (text.Length == 0 || text.Length > 4000) throw new Nein("angaben");
    KeineTasteGehalten();
    for (int i = 0; i < text.Length; i++) {
      // The control every 8 characters (UI Automation takes milliseconds), the window in front before each one
      if (i % 8 == 0 && FeldPruefen(f) != feld) throw new Nein("feld-anders");
      VorneOderNein(f);
      char c = text[i];
      if (c == '\r') continue;
      if (c == '\n') throw new Nein("angaben"); // a line break is a key of its own (`taste`), checked as one
      if (Char.IsHighSurrogate(c) && i + 1 < text.Length) {
        char d = text[++i];
        Senden(TastenEreignis(0, c, 4), TastenEreignis(0, d, 4), TastenEreignis(0, c, 6), TastenEreignis(0, d, 6));
      } else Senden(TastenEreignis(0, c, 4), TastenEreignis(0, c, 6));
      Thread.Sleep(4);
    }
    return true;
  }

  static readonly HashSet<int> Erweitert = new HashSet<int> { 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2E, 0x5B };

  /// `tasten`: virtual key codes, modifiers first, sent in one piece so a stop never leaves one held down
  static object Tasten(Fenster f, Dictionary<string, object> a) {
    object v;
    var liste = a.TryGetValue("tasten", out v) ? v as System.Collections.ArrayList : null;
    if (liste == null || liste.Count < 1 || liste.Count > 4) throw new Nein("angaben");
    KeineTasteGehalten();
    if (FeldPruefen(f) != Text(a, "element")) throw new Nein("feld-anders");
    int pid;
    var layout = Win.GetKeyboardLayout(Win.GetWindowThreadProcessId(f.H, out pid));
    var runter = new List<Win.Eingabe>();
    var hoch = new List<Win.Eingabe>();
    foreach (var t in liste) {
      if (!(t is int) || (int)t < 1 || (int)t > 254) throw new Nein("angaben");
      int vk = (int)t;
      ushort scan = (ushort)(Win.MapVirtualKeyExW((uint)vk, 0, layout) & 0xFF);
      uint fl = Erweitert.Contains(vk) ? 1u : 0u;
      runter.Add(TastenEreignis((ushort)vk, scan, fl));
      hoch.Insert(0, TastenEreignis((ushort)vk, scan, fl | 2u));
    }
    runter.AddRange(hoch);
    VorneOderNein(f);
    Senden(runter.ToArray());
    return true;
  }
}
