// A window of our own with Windows' edit field and a rich text field, for marke-lauf.cjs: it puts the caret where it is
// told and says where that letter really stands (screen pixels), so the helper's answer can be measured against it.
// Field 2 is a button (focus, but no caret), field 3 no field at all.
//   markenfenster.exe <percent> <aware|unaware>     unaware = Windows enlarges it, like an old program
// stdin: «setzen <field> <letter>» → «ort x y height» · «haengen <ms>» (it stops answering) · ends with its stdin.
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

sealed class Markenfenster : Form {
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern bool LogicalToPhysicalPointForPerMonitorDPI(IntPtr h, ref Point p);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr nach, int x, int y, int b, int ho, uint f);
  protected override bool ShowWithoutActivation { get { return true; } }
  static int aktiviert;
  protected override void WndProc(ref Message m) { if (m.Msg == 0x06 || m.Msg == 0x07) aktiviert++; base.WndProc(ref m); }

  readonly TextBoxBase[] felder;
  readonly Button knopf = new Button { Text = "Weiter" };
  Markenfenster(double k) {
    Text = "SPACE Markenfenster";
    AutoScaleMode = AutoScaleMode.None;
    Font = new Font("Segoe UI", (float)(15 * k), GraphicsUnit.Pixel);
    StartPosition = FormStartPosition.Manual;
    Location = new Point(60, 60);
    ClientSize = new Size((int)(420 * k), (int)(300 * k));
    const string text = "Guten Tag Frau Brunner\r\nDie Offerte liegt bei.\r\n\r\nFreundliche Grüsse";
    felder = new TextBoxBase[] {
      new TextBox { Multiline = true, Text = text },
      new RichTextBox { Text = text, Font = new Font("Georgia", (float)(17 * k), GraphicsUnit.Pixel) },
    };
    for (int i = 0; i < 2; i++) { felder[i].Bounds = new Rectangle((int)(14 * k), (int)((14 + 140 * i) * k), (int)(390 * k), (int)(126 * k)); Controls.Add(felder[i]); }
    knopf.Bounds = new Rectangle((int)(14 * k), (int)(274 * k), (int)(90 * k), (int)(24 * k));
    Controls.Add(knopf);
  }

  void Zeile(string z) {
    var t = z.Split(' ');
    if (t[0] == "haengen") { Console.WriteLine("haengt"); Thread.Sleep(Int32.Parse(t[1])); return; }
    if (t[0] == "aktiviert") { Console.WriteLine("aktiviert " + aktiviert); return; }
    int nr = Int32.Parse(t[1]);
    if (nr > 1) {
      if (nr == 2) knopf.Focus(); else { ActiveControl = null; Focus(); }
      Application.DoEvents();
      var r = nr == 2 ? knopf.RectangleToScreen(knopf.ClientRectangle) : Bounds;
      aktiviert = 0;
      Console.WriteLine("ort " + (nr == 2 ? r.X : r.X + r.Width / 2) + " " + (nr == 2 ? r.Y : r.Y + r.Height / 2) + " " + (nr == 2 ? r.Height : 0));
      return;
    }
    var f = felder[nr];
    f.Focus();
    f.SelectionStart = Int32.Parse(t[2]); f.SelectionLength = 0;
    Application.DoEvents();
    var p = f.PointToScreen(f.GetPositionFromCharIndex(f.SelectionStart));
    int hoehe = f.Font.Height;
    var unten = new Point(p.X, p.Y + hoehe);
    LogicalToPhysicalPointForPerMonitorDPI(Handle, ref p);
    LogicalToPhysicalPointForPerMonitorDPI(Handle, ref unten);
    aktiviert = 0;
    Console.WriteLine("ort " + p.X + " " + p.Y + " " + (unten.Y - p.Y));
  }

  protected override void OnShown(EventArgs e) {
    base.OnShown(e);
    SetWindowPos(Handle, new IntPtr(1), 0, 0, 0, 0, 0x13);
    Console.WriteLine("fenster " + Handle.ToInt64());
    new Thread(() => { string z; while ((z = Console.ReadLine()) != null) { var w = z; BeginInvoke((Action)(() => Zeile(w))); } Environment.Exit(0); }) { IsBackground = true }.Start();
  }

  [STAThread]
  static void Main(string[] a) {
    SetProcessDpiAwarenessContext(new IntPtr(a[1] == "aware" ? -4 : -1));
    Application.Run(new Markenfenster(Int32.Parse(a[0]) / 100.0));
  }
}
