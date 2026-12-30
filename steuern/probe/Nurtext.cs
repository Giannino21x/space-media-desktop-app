// A window of our own with a text field drawn by ourselves that tells about its caret through UI Automation only, for
// marke-lauf.cjs: no system caret, no reported one. Like the fields of newer Windows programs.
//   nurtext.exe <percent>
// stdin: «setzen 0 <letter>» → «ort x y height» (screen pixels) · ends with its stdin.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Automation;
using System.Windows.Automation.Provider;
using System.Windows.Automation.Text;
using System.Windows.Forms;

[ComVisible(true)]
sealed class Schrift : Control, IRawElementProviderFragment, IRawElementProviderFragmentRoot, ITextProvider {
  public const string Alles = "Guten Tag Frau Brunner\nDie Offerte liegt bei.\n\nFreundliche Grüsse";
  public int Marke, B, H; // the caret, and the size of one letter
  IntPtr griff; Rectangle ort;
  public void Merken() { griff = Handle; ort = RectangleToScreen(ClientRectangle); }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x3D && (int)m.LParam.ToInt64() == AutomationInteropProvider.RootObjectId) { m.Result = AutomationInteropProvider.ReturnRawElementProvider(Handle, m.WParam, m.LParam, this); return; }
    base.WndProc(ref m);
  }
  protected override void OnPaint(PaintEventArgs e) { for (int i = 0; i < Alles.Length; i++) { var p = Stelle(i); TextRenderer.DrawText(e.Graphics, Alles[i].ToString(), Font, new Point(p.X - ort.X, p.Y - ort.Y), Color.Black, TextFormatFlags.NoPadding); } }
  /// The left upper corner of a letter, screen pixels
  public Point Stelle(int i) { int zeile = 0, anfang = 0; for (int n = 0; n < i; n++) if (Alles[n] == '\n') { zeile++; anfang = n + 1; } return new Point(ort.X + 8 + (i - anfang) * B, ort.Y + 6 + zeile * H); }

  public ProviderOptions ProviderOptions { get { return ProviderOptions.ServerSideProvider; } }
  public object GetPatternProvider(int id) { return id == TextPatternIdentifiers.Pattern.Id ? this : null; }
  public object GetPropertyValue(int id) {
    if (id == AutomationElementIdentifiers.ControlTypeProperty.Id) return ControlType.Edit.Id;
    if (id == AutomationElementIdentifiers.HasKeyboardFocusProperty.Id || id == AutomationElementIdentifiers.IsKeyboardFocusableProperty.Id) return true;
    return null;
  }
  public IRawElementProviderSimple HostRawElementProvider { get { return AutomationInteropProvider.HostProviderFromHandle(griff); } }
  public System.Windows.Rect BoundingRectangle { get { return new System.Windows.Rect(ort.X, ort.Y, ort.Width, ort.Height); } }
  public IRawElementProviderFragmentRoot FragmentRoot { get { return this; } }
  public IRawElementProviderSimple[] GetEmbeddedFragmentRoots() { return null; }
  public int[] GetRuntimeId() { return null; }
  public IRawElementProviderFragment Navigate(NavigateDirection d) { return null; }
  public void SetFocus() { throw new InvalidOperationException(); }
  public IRawElementProviderFragment ElementProviderFromPoint(double x, double y) { return this; }
  public IRawElementProviderFragment GetFocus() { return this; }

  public ITextRangeProvider DocumentRange { get { return new Bereich(this, 0, Alles.Length); } }
  public SupportedTextSelection SupportedTextSelection { get { return SupportedTextSelection.Single; } }
  public ITextRangeProvider[] GetSelection() { return new ITextRangeProvider[] { new Bereich(this, Marke, Marke) }; }
  public ITextRangeProvider[] GetVisibleRanges() { return new[] { DocumentRange }; }
  public ITextRangeProvider RangeFromChild(IRawElementProviderSimple k) { throw new InvalidOperationException(); }
  public ITextRangeProvider RangeFromPoint(System.Windows.Point p) { throw new InvalidOperationException(); }
}

[ComVisible(true)]
sealed class Bereich : ITextRangeProvider {
  readonly Schrift s; int von, bis;
  public Bereich(Schrift s, int von, int bis) { this.s = s; this.von = von; this.bis = bis; }
  public ITextRangeProvider Clone() { return new Bereich(s, von, bis); }
  public int MoveEndpointByUnit(TextPatternRangeEndpoint ende, TextUnit einheit, int n) {
    int alt = ende == TextPatternRangeEndpoint.Start ? von : bis, neu = Math.Max(0, Math.Min(Schrift.Alles.Length, alt + n));
    if (ende == TextPatternRangeEndpoint.Start) { von = neu; bis = Math.Max(bis, neu); } else { bis = neu; von = Math.Min(von, neu); }
    return neu - alt;
  }
  public double[] GetBoundingRectangles() {
    var l = new List<double>();
    for (int i = von; i < bis; i++) if (Schrift.Alles[i] != '\n') { var p = s.Stelle(i); l.AddRange(new double[] { p.X, p.Y, s.B, s.H }); }
    return l.ToArray();
  }
  public string GetText(int max) { return Schrift.Alles.Substring(von, bis - von); }
  // A real program changes its window's focus here (24.12.2026): the helper must never ask for any of these
  static Exception Nie() { Console.Error.WriteLine("FEHLT Der Helfer hat etwas mit Wirkung gerufen"); return new InvalidOperationException(); }
  public void ExpandToEnclosingUnit(TextUnit e) { throw Nie(); }
  public void Select() { throw Nie(); }
  public void AddToSelection() { throw Nie(); }
  public void RemoveFromSelection() { throw Nie(); }
  public void ScrollIntoView(bool oben) { throw Nie(); }
  public int Move(TextUnit e, int n) { throw Nie(); }
  public bool Compare(ITextRangeProvider r) { return false; }
  public int CompareEndpoints(TextPatternRangeEndpoint a, ITextRangeProvider r, TextPatternRangeEndpoint b) { return 0; }
  public ITextRangeProvider FindAttribute(int a, object w, bool r) { return null; }
  public ITextRangeProvider FindText(string t, bool r, bool g) { return null; }
  public object GetAttributeValue(int a) { return null; }
  public IRawElementProviderSimple[] GetChildren() { return new IRawElementProviderSimple[0]; }
  public IRawElementProviderSimple GetEnclosingElement() { return s; }
  public void MoveEndpointByRange(TextPatternRangeEndpoint a, ITextRangeProvider r, TextPatternRangeEndpoint b) { throw Nie(); }
}

static class Nurtext {
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int wie);
  [STAThread]
  static void Main(string[] a) {
    SetProcessDpiAwarenessContext(new IntPtr(-4));
    double k = Int32.Parse(a[0]) / 100.0;
    var f = new Form { Text = "SPACE Nurtext", AutoScaleMode = AutoScaleMode.None, StartPosition = FormStartPosition.Manual, Location = new Point(60, 60), ClientSize = new Size((int)(420 * k), (int)(200 * k)) };
    var s = new Schrift { Bounds = new Rectangle((int)(14 * k), (int)(14 * k), (int)(390 * k), (int)(160 * k)), Font = new Font("Consolas", (float)(15 * k), GraphicsUnit.Pixel), BackColor = Color.White };
    s.B = TextRenderer.MeasureText("m", s.Font, Size.Empty, TextFormatFlags.NoPadding).Width; s.H = s.Font.Height;
    f.Controls.Add(s);
    f.Shown += (o, e) => {
      ShowWindow(f.Handle, 8); // started without a console window, Windows hides the first window too
      s.Merken(); s.Focus(); s.Invalidate();
      Console.WriteLine("fenster " + f.Handle.ToInt64());
      new Thread(() => { string z; while ((z = Console.ReadLine()) != null) { s.Marke = Int32.Parse(z.Split(' ')[2]); var p = s.Stelle(s.Marke); Console.WriteLine("ort " + p.X + " " + p.Y + " " + s.H); } Environment.Exit(0); }) { IsBackground = true }.Start();
    };
    Application.Run(f);
  }
}
