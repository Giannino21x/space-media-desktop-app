# Sets the scale of Windows itself, for the screen of a GitHub machine: 0 = 100 %, 1 = 125 %, 2 = 150 %. Chromium's own switch
# --force-device-scale-factor makes the display too small for a window over the whole screen (measured 31.12.2026).
param([int]$Stufe)
Add-Type @'
using System; using System.Runtime.InteropServices;
public class Dpi {
  [DllImport("user32.dll", SetLastError = true)] public static extern bool SystemParametersInfo(uint a, int u, IntPtr p, uint f);
  [StructLayout(LayoutKind.Sequential)] public struct L { public uint lo; public int hi; }
  [StructLayout(LayoutKind.Sequential)] public struct H { public int type; public int size; public L adapter; public uint id; }
  [StructLayout(LayoutKind.Sequential)] public struct G { public H h; public int min, cur, max; }
  [StructLayout(LayoutKind.Sequential)] public struct S { public H h; public int rel; }
  [DllImport("user32.dll")] public static extern int GetDisplayConfigBufferSizes(uint f, out uint p, out uint m);
  [DllImport("user32.dll")] public static extern int QueryDisplayConfig(uint f, ref uint p, byte[] pa, ref uint m, byte[] ma, IntPtr t);
  [DllImport("user32.dll")] public static extern int DisplayConfigGetDeviceInfo(ref G g);
  [DllImport("user32.dll")] public static extern int DisplayConfigSetDeviceInfo(ref S s);
  public static string Setzen(int stufe) {
    uint p, m; GetDisplayConfigBufferSizes(2, out p, out m); var pa = new byte[p * 72]; var ma = new byte[m * 64];
    int q = QueryDisplayConfig(2, ref p, pa, ref m, ma, IntPtr.Zero); if (q != 0 || p == 0) return "keine Anzeige " + q;
    var a = new L { lo = BitConverter.ToUInt32(pa, 0), hi = BitConverter.ToInt32(pa, 4) }; uint id = BitConverter.ToUInt32(pa, 8);
    var g = new G(); g.h.type = -3; g.h.size = Marshal.SizeOf(typeof(G)); g.h.adapter = a; g.h.id = id; int r1 = DisplayConfigGetDeviceInfo(ref g);
    var s = new S(); s.h.type = -4; s.h.size = Marshal.SizeOf(typeof(S)); s.h.adapter = a; s.h.id = id; s.rel = g.min + stufe; int r2 = DisplayConfigSetDeviceInfo(ref s);
    return "lesen " + r1 + " min " + g.min + " jetzt " + g.cur + " max " + g.max + ", setzen " + r2;
  }
}
'@
[Dpi]::Setzen($Stufe)
Start-Sleep 2
