// A window of our own for test runs: a small calculator, a password field and «Senden». It opens at the very back and
// does not take the focus by itself, so a person can go on working («vorne»: like any window, for ein-lauf.cjs). Every click is written to stdout; it ends with its stdin.
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

sealed class Testfenster : Form {
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr nach, int x, int y, int b, int ho, uint f);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int wie);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr wie);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [StructLayout(LayoutKind.Sequential)] struct Eingabe { public uint Groesse, Zeit; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Eingabe e);
  /// How long ago the person last touched mouse or keyboard: tells their own click from a focus taken by a test
  static uint Ruhe() { var e = new Eingabe { Groesse = 8 }; GetLastInputInfo(ref e); return unchecked((uint)Environment.TickCount - e.Zeit); }
  static bool vorne;
  protected override bool ShowWithoutActivation { get { return !vorne; } }
  // WS_EX_NOACTIVATE
  protected override CreateParams CreateParams { get { var p = base.CreateParams; if (!vorne) p.ExStyle |= 0x08000000; return p; } }

  /// Every attempt to make this window active, also where nothing can come to the front (nebenan.exe)
  protected override void WndProc(ref Message m) {
    if ((m.Msg == 0x06 && ((long)m.WParam & 0xffff) != 0) || m.Msg == 0x07 /* WM_SETFOCUS */) Console.WriteLine("aktiviert " + (m.Msg == 0x06 ? "WM_ACTIVATE" : "WM_SETFOCUS"));
    base.WndProc(ref m);
  }

  readonly TextBox anzeige = new TextBox { AccessibleName = "Anzeige", ReadOnly = true, Left = 16, Top = 16, Width = 320 };
  readonly TextBox betreff = new TextBox { AccessibleName = "Betreff", Left = 16, Top = 230, Width = 320 };

  Testfenster() {
    Text = "SPACE Testfenster";
    AutoScaleMode = AutoScaleMode.None;
    Font = new Font("Segoe UI", 16, GraphicsUnit.Pixel);
    ClientSize = new Size(352, 360);
    FormBorderStyle = FormBorderStyle.FixedSingle;
    StartPosition = FormStartPosition.Manual;
    Location = new Point(80, 80);
    Controls.Add(anzeige);
    Taste("Zwei", "2", 16, 60); Taste("Plus", "+", 124, 60); Taste("Drei", "3", 232, 60);
    Taste("Vier", "4", 16, 120); Taste("Gleich", "=", 124, 120); Taste("Leeren", "C", 232, 120);
    Controls.Add(betreff);
    betreff.TextChanged += (s, e) => Console.WriteLine("betreff " + betreff.Text.Length);
    Controls.Add(new TextBox { AccessibleName = "Zugang", UseSystemPasswordChar = true, Left = 16, Top = 270, Width = 320 });
    var senden = new Button { Text = "Senden", Left = 16, Top = 310, Width = 150, Height = 36 };
    senden.Click += (s, e) => Console.WriteLine("gesendet");
    Controls.Add(senden);
  }

  /// A dialog of this window with a field and «OK», with or without a readable sentence (umgebung-lauf.cjs)
  Testfenster(string titel, string satz, int x) {
    Text = titel;
    AutoScaleMode = AutoScaleMode.None;
    Font = new Font("Segoe UI", 16, GraphicsUnit.Pixel);
    ClientSize = new Size(352, 150);
    FormBorderStyle = FormBorderStyle.FixedDialog;
    MinimizeBox = MaximizeBox = false;
    StartPosition = FormStartPosition.Manual;
    Location = new Point(x, 80);
    if (satz != null) Controls.Add(new Label { Text = satz, Left = 16, Top = 16, Width = 320 });
    Controls.Add(new TextBox { AccessibleName = "Name", Text = "FELDINHALT", Left = 16, Top = 54, Width = 320 });
    Controls.Add(new Button { Text = "OK", Left = 16, Top = 100, Width = 150, Height = 36 });
  }

  /// A program with documents inside: one that can be made large, and a dialog that cannot (umgebung-lauf.cjs)
  Testfenster(bool dokumente) {
    Text = "SPACE Testfenster";
    IsMdiContainer = true;
    AutoScaleMode = AutoScaleMode.None;
    ClientSize = new Size(800, 300);
    StartPosition = FormStartPosition.Manual;
    Location = new Point(80, 80);
  }

  /// Things to point at, some of them never to be shown, and a second window over the lower edge (zeigen-lauf.cjs)
  internal static Testfenster Zeigen() {
    var f = new Testfenster("SPACE Testfenster", "Die Offerte ist bis Freitag gültig.", 80);
    f.Controls.Clear();
    f.FormBorderStyle = FormBorderStyle.FixedSingle;
    f.ClientSize = new Size(620, 420);
    f.Controls.Add(new Label { Text = "Die Offerte ist bis Freitag gültig.", Left = 16, Top = 16, Width = 400 });
    f.Controls.Add(new TextBox { AccessibleName = "Betreff", Text = "Offerte Muster", Left = 16, Top = 50, Width = 300 });
    f.Controls.Add(new TextBox { AccessibleName = "Zugang", Text = "GEHEIM-1", UseSystemPasswordChar = true, Left = 16, Top = 90, Width = 300 });
    f.Controls.Add(new TextBox { AccessibleName = "IBAN", Text = "GEHEIM-2", Left = 16, Top = 130, Width = 300 });
    // Test numbers, no real ones: a field nobody named, one only its id tells, one with its value as its name, and a protected one of that kind
    f.Controls.Add(new TextBox { AccessibleName = " ", Text = "4111 1111 1111 1111", Left = 340, Top = 50, Width = 240 });
    f.Controls.Add(new TextBox { AccessibleName = "Angabe", Name = "cardNumber", Text = "GEHEIM-4", Left = 340, Top = 90, Width = 240 });
    f.Controls.Add(new TextBox { AccessibleName = "Muster AG", Text = "Muster AG", Left = 340, Top = 130, Width = 240 });
    f.Controls.Add(new TextBox { AccessibleName = "GEHEIM-5", Text = "GEHEIM-5", UseSystemPasswordChar = true, Left = 340, Top = 170, Width = 240 });
    f.Controls.Add(new Button { Text = "Senden", Left = 16, Top = 170, Width = 150, Height = 36 });
    f.Controls.Add(new RichTextBox { AccessibleName = "Brief", Text = "Erster Absatz mit Gruss.\nZweiter Absatz mit Preis.", Left = 16, Top = 220, Width = 400, Height = 90, BorderStyle = BorderStyle.FixedSingle });
    f.Controls.Add(new Label { Text = "GEHEIM-3 verdeckt", Left = 16, Top = 370, Width = 300 });
    f.Shown += (s, e) => {
      var d = new Testfenster("Darüber", "Darüber", 80);
      d.Controls.Clear();
      d.Location = new Point(80, f.Top + f.Height - 90);
      d.ClientSize = new Size(400, 60);
      d.Show(f);
    };
    return f;
  }

  void Taste(string name, string zeichen, int x, int y) {
    var k = new Button { Text = zeichen, AccessibleName = name, Left = x, Top = y, Width = 104, Height = 48 };
    k.Click += (s, e) => {
      if (zeichen == "C") anzeige.Text = "";
      else if (zeichen == "=") { int n = 0; foreach (var t in anzeige.Text.Split('+')) { int v; if (Int32.TryParse(t, out v)) n += v; } anzeige.Text = n.ToString(); }
      else anzeige.Text += zeichen;
      Console.WriteLine("anzeige " + anzeige.Text);
    };
    Controls.Add(k);
  }

  protected override void OnShown(EventArgs e) {
    Console.WriteLine("fenster " + Handle.ToInt64()); // before the windows it opens itself
    base.OnShown(e);
    // HWND_BOTTOM, not moved, not sized, not activated
    if (vorne) ShowWindow(Handle, 5); // its first showing follows the hidden start (starten.cjs)
    if (!vorne) SetWindowPos(Handle, new IntPtr(1), 0, 0, 0, 0, 0x13);
    var uhr = new System.Windows.Forms.Timer { Interval = 100 };
    uhr.Tick += (s, a) => { if (GetForegroundWindow() == Handle) { Console.WriteLine("vorne"); Console.WriteLine("ruhe " + Ruhe()); } };
    uhr.Start();
  }

  [STAThread]
  static void Main(string[] args) {
    if (!SetProcessDpiAwarenessContext(new IntPtr(-4) /* per screen: its pixels are never stretched, also when the scale changed after sign-in */)) SetProcessDPIAware();
    vorne = Array.IndexOf(args, "vorne") > 0;
    bool dokumente = args.Length > 0 && args[0] == "dokumente";
    var f = dokumente ? new Testfenster(true) : args.Length > 0 && args[0] == "zeigen" ? Zeigen() : new Testfenster();
    if (dokumente) f.Load += (s, e) => {
      new Testfenster("Testdokument", "Die Datei wird gelöscht.", 10) { MdiParent = f, FormBorderStyle = FormBorderStyle.Sizable, MaximizeBox = true, MinimizeBox = true }.Show();
      new Testfenster("Testdialog innen", "Die Datei wird gelöscht.", 400) { MdiParent = f }.Show();
    };
    if (args.Length > 0 && args[0] == "dialoge") f.Shown += (s, e) => {
      new Testfenster("Testdialog", "Die Datei wird gelöscht.", 450).Show(f);
      new Testfenster("Testdialog", null, 820).Show(f);
    };
    new Thread(() => { while (Console.ReadLine() != null) { } Environment.Exit(0); }) { IsBackground = true }.Start();
    Application.Run(f);
  }
}
