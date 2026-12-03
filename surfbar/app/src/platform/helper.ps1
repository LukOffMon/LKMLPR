# SurfBar native helper for Windows.
# Long-lived process: reads one JSON command per line on stdin, writes one JSON reply per line on stdout.
# {"id":1,"cmd":"volume.get","args":{}}  ->  {"id":1,"ok":true,"data":...}
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace SurfNative {
  // ---------- Core Audio ----------
  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int f(); int g(); int h(); int i();
    int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
    int j();
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int k(); int l(); int m(); int n();
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
    int GetMute(out bool pbMute);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev);
  }
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int f();
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
  }
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }

  public static class Audio {
    static IAudioEndpointVolume Vol(int flow) {
      var en = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
      IMMDevice dev = null;
      Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(flow, 1, out dev));
      IAudioEndpointVolume epv = null;
      var id = typeof(IAudioEndpointVolume).GUID;
      Marshal.ThrowExceptionForHR(dev.Activate(ref id, 23, 0, out epv));
      return epv;
    }
    public static float GetVolume() { float v; Marshal.ThrowExceptionForHR(Vol(0).GetMasterVolumeLevelScalar(out v)); return v; }
    public static void SetVolume(float v) { Marshal.ThrowExceptionForHR(Vol(0).SetMasterVolumeLevelScalar(Math.Max(0f, Math.Min(1f, v)), Guid.Empty)); }
    public static bool GetMute(int flow) { bool m; Marshal.ThrowExceptionForHR(Vol(flow).GetMute(out m)); return m; }
    public static void SetMute(int flow, bool m) { Marshal.ThrowExceptionForHR(Vol(flow).SetMute(m, Guid.Empty)); }
  }

  // ---------- Windows, shell, taskbar ----------
  public class WinInfo { public long hwnd; public int pid; public string title; public string path; public bool minimized; public bool active; }

  public static class Win {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtr")] static extern IntPtr GetWindowLongPtr64(IntPtr h, int idx);
    [DllImport("user32.dll", EntryPoint = "GetWindowLong")] static extern IntPtr GetWindowLong32(IntPtr h, int idx);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
    [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint action, uint param, ref RECT r, uint winIni);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, string l, uint flags, uint timeout, out IntPtr result);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int val, int size);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder s, ref int size);
    [DllImport("shell32.dll")] static extern IntPtr SHAppBarMessage(uint msg, ref APPBARDATA data);

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
    [StructLayout(LayoutKind.Sequential)] public struct APPBARDATA { public int cbSize; public IntPtr hWnd; public uint uCallbackMessage; public uint uEdge; public RECT rc; public IntPtr lParam; }

    static IntPtr GetLong(IntPtr h, int i) { return IntPtr.Size == 8 ? GetWindowLongPtr64(h, i) : GetWindowLong32(h, i); }

    public static string ProcPath(int pid) {
      IntPtr hp = OpenProcess(0x1000, false, pid);
      if (hp == IntPtr.Zero) return "";
      try { var sb = new StringBuilder(1024); int n = sb.Capacity; return QueryFullProcessImageName(hp, 0, sb, ref n) ? sb.ToString() : ""; }
      finally { CloseHandle(hp); }
    }

    // Top-level app windows, as the taskbar would show them.
    public static List<WinInfo> List(int selfPid) {
      var list = new List<WinInfo>();
      IntPtr fg = GetForegroundWindow();
      EnumWindows(delegate (IntPtr h, IntPtr l) {
        if (!IsWindowVisible(h)) return true;
        if (GetWindow(h, 4) != IntPtr.Zero) return true; // owned window
        long ex = GetLong(h, -20).ToInt64();
        if ((ex & 0x80) != 0 && (ex & 0x40000) == 0) return true; // tool window, not app window
        int cloaked = 0;
        if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
        int len = GetWindowTextLength(h);
        if (len == 0) return true;
        var sb = new StringBuilder(len + 1); GetWindowText(h, sb, sb.Capacity);
        var cls = new StringBuilder(256); GetClassName(h, cls, 256);
        string c = cls.ToString();
        if (c == "Progman" || c == "Shell_TrayWnd" || c == "WorkerW" || c == "Windows.UI.Core.CoreWindow") return true;
        int pid; GetWindowThreadProcessId(h, out pid);
        if (pid == selfPid) return true;
        list.Add(new WinInfo { hwnd = h.ToInt64(), pid = pid, title = sb.ToString(), path = ProcPath(pid), minimized = IsIconic(h), active = h == fg });
        return true;
      }, IntPtr.Zero);
      return list;
    }

    // Activate a window even from a background process (Alt-key trick unlocks SetForegroundWindow).
    public static string Focus(long hwnd, bool toggle) {
      var h = new IntPtr(hwnd);
      if (toggle && GetForegroundWindow() == h && !IsIconic(h)) { ShowWindow(h, 6); return "minimized"; }
      if (IsIconic(h)) ShowWindow(h, 9);
      keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
      BringWindowToTop(h);
      SetForegroundWindow(h);
      return "focused";
    }
    public static void Close(long hwnd) { PostMessage(new IntPtr(hwnd), 0x0010, IntPtr.Zero, IntPtr.Zero); }

    public static void Key(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); keybd_event(vk, 0, 2, UIntPtr.Zero); }
    public static void Combo(byte a, byte b) { keybd_event(a, 0, 0, UIntPtr.Zero); keybd_event(b, 0, 0, UIntPtr.Zero); keybd_event(b, 0, 2, UIntPtr.Zero); keybd_event(a, 0, 2, UIntPtr.Zero); }

    // Is the foreground window covering its whole monitor (game, video)?
    public static bool ForegroundFullscreen() {
      IntPtr h = GetForegroundWindow();
      if (h == IntPtr.Zero) return false;
      var cls = new StringBuilder(256); GetClassName(h, cls, 256);
      string c = cls.ToString();
      if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd") return false;
      RECT r; if (!GetWindowRect(h, out r)) return false;
      var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
      if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return false;
      return r.Left <= mi.rcMonitor.Left && r.Top <= mi.rcMonitor.Top && r.Right >= mi.rcMonitor.Right && r.Bottom >= mi.rcMonitor.Bottom;
    }

    // ----- Windows taskbar hide / restore -----
    static List<IntPtr> Trays() {
      var l = new List<IntPtr>();
      IntPtr p = FindWindow("Shell_TrayWnd", null); if (p != IntPtr.Zero) l.Add(p);
      IntPtr s = IntPtr.Zero;
      while ((s = FindWindowEx(IntPtr.Zero, s, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) l.Add(s);
      return l;
    }
    public static int GetTaskbarState() {
      var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(typeof(APPBARDATA)); d.hWnd = FindWindow("Shell_TrayWnd", null);
      return SHAppBarMessage(4, ref d).ToInt32();
    }
    public static void SetTaskbarState(int state) {
      var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(typeof(APPBARDATA)); d.hWnd = FindWindow("Shell_TrayWnd", null);
      d.lParam = new IntPtr(state);
      SHAppBarMessage(10, ref d);
    }
    public static bool TaskbarVisible() { IntPtr p = FindWindow("Shell_TrayWnd", null); return p != IntPtr.Zero && IsWindowVisible(p); }
    public static void ShowTaskbar(bool show) { foreach (var t in Trays()) ShowWindow(t, show ? 5 : 0); }
    public static void SetWorkArea(int left, int top, int right, int bottom) {
      var r = new RECT { Left = left, Top = top, Right = right, Bottom = bottom };
      SystemParametersInfo(0x002F, 0, ref r, 0x02);
    }
    // Re-applies SurfBar's work area only if Windows changed it. Quiet: no system-wide broadcast,
    // so other apps (and SurfBar itself) don't get a settings-change storm. Returns true if it had to fix it.
    public static bool EnsureWorkArea(int[] w) {
      if (w == null || w.Length != 4) return false;
      int[] c = GetWorkArea();
      if (c[0] == w[0] && c[1] == w[1] && c[2] == w[2] && c[3] == w[3]) return false;
      var r = new RECT { Left = w[0], Top = w[1], Right = w[2], Bottom = w[3] };
      SystemParametersInfo(0x002F, 0, ref r, 0);
      return true;
    }
    public static int[] GetWorkArea() { var r = new RECT(); SystemParametersInfo(0x0030, 0, ref r, 0); return new int[] { r.Left, r.Top, r.Right, r.Bottom }; }

    // ----- Desktop icons (same command Explorer uses for View > Show desktop icons) -----
    static IntPtr DefView() {
      IntPtr found = IntPtr.Zero;
      IntPtr prog = FindWindow("Progman", null);
      found = FindWindowEx(prog, IntPtr.Zero, "SHELLDLL_DefView", null);
      if (found != IntPtr.Zero) return found;
      EnumWindows(delegate (IntPtr h, IntPtr l) {
        var cls = new StringBuilder(64); GetClassName(h, cls, 64);
        if (cls.ToString() == "WorkerW") {
          IntPtr dv = FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null);
          if (dv != IntPtr.Zero) { found = dv; return false; }
        }
        return true;
      }, IntPtr.Zero);
      return found;
    }
    public static bool DesktopIconsVisible() {
      IntPtr dv = DefView(); if (dv == IntPtr.Zero) return true;
      IntPtr lv = FindWindowEx(dv, IntPtr.Zero, "SysListView32", null);
      return lv == IntPtr.Zero || IsWindowVisible(lv);
    }
    public static void ToggleDesktopIcons() { IntPtr dv = DefView(); if (dv != IntPtr.Zero) SendMessage(dv, 0x0111, new IntPtr(0x7402), IntPtr.Zero); }

    public static void BroadcastThemeChange() {
      IntPtr r; SendMessageTimeout(new IntPtr(0xffff), 0x001A, IntPtr.Zero, "ImmersiveColorSet", 0x0002, 200, out r);
    }
  }

  // ---------- Desktop layer: put a window behind the desktop icons (animated wallpaper) ----------
  public static class Desk {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW")] static extern IntPtr SendMessageTimeoutP(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr child, IntPtr parent);
    [DllImport("user32.dll")] static extern bool MoveWindow(IntPtr h, int x, int y, int w, int hgt, bool repaint);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SystemParametersInfo(uint action, uint param, StringBuilder s, uint ini);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SystemParametersInfoW")] static extern bool SystemParametersInfoSet(uint action, uint param, string s, uint ini);

    // The window that sits between the wallpaper and the icons (created by sending 0x052C to Progman).
    static IntPtr Layer() {
      IntPtr progman = FindWindow("Progman", null);
      if (progman == IntPtr.Zero) return IntPtr.Zero;
      IntPtr r;
      SendMessageTimeoutP(progman, 0x052C, new IntPtr(0xD), new IntPtr(0x1), 0, 1000, out r);
      SendMessageTimeoutP(progman, 0x052C, IntPtr.Zero, IntPtr.Zero, 0, 1000, out r);
      IntPtr worker = IntPtr.Zero;
      EnumWindows(delegate (IntPtr h, IntPtr l) {
        if (FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero) worker = FindWindowEx(IntPtr.Zero, h, "WorkerW", null);
        return true;
      }, IntPtr.Zero);
      if (worker == IntPtr.Zero) worker = FindWindowEx(progman, IntPtr.Zero, "WorkerW", null); // Windows 11 24H2+
      return worker;
    }
    public static bool Attach(long hwnd, int x, int y, int w, int h) {
      IntPtr layer = Layer();
      if (layer == IntPtr.Zero) return false;
      IntPtr me = new IntPtr(hwnd);
      SetParent(me, layer);
      MoveWindow(me, x, y, w, h, true);
      ShowWindow(me, 4);
      return true;
    }
    public static void Detach(long hwnd) { SetParent(new IntPtr(hwnd), IntPtr.Zero); RefreshWallpaper(); }
    // Re-applies the current wallpaper so Windows repaints the desktop after the layer goes away.
    public static void RefreshWallpaper() {
      var sb = new StringBuilder(520);
      if (SystemParametersInfo(0x0073, 520, sb, 0)) SystemParametersInfoSet(0x0014, 0, sb.ToString(), 0x02);
    }
    // Is a maximized window in front (so the wallpaper can't be seen and can pause)?
    public static bool Covered() {
      IntPtr fg = GetForegroundWindow();
      if (fg == IntPtr.Zero || IsIconic(fg)) return false;
      var cls = new StringBuilder(64); GetClassName(fg, cls, 64);
      string c = cls.ToString();
      if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd") return false;
      return IsZoomed(fg);
    }
  }

  // ---------- Windows key -> SurfBar ----------
  // Low-level keyboard hook on its own message-loop thread. A *lone* press of the Windows key
  // (no other key while it was held) is swallowed by injecting a dummy key before the key-up,
  // so the Start menu (and the old taskbar with it) doesn't open; SurfBar is told instead.
  // Combos like Win+E or Win+D are untouched. Injected keys (our own Start button) are ignored.
  public static class WinKey {
    delegate IntPtr LLProc(int nCode, IntPtr wParam, IntPtr lParam);
    [StructLayout(LayoutKind.Sequential)] struct KBD { public uint vk; public uint scan; public uint flags; public uint time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, LLProc fn, IntPtr hMod, uint tid);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int n, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    static readonly LLProc proc = Hook; // keep the delegate alive
    static IntPtr hook = IntPtr.Zero;
    static System.Threading.Thread thread;
    static volatile bool enabled;
    static bool winDown, other;
    public static bool Active { get { return hook != IntPtr.Zero; } }
    public static void Enable(bool on) {
      enabled = on;
      if (!on || thread != null) return;
      thread = new System.Threading.Thread(delegate () {
        hook = SetWindowsHookEx(13, proc, GetModuleHandle(null), 0);
        MSG m;
        while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { }
      });
      thread.IsBackground = true;
      thread.Start();
    }
    static IntPtr Hook(int n, IntPtr w, IntPtr l) {
      if (n >= 0 && enabled) {
        var k = (KBD)Marshal.PtrToStructure(l, typeof(KBD));
        if ((k.flags & 0x10) == 0) { // not injected
          int msg = w.ToInt32();
          bool down = msg == 0x100 || msg == 0x104, up = msg == 0x101 || msg == 0x105;
          if (k.vk == 0x5B || k.vk == 0x5C) {
            if (down && !winDown) { winDown = true; other = false; }
            else if (up) {
              bool lone = winDown && !other;
              winDown = false;
              if (lone) {
                keybd_event(0xFF, 0, 0, UIntPtr.Zero); keybd_event(0xFF, 0, 2, UIntPtr.Zero);
                try { Console.Out.WriteLine("{\"event\":\"winkey\"}"); Console.Out.Flush(); } catch { }
              }
            }
          } else if (winDown && down) other = true;
        }
      }
      return CallNextHookEx(hook, n, w, l);
    }
  }

  // ---------- High-resolution shell icons & thumbnails (works for exe, lnk, UWP AppsFolder, images, videos) ----------
  public static class Thumbs {
    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr phbm); }
    [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; public SIZE(int x, int y) { cx = x; cy = y; } }
    [StructLayout(LayoutKind.Sequential)] struct BITMAPINFOHEADER {
      public int biSize; public int biWidth; public int biHeight; public short biPlanes; public short biBitCount;
      public int biCompression; public int biSizeImage; public int biXPelsPerMeter; public int biYPelsPerMeter; public int biClrUsed; public int biClrImportant;
    }
    [StructLayout(LayoutKind.Sequential)] struct BITMAP { public int bmType; public int bmWidth; public int bmHeight; public int bmWidthBytes; public short bmPlanes; public short bmBitsPixel; public IntPtr bmBits; }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
    [DllImport("gdi32.dll")] static extern int GetObject(IntPtr h, int size, out BITMAP bm);
    [DllImport("gdi32.dll")] static extern int GetDIBits(IntPtr hdc, IntPtr hbm, uint start, uint lines, [Out] byte[] bits, ref BITMAPINFOHEADER bmi, uint usage);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);

    // flags: 0 = thumbnail or icon, 0x4 = icon only, 0x8 = thumbnail only
    public static string Png(string path, int size, int flags) {
      IShellItemImageFactory f;
      SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out f);
      IntPtr hbm;
      int hr = f.GetImage(new SIZE(size, size), flags | 0x1, out hbm);
      Marshal.ReleaseComObject(f);
      if (hr != 0 || hbm == IntPtr.Zero) return null;
      try {
        BITMAP bm; GetObject(hbm, Marshal.SizeOf(typeof(BITMAP)), out bm);
        int w = bm.bmWidth, h = bm.bmHeight;
        var bi = new BITMAPINFOHEADER { biSize = Marshal.SizeOf(typeof(BITMAPINFOHEADER)), biWidth = w, biHeight = -h, biPlanes = 1, biBitCount = 32 };
        var bits = new byte[w * h * 4];
        IntPtr dc = GetDC(IntPtr.Zero);
        try { GetDIBits(dc, hbm, 0, (uint)h, bits, ref bi, 0); } finally { ReleaseDC(IntPtr.Zero, dc); }
        bool hasAlpha = false;
        for (int i = 3; i < bits.Length; i += 4) if (bits[i] != 0) { hasAlpha = true; break; }
        using (var bmp = new Bitmap(w, h, hasAlpha ? PixelFormat.Format32bppPArgb : PixelFormat.Format32bppRgb)) {
          var data = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, bmp.PixelFormat);
          for (int y = 0; y < h; y++) Marshal.Copy(bits, y * w * 4, new IntPtr(data.Scan0.ToInt64() + (long)y * data.Stride), w * 4);
          bmp.UnlockBits(data);
          using (var ms = new MemoryStream()) {
            if (hasAlpha) {
              using (var outBmp = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
                using (var g = Graphics.FromImage(outBmp)) g.DrawImage(bmp, 0, 0, w, h);
                outBmp.Save(ms, ImageFormat.Png);
              }
            } else bmp.Save(ms, ImageFormat.Png);
            return Convert.ToBase64String(ms.ToArray());
          }
        }
      } finally { DeleteObject(hbm); }
    }
  }
}
'@

# ---------- WinRT helpers (media session, radios) ----------
$script:winrtReady = $false
function Init-WinRT {
  if ($script:winrtReady) { return }
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $script:asTaskOp = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $null = [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime]
  $script:winrtReady = $true
}
function Await($op, [Type]$type) {
  $t = $script:asTaskOp.MakeGenericMethod($type).Invoke($null, @($op))
  if (-not $t.Wait(4000)) { throw 'timeout' }
  $t.Result
}
$script:mediaMgr = $null
function Get-MediaSession {
  Init-WinRT
  if (-not $script:mediaMgr) {
    $script:mediaMgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  }
  $script:mediaMgr.GetCurrentSession()
}
function Get-Media {
  $s = Get-MediaSession
  if (-not $s) { return $null }
  $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  $info = $s.GetPlaybackInfo()
  $tl = $s.GetTimelineProperties()
  @{ title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle; app = $s.SourceAppUserModelId;
     playing = ($info.PlaybackStatus -eq 'Playing'); position = $tl.Position.TotalSeconds; duration = $tl.EndTime.TotalSeconds }
}
function Get-Radios {
  Init-WinRT
  $null = Await ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])
  Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
}
function Set-Radio($kind, [bool]$on) {
  $state = if ($on) { 'On' } else { 'Off' }
  $done = $false
  foreach ($r in (Get-Radios)) {
    if ($kind -eq '*' -or [string]$r.Kind -eq $kind) {
      $null = Await ($r.SetStateAsync($state)) ([Windows.Devices.Radios.RadioAccessStatus]); $done = $true
    }
  }
  $done
}

# ---------- Start menu apps ----------
function Get-Apps {
  $shell = New-Object -ComObject WScript.Shell
  $lnks = @{}
  $roots = @("$env:ProgramData\Microsoft\Windows\Start Menu\Programs", "$env:APPDATA\Microsoft\Windows\Start Menu\Programs")
  foreach ($root in $roots) {
    if (-not (Test-Path $root)) { continue }
    Get-ChildItem -Path $root -Recurse -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object {
      $name = $_.BaseName
      if ($name -match '(?i)uninstall|desinstalar|readme|help|documentation|website|license') { return }
      $target = ''
      try { $target = $shell.CreateShortcut($_.FullName).TargetPath } catch {}
      if (-not $lnks.ContainsKey($name)) { $lnks[$name] = @{ lnk = $_.FullName; target = $target } }
    }
  }
  $apps = New-Object System.Collections.ArrayList
  $seen = @{}
  $start = @()
  try { $start = Get-StartApps } catch {}
  foreach ($a in $start) {
    if ($seen.ContainsKey($a.Name)) { continue }
    if ($a.Name -match '(?i)uninstall|desinstalar') { continue }
    $seen[$a.Name] = 1
    $l = $lnks[$a.Name]
    [void]$apps.Add(@{ name = $a.Name; appId = $a.AppID; lnk = $(if ($l) { $l.lnk } else { '' }); target = $(if ($l) { $l.target } else { '' }) })
  }
  foreach ($k in $lnks.Keys) {
    if ($seen.ContainsKey($k)) { continue }
    $seen[$k] = 1
    [void]$apps.Add(@{ name = $k; appId = ''; lnk = $lnks[$k].lnk; target = $lnks[$k].target })
  }
  , $apps
}

# ---------- apps pinned on the Windows taskbar ----------
function Get-TaskbarPins {
  $dir = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
  $out = New-Object System.Collections.ArrayList
  if (-not (Test-Path $dir)) { return , $out }
  $shell = New-Object -ComObject WScript.Shell
  # Windows keeps the pin order in the Taskband 'Favorites' blob: order by where each name appears in it.
  $blob = ''
  try {
    $fav = (Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Taskband' -Name Favorites -ErrorAction Stop).Favorites
    $blob = [System.Text.Encoding]::Unicode.GetString($fav)
  } catch {}
  $items = Get-ChildItem -Path $dir -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object {
    $t = ''; try { $t = $shell.CreateShortcut($_.FullName).TargetPath } catch {}
    $pos = if ($blob) { $blob.IndexOf($_.Name) } else { -1 }
    if ($pos -lt 0) { $pos = 100000 + [int]($_.CreationTime.Ticks / 10000000 % 100000) }
    [pscustomobject]@{ name = $_.BaseName; lnk = $_.FullName; target = $t; pos = $pos }
  }
  foreach ($i in ($items | Sort-Object pos)) { [void]$out.Add(@{ name = $i.name; lnk = $i.lnk; target = $i.target; appId = '' }) }
  , $out
}

# ---------- apps that start with Windows ----------
$script:approvedRun = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
$script:approvedFolder = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder'
function Get-ApprovedState($key, $name) {
  try { $v = (Get-ItemProperty -Path $key -Name $name -ErrorAction Stop).$name; return -not ($v[0] -band 1) } catch { return $true }
}
function Get-StartupApps {
  $out = New-Object System.Collections.ArrayList
  foreach ($src in @(@{ key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; source = 'user'; editable = $true },
                     @{ key = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'; source = 'machine'; editable = $false })) {
    try {
      $props = Get-ItemProperty -Path $src.key -ErrorAction Stop
      foreach ($p in $props.PSObject.Properties) {
        if ($p.Name -like 'PS*') { continue }
        $enabled = if ($src.source -eq 'user') { Get-ApprovedState $script:approvedRun $p.Name } else { Get-ApprovedState 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' $p.Name }
        [void]$out.Add(@{ name = $p.Name; command = [string]$p.Value; source = $src.source; editable = $src.editable; enabled = $enabled })
      }
    } catch {}
  }
  $folder = [Environment]::GetFolderPath('Startup')
  if (Test-Path $folder) {
    Get-ChildItem -Path $folder -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object {
      [void]$out.Add(@{ name = $_.Name; command = $_.FullName; source = 'folder'; editable = $true; enabled = (Get-ApprovedState $script:approvedFolder $_.Name) })
    }
  }
  , $out
}
# Same 12-byte flag Task Manager writes: 02 = enabled, 03 = disabled. Fully reversible.
function Set-StartupApp($source, $name, [bool]$enabled) {
  $key = if ($source -eq 'folder') { $script:approvedFolder } elseif ($source -eq 'user') { $script:approvedRun } else { throw 'Requiere administrador' }
  if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
  $bytes = [byte[]](0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
  $bytes[0] = if ($enabled) { 2 } else { 3 }
  if (-not $enabled) { [BitConverter]::GetBytes([DateTime]::Now.ToFileTime()).CopyTo($bytes, 4) }
  Set-ItemProperty -Path $key -Name $name -Value $bytes -Type Binary
}

# ---------- network counters ----------
function Get-NetBytes {
  $rx = 0L; $tx = 0L
  foreach ($n in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($n.OperationalStatus -ne 'Up' -or $n.NetworkInterfaceType -eq 'Loopback' -or $n.NetworkInterfaceType -eq 'Tunnel') { continue }
    try { $s = $n.GetIPStatistics(); $rx += $s.BytesReceived; $tx += $s.BytesSent } catch {}
  }
  @{ rx = $rx; tx = $tx }
}

function Get-DarkMode {
  $v = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -Name AppsUseLightTheme -ErrorAction SilentlyContinue
  if ($null -eq $v) { return $false }
  return ($v.AppsUseLightTheme -eq 0)
}
function Set-DarkMode([bool]$dark) {
  $p = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
  $val = if ($dark) { 0 } else { 1 }
  Set-ItemProperty -Path $p -Name AppsUseLightTheme -Value $val -Type DWord
  Set-ItemProperty -Path $p -Name SystemUsesLightTheme -Value $val -Type DWord
  [SurfNative.Win]::BroadcastThemeChange()
}

function Get-RadioStates {
  $o = @{}
  try { foreach ($r in (Get-Radios)) { $o[[string]$r.Kind] = ([string]$r.State -eq 'On') } } catch {}
  $o
}

# ---------- command dispatch ----------
$selfPid = [int]$env:SURFBAR_PID
function Invoke-Cmd($cmd, $a) {
  switch ($cmd) {
    'ping' { return 'pong' }
    'tick' {
      $o = @{ windows = [SurfNative.Win]::List($selfPid); fullscreen = [SurfNative.Win]::ForegroundFullscreen(); covered = [SurfNative.Desk]::Covered(); net = (Get-NetBytes) }
      try { $o.volume = [math]::Round([SurfNative.Audio]::GetVolume() * 100); $o.muted = [SurfNative.Audio]::GetMute(0) } catch { $o.volume = $null }
      if ($a.taskbar) {
        if ([SurfNative.Win]::TaskbarVisible()) { [SurfNative.Win]::ShowTaskbar($false) }
        if ($a.work) { $o.workFixed = [SurfNative.Win]::EnsureWorkArea([int[]]@($a.work)) }
      }
      return $o
    }
    'media.get' { try { return (Get-Media) } catch { return $null } }
    'media.cmd' {
      $ok = $false
      try {
        $s = Get-MediaSession
        if ($s) {
          $op = switch ($a.cmd) { 'next' { $s.TrySkipNextAsync() } 'prev' { $s.TrySkipPreviousAsync() } 'play' { $s.TryPlayAsync() } 'pause' { $s.TryPauseAsync() } default { $s.TryTogglePlayPauseAsync() } }
          $ok = Await $op ([bool])
        }
      } catch {}
      if (-not $ok) {
        $vk = switch ($a.cmd) { 'next' { 0xB0 } 'prev' { 0xB1 } default { 0xB3 } }
        [SurfNative.Win]::Key([byte]$vk)
      }
      return $true
    }
    'volume.set' { [SurfNative.Audio]::SetVolume([float]($a.value / 100.0)); if ($a.value -gt 0) { [SurfNative.Audio]::SetMute(0, $false) }; return $true }
    'mute.set' { [SurfNative.Audio]::SetMute(0, [bool]$a.value); return $true }
    'apps' { return (Get-Apps) }
    'icon' { return [SurfNative.Thumbs]::Png([string]$a.path, [int]$a.size, [int]$a.flags) }
    'focus' { return [SurfNative.Win]::Focus([long]$a.hwnd, [bool]$a.toggle) }
    'close' { [SurfNative.Win]::Close([long]$a.hwnd); return $true }
    'key' {
      switch ($a.name) {
        'start' { [SurfNative.Win]::Key(0x5B) }
        'showDesktop' { [SurfNative.Win]::Combo(0x5B, 0x44) }
        'screenshot' { Start-Process 'ms-screenclip:' }
      }
      return $true
    }
    'toggles.get' {
      $r = Get-RadioStates
      $mic = $null; try { $mic = -not [SurfNative.Audio]::GetMute(1) } catch {}
      $mute = $null; try { $mute = [SurfNative.Audio]::GetMute(0) } catch {}
      return @{ wifi = $r['WiFi']; bluetooth = $r['Bluetooth']; airplane = ($r.Count -gt 0 -and -not ($r.Values -contains $true)); mic = $mic; mute = $mute;
                desktopIcons = [SurfNative.Win]::DesktopIconsVisible(); darkMode = (Get-DarkMode) }
    }
    'toggle.set' {
      $on = [bool]$a.value
      switch ($a.id) {
        'wifi' { return (Set-Radio 'WiFi' $on) }
        'bluetooth' { return (Set-Radio 'Bluetooth' $on) }
        'airplane' { return (Set-Radio '*' (-not $on)) }
        'mic' { [SurfNative.Audio]::SetMute(1, (-not $on)); return $true }
        'mute' { [SurfNative.Audio]::SetMute(0, $on); return $true }
        'desktopIcons' { if ([SurfNative.Win]::DesktopIconsVisible() -ne $on) { [SurfNative.Win]::ToggleDesktopIcons() }; return $true }
        'darkMode' { Set-DarkMode $on; return $true }
      }
      throw "unknown toggle $($a.id)"
    }
    'winkey' { [SurfNative.WinKey]::Enable([bool]$a.on); Start-Sleep -Milliseconds 150; return [SurfNative.WinKey]::Active }
    'taskbar.peek' { [SurfNative.Win]::ShowTaskbar([bool]$a.show); return $true }
    'taskbar.pins' { return (Get-TaskbarPins) }
    'desktop.attach' { return [SurfNative.Desk]::Attach([long]$a.hwnd, [int]$a.x, [int]$a.y, [int]$a.w, [int]$a.h) }
    'desktop.detach' { [SurfNative.Desk]::Detach([long]$a.hwnd); return $true }
    'recycle.size' {
      $sh = New-Object -ComObject Shell.Application
      $bin = $sh.Namespace(10); $size = 0L; $n = 0
      foreach ($i in $bin.Items()) { $n++; try { $size += [long]$i.ExtendedProperty('System.Size') } catch {} }
      return @{ bytes = $size; items = $n }
    }
    'startup.list' { return (Get-StartupApps) }
    'usb.list' {
      $d = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2' -ErrorAction SilentlyContinue | ForEach-Object { @{ letter = $_.DeviceID; label = [string]$_.VolumeName; size = [long]$_.Size; free = [long]$_.FreeSpace } })
      return , $d
    }
    'usb.eject' {
      if ($a.letter -notmatch '^[A-Z]:$') { throw 'Unidad no válida' }
      $sh = New-Object -ComObject Shell.Application
      $item = $sh.Namespace(17).ParseName($a.letter)
      if (-not $item) { throw 'Unidad no encontrada' }
      $item.InvokeVerb('Eject')
      Start-Sleep -Milliseconds 1500
      return -not (Test-Path ($a.letter + '\'))
    }
    'startup.set' { Set-StartupApp $a.source $a.name ([bool]$a.enabled); return $true }
    'procs.top' {
      $blocked = 'System','Idle','smss','csrss','wininit','winlogon','services','lsass','svchost','dwm','fontdrvhost','Registry','Memory Compression','explorer','SearchHost','ShellExperienceHost','StartMenuExperienceHost','sihost','ctfmon','MsMpEng','powershell','SurfBar'
      $list = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $selfPid -and $_.Id -ne $PID } | Group-Object ProcessName | ForEach-Object {
        $ws = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum
        $cpu = 0.0; foreach ($p in $_.Group) { try { $cpu += $p.CPU } catch {} }
        $main = $_.Group | Where-Object { $_.MainWindowTitle } | Select-Object -First 1
        $path = ''; try { $path = ($_.Group | Select-Object -First 1).Path } catch {}
        @{ name = $_.Name; count = $_.Count; memMB = [math]::Round($ws / 1MB); cpuSec = [math]::Round($cpu); title = $(if ($main) { $main.MainWindowTitle } else { '' }); path = $path; protected = ($blocked -contains $_.Name) }
      } | Sort-Object { $_.memMB } -Descending | Select-Object -First 12
      return , @($list)
    }
    'procs.close' {
      $ps = @(Get-Process -Name $a.name -ErrorAction SilentlyContinue)
      $blocked = 'System','Idle','smss','csrss','wininit','winlogon','services','lsass','svchost','dwm','explorer','Registry'
      if ($blocked -contains $a.name) { throw 'Proceso del sistema protegido' }
      $closed = 0
      foreach ($p in $ps) {
        if ($a.force) { try { Stop-Process -Id $p.Id -Force -ErrorAction Stop; $closed++ } catch {} }
        elseif ($p.MainWindowHandle -ne 0) { if ($p.CloseMainWindow()) { $closed++ } }
      }
      return $closed
    }
    'brightness.get' {
      try { return [int](Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness } catch { return $null }
    }
    'brightness.set' {
      $v = [byte][math]::Max(0, [math]::Min(100, [int]$a.value))
      Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = $v } -ErrorAction Stop | Out-Null
      return $true
    }
    'taskbar.get' { return @{ state = [SurfNative.Win]::GetTaskbarState(); visible = [SurfNative.Win]::TaskbarVisible(); work = [SurfNative.Win]::GetWorkArea() } }
    'taskbar.hide' {
      [SurfNative.Win]::SetTaskbarState(1)
      [SurfNative.Win]::ShowTaskbar($false)
      if ($a.work) { [SurfNative.Win]::SetWorkArea([int]$a.work[0], [int]$a.work[1], [int]$a.work[2], [int]$a.work[3]) }
      return $true
    }
    'taskbar.restore' {
      [SurfNative.Win]::ShowTaskbar($true)
      [SurfNative.Win]::SetTaskbarState([int]$a.state)
      if ($a.work) { [SurfNative.Win]::SetWorkArea([int]$a.work[0], [int]$a.work[1], [int]$a.work[2], [int]$a.work[3]) }
      return $true
    }
    default { throw "unknown command $cmd" }
  }
}

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if (-not $line.Trim()) { continue }
  $id = 0
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $data = Invoke-Cmd $req.cmd $req.args
    $out = @{ id = $id; ok = $true; data = $data } | ConvertTo-Json -Depth 6 -Compress
  } catch {
    $out = @{ id = $id; ok = $false; error = [string]$_.Exception.Message } | ConvertTo-Json -Compress
  }
  [Console]::Out.WriteLine($out)
  [Console]::Out.Flush()
}
