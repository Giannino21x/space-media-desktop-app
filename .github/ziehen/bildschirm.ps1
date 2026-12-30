# A GitHub machine starts with a small screen: set 1920x1080, so a drag has room at every scale
Add-Type @'
using System; using System.Runtime.InteropServices;
public class Schirm {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)] public struct DM { [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string n; public short sv, dv, sz, ex; public int f; public int px, py, o, fo; public short c, d, y, t, col; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string fn; public short lp; public int bpp, w, h, fl, fr, a, b, m, dt, r1, r2, pw, ph; }
  [DllImport("user32.dll", CharSet = CharSet.Ansi)] public static extern bool EnumDisplaySettings(string n, int i, ref DM d);
  [DllImport("user32.dll", CharSet = CharSet.Ansi)] public static extern int ChangeDisplaySettings(ref DM d, int f);
  public static string Setzen(int w, int h) { DM d = new DM(); d.sz = (short)Marshal.SizeOf(typeof(DM)); if (!EnumDisplaySettings(null, -1, ref d)) return "kein Bildschirm"; string vor = d.w + "x" + d.h; d.w = w; d.h = h; d.f = 0x180000; int r = ChangeDisplaySettings(ref d, 0); EnumDisplaySettings(null, -1, ref d); return vor + " -> " + d.w + "x" + d.h + " (" + r + ")"; }
}
'@
[Schirm]::Setzen(1920, 1080)
