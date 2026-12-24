// A window of our own for test runs: a small calculator, a password field and «Senden». It opens at the very back and
// does not take the focus by itself, so a person can go on working. Every click is written to stdout; it ends with its stdin.
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

sealed class Testfenster : Form {
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr nach, int x, int y, int b, int ho, uint f);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  protected override bool ShowWithoutActivation { get { return true; } }
  // WS_EX_NOACTIVATE
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000000; return p; } }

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
    base.OnShown(e);
    // HWND_BOTTOM, not moved, not sized, not activated
    SetWindowPos(Handle, new IntPtr(1), 0, 0, 0, 0, 0x13);
    Console.WriteLine("fenster " + Handle.ToInt64());
  }

  [STAThread]
  static void Main() {
    SetProcessDPIAware();
    var f = new Testfenster();
    new Thread(() => { while (Console.ReadLine() != null) { } Environment.Exit(0); }) { IsBackground = true }.Start();
    Application.Run(f);
  }
}
