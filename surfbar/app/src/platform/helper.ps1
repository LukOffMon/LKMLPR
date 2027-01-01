# SurfBar native helper for Windows.
# Long-lived process: reads one JSON command per line on stdin, writes one JSON reply per line on stdout.
# {"id":1,"cmd":"volume.get","args":{}}  ->  {"id":1,"ok":true,"data":...}
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing, System.Core -TypeDefinition @'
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
  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int f(); int g(); int h(); int i();
    int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
    int j();
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int k(); int l(); int m(); int n();
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
    int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
  }
  [StructLayout(LayoutKind.Sequential)] public struct PROPERTYKEY { public Guid fmtid; public int pid; public PROPERTYKEY(string g, int p) { fmtid = new Guid(g); pid = p; } }
  [StructLayout(LayoutKind.Explicit, Size = 24)] public struct PROPVARIANT { [FieldOffset(0)] public short vt; [FieldOffset(8)] public IntPtr ptr; }
  [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    int GetCount(out int c); int GetAt(int i, out PROPERTYKEY k);
    int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
    int SetValue(ref PROPERTYKEY key, ref PROPVARIANT pv); int Commit();
  }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid id, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    int OpenPropertyStore(int access, out IPropertyStore store);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    int GetState(out int state);
  }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection { int GetCount(out int c); int Item(int i, out IMMDevice d); }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
    int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
  }
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }
  // Undocumented but stable since Windows 7: what Windows' own sound flyout uses to change the default device.
  [ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPolicyConfig {
    int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i(); int j();
    int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
  }
  [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] class PolicyConfigClient { }
  // per-app volume (the Windows volume mixer)
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    int a(); int b();
    int GetSessionEnumerator(out IAudioSessionEnumerator e);
  }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator { int GetCount(out int c); int GetSession(int i, out IAudioSessionControl2 s); }
  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    int GetState(out int state);
    int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    int a(); int b(); int c(); int d(); int e(); int f(); int g();
    int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
    int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
    int GetProcessId(out int pid);
    [PreserveSig] int IsSystemSoundsSession();
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    int SetMasterVolume(float level, ref Guid ctx); int GetMasterVolume(out float level);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }

  public class AudioDevice { public string id; public string name; public string adapter; public bool isDefault; public int flow; }
  public class AudioSession { public int pid; public string name; public string path; public int volume; public bool muted; public bool active; public bool system; }

  public static class Audio {
    static IMMDeviceEnumerator En() { return (IMMDeviceEnumerator)new MMDeviceEnumeratorComObject(); }
    static object Act(IMMDevice dev, Guid iid) { object o; Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o)); return o; }
    static IMMDevice Default(int flow) { IMMDevice dev; Marshal.ThrowExceptionForHR(En().GetDefaultAudioEndpoint(flow, 1, out dev)); return dev; }
    static IAudioEndpointVolume Vol(int flow) { return (IAudioEndpointVolume)Act(Default(flow), typeof(IAudioEndpointVolume).GUID); }
    public static float GetVolume() { return GetVolume(0); }
    public static float GetVolume(int flow) { float v; Marshal.ThrowExceptionForHR(Vol(flow).GetMasterVolumeLevelScalar(out v)); return v; }
    public static void SetVolume(float v) { SetVolume(0, v); }
    public static void SetVolume(int flow, float v) { var g = Guid.Empty; Marshal.ThrowExceptionForHR(Vol(flow).SetMasterVolumeLevelScalar(Math.Max(0f, Math.Min(1f, v)), ref g)); }
    public static bool GetMute(int flow) { bool m; Marshal.ThrowExceptionForHR(Vol(flow).GetMute(out m)); return m; }
    public static void SetMute(int flow, bool m) { var g = Guid.Empty; Marshal.ThrowExceptionForHR(Vol(flow).SetMute(m, ref g)); }

    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT pv);
    static string Prop(IPropertyStore ps, PROPERTYKEY k) {
      PROPVARIANT pv;
      if (ps.GetValue(ref k, out pv) != 0) return "";
      try { return pv.vt == 31 && pv.ptr != IntPtr.Zero ? Marshal.PtrToStringUni(pv.ptr) : ""; } finally { PropVariantClear(ref pv); }
    }
    static readonly PROPERTYKEY FriendlyName = new PROPERTYKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 14);
    static readonly PROPERTYKEY DeviceDesc = new PROPERTYKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 2);
    static readonly PROPERTYKEY AdapterName = new PROPERTYKEY("026e516e-b814-414b-83cd-856d6fef4822", 2);

    // Active playback (flow 0) or recording (flow 1) devices, as the Windows sound flyout lists them.
    public static List<AudioDevice> Devices(int flow) {
      var list = new List<AudioDevice>();
      var en = En();
      string def = "";
      try { IMMDevice d; if (en.GetDefaultAudioEndpoint(flow, 1, out d) == 0) d.GetId(out def); } catch { }
      IMMDeviceCollection col;
      Marshal.ThrowExceptionForHR(en.EnumAudioEndpoints(flow, 1, out col));
      int n; col.GetCount(out n);
      for (int i = 0; i < n; i++) {
        IMMDevice dev; if (col.Item(i, out dev) != 0) continue;
        string id; dev.GetId(out id);
        IPropertyStore ps; if (dev.OpenPropertyStore(0, out ps) != 0) continue;
        string desc = Prop(ps, DeviceDesc), adapter = Prop(ps, AdapterName), friendly = Prop(ps, FriendlyName);
        list.Add(new AudioDevice { id = id, name = desc != "" ? desc : friendly, adapter = adapter, isDefault = id == def, flow = flow });
      }
      return list;
    }
    public static void SetDefault(string id) {
      var pc = (IPolicyConfig)new PolicyConfigClient();
      for (int role = 0; role < 3; role++) Marshal.ThrowExceptionForHR(pc.SetDefaultEndpoint(id, role));
    }

    static IAudioSessionEnumerator Sessions() {
      var mgr = (IAudioSessionManager2)Act(Default(0), typeof(IAudioSessionManager2).GUID);
      IAudioSessionEnumerator e; Marshal.ThrowExceptionForHR(mgr.GetSessionEnumerator(out e));
      return e;
    }
    // The volume mixer: one row per app that has (or had) sound on the default output.
    public static List<AudioSession> Mixer() {
      var byPid = new Dictionary<int, AudioSession>();
      var en = Sessions();
      int n; en.GetCount(out n);
      for (int i = 0; i < n; i++) {
        IAudioSessionControl2 s; if (en.GetSession(i, out s) != 0 || s == null) continue;
        int state; s.GetState(out state);
        if (state == 2) continue; // expired
        int pid; s.GetProcessId(out pid);
        bool sys = s.IsSystemSoundsSession() == 0;
        if (pid == 0 && !sys) continue;
        var v = (ISimpleAudioVolume)s;
        float lvl; v.GetMasterVolume(out lvl); bool mute; v.GetMute(out mute);
        AudioSession row;
        if (byPid.TryGetValue(sys ? -1 : pid, out row)) { row.active |= state == 1; continue; }
        string name = "", path = "";
        if (sys) name = "Sonidos del sistema";
        else {
          path = Win.ProcPath(pid);
          try { if (path != "") name = FileVersionInfo.GetVersionInfo(path).FileDescription; } catch { }
          if (string.IsNullOrEmpty(name)) { string dn; s.GetDisplayName(out dn); if (!string.IsNullOrEmpty(dn) && !dn.StartsWith("@")) name = dn; }
          if (string.IsNullOrEmpty(name)) name = path != "" ? Path.GetFileNameWithoutExtension(path) : "App " + pid;
        }
        byPid[sys ? -1 : pid] = new AudioSession { pid = sys ? -1 : pid, name = name, path = path, volume = (int)Math.Round(lvl * 100), muted = mute, active = state == 1, system = sys };
      }
      var list = new List<AudioSession>(byPid.Values);
      list.Sort(delegate (AudioSession a, AudioSession b) { if (a.system != b.system) return a.system ? 1 : -1; if (a.active != b.active) return a.active ? -1 : 1; return string.Compare(a.name, b.name, StringComparison.CurrentCultureIgnoreCase); });
      return list;
    }
    // pid -1 = system sounds. volume < 0 leaves the level alone; mute: 0 off, 1 on, -1 unchanged.
    public static int SetSession(int pid, int volume, int mute) {
      var en = Sessions();
      int n, done = 0; en.GetCount(out n);
      var g = Guid.Empty;
      for (int i = 0; i < n; i++) {
        IAudioSessionControl2 s; if (en.GetSession(i, out s) != 0 || s == null) continue;
        int p; s.GetProcessId(out p);
        bool sys = s.IsSystemSoundsSession() == 0;
        if (pid == -1 ? !sys : (sys || p != pid)) continue;
        var v = (ISimpleAudioVolume)s;
        if (volume >= 0) v.SetMasterVolume(Math.Max(0f, Math.Min(1f, volume / 100f)), ref g);
        if (mute >= 0) v.SetMute(mute == 1, ref g);
        done++;
      }
      return done;
    }
  }

  // ---------- Notification area host (the system tray icons of NVIDIA, Discord, Steam, antivirus…) ----------
  // Apps put their icons in the tray with Shell_NotifyIcon, which sends WM_COPYDATA to the first top-level
  // "Shell_TrayWnd" window. SurfBar registers its own invisible window of that class above Explorer's, keeps a
  // copy of every icon, and forwards every message to Explorer unchanged, so the Windows tray keeps working too.
  // Clicks in SurfBar are sent back to the app exactly as the Windows tray would send them.
  public class TrayIcon { public string key; public long hwnd; public uint uid; public uint callback; public uint version; public string tip; public bool hidden; public string png; public int pid; public string path; public long changed; }

  public static class Tray {
    delegate IntPtr WndProcD(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WNDCLASSEX { public int cbSize; public uint style; public WndProcD lpfnWndProc; public int cbClsExtra; public int cbWndExtra; public IntPtr hInstance; public IntPtr hIcon; public IntPtr hCursor; public IntPtr hbrBackground; public string lpszMenuName; public string lpszClassName; public IntPtr hIconSm; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
    [StructLayout(LayoutKind.Sequential)] struct COPYDATASTRUCT { public IntPtr dwData; public int cbData; public IntPtr lpData; }
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }
    // NOTIFYICONDATAW as the shell passes it between processes: handles are always 32-bit.
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct NID {
      public int cbSize; public uint hWnd; public uint uID; public uint uFlags; public uint uCallbackMessage; public uint hIcon;
      [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szTip;
      public uint dwState; public uint dwStateMask;
      [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string szInfo;
      public uint uVersion;
      [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string szInfoTitle;
      public uint dwInfoFlags; public Guid guidItem; public uint hBalloonIcon;
    }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClassEx(ref WNDCLASSEX wc);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowEx(int ex, string cls, string title, int style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr param);
    [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr h);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
    [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG m);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
    [DllImport("user32.dll")] static extern void PostQuitMessage(int code);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool SendNotifyMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string s);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr h, IntPtr id, uint ms, IntPtr fn);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW")] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);

    static readonly WndProcD proc = WndProc; // keep the delegate alive
    static readonly object gate = new object();
    static readonly Dictionary<string, TrayIcon> icons = new Dictionary<string, TrayIcon>();
    static System.Threading.Thread thread;
    static System.Threading.Timer notifyTimer;
    static IntPtr hwnd = IntPtr.Zero;
    static uint taskbarCreated;
    static DateTime lastBroadcast = DateTime.MinValue;
    static long seq;
    public static long Hwnd { get { return hwnd.ToInt64(); } }
    public static bool Running { get { return hwnd != IntPtr.Zero; } }

    // Explorer's own tray: every Shell_TrayWnd that isn't ours.
    public static IntPtr Explorer() {
      int me = Process.GetCurrentProcess().Id;
      IntPtr h = IntPtr.Zero;
      while ((h = FindWindowEx(IntPtr.Zero, h, "Shell_TrayWnd", null)) != IntPtr.Zero) {
        int pid; GetWindowThreadProcessId(h, out pid);
        if (pid != me) return h;
      }
      return IntPtr.Zero;
    }

    public static bool Start() {
      if (thread != null) return true;
      var ready = new System.Threading.ManualResetEvent(false);
      thread = new System.Threading.Thread(delegate () {
        taskbarCreated = RegisterWindowMessage("TaskbarCreated");
        var wc = new WNDCLASSEX { cbSize = Marshal.SizeOf(typeof(WNDCLASSEX)), lpfnWndProc = proc, hInstance = GetModuleHandle(null), lpszClassName = "Shell_TrayWnd" };
        RegisterClassEx(ref wc);
        // WS_POPUP, topmost + toolwindow: invisible, never activated, and found before Explorer's tray
        hwnd = CreateWindowEx(0x08 | 0x80, "Shell_TrayWnd", "", unchecked((int)0x80000000), 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, wc.hInstance, IntPtr.Zero);
        ready.Set();
        if (hwnd == IntPtr.Zero) return;
        KeepOnTop();
        SetTimer(hwnd, new IntPtr(1), 1000, IntPtr.Zero);
        Broadcast();
        MSG m;
        while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref m); DispatchMessage(ref m); }
      });
      thread.IsBackground = true;
      thread.SetApartmentState(System.Threading.ApartmentState.STA);
      thread.Start();
      ready.WaitOne(3000);
      return hwnd != IntPtr.Zero;
    }
    // Give the icons back to Explorer only: apps re-register them there.
    public static void Stop() {
      if (hwnd == IntPtr.Zero) return;
      PostMessage(hwnd, 0x0010, IntPtr.Zero, IntPtr.Zero);
      thread.Join(2000);
      thread = null;
      lock (gate) icons.Clear();
    }
    static void KeepOnTop() { SetWindowPos(hwnd, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0200); }
    // Ask every app to add its icons again (what Explorer itself sends after it restarts).
    static void Broadcast() { lastBroadcast = DateTime.UtcNow; SendNotifyMessage(new IntPtr(0xffff), taskbarCreated, IntPtr.Zero, IntPtr.Zero); }

    static void Changed() {
      if (notifyTimer == null) notifyTimer = new System.Threading.Timer(delegate (object o) { Out.Send("{\"event\":\"tray\"}"); }, null, System.Threading.Timeout.Infinite, System.Threading.Timeout.Infinite);
      notifyTimer.Change(250, System.Threading.Timeout.Infinite);
    }

    static string IconPng(uint h) {
      if (h == 0) return null;
      try {
        using (var ico = Icon.FromHandle(new IntPtr(unchecked((int)h))))
        using (var bmp = ico.ToBitmap())
        using (var ms = new MemoryStream()) { bmp.Save(ms, ImageFormat.Png); return Convert.ToBase64String(ms.ToArray()); }
      } catch { return null; }
    }

    static void Handle(NID nid, uint msg) {
      bool byGuid = (nid.uFlags & 0x20) != 0 && nid.guidItem != Guid.Empty;
      string key = byGuid ? nid.guidItem.ToString() : nid.hWnd + ":" + nid.uID;
      lock (gate) {
        TrayIcon ic;
        icons.TryGetValue(key, out ic);
        if (msg == 2) { if (ic != null) { icons.Remove(key); Changed(); } return; } // NIM_DELETE
        if (msg == 4) { if (ic != null) ic.version = nid.uVersion; return; } // NIM_SETVERSION
        if (msg != 0 && msg != 1) return; // NIM_SETFOCUS and unknown
        if (ic == null) {
          // a modify for an icon we never saw counts as an add: SurfBar may have started after the app
          ic = new TrayIcon { key = key, hwnd = nid.hWnd, uid = nid.uID, tip = "" };
          int pid; GetWindowThreadProcessId(new IntPtr(unchecked((int)nid.hWnd)), out pid);
          ic.pid = pid; ic.path = Win.ProcPath(pid);
          icons[key] = ic;
        }
        if (byGuid) { ic.hwnd = nid.hWnd; ic.uid = nid.uID; }
        if ((nid.uFlags & 0x1) != 0) ic.callback = nid.uCallbackMessage;
        if ((nid.uFlags & 0x2) != 0) { string p = IconPng(nid.hIcon); if (p != null) ic.png = p; }
        if ((nid.uFlags & 0x4) != 0) ic.tip = nid.szTip ?? "";
        if ((nid.uFlags & 0x8) != 0 && (nid.dwStateMask & 0x1) != 0) ic.hidden = (nid.dwState & 0x1) != 0;
        ic.changed = ++seq;
      }
      Changed();
    }

    static IntPtr WndProc(IntPtr h, uint msg, IntPtr w, IntPtr l) {
      if (msg == 0x004A) { // WM_COPYDATA
        try {
          var cds = (COPYDATASTRUCT)Marshal.PtrToStructure(l, typeof(COPYDATASTRUCT));
          if (cds.dwData.ToInt64() == 1 && cds.cbData >= 8 && cds.lpData != IntPtr.Zero) {
            // copy into a zeroed buffer of the full size: old apps send a shorter NOTIFYICONDATA
            int full = 8 + Marshal.SizeOf(typeof(NID));
            IntPtr buf = Marshal.AllocHGlobal(full);
            try {
              for (int i = 0; i < full; i++) Marshal.WriteByte(buf, i, 0);
              byte[] raw = new byte[Math.Min(cds.cbData, full)];
              Marshal.Copy(cds.lpData, raw, 0, raw.Length);
              Marshal.Copy(raw, 0, buf, raw.Length);
              uint nim = (uint)Marshal.ReadInt32(buf, 4);
              var nid = (NID)Marshal.PtrToStructure(new IntPtr(buf.ToInt64() + 8), typeof(NID));
              Handle(nid, nim);
            } finally { Marshal.FreeHGlobal(buf); }
          }
        } catch { }
        // everything (icons, app bars, icon rects) still goes to Explorer, and its answer goes back to the app
        IntPtr ex = Explorer(), r;
        if (ex != IntPtr.Zero && SendMessageTimeout(ex, msg, w, l, 0x0002, 1500, out r) != IntPtr.Zero) return r;
        return new IntPtr(1);
      }
      if (msg == 0x0113) { // WM_TIMER: stay above Explorer's tray, forget icons of apps that closed without saying so
        KeepOnTop();
        bool gone = false;
        lock (gate) {
          var dead = new List<string>();
          foreach (var kv in icons) if (!IsWindow(new IntPtr(unchecked((int)kv.Value.hwnd)))) dead.Add(kv.Key);
          foreach (var k in dead) { icons.Remove(k); gone = true; }
        }
        if (gone) Changed();
        return IntPtr.Zero;
      }
      if (msg == taskbarCreated && taskbarCreated != 0) {
        // Explorer restarted: its new tray window is above ours, so get back on top and ask apps once more
        if ((DateTime.UtcNow - lastBroadcast).TotalSeconds > 10) { KeepOnTop(); Broadcast(); }
        return IntPtr.Zero;
      }
      if (msg == 0x0010) { DestroyWindow(h); return IntPtr.Zero; } // WM_CLOSE
      if (msg == 0x0002) { hwnd = IntPtr.Zero; SendNotifyMessage(new IntPtr(0xffff), taskbarCreated, IntPtr.Zero, IntPtr.Zero); PostQuitMessage(0); return IntPtr.Zero; } // WM_DESTROY
      return DefWindowProc(h, msg, w, l);
    }

    public static List<TrayIcon> List() {
      var list = new List<TrayIcon>();
      lock (gate) foreach (var ic in icons.Values) if (!ic.hidden && ic.callback != 0) list.Add(ic);
      list.Sort(delegate (TrayIcon a, TrayIcon b) { return a.key.CompareTo(b.key); });
      return list;
    }

    // button: left, right, double, middle. Same messages the Windows tray sends (NOTIFYICON_VERSION_4 or older).
    public static bool Click(string key, string button) {
      TrayIcon ic;
      lock (gate) { if (!icons.TryGetValue(key, out ic)) return false; }
      IntPtr target = new IntPtr(unchecked((int)ic.hwnd));
      if (!IsWindow(target)) return false;
      // let the app bring its menu or window to the front
      keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
      AllowSetForegroundWindow(ic.pid > 0 ? ic.pid : -1);
      POINT p; GetCursorPos(out p);
      uint[] seqMsgs;
      if (button == "right") seqMsgs = ic.version >= 4 ? new uint[] { 0x204, 0x205, 0x7B } : new uint[] { 0x204, 0x205 };
      else if (button == "double") seqMsgs = new uint[] { 0x203, 0x202 };
      else if (button == "middle") seqMsgs = new uint[] { 0x207, 0x208 };
      else seqMsgs = ic.version >= 4 ? new uint[] { 0x201, 0x202, 0x400 } : new uint[] { 0x201, 0x202 };
      foreach (uint m in seqMsgs) {
        IntPtr wp, lp;
        if (ic.version >= 4) { wp = new IntPtr((p.x & 0xFFFF) | ((p.y & 0xFFFF) << 16)); lp = new IntPtr((int)((m & 0xFFFF) | ((ic.uid & 0xFFFF) << 16))); }
        else { wp = new IntPtr(unchecked((int)ic.uid)); lp = new IntPtr((int)m); }
        PostMessage(target, ic.callback, wp, lp);
      }
      return true;
    }
  }

  // ---------- Windows, shell, taskbar ----------
  public class WinInfo { public long hwnd; public int pid; public string title; public string path; public bool minimized; public bool active; }

  // ---------- apps that ask for attention, the microphone and the camera ----------
  // A window that flashes on the taskbar tells the shell; a registered shell window hears it.
  public static class Sense {
    delegate IntPtr WndProcD(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WNDCLASSEX { public int cbSize; public uint style; public WndProcD lpfnWndProc; public int cbClsExtra; public int cbWndExtra; public IntPtr hInstance; public IntPtr hIcon; public IntPtr hCursor; public IntPtr hbrBackground; public string lpszMenuName; public string lpszClassName; public IntPtr hIconSm; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClassEx(ref WNDCLASSEX wc);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowEx(int ex, string cls, string title, int style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr param);
    [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string s);
    [DllImport("user32.dll")] static extern bool RegisterShellHookWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
    [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint tid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
    static readonly WndProcD proc = WndProc; // keep the delegate alive
    static System.Threading.Thread thread;
    static uint shell, taskbarCreated;
    static readonly IntPtr[] owners = new IntPtr[2];
    static readonly System.Threading.ManualResetEvent ready = new System.Threading.ManualResetEvent(false);
    public static IntPtr Owner(int index) {
      Start();
      return ready.WaitOne(1500) ? owners[index] : IntPtr.Zero;
    }
    static readonly Dictionary<long, DateTime> told = new Dictionary<long, DateTime>();
    public static volatile bool Attention;
    public static void Start() {
      if (thread != null) return;
      thread = new System.Threading.Thread(delegate () {
        Win.Physical();
        taskbarCreated = RegisterWindowMessage("TaskbarCreated");
        shell = RegisterWindowMessage("SHELLHOOK");
        var wc = new WNDCLASSEX { cbSize = Marshal.SizeOf(typeof(WNDCLASSEX)), lpfnWndProc = proc, hInstance = GetModuleHandle(null), lpszClassName = "SurfBarSense" };
        RegisterClassEx(ref wc);
        IntPtr h = CreateWindowEx(0x80 | 0x08000000, "SurfBarSense", "", unchecked((int)0x80000000), 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, wc.hInstance, IntPtr.Zero);
        for (int i=0; i<owners.Length; i++)
          owners[i] = CreateWindowEx(0x08000080, "SurfBarSense", "", unchecked((int)0x80000000), 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, wc.hInstance, IntPtr.Zero);
        ready.Set();
        if (h != IntPtr.Zero) RegisterShellHookWindow(h);
        MSG m;
        while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) DispatchMessage(ref m);
      });
      thread.IsBackground = true; thread.Start();
    }
    static IntPtr WndProc(IntPtr h, uint msg, IntPtr w, IntPtr l) {
      Win.Notify(msg, w, l, taskbarCreated);
      if (msg == shell && shell != 0) {
        if (w.ToInt64() == 1 && Hand.Center) Hand.NewWindow(l); // HSHELL_WINDOWCREATED
        if (Attention && w.ToInt64() == 0x8006 && l != IntPtr.Zero && l != GetForegroundWindow()) { // HSHELL_FLASH, sent again on every blink
          long k = GetAncestor(l, 3).ToInt64(); DateTime was, now = DateTime.UtcNow; // the main window, also when a dialog of it blinks
          if (k != 0 && (!told.TryGetValue(k, out was) || (now - was).TotalSeconds > 3)) { if (told.Count > 200) told.Clear(); told[k] = now; Out.Send("{\"event\":\"flash\",\"hwnd\":" + k + "}"); }
        }
        return IntPtr.Zero;
      }
      return DefWindowProc(h, msg, w, l);
    }

    // Windows writes when each app started and stopped using them: no stop time means it is using it now.
    static DateTime usingAt = DateTime.MinValue; static string usingWas = "";
    static readonly HashSet<string> open = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    static void Scan(Microsoft.Win32.RegistryKey k, string kind, bool desktop, List<string> list) {
      foreach (string n in k.GetSubKeyNames()) {
        if (n == "NonPackaged") { using (var s = k.OpenSubKey(n)) if (s != null) Scan(s, kind, true, list); continue; }
        using (var s = k.OpenSubKey(n)) {
          if (s == null) continue;
          object a = s.GetValue("LastUsedTimeStart"), b = s.GetValue("LastUsedTimeStop");
          if (!(a is long) || !(b is long) || (long)a == 0 || (long)b != 0) continue;
          string name = n;
          if (desktop) { // a program that crashed never wrote its stop time
            name = Path.GetFileNameWithoutExtension(n.Replace('#', '\\'));
            var p = Process.GetProcessesByName(name); foreach (var x in p) x.Dispose(); if (p.Length == 0) continue;
          } else { int u = n.LastIndexOf('_'); if (u > 0) name = n.Substring(0, u); int d = name.LastIndexOf('.'); if (d > 0) name = name.Substring(d + 1); }
          list.Add(kind + "|" + name);
        }
      }
    }
    public static string Using() {
      if ((DateTime.UtcNow - usingAt).TotalSeconds < 3) return usingWas;
      usingAt = DateTime.UtcNow; var list = new List<string>();
      foreach (string kind in new[] { "microphone", "webcam" })
        try { using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\" + kind)) if (k != null) Scan(k, kind, false, list); } catch { }
      return usingWas = string.Join("\n", list.ToArray());
    }
    // the keyboard language of the window in front
    public static string Lang() {
      int id = (int)(GetKeyboardLayout(GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero)).ToInt64() & 0xffff);
      try { return id == 0 ? "" : new System.Globalization.CultureInfo(id).Name; } catch { return ""; }
    }
  }

  // ---------- windows by hand: Alt + drag, shake to find the pointer, new windows in the middle ----------
  public static class Hand {
    delegate IntPtr LLProc(int nCode, IntPtr wParam, IntPtr lParam);
    [StructLayout(LayoutKind.Sequential)] public struct PT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct MSLL { public PT pt; public int data; public uint flags; public uint time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
    [StructLayout(LayoutKind.Sequential)] struct MI { public int cb; public RECT mon; public RECT work; public uint f; }
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, LLProc fn, IntPtr hMod, uint tid);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int n, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
    [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr h, IntPtr id, uint ms, IntPtr fn);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll")] static extern void mouse_event(uint flags, int x, int y, int data, UIntPtr extra);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out PT p);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(PT p);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int GetLong(IntPtr h, int i);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MI mi);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr LoadImage(IntPtr inst, string name, uint type, int cx, int cy, uint flags);
    [DllImport("user32.dll", EntryPoint = "LoadImageW")] static extern IntPtr LoadStock(IntPtr inst, IntPtr id, uint type, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern bool SetSystemCursor(IntPtr cur, uint id);
    [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint a, uint b, IntPtr c, uint d);
    static readonly LLProc proc = Hook;
    static System.Threading.Thread thread;
    static volatile bool drag, shake; public static volatile bool Center;
    static uint ownPid;
    static IntPtr hook = IntPtr.Zero, target = IntPtr.Zero;
    static bool moving, resizing, moved; static PT from; static RECT start; static int sideX, sideY;
    static readonly System.Threading.AutoResetEvent wake = new System.Threading.AutoResetEvent(false);
    static readonly object gate = new object(); static PT want; static bool pending;

    public static void Set(bool dragOn, bool shakeOn, bool center, int pid) {
      drag = dragOn; shake = shakeOn; Center = center; ownPid = (uint)pid;
      if (center) Sense.Start();
      if ((!dragOn && !shakeOn) || thread != null) return;
      thread = new System.Threading.Thread(delegate () {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
        SetTimer(IntPtr.Zero, IntPtr.Zero, 30, IntPtr.Zero);
        MSG m; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) if (m.message == 0x113) try { Tick(); } catch { }
      });
      thread.IsBackground = true; thread.Priority = System.Threading.ThreadPriority.Highest; thread.Start();
      var mover = new System.Threading.Thread(Mover); mover.IsBackground = true; mover.Start();
    }
    static bool Down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }
    // The hook sees every movement of the mouse, so it is only in place while Alt is held or a window is being dragged.
    static void Tick() {
      bool need = target != IntPtr.Zero || (drag && Down(0x12) && !Down(0x11) && !Down(0x10) && !Down(0x5B));
      if (need && hook == IntPtr.Zero) hook = SetWindowsHookEx(14, proc, GetModuleHandle(null), 0);
      else if (!need && hook != IntPtr.Zero) { UnhookWindowsHookEx(hook); hook = IntPtr.Zero; }
      Shake();
    }
    static bool Movable(IntPtr h) {
      if (h == IntPtr.Zero || !IsWindowVisible(h) || IsIconic(h)) return false;
      uint pid; GetWindowThreadProcessId(h, out pid); if (pid == ownPid) return false;
      int st = GetLong(h, -16); if ((st & 0x00C00000) != 0x00C00000 && (st & 0x00040000) == 0) return false; // no title bar and no border: a game or part of Windows
      var c = new StringBuilder(64); GetClassName(h, c, 64); string s = c.ToString();
      return s != "Progman" && s != "WorkerW" && s != "Shell_TrayWnd" && s != "Shell_SecondaryTrayWnd" && s != "Windows.UI.Core.CoreWindow";
    }
    static IntPtr Hook(int n, IntPtr w, IntPtr l) {
      if (n >= 0) {
        int msg = w.ToInt32(); var m = (MSLL)Marshal.PtrToStructure(l, typeof(MSLL));
        if ((m.flags & 1) == 0) { // not injected
          if (target == IntPtr.Zero && (msg == 0x201 || msg == 0x204) && drag && Down(0x12)) {
            IntPtr h = GetAncestor(WindowFromPoint(m.pt), 2);
            if (Movable(h) && GetWindowRect(h, out start) && !(msg == 0x204 && IsZoomed(h))) {
              target = h; from = m.pt; moved = false; resizing = msg == 0x204; moving = !resizing;
              sideX = m.pt.x < (start.l + start.r) / 2 ? -1 : 1; sideY = m.pt.y < (start.t + start.b) / 2 ? -1 : 1;
              return new IntPtr(1);
            }
          } else if (target != IntPtr.Zero && msg == 0x200) {
            if (!moved && Math.Abs(m.pt.x - from.x) + Math.Abs(m.pt.y - from.y) > 5) moved = true;
            if (moved) { lock (gate) { want = m.pt; pending = true; } wake.Set(); }
          } else if (target != IntPtr.Zero && ((moving && msg == 0x202) || (resizing && msg == 0x205))) {
            bool right = resizing; target = IntPtr.Zero; moving = resizing = false;
            // Alt let go on its own would open the window's menu
            if (moved) { keybd_event(0xFF, 0, 0, UIntPtr.Zero); keybd_event(0xFF, 0, 2, UIntPtr.Zero); }
            else System.Threading.ThreadPool.QueueUserWorkItem(delegate (object o) { mouse_event(right ? 0x0008u : 0x0002u, 0, 0, 0, UIntPtr.Zero); mouse_event(right ? 0x0010u : 0x0004u, 0, 0, 0, UIntPtr.Zero); }); // it was only a click: the app gets it
            return new IntPtr(1);
          }
        }
      }
      return CallNextHookEx(hook, n, w, l);
    }
    static void Mover() {
      try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
      while (true) {
        wake.WaitOne();
        PT p; lock (gate) { if (!pending) continue; p = want; pending = false; }
        IntPtr h = target; if (h == IntPtr.Zero) continue; bool size = resizing;
        if (IsZoomed(h)) { // like dragging its title bar: it comes back to its own size, under the pointer
          double fx = (from.x - start.l) / (double)Math.Max(1, start.r - start.l); ShowWindow(h, 9); RECT r; GetWindowRect(h, out r); int ww = r.r - r.l, hh = r.b - r.t;
          start.l = from.x - (int)(ww * fx); start.t = from.y - 16; start.r = start.l + ww; start.b = start.t + hh;
        }
        int dx = p.x - from.x, dy = p.y - from.y, W = start.r - start.l, H = start.b - start.t;
        if (!size) SetWindowPos(h, IntPtr.Zero, start.l + dx, start.t + dy, 0, 0, 0x0001 | 0x0004 | 0x0010 | 0x4000);
        else {
          int w = Math.Max(160, W + sideX * dx), t = Math.Max(90, H + sideY * dy);
          SetWindowPos(h, IntPtr.Zero, sideX < 0 ? start.r - w : start.l, sideY < 0 ? start.b - t : start.t, w, t, 0x0004 | 0x0010 | 0x4000);
        }
      }
    }
    // ---- shake: four quick changes of direction make the arrow big for a moment
    static int lastX, legFrom, dir, turns; static DateTime firstTurn, bigUntil; static bool big;
    static void Shake() {
      if (big && DateTime.UtcNow > bigUntil) Small();
      if (!shake || Down(1) || Down(2)) { turns = 0; return; }
      PT p; if (!GetCursorPos(out p)) return;
      int d = Math.Sign(p.x - lastX); var now = DateTime.UtcNow;
      if (d != 0 && d != dir) {
        if (Math.Abs(lastX - legFrom) > 90) { if (turns == 0 || (now - firstTurn).TotalMilliseconds > 900) { turns = 0; firstTurn = now; } turns++; } else turns = 0;
        legFrom = lastX; dir = d;
      }
      lastX = p.x;
      if (turns >= 4) { turns = 0; Big(); }
    }
    static void Big() {
      bigUntil = DateTime.UtcNow.AddMilliseconds(1100); if (big) return;
      string file = null; try { using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Control Panel\Cursors")) if (k != null) file = k.GetValue("Arrow") as string; } catch { }
      IntPtr c = string.IsNullOrEmpty(file) ? IntPtr.Zero : LoadImage(IntPtr.Zero, Environment.ExpandEnvironmentVariables(file), 2, 128, 128, 0x10);
      if (c == IntPtr.Zero) c = LoadStock(IntPtr.Zero, new IntPtr(32512), 2, 128, 128, 0);
      if (c != IntPtr.Zero && SetSystemCursor(c, 32512)) big = true;
    }
    public static void Small() { if (!big) return; big = false; SystemParametersInfo(0x57, 0, IntPtr.Zero, 0); } // Windows reads your own cursors again

    public static void NewWindow(IntPtr h) {
      System.Threading.ThreadPool.QueueUserWorkItem(delegate (object o) {
        System.Threading.Thread.Sleep(70); // the app puts it where it wants first
        IntPtr was = IntPtr.Zero; try { was = SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
        try {
          if (!Center || !Movable(h) || IsZoomed(h) || GetWindow(h, 4) != IntPtr.Zero) return;
          RECT r; if (!GetWindowRect(h, out r)) return;
          var mi = new MI(); mi.cb = Marshal.SizeOf(typeof(MI)); if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return;
          int w = r.r - r.l, t = r.b - r.t; if (w >= mi.work.r - mi.work.l || t >= mi.work.b - mi.work.t) return;
          SetWindowPos(h, IntPtr.Zero, (mi.work.l + mi.work.r - w) / 2, (mi.work.t + mi.work.b - t) / 2, 0, 0, 0x0001 | 0x0004 | 0x0010 | 0x4000);
        } finally { if (was != IntPtr.Zero) try { SetThreadDpiAwarenessContext(was); } catch { } }
      });
    }
  }

  public static class Win {
    [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus([Out] byte[] data);
    public static bool Saver() { byte[] b = new byte[12]; return GetSystemPowerStatus(b) && b[3] == 1; }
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
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW")] static extern IntPtr SendMessageT(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
    // gives up after a second when Explorer is not answering
    static IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l) { IntPtr r; return SendMessageT(h, msg, w, l, 0x0002, 1000, out r) == IntPtr.Zero ? IntPtr.Zero : r; }
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
    [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint action, uint param, ref RECT r, uint winIni);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, string l, uint flags, uint timeout, out IntPtr result);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int val, int size);
    [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmGetRect(IntPtr h, int attr, out RECT val, int size);
    [DllImport("user32.dll", EntryPoint = "IsZoomed")] static extern bool Zoomed(IntPtr h);
    [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmInt(IntPtr h, int attr, out int val, int size);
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
    public static readonly HashSet<long> Own = new HashSet<long>(); // SurfBar's own app windows (Archivos)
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
        if (pid == selfPid && !Own.Contains(h.ToInt64())) return true;
        // Store apps live in ApplicationFrameHost: the real app is its CoreWindow child (for the right icon)
        int appPid = pid;
        if (c == "ApplicationFrameWindow") {
          EnumChildWindows(h, delegate (IntPtr ch, IntPtr l2) {
            var cc = new StringBuilder(64); GetClassName(ch, cc, 64);
            if (cc.ToString() == "Windows.UI.Core.CoreWindow") { int p2; GetWindowThreadProcessId(ch, out p2); if (p2 != pid) { appPid = p2; return false; } }
            return true;
          }, IntPtr.Zero);
        }
        list.Add(new WinInfo { hwnd = h.ToInt64(), pid = pid, title = sb.ToString(), path = ProcPath(appPid), minimized = IsIconic(h), active = h == fg });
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
    public static void Combo3(byte a, byte b, byte c) { keybd_event(a, 0, 0, UIntPtr.Zero); keybd_event(b, 0, 0, UIntPtr.Zero); keybd_event(c, 0, 0, UIntPtr.Zero); keybd_event(c, 0, 2, UIntPtr.Zero); keybd_event(b, 0, 2, UIntPtr.Zero); keybd_event(a, 0, 2, UIntPtr.Zero); }
    public static void Combo(byte a, byte b) { keybd_event(a, 0, 0, UIntPtr.Zero); keybd_event(b, 0, 0, UIntPtr.Zero); keybd_event(b, 0, 2, UIntPtr.Zero); keybd_event(a, 0, 2, UIntPtr.Zero); }

    [DllImport("user32.dll", EntryPoint = "SetWindowPos")] static extern bool SetPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    // Under every app window, without moving, resizing or activating it (desktop gadgets).
    public static void ToBottom(long hwnd) { SetPos(new IntPtr(hwnd), new IntPtr(1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0200); }

    // Is the foreground window covering its whole monitor (game, video)?
    public static bool ForegroundFullscreen(int selfPid) {
      IntPtr h = GetForegroundWindow();
      if (h == IntPtr.Zero) return false;
      // SurfBar's own views and the screen-capture veil cover the screen, and the bar must stay under them
      int pid; GetWindowThreadProcessId(h, out pid);
      if (pid == selfPid) return false;
      string exe = System.IO.Path.GetFileName(ProcPath(pid) ?? "").ToLowerInvariant();
      if (exe == "snippingtool.exe" || exe == "screenclippinghost.exe" || exe == "screensketch.exe") return false;
      var cls = new StringBuilder(256); GetClassName(h, cls, 256);
      string c = cls.ToString();
      if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd") return false;
      // Alt+Tab, Win+Tab and snap layouts cover the screen too, but they are Windows, not a full-screen app
      if (c == "XamlExplorerHostIslandWindow" || c == "MultitaskingViewFrame" || c == "TaskSwitcherWnd" || c == "ForegroundStaging" || c == "Windows.UI.Core.CoreWindow") return false; // the last one: Start, search, notifications
      // A maximized window is never "fullscreen": it only reaches past the screen by its invisible resize border,
      // which made SurfBar hide behind every maximized app. The visible frame (DWM) is what counts.
      return Fills(h) || (ShellFull && !Maximized(h) && (GetLong(h, -16).ToInt64() & 0xC40000) == 0);
    }
    // A browser that was maximized before going full screen is still "maximized" for Windows, but it drops its
    // title and borders; a maximized window keeps at least one of them.
    public static bool FramedMax(bool zoomed, long style) { return zoomed && (style & 0xC40000) != 0; }
    static bool Maximized(IntPtr h) { return FramedMax(Zoomed(h), GetLong(h, -16).ToInt64()); }
    static bool Fills(IntPtr h) {
      if (Maximized(h)) return false;
      RECT r;
      if (DwmGetRect(h, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0 && !GetWindowRect(h, out r)) return false;
      var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
      if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return false;
      return r.Left <= mi.rcMonitor.Left && r.Top <= mi.rcMonitor.Top && r.Right >= mi.rcMonitor.Right && r.Bottom >= mi.rcMonitor.Bottom;
    }

    // ----- Windows taskbar hide / restore -----
    static List<IntPtr> Trays() {
      var l = new List<IntPtr>();
      IntPtr p = Tray.Explorer(); if (p != IntPtr.Zero) l.Add(p);
      IntPtr s = IntPtr.Zero;
      while ((s = FindWindowEx(IntPtr.Zero, s, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) l.Add(s);
      return l;
    }
    public static int GetTaskbarState() {
      var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(typeof(APPBARDATA)); d.hWnd = Tray.Explorer();
      return SHAppBarMessage(4, ref d).ToInt32();
    }
    public static void SetTaskbarState(int state) {
      var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(typeof(APPBARDATA)); d.hWnd = Tray.Explorer();
      d.lParam = new IntPtr(state);
      SHAppBarMessage(10, ref d);
    }
    public static bool TaskbarVisible() { IntPtr p = Tray.Explorer(); return p != IntPtr.Zero && IsWindowVisible(p); }
    public static void ShowTaskbar(bool show) {
      foreach (var t in Trays()) if (IsWindowVisible(t) != show) ShowWindow(t, show ? 5 : 0);
    }
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromRect(ref RECT r, uint flags);
    public static void Physical() { try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { } }
    static MONITORINFO Info(RECT r) {
      var mi = new MONITORINFO { cbSize = Marshal.SizeOf(typeof(MONITORINFO)) };
      GetMonitorInfo(MonitorFromRect(ref r, 0), ref mi);
      return mi;
    }
    static RECT Rect(int[] a) { return new RECT { Left=a[0], Top=a[1], Right=a[2], Bottom=a[3] }; }
    static bool Valid(RECT r) { return r.Left < r.Right && r.Top < r.Bottom; }
    public static int[] Primary() { return Box(Info(new RECT { Right=1, Bottom=1 }).rcMonitor); }
    public static bool SameDisplay(int[] current, int[] original, int[] work) {
      if (original != null && original.Length == 4) return Rect(original).Equals(Rect(current));
      // Older saves only recorded the work rectangle, including a possible bottom or right taskbar.
      return work[2] == current[2] || work[3] == current[3];
    }
    public static void RestoreWork(int[] work, int[] original) {
      if (work == null || work.Length != 4) return;
      var r = Rect(work); var mi = Info(r);
      if ((mi.dwFlags & 1) == 0 || !Valid(r) || r.Left < 0 || r.Top < 0 || r.Right > mi.rcMonitor.Right || r.Bottom > mi.rcMonitor.Bottom) return;
      if (!SameDisplay(Box(mi.rcMonitor), original, work)) return;
      if (!r.Equals(mi.rcWork)) SystemParametersInfo(0x002F, 0, ref r, 2);
    }

    // The message thread only signals. Shell calls can synchronously deliver more callbacks.
    const uint Callback = 0x8051;
    static volatile bool dirty, created, moved;
    public static volatile bool ShellFull;
    public static void Notify(uint msg, IntPtr w, IntPtr l, uint taskbarCreated) {
      if (msg == 0x47) moved = true; // WM_WINDOWPOSCHANGED
      if (msg == Callback && w.ToInt32() == 1) dirty = true; // ABN_POSCHANGED
      if (msg == Callback && w.ToInt32() == 2) ShellFull = l != IntPtr.Zero;
      if (msg == taskbarCreated && msg != 0) created = true;
    }
    class Strip {
      public APPBARDATA data;
      public RECT proposed;
      public int size;
    }
    static readonly List<Strip> strips = new List<Strip>();
    static RECT monitor, before, fallback;
    static int[] sizes;
    static IntPtr explorer;
    static int explorerPid;
    public static int[] Edge(int[] area, int side, int size) {
      var r = (int[])area.Clone();
      r[side ^ 2] = r[side] + (side < 2 ? size : -size);
      return r;
    }
    static bool Position(Strip bar, bool force) {
      var d = bar.data; int side = (int)d.uEdge;
      // A thin proposal may be completely inside the shell's own strip.
      d.rc = monitor;
      if (SHAppBarMessage(2, ref d) == IntPtr.Zero || !Valid(d.rc)) return false; // ABM_QUERYPOS
      d.rc = Rect(Edge(Box(d.rc), side, bar.size));
      if (!force && bar.proposed.Equals(d.rc)) return true;
      bar.proposed = d.rc;
      if (SHAppBarMessage(3, ref d) == IntPtr.Zero || !Valid(d.rc)) return false; // ABM_SETPOS
      bar.data = d;
      return SetPos(d.hWnd, IntPtr.Zero, d.rc.Left, d.rc.Top, d.rc.Right-d.rc.Left, d.rc.Bottom-d.rc.Top, 0x214);
    }
    static void RemoveBars() {
      foreach (var bar in strips) SHAppBarMessage(1, ref bar.data); // ABM_REMOVE
      strips.Clear();
      if (Valid(fallback)) {
        var mi = Info(monitor);
        if (monitor.Equals(mi.rcMonitor) && fallback.Equals(mi.rcWork)) SystemParametersInfo(0x002F, 0, ref before, 2);
        fallback = new RECT();
      }
    }
    public static void Release() {
      RemoveBars(); sizes = null; explorer = IntPtr.Zero; ShellFull = false; tried.Clear();
    }
    static void Fallback() {
      RemoveBars();
      // Only the primary has a persisted backup if the helper itself is killed.
      var mi = Info(monitor);
      if ((mi.dwFlags & 1) == 0 || !hideTray) return;
      before = mi.rcWork;
      int[] a = Box(before);
      for (int i=0; i<4; i++) a[i] += i < 2 ? sizes[i] : -sizes[i];
      var r = Rect(a);
      if (Valid(r) && SystemParametersInfo(0x002F, 0, ref r, 2)) fallback = r;
    }
    static void RegisterBars() {
      for (int i=0; i<4; i++) {
        int side = (i + 1) % 4; // top first
        if (sizes[side] <= 0) continue;
        var d = new APPBARDATA { cbSize=Marshal.SizeOf(typeof(APPBARDATA)), hWnd=Sense.Owner(strips.Count), uCallbackMessage=Callback, uEdge=(uint)side };
        if (d.hWnd == IntPtr.Zero || SHAppBarMessage(0, ref d) == IntPtr.Zero) { Fallback(); return; } // ABM_NEW
        var bar = new Strip { data=d, size=sizes[side] };
        strips.Add(bar);
        if (!Position(bar, true)) { Fallback(); return; }
      }
    }
    static bool hideTray;
    public static bool RetryAutoHide(int state, int attempts) { return (state & 1) == 0 && attempts < 2; }
    static void PrepareTray() {
      explorer = Tray.Explorer(); GetWindowThreadProcessId(explorer, out explorerPid);
      if (!hideTray) return;
      for (int i=0; RetryAutoHide(GetTaskbarState(), i); i++) {
        SetTaskbarState(1);
        System.Threading.Thread.Sleep(100);
      }
      // Explorer may keep a side taskbar's reservation. Query around it even when hidden.
      ShowTaskbar(false);
    }
    public static int[] Configure(int x, int y, int[] edges, bool hide) {
      var mi = Info(new RECT { Left=x, Top=y, Right=x+1, Bottom=y+1 });
      if (!Valid(mi.rcMonitor) || edges == null || edges.Length != 4) return null;
      RemoveBars(); tried.Clear();
      monitor = mi.rcMonitor; sizes = edges; hideTray = hide;
      Sense.Start(); // TaskbarCreated also matters with both strips disabled.
      PrepareTray(); RegisterBars();
      return Snapshot(false);
    }
    public static int[] Snapshot(bool force) {
      if (sizes == null || !monitor.Equals(Info(monitor).rcMonitor)) return null;
      if (created) {
        created = false;
        int pid; IntPtr h = Tray.Explorer(); GetWindowThreadProcessId(h, out pid);
        // Our notification host also broadcasts TaskbarCreated.
        if (h == IntPtr.Zero) created = true;
        else if (h != explorer || pid != explorerPid) {
          RemoveBars(); ShellFull = false; PrepareTray(); RegisterBars();
        }
      }
      if (dirty || force) {
        dirty = false;
        foreach (var bar in strips) if (!Position(bar, force)) { Fallback(); break; }
      }
      if (moved) {
        moved = false;
        foreach (var bar in strips) SHAppBarMessage(9, ref bar.data); // ABM_WINDOWPOSCHANGED
      }
      var work = Info(monitor).rcWork;
      if (!Valid(work)) return null;
      var outer = Box(work);
      if (Valid(fallback) && fallback.Equals(work)) outer = Box(before);
      foreach (var bar in strips) {
        int i = (int)bar.data.uEdge;
        int[] r = Box(bar.data.rc);
        if (i < 2 ? r[i+2] <= outer[i] : r[i-2] >= outer[i]) outer[i] = r[i];
      }
      var result = new List<int>(Box(monitor)); result.AddRange(Box(work)); result.AddRange(outer);
      return result.ToArray();
    }
    // Where a window must go so SurfBar's bar does not cover it, or null when it is fine. Rectangles are left, top,
    // right, bottom: `win` as Windows places it and `vis` what is seen (without the invisible resize border).
    public static int[] Fit(int[] win, int[] vis, bool max, bool sizable, int[] mon, int[] w) {
      if (w[0] < mon[0] || w[1] < mon[1] || w[2] > mon[2] || w[3] > mon[3]) return null; // the bar is on another screen
      int[] n;
      if (max) {
        bool same = true; for (int i = 0; i < 4; i++) same &= Math.Abs(vis[i] - w[i]) <= 2; // some apps draw a thin border of their own
        if (same) return null;
        n = w;
      } else {
        // only a title under the top bar: that window can no longer be moved or closed with the mouse
        if (vis[1] >= w[1] || vis[1] < mon[1] - 8) return null;
        int bottom = vis[3] + w[1] - vis[1];
        if (sizable && bottom > w[3]) bottom = Math.Min(w[3], Math.Max(vis[3], w[1] + 200));
        n = new int[] { vis[0], w[1], vis[2], bottom };
      }
      return new int[] { n[0] + win[0] - vis[0], n[1] + win[1] - vis[1], n[2] + win[2] - vis[2], n[3] + win[3] - vis[3] };
    }
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    class Attempt { public RECT work; public int pid, count; }
    static readonly Dictionary<long, Attempt> tried = new Dictionary<long, Attempt>();
    [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
    static void Refit(IntPtr h, int[] n, bool max) {
      if (IsHungAppWindow(h) || (max && !Maximized(h)) || Fills(h)) return;
      // SWP_NOSENDCHANGING avoids a second min/max negotiation. Never queue a stale move.
      SetPos(h, IntPtr.Zero, n[0], n[1], n[2]-n[0], n[3]-n[1], 0x214 | (max ? 0x400u : 0u));
    }
    // Windows already covered by the bar: opened before it, restored to an old place, or missed by a work-area change.
    public static int KeepClear(int selfPid) {
      if (sizes == null || GetAsyncKeyState(1) < 0 || GetAsyncKeyState(2) < 0) return 0; // being dragged
      if (Canvas.X != 0 || Canvas.Y != 0) return 0; // the desktop is slid: windows are off the screen on purpose
      int count = 0; var seen = new HashSet<long>();
      EnumWindows(delegate (IntPtr h, IntPtr l) {
        long st = GetLong(h, -16).ToInt64(); RECT q, v; int pid, cloak;
        if (!IsWindowVisible(h) || IsIconic(h) || (GetLong(h, -20).ToInt64() & 0x80) != 0) return true;
        bool max = Maximized(h); if (!max && (st & 0xC00000) != 0xC00000) return true;
        GetWindowThreadProcessId(h, out pid); if (pid == selfPid) return true;
        if (DwmInt(h, 14, out cloak, 4) == 0 && cloak != 0) return true;
        if (!GetWindowRect(h, out q) || DwmGetRect(h, 9, out v, Marshal.SizeOf(typeof(RECT))) != 0 || (!max && Fills(h))) return true;
        var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO)); if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return true;
        if (!Valid(mi.rcWork) || (!max && (!monitor.Equals(mi.rcMonitor) || sizes[1] == 0))) return true;
        int[] n = Fit(Box(q), Box(v), max, (st & 0x40000) != 0, Box(mi.rcMonitor), Box(mi.rcWork));
        if (n == null) return true;
        // Verify on subsequent samples, including a rejected resize or a new monitor work area.
        long id = h.ToInt64(); Attempt a; seen.Add(id);
        if (!tried.TryGetValue(id, out a) || a.pid != pid || !a.work.Equals(mi.rcWork))
          tried[id] = a = new Attempt { pid=pid, work=mi.rcWork };
        if (a.count >= (max ? 3 : 1)) return true;
        a.count++; count++;
        Refit(h, n, max);
        return true;
      }, IntPtr.Zero);
      foreach (long id in new List<long>(tried.Keys)) if (!seen.Contains(id)) tried.Remove(id);
      return count;
    }
    static int[] Box(RECT r) { return new int[] { r.Left, r.Top, r.Right, r.Bottom }; }
    public static int[] Probe(long hwnd) {
      IntPtr h = new IntPtr(hwnd); RECT v;
      if (!Maximized(h) || DwmGetRect(h, 9, out v, Marshal.SizeOf(typeof(RECT))) != 0) return null;
      var mi = new MONITORINFO { cbSize=Marshal.SizeOf(typeof(MONITORINFO)) };
      if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return null;
      var result = new List<int>(Box(v)); result.AddRange(Box(mi.rcWork)); return result.ToArray();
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

    // ----- Desktop view: icon size, auto arrange, align to grid (the commands of the desktop's right-click > View) -----
    // Every change is the same command Explorer runs, so Windows saves it and it can always be switched back.
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
    static IntPtr DeskList() { IntPtr dv = DefView(); return dv == IntPtr.Zero ? IntPtr.Zero : FindWindowEx(dv, IntPtr.Zero, "SysListView32", null); }
    public static string DeskViewGet() {
      IntPtr lv = DeskList(); if (lv == IntPtr.Zero) return "";
      long sp = SendMessage(lv, 0x1000 + 51, IntPtr.Zero, IntPtr.Zero).ToInt64();   // LVM_GETITEMSPACING: icon cell height
      int cell = (int)((sp >> 16) & 0xFFFF);
      // measured cell heights at 100 %: small 82, medium 98, large 148, extra large 328 (they grow with the scaling)
      int dpi = 96; try { dpi = (int)GetDpiForWindow(lv); } catch { } if (dpi <= 0) dpi = 96;
      double c = cell * 96.0 / dpi;
      string size = c >= 230 ? "xl" : c >= 125 ? "l" : c >= 90 ? "m" : "s";
      long st = GetWindowLong32(lv, -16).ToInt64();
      long ex = SendMessage(lv, 0x1037, IntPtr.Zero, IntPtr.Zero).ToInt64();          // LVM_GETEXTENDEDLISTVIEWSTYLE
      return size + "|" + ((st & 0x100) != 0 ? "1" : "0") + "|" + ((ex & 0x80000) != 0 ? "1" : "0") + "|" + cell;
    }
    public static bool DeskViewCmd(int id) { IntPtr dv = DefView(); if (dv == IntPtr.Zero) return false; SendMessage(dv, 0x0111, new IntPtr(id), IntPtr.Zero); return true; }

    // Window animations (minimize/maximize) and the "Efectos de animación" switch: SPI_GET/SETANIMATION + client-area animation
    [StructLayout(LayoutKind.Sequential)] struct ANIMATIONINFO { public int cbSize; public int iMinAnimate; }
    [DllImport("user32.dll", EntryPoint = "SystemParametersInfo")] static extern bool SpiAnim(int a, int b, ref ANIMATIONINFO c, int d);
    [DllImport("user32.dll", EntryPoint = "SystemParametersInfo")] static extern bool SpiBool(int a, int b, ref bool c, int d);
    [DllImport("user32.dll", EntryPoint = "SystemParametersInfo")] static extern bool SpiSetBool(int a, int b, IntPtr c, int d);
    public static bool GetAnimations() { bool on = true; SpiBool(0x1042, 0, ref on, 0); return on; }
    public static void SetAnimations(bool on) {
      var ai = new ANIMATIONINFO(); ai.cbSize = Marshal.SizeOf(typeof(ANIMATIONINFO)); ai.iMinAnimate = on ? 1 : 0;
      SpiAnim(0x0049, ai.cbSize, ref ai, 3);                          // SPI_SETANIMATION, save + broadcast
      SpiSetBool(0x1043, 0, new IntPtr(on ? 1 : 0), 3);                // SPI_SETCLIENTAREAANIMATION
    }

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
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int GetStyle(IntPtr h, int idx);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongW")] static extern int SetStyle(IntPtr h, int idx, int v);
    [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);
    public static bool Attach(long hwnd, int x, int y, int w, int h) {
      IntPtr layer = Layer();
      if (layer == IntPtr.Zero) return false;
      IntPtr me = new IntPtr(hwnd);
      IntPtr progman = FindWindow("Progman", null);
      IntPtr icons = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
      if (icons != IntPtr.Zero && FindWindowEx(progman, IntPtr.Zero, "WorkerW", null) != IntPtr.Zero) {
        // Windows 11 24H2+: the icons and the wallpaper are both children of Progman, and anything
        // put inside that WorkerW is never drawn. Become a child of Progman right under the icons,
        // and make the layered window (Electron sets WS_EX_LAYERED for click-through) fully opaque,
        // or Windows doesn't paint it at all.
        int st = GetStyle(me, -16);
        SetStyle(me, -16, (st & ~unchecked((int)0x80000000) & ~0x00C00000 & ~0x00040000) | 0x40000000); // -POPUP -CAPTION -THICKFRAME +CHILD
        SetParent(me, progman);
        if ((GetStyle(me, -20) & 0x80000) != 0) SetLayeredWindowAttributes(me, 0, 255, 2);
        SetWindowPos(me, icons, x, y, w, h, 0x0010 | 0x0040); // below the icons, no activate, show
        ShowWindow(me, 4);
        return true;
      }
      SetParent(me, layer);
      MoveWindow(me, x, y, w, h, true);
      ShowWindow(me, 4);
      return true;
    }
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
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

  // ---------- Infinite desktop ----------
  // The mouse wheel over the empty desktop slides every normal window, as if the desktop were an endless
  // canvas and the screen a window onto it (Shift + wheel: up and down). The offset is kept so "center"
  // can always bring everything back. Maximized, minimized, tool and cloaked windows, and SurfBar's own
  // windows, never move. A low-level mouse hook on its own thread; the hook only queues, a worker moves.
  // Events for SurfBar. Written from the thread pool: a hook that waited for the pipe (SurfBar busy, or a long
  // answer being written) would hold back the keyboard or the mouse of the whole PC.
  public static class Out {
    public static void Send(string json) { System.Threading.ThreadPool.QueueUserWorkItem(delegate (object o) { try { Console.Out.WriteLine(json); Console.Out.Flush(); } catch { } }); }
  }
  public class CanvasWin { public string t; public int x, y, w, h; }
  public static class Canvas {
    delegate IntPtr LLProc(int nCode, IntPtr wParam, IntPtr lParam);
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct MSLL { public PT pt; public int data; public uint flags; public uint time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, LLProc fn, IntPtr hMod, uint tid);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int n, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(PT p);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int GetLong(IntPtr h, int i);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern short GetKeyState(int vk);
    [DllImport("user32.dll")] static extern IntPtr BeginDeferWindowPos(int n);
    [DllImport("user32.dll")] static extern IntPtr DeferWindowPos(IntPtr d, IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern bool EndDeferWindowPos(IntPtr d);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);
    static readonly LLProc proc = Hook;
    static IntPtr hook = IntPtr.Zero;
    static System.Threading.Thread thread, mover;
    static volatile bool enabled;
    // The mouse hook sees every movement on the PC, so it is only in place while the pointer is over the bare desktop.
    const uint HOOK = 0x8001;
    static volatile uint hookThread;
    static bool hooked;
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
    [DllImport("user32.dll")] static extern bool PeekMessage(out MSG m, IntPtr h, uint a, uint b, uint remove);
    [DllImport("user32.dll")] static extern bool PostThreadMessage(uint tid, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out PT p);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    static void Watch() {
      PT p; if (hookThread == 0 || !GetCursorPos(out p)) return;
      bool want = enabled && OverDesktop(p);
      if (want != hooked && PostThreadMessage(hookThread, HOOK, new IntPtr(want ? 1 : 0), IntPtr.Zero)) hooked = want;
    }
    static uint ownPid;
    static int offX, offY;            // how far the canvas has slid from where it started
    static int wantX, wantY;          // still to move (the worker eases toward 0)
    static readonly object gate = new object();
    static DateTime lastEmit = DateTime.MinValue;
    static readonly Dictionary<long, int[]> moved = new Dictionary<long, int[]>(); // how far each window was slid
    public static int Step = 240;     // pixels per wheel notch
    public static bool Active { get { return enabled && hookThread != 0; } }
    public static int X { get { return offX; } }
    public static int Y { get { return offY; } }

    public static void Enable(bool on, long pid) {
      enabled = on; ownPid = (uint)pid;
      if (!on || thread != null) return;
      thread = new System.Threading.Thread(delegate () {
        MSG m;
        PeekMessage(out m, IntPtr.Zero, 0, 0, 0); // creates this thread's message queue
        hookThread = GetCurrentThreadId();
        while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) {
          if (m.message != HOOK) continue;
          bool want = m.w != IntPtr.Zero;
          if (want && hook == IntPtr.Zero) hook = SetWindowsHookEx(14, proc, GetModuleHandle(null), 0);
          else if (!want && hook != IntPtr.Zero) { UnhookWindowsHookEx(hook); hook = IntPtr.Zero; }
        }
      });
      thread.IsBackground = true;
      thread.Priority = System.Threading.ThreadPriority.Highest;
      thread.Start();
      mover = new System.Threading.Thread(Mover);
      mover.IsBackground = true;
      mover.Start();
    }
    // after a restart SurfBar tells us where the canvas was left, so "center" still works
    public static void SetOffset(int x, int y) { lock (gate) { offX = x; offY = y; } }

    static bool OverDesktop(PT p) {
      IntPtr root = GetAncestor(WindowFromPoint(p), 2);
      var c = new StringBuilder(32); GetClassName(root, c, 32);
      string s = c.ToString();
      return s == "Progman" || s == "WorkerW";
    }
    static IntPtr Hook(int n, IntPtr w, IntPtr l) {
      if (n >= 0 && enabled) {
        int msg = w.ToInt32();
        if (msg == 0x020A || msg == 0x020E) {
          var m = (MSLL)Marshal.PtrToStructure(l, typeof(MSLL));
          if (OverDesktop(m.pt)) {
            int notches = (short)(m.data >> 16);
            bool shift = (GetKeyState(0x10) & 0x8000) != 0;
            // wheel down / tilt right = look further right, so the windows slide left
            int d = notches * Step / 120;
            lock (gate) {
              if (msg == 0x020E) wantX += -d; else if (shift) wantY += d; else wantX += d;
            }
            return new IntPtr(1);
          }
        }
      }
      return CallNextHookEx(hook, n, w, l);
    }
    static void Mover() {
      while (true) {
        int dx, dy;
        lock (gate) {
          dx = wantX == 0 ? 0 : (Math.Abs(wantX) < 6 ? wantX : (int)(wantX * 0.35));
          dy = wantY == 0 ? 0 : (Math.Abs(wantY) < 6 ? wantY : (int)(wantY * 0.35));
          wantX -= dx; wantY -= dy;
        }
        if (dx != 0 || dy != 0) {
          try { Move(dx, dy); } catch { }
          if ((DateTime.Now - lastEmit).TotalMilliseconds > 90 || (wantX == 0 && wantY == 0)) {
            lastEmit = DateTime.Now;
            Out.Send("{\"event\":\"canvas\",\"x\":" + offX + ",\"y\":" + offY + "}");
          }
          System.Threading.Thread.Sleep(14);
        } else { Watch(); System.Threading.Thread.Sleep(60); }
      }
    }
    static bool Movable(IntPtr h) {
      if (!IsWindowVisible(h) || IsIconic(h)) return false;
      if (GetWindow(h, 4) != IntPtr.Zero) return false;                 // owned popups follow their owner
      int ex = GetLong(h, -20);
      if ((ex & 0x80) != 0) return false;                                // tool windows
      if (GetWindowTextLength(h) == 0) return false;
      int cloaked; if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return false; // other virtual desktop / suspended
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid == ownPid) return false;
      var c = new StringBuilder(64); GetClassName(h, c, 64);
      string s = c.ToString();
      if (s == "Progman" || s == "WorkerW" || s == "Shell_TrayWnd" || s == "Shell_SecondaryTrayWnd" || s == "Windows.UI.Core.CoreWindow" || s == "XamlExplorerHostIslandWindow") return false;
      return true;
    }
    static List<IntPtr> Windows() {
      var list = new List<IntPtr>();
      EnumWindows(delegate (IntPtr h, IntPtr l) { if (Movable(h)) list.Add(h); return true; }, IntPtr.Zero);
      return list;
    }
    // slide every movable window; the offset only counts what really moved the canvas
    public static void Move(int dx, int dy) {
      var list = Windows();
      lock (gate) {
        offX += dx; offY += dy;
        foreach (var h in list) { int[] m; if (!moved.TryGetValue(h.ToInt64(), out m)) moved[h.ToInt64()] = m = new int[2]; m[0] += dx; m[1] += dy; }
      }
      if (list.Count == 0) return;
      IntPtr d = BeginDeferWindowPos(list.Count);
      foreach (var h in list) {
        RECT r; if (!GetWindowRect(h, out r)) continue;
        IntPtr nd = DeferWindowPos(d, h, IntPtr.Zero, r.l + dx, r.t + dy, 0, 0, 0x0001 | 0x0004 | 0x0010 | 0x0200); // nosize nozorder noactivate noownerzorder
        if (nd == IntPtr.Zero) { // a window we may not move (elevated app): move the others one by one
          foreach (var g in list) { RECT q; if (GetWindowRect(g, out q)) SetWindowPos(g, IntPtr.Zero, q.l + dx, q.t + dy, 0, 0, 0x0001 | 0x0004 | 0x0010 | 0x0200); }
          return;
        }
        d = nd;
      }
      EndDeferWindowPos(d);
    }
    // glide every window back to where it was before it was slid (windows opened later stay put)
    public static void Center() { new System.Threading.Thread(delegate () { Restore(8); }) { IsBackground = true }.Start(); }
    static void Restore(int frames) {
      Dictionary<long, int[]> left;
      lock (gate) { wantX = 0; wantY = 0; left = new Dictionary<long, int[]>(moved); moved.Clear(); offX = 0; offY = 0; }
      for (int f = frames; f >= 1; f--) {
        foreach (var kv in left) {
          int sx = kv.Value[0] / f, sy = kv.Value[1] / f;
          if (sx == 0 && sy == 0) continue;
          IntPtr h = new IntPtr(kv.Key); RECT r;
          if (IsWindowVisible(h) && GetWindowRect(h, out r)) SetWindowPos(h, IntPtr.Zero, r.l - sx, r.t - sy, 0, 0, 0x0001 | 0x0004 | 0x0010 | 0x0200);
          kv.Value[0] -= sx; kv.Value[1] -= sy;
        }
        if (frames > 1) System.Threading.Thread.Sleep(14);
      }
      Out.Send("{\"event\":\"canvas\",\"x\":0,\"y\":0}");
    }
    // put a canvas point at the middle of the screen: (x, y) in screen pixels as the map shows them
    public static void Go(int dx, int dy) { lock (gate) { wantX += dx; wantY += dy; } }
    // instant, for quitting: no glide
    public static void CenterNow() { Restore(1); }
    public static List<CanvasWin> List() {
      var o = new List<CanvasWin>();
      foreach (var h in Windows()) {
        RECT r; if (!GetWindowRect(h, out r)) continue;
        var t = new StringBuilder(120); GetWindowText(h, t, 120);
        o.Add(new CanvasWin { t = t.ToString(), x = r.l, y = r.t, w = r.r - r.l, h = r.b - r.t });
      }
      return o;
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
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    static readonly LLProc proc = Hook; // keep the delegate alive
    static IntPtr hook = IntPtr.Zero;
    static System.Threading.Thread thread;
    static volatile bool enabled, numbers, lonely; static volatile int combo; // combo: a letter SurfBar answers (E: Archivos)
    static bool winDown, other, swallowed;
    static uint swallowUp;
    public static bool Active { get { return hook != IntPtr.Zero; } }
    // numbers: Win+1..9 open SurfBar's pinned apps (Explorer's hidden taskbar would open its own pins)
    public static void Enable(bool on, bool nums, int key) {
      lonely = on; numbers = on && nums; combo = key; enabled = on || key != 0;
      if (!enabled || thread != null) return;
      thread = new System.Threading.Thread(delegate () {
        hook = SetWindowsHookEx(13, proc, GetModuleHandle(null), 0);
        MSG m;
        while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { }
      });
      thread.IsBackground = true;
      thread.Priority = System.Threading.ThreadPriority.Highest; // every key press on the PC passes through here
      thread.Start();
    }
    static IntPtr Hook(int n, IntPtr w, IntPtr l) {
      if (n >= 0 && enabled) {
        var k = (KBD)Marshal.PtrToStructure(l, typeof(KBD));
        if ((k.flags & 0x10) == 0) { // not injected
          int msg = w.ToInt32();
          bool down = msg == 0x100 || msg == 0x104, up = msg == 0x101 || msg == 0x105;
          if (k.vk == 0x5B || k.vk == 0x5C) {
            if (down && !winDown) { winDown = true; other = false; swallowed = false; }
            else if (up) {
              bool lone = lonely && winDown && !other;
              winDown = false;
              // a lone press, or one whose other key SurfBar swallowed, would open the Start menu: block it
              if (lone || swallowed) { keybd_event(0xFF, 0, 0, UIntPtr.Zero); keybd_event(0xFF, 0, 2, UIntPtr.Zero); }
              if (lone) { Out.Send("{\"event\":\"winkey\"}"); }
              swallowed = false;
            }
          } else if (winDown && down) {
            other = true;
            if (combo != 0 && k.vk == combo && GetAsyncKeyState(0x11) >= 0 && GetAsyncKeyState(0x12) >= 0 && GetAsyncKeyState(0x10) >= 0) {
              if (swallowUp != k.vk) { Out.Send("{\"event\":\"wincombo\"}"); } // once, not on every repeat
              swallowed = true; swallowUp = k.vk; return new IntPtr(1);
            }
            if (numbers && k.vk >= 0x31 && k.vk <= 0x39) {
              swallowed = true; swallowUp = k.vk;
              Out.Send("{\"event\":\"winnum\",\"n\":" + (k.vk - 0x30) + "}");
              return new IntPtr(1);
            }
          } else if (up && swallowUp != 0 && k.vk == swallowUp) { swallowUp = 0; return new IntPtr(1); }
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
  // ---------- 3.2: reads a database with the SQLite that comes with Windows (bookmarks and history, always a copy) ----------
  public static class Db {
    const string L = "winsqlite3.dll";
    [DllImport(L)] static extern int sqlite3_open_v2(byte[] file, out IntPtr db, int flags, IntPtr vfs);
    [DllImport(L)] static extern int sqlite3_close(IntPtr db);
    [DllImport(L)] static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int n, out IntPtr st, IntPtr tail);
    [DllImport(L)] static extern int sqlite3_step(IntPtr st);
    [DllImport(L)] static extern int sqlite3_finalize(IntPtr st);
    [DllImport(L)] static extern int sqlite3_column_count(IntPtr st);
    [DllImport(L)] static extern IntPtr sqlite3_column_text(IntPtr st, int i);
    [DllImport(L)] static extern int sqlite3_column_bytes(IntPtr st, int i);
    static byte[] Z(string s) { return Encoding.UTF8.GetBytes(s + "\0"); }
    // one string: rows end in U+001E and columns in U+001F
    public static string Read(string file, string sql) {
      IntPtr db, st = IntPtr.Zero; int rc = sqlite3_open_v2(Z(file), out db, 2, IntPtr.Zero); // read-write: a copy with its own -wal
      try {
        if (rc != 0) throw new Exception("sqlite open " + rc);
        rc = sqlite3_prepare_v2(db, Z(sql), -1, out st, IntPtr.Zero); if (rc != 0) throw new Exception("sqlite " + rc);
        var o = new StringBuilder(); int n = sqlite3_column_count(st);
        while ((rc = sqlite3_step(st)) == 100) {
          for (int i = 0; i < n; i++) {
            IntPtr p = sqlite3_column_text(st, i); int len = sqlite3_column_bytes(st, i);
            if (p != IntPtr.Zero && len > 0) { var b = new byte[len]; Marshal.Copy(p, b, 0, len); o.Append(Encoding.UTF8.GetString(b).Replace('\u001e', ' ').Replace('\u001f', ' ')); }
            o.Append('\u001f');
          }
          o.Append('\u001e');
        }
        if (rc != 101) throw new Exception("sqlite step " + rc);
        return o.ToString();
      } finally { if (st != IntPtr.Zero) sqlite3_finalize(st); if (db != IntPtr.Zero) sqlite3_close(db); }
    }
  }
// ---------- 3.0: other apps' windows: where they are, how they look ----------
  // The full Windows menu for files ("Más opciones"): the shell builds and draws it, so every program that adds an
  // entry shows up. It lives on its own STA thread with a message loop, because some entries open windows of their own.
  public static class ShellMenu {
    delegate IntPtr WndProcD(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WNDCLASSEX { public int cbSize; public uint style; public WndProcD lpfnWndProc; public int cbClsExtra; public int cbWndExtra; public IntPtr hInstance; public IntPtr hIcon; public IntPtr hCursor; public IntPtr hbrBackground; public string lpszMenuName; public string lpszClassName; public IntPtr hIconSm; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
    [StructLayout(LayoutKind.Sequential)]
    struct CMINVOKE { public int cbSize; public uint fMask; public IntPtr hwnd; public IntPtr lpVerb; public IntPtr lpParameters; public IntPtr lpDirectory; public int nShow; public uint dwHotKey; public IntPtr hIcon; }
    [ComImport, Guid("000214E6-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellFolder {
      void ParseDisplayName(); void EnumObjects(); void BindToObject(); void BindToStorage(); void CompareIDs();
      [PreserveSig] int CreateViewObject(IntPtr hwnd, ref Guid iid, out IntPtr ppv);
      void GetAttributesOf();
      [PreserveSig] int GetUIObjectOf(IntPtr hwnd, uint n, [MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 1)] IntPtr[] pidls, ref Guid iid, IntPtr reserved, out IntPtr ppv);
    }
    [ComImport, Guid("000214E4-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IContextMenu {
      [PreserveSig] int QueryContextMenu(IntPtr menu, uint index, uint first, uint last, uint flags);
      [PreserveSig] int InvokeCommand(ref CMINVOKE ci);
      [PreserveSig] int GetCommandString(IntPtr id, uint type, IntPtr reserved, IntPtr name, uint max);
    }
    [ComImport, Guid("BCFCE0A0-EC17-11D0-8D10-00A0C90F2719"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IContextMenu3 {
      void a(); void b(); void c(); void d();
      [PreserveSig] int HandleMenuMsg2(uint msg, IntPtr w, IntPtr l, out IntPtr result);
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHParseDisplayName(string name, IntPtr bc, out IntPtr pidl, uint inAttr, out uint outAttr);
    [DllImport("shell32.dll")] static extern int SHBindToParent(IntPtr pidl, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IShellFolder folder, out IntPtr child);
    [DllImport("shell32.dll")] static extern int SHBindToObject(IntPtr parent, IntPtr pidl, IntPtr bc, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IShellFolder folder);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClassEx(ref WNDCLASSEX wc);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowEx(int ex, string cls, string title, int style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr param);
    [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
    [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG m);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr CreatePopupMenu();
    [DllImport("user32.dll")] static extern bool DestroyMenu(IntPtr m);
    [DllImport("user32.dll")] static extern int GetMenuItemCount(IntPtr m);
    [DllImport("user32.dll")] static extern uint GetMenuItemID(IntPtr m, int pos);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetMenuString(IntPtr m, uint item, StringBuilder s, int max, uint flags);
    [DllImport("user32.dll")] static extern int TrackPopupMenuEx(IntPtr m, uint flags, int x, int y, IntPtr h, IntPtr tpm);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
    [DllImport("user32.dll")] static extern bool EnumThreadWindows(uint thread, EnumD cb, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
    delegate bool EnumD(IntPtr h, IntPtr p);
    static readonly WndProcD proc = WndProc;
    static System.Threading.Thread thread; static uint tid; static IntPtr hwnd;
    static readonly System.Threading.AutoResetEvent done = new System.Threading.AutoResetEvent(false);
    static IContextMenu3 cur3; static IContextMenu cur;
    static string[] paths; static bool background, extended, dry; static int px, py; static string pick, result, error;

    static IntPtr WndProc(IntPtr h, uint msg, IntPtr w, IntPtr l) {
      // submenus such as "Abrir con" and entries that draw themselves ask the shell through us
      if (cur3 != null && (msg == 0x0117 || msg == 0x002B || msg == 0x002C || msg == 0x0120)) {
        IntPtr r; try { if (cur3.HandleMenuMsg2(msg, w, l, out r) == 0) return msg == 0x0120 ? r : (msg == 0x0117 ? IntPtr.Zero : new IntPtr(1)); } catch { }
      }
      if (msg == 0x8001) { try { Run(); } catch (Exception e) { error = e.Message; done.Set(); } return IntPtr.Zero; }
      return DefWindowProc(h, msg, w, l);
    }
    static void Check(int hr) { if (hr < 0) Marshal.ThrowExceptionForHR(hr); }
    static string Verb(uint id) {
      IntPtr b = Marshal.AllocCoTaskMem(1024); Marshal.WriteInt64(b, 0);
      try { return cur.GetCommandString(new IntPtr(id), 4, IntPtr.Zero, b, 500) == 0 ? (Marshal.PtrToStringUni(b) ?? "") : ""; } catch { return ""; } finally { Marshal.FreeCoTaskMem(b); }
    }
    static void Run() {
      var pidls = new List<IntPtr>(); IntPtr menu = IntPtr.Zero, unk = IntPtr.Zero; IShellFolder folder = null;
      try {
        Guid sf = new Guid("000214E6-0000-0000-C000-000000000046"), cm = new Guid("000214E4-0000-0000-C000-000000000046"); uint o;
        var kids = new List<IntPtr>();
        foreach (string p in paths) {
          IntPtr pidl, child; Check(SHParseDisplayName(p, IntPtr.Zero, out pidl, 0, out o)); pidls.Add(pidl);
          if (background) { Check(SHBindToObject(IntPtr.Zero, pidl, IntPtr.Zero, ref sf, out folder)); break; }
          IShellFolder f; Check(SHBindToParent(pidl, ref sf, out f, out child)); if (folder == null) folder = f; kids.Add(child);
        }
        if (background) Check(folder.CreateViewObject(hwnd, ref cm, out unk)); else Check(folder.GetUIObjectOf(hwnd, (uint)kids.Count, kids.ToArray(), ref cm, IntPtr.Zero, out unk));
        object obj = Marshal.GetObjectForIUnknown(unk); cur = (IContextMenu)obj; cur3 = obj as IContextMenu3;
        menu = CreatePopupMenu(); Check(cur.QueryContextMenu(menu, 0, 1, 0x7FFF, extended ? 0x100u : 0u));
        uint id = 0;
        if (dry || pick != null) {
          var list = new List<string>();
          for (int i = 0; i < GetMenuItemCount(menu); i++) {
            uint n = GetMenuItemID(menu, i); var t = new StringBuilder(256); GetMenuString(menu, (uint)i, t, 256, 0x400); if (t.Length == 0) continue;
            string v = n == 0xFFFFFFFF || n == 0 ? "" : Verb(n - 1); list.Add(t.ToString().Replace("&", "") + "|" + v); if (pick != null && v == pick) id = n;
          }
          if (dry) { result = string.Join("\n", list.ToArray()); done.Set(); return; }
          if (id == 0) throw new Exception("Acción no disponible");
        } else {
          Win.Focus(hwnd.ToInt64(), false); // without the foreground the menu would not close when you click elsewhere
          id = (uint)TrackPopupMenuEx(menu, 0x0100 | 0x0002, px, py, hwnd, IntPtr.Zero); PostMessage(hwnd, 0, IntPtr.Zero, IntPtr.Zero);
        }
        if (id == 0) { result = ""; done.Set(); return; }
        result = Verb(id - 1); if (result == "") result = "?";
        // Archivos does these itself, so they show progress and can be undone there
        bool ours = pick == null && !background && (result == "delete" || result == "rename" || result == "cut" || result == "copy");
        done.Set(); if (ours) return;
        IntPtr dir = Marshal.StringToHGlobalAnsi(background ? paths[0] : System.IO.Path.GetDirectoryName(paths[0]));
        var ci = new CMINVOKE { cbSize = Marshal.SizeOf(typeof(CMINVOKE)), fMask = 0, hwnd = hwnd, lpVerb = new IntPtr(id - 1), lpDirectory = dir, nShow = 1 };
        try { cur.InvokeCommand(ref ci); } finally { Marshal.FreeHGlobal(dir); }
      } finally {
        if (menu != IntPtr.Zero) DestroyMenu(menu); if (unk != IntPtr.Zero) Marshal.Release(unk);
        cur3 = null; cur = null; foreach (IntPtr p in pidls) Marshal.FreeCoTaskMem(p);
      }
    }
    static void Ensure() {
      if (thread != null) return;
      var ready = new System.Threading.ManualResetEvent(false);
      thread = new System.Threading.Thread(delegate () {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
        tid = GetCurrentThreadId();
        var wc = new WNDCLASSEX { cbSize = Marshal.SizeOf(typeof(WNDCLASSEX)), lpfnWndProc = proc, hInstance = GetModuleHandle(null), lpszClassName = "SurfBarShellMenu" };
        RegisterClassEx(ref wc);
        hwnd = CreateWindowEx(0x80, "SurfBarShellMenu", "", unchecked((int)0x80000000), 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, wc.hInstance, IntPtr.Zero);
        ready.Set(); MSG m; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref m); DispatchMessage(ref m); }
      });
      thread.IsBackground = true; thread.SetApartmentState(System.Threading.ApartmentState.STA); thread.Start(); ready.WaitOne(5000);
    }
    // Returns the verb that was chosen ("" when the menu was closed). mode: "" shows it, "list" only reads it, "pick" runs `verb` without showing it.
    public static string Show(string[] p, bool bg, int x, int y, bool ext, string mode, string verb) {
      Ensure(); paths = p; background = bg; px = x; py = y; extended = ext; dry = mode == "list"; pick = mode == "pick" ? verb : null; result = ""; error = null;
      done.Reset(); PostMessage(hwnd, 0x8001, IntPtr.Zero, IntPtr.Zero); done.WaitOne(); if (error != null) throw new Exception(error); return result;
    }
    // A window opened from the menu (Properties, a program's own dialog) belongs to this process: it can't be closed while one is open.
    public static bool Busy() { bool v = false; if (thread != null) EnumThreadWindows(tid, delegate (IntPtr h, IntPtr l) { if (IsWindowVisible(h)) { v = true; return false; } return true; }, IntPtr.Zero); if (!v) foreach (ProcessThread t in Process.GetCurrentProcess().Threads) { EnumThreadWindows((uint)t.Id, delegate (IntPtr h, IntPtr l) { if (IsWindowVisible(h)) { v = true; return false; } return true; }, IntPtr.Zero); if (v) break; } return v; }
  }

  public class WinRect { public long hwnd; public string title; public string path; public int x, y, w, h, wx, wy, ww, wh; public bool min, max, active, top; }
  public static class FileSpace {
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string path,uint access,uint share,IntPtr sa,uint disposition,uint flags,IntPtr template);
    [DllImport("kernel32.dll")] static extern bool GetFileInformationByHandleEx(Microsoft.Win32.SafeHandles.SafeFileHandle h,int cls,byte[] data,uint length);
    public static long Allocated(string p) {
      try {
        var flags = System.IO.File.GetAttributes(p);
        if ((flags & System.IO.FileAttributes.ReparsePoint)!=0) return -1;
        if ((flags & System.IO.FileAttributes.Directory)!=0) {
          long total=0;
          foreach (var child in System.IO.Directory.EnumerateFileSystemEntries(p)) {
            long n=Allocated(child); if(n<0) return -1; total+=n;
          }
          return total;
        }
        using(var h=CreateFile(p,0,7,IntPtr.Zero,3,0,IntPtr.Zero)) {
          var data=new byte[24];
          return !h.IsInvalid && GetFileInformationByHandleEx(h,1,data,24) ? BitConverter.ToInt64(data,0) : -1;
        }
      } catch { return -1; }
    }
  }
  public static class WinX {
    [StructLayout(LayoutKind.Sequential)] struct R { public int L, T, Rr, B; }
    [StructLayout(LayoutKind.Sequential)] struct MI { public int cb; public R mon; public R work; public uint f; }
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MI mi);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int GetLong(IntPtr h, int i);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongW")] static extern int SetLong(IntPtr h, int i, int v);
    [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out R v, int size);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern void SHChangeNotify(int ev, uint flags, string a, IntPtr b);
    [DllImport("shell32.dll")] static extern void SHChangeNotify(int ev, uint flags, IntPtr a, IntPtr b);
    // real pixels, whatever scaling each window uses
    static IntPtr Px() { try { return SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { return IntPtr.Zero; } }
    static void Back(IntPtr c) { if (c != IntPtr.Zero) try { SetThreadDpiAwarenessContext(c); } catch { } }
    static R Frame(IntPtr h) { R r; if (DwmGetWindowAttribute(h, 9, out r, 16) != 0) GetWindowRect(h, out r); return r; }
    public static List<WinRect> List(int selfPid) {
      var c = Px(); var o = new List<WinRect>();
      try {
        foreach (var w in Win.List(selfPid)) {
          var h = new IntPtr(w.hwnd); var r = Frame(h);
          var mi = new MI(); mi.cb = Marshal.SizeOf(typeof(MI)); GetMonitorInfo(MonitorFromWindow(h, 2), ref mi);
          o.Add(new WinRect { hwnd = w.hwnd, title = w.title, path = w.path, x = r.L, y = r.T, w = r.Rr - r.L, h = r.B - r.T, min = IsIconic(h), max = IsZoomed(h), active = w.active, top = (GetLong(h, -20) & 8) != 0,
            wx = mi.work.L, wy = mi.work.T, ww = mi.work.Rr - mi.work.L, wh = mi.work.B - mi.work.T });
        }
      } finally { Back(c); }
      return o;
    }
    // The visible frame lands exactly on x,y,w,h: the invisible resize border around it is added back.
    public static bool Place(long hwnd, int x, int y, int w, int h) {
      var p = new IntPtr(hwnd); if (!IsWindow(p) || w < 50 || h < 50) return false;
      var c = Px();
      try {
        if (IsZoomed(p) || IsIconic(p)) ShowWindow(p, 9);
        for (int i = 0; i < 2; i++) { // twice: a window that changes monitor also changes its border
          R f = Frame(p), g; GetWindowRect(p, out g);
          if (!SetWindowPos(p, IntPtr.Zero, x - (f.L - g.L), y - (f.T - g.T), w + (f.L - g.L) + (g.Rr - f.Rr), h + (f.T - g.T) + (g.B - f.B), 0x0004 | 0x0010 | 0x4000)) return false;
          if (i == 0) System.Threading.Thread.Sleep(20);
        }
        return true;
      } finally { Back(c); }
    }
    public static void Show(long hwnd, int cmd) { ShowWindow(new IntPtr(hwnd), cmd); }
    public static bool Top(long hwnd, bool on) { return SetWindowPos(new IntPtr(hwnd), new IntPtr(on ? -1 : -2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010); }
    // What SurfBar changed, so it can all be put back (also when SurfBar is killed: see the end of the script)
    static readonly HashSet<long> styled = new HashSet<long>();
    static readonly HashSet<long> pinned = new HashSet<long>();
    static readonly Dictionary<long, bool> faded = new Dictionary<long, bool>(); // was it layered before?
    static int Set(long h, int a, int v) { return DwmSetWindowAttribute(new IntPtr(h), a, ref v, 4); }
    // border, caption and text: 0x00BBGGRR or -1 (Windows' own color). corner: 0 own, 1 square, 2 round, 3 small.
    public static int Style(long h, int border, int caption, int text, int corner) {
      styled.Add(h); int hr = Set(h, 34, border); Set(h, 35, caption); Set(h, 36, text); Set(h, 33, corner); return hr;
    }
    public static void Unstyle(long h) { Set(h, 34, -1); Set(h, 35, -1); Set(h, 36, -1); Set(h, 33, 0); styled.Remove(h); }
    public static void Pin(long h, bool on) { Top(h, on); if (on) pinned.Add(h); else pinned.Remove(h); }
    public static bool Fade(long h, int pct) {
      var p = new IntPtr(h); if (!IsWindow(p)) return false; int ex = GetLong(p, -20);
      if (pct >= 100) { bool was; if (!faded.TryGetValue(h, out was)) return true; SetLayeredWindowAttributes(p, 0, 255, 2); if (!was) SetLong(p, -20, ex & ~0x80000); faded.Remove(h); return true; }
      if (!faded.ContainsKey(h)) { if ((ex & 0x80000) != 0) return false; faded[h] = false; SetLong(p, -20, ex | 0x80000); } // an app that already fades itself is left alone
      return SetLayeredWindowAttributes(p, 0, (byte)(255 * Math.Max(30, pct) / 100), 2);
    }
    public static void RestoreAll() {
      foreach (var h in new List<long>(styled)) Unstyle(h);
      foreach (var h in new List<long>(faded.Keys)) Fade(h, 100);
      foreach (var h in new List<long>(pinned)) Pin(h, false);
    }
    public static void Changed(string path) { if (path == null) SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); else SHChangeNotify(0x00001000, 0x0005, path, IntPtr.Zero); }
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
  # when that position was true: between two notices of the player, the dock counts by itself
  $at = $tl.LastUpdatedTime.ToUnixTimeMilliseconds(); if ($at -lt 1000000000000) { $at = 0 }
  $rate = 1; if ($info.PlaybackRate) { $rate = [double]$info.PlaybackRate }
  @{ at = $at; rate = $rate; title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle; app = $s.SourceAppUserModelId;
     playing = ($info.PlaybackStatus -eq 'Playing'); position = $tl.Position.TotalSeconds; duration = $tl.EndTime.TotalSeconds }
}
# The cover of what is playing, as the player gives it to Windows (JPEG or PNG)
function Get-MediaArt {
  $s = Get-MediaSession
  if (-not $s) { return $null }
  $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  if (-not $p.Thumbnail) { return $null }
  $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $st = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
  try {
    if ($st.Size -le 0 -or $st.Size -gt 8MB) { return $null }
    $in = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($st.GetInputStreamAt(0)); $m = New-Object IO.MemoryStream
    try { $in.CopyTo($m); return @{ title = $p.Title; data = [Convert]::ToBase64String($m.ToArray()) } } finally { $in.Dispose(); $m.Dispose() }
  } finally { $st.Dispose() }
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

function Await-Action($op) {
  if (-not $script:asTaskAct) {
    $script:asTaskAct = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
  }
  $t = $script:asTaskAct.Invoke($null, @($op))
  if (-not $t.Wait(8000)) { throw 'timeout' }
}
# Airplane mode as Windows itself records it (the radios alone can't tell "all off" from "airplane").
function Get-AirplaneMode {
  try { $v = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\RadioManagement\SystemRadioState' -ErrorAction Stop).'(default)'; if ($null -ne $v) { return ([int]$v -eq 1) } } catch {}
  return $null
}

# ---------- devices (what Device Manager shows) ----------
function Get-Devices {
  $list = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName })
  , @($list | ForEach-Object { @{ id = [string]$_.InstanceId; name = [string]$_.FriendlyName; cls = [string]$_.Class; status = [string]$_.Status; problem = [int]$_.ConfigManagerErrorCode } })
}
function Get-DeviceProps($id) {
  $keys = 'DEVPKEY_Device_Manufacturer', 'DEVPKEY_Device_DriverVersion', 'DEVPKEY_Device_DriverDate', 'DEVPKEY_Device_DriverProvider', 'DEVPKEY_Device_LocationInfo', 'DEVPKEY_Device_HardwareIds', 'DEVPKEY_Device_ProblemCode', 'DEVPKEY_Device_DeviceDesc', 'DEVPKEY_Device_Class', 'DEVPKEY_Device_Service', 'DEVPKEY_Device_BusReportedDeviceDesc'
  $o = @{ id = $id }
  foreach ($p in @(Get-PnpDeviceProperty -InstanceId $id -KeyName $keys -ErrorAction SilentlyContinue)) {
    $k = $p.KeyName -replace '^DEVPKEY_Device_', ''
    $v = $p.Data
    if ($v -is [DateTime]) { $v = $v.ToString('yyyy-MM-dd') }
    elseif ($v -is [array]) { $v = @($v | Select-Object -First 4 | ForEach-Object { [string]$_ }) }
    if ($null -ne $v -and "$v" -ne '') { $o[$k] = $v }
  }
  $o
}

# ---------- Bluetooth: paired devices, connected or not, with battery when the device reports it ----------
function Get-Bluetooth {
  Init-WinRT
  $null = [Windows.Devices.Enumeration.DeviceInformation, Windows.Devices.Enumeration, ContentType = WindowsRuntime]
  $aqs = '(System.Devices.Aep.ProtocolId:="{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}" OR System.Devices.Aep.ProtocolId:="{bb7bb05e-5972-42b5-94fc-76eaa7084d49}") AND System.Devices.Aep.IsPaired:=System.StructuredQueryType.Boolean#True'
  $props = [string[]]@('System.Devices.Aep.IsConnected', 'System.Devices.Aep.DeviceAddress', 'System.Devices.Aep.ProtocolId')
  $col = Await ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($aqs, $props, [Windows.Devices.Enumeration.DeviceInformationKind]::AssociationEndpoint)) ([Windows.Devices.Enumeration.DeviceInformationCollection])
  $pnp = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -match '^(BTHENUM|BTHLE|BTHHFENUM|BTHLEDEVICE)\\' })
  $out = New-Object System.Collections.ArrayList
  $seen = @{}
  foreach ($d in $col) {
    $addr = [string]$d.Properties['System.Devices.Aep.DeviceAddress']
    $hex = ($addr -replace '[^0-9A-Fa-f]', '').ToUpper()
    $key = $(if ($hex) { $hex } else { $d.Id })
    $conn = [bool]$d.Properties['System.Devices.Aep.IsConnected']
    if ($seen.ContainsKey($key)) { $o = $seen[$key]; if ($conn) { $o.connected = $true }; continue }
    $le = ([string]$d.Properties['System.Devices.Aep.ProtocolId']) -match 'bb7bb05e'
    $battery = $null; $pnpId = ''; $cls = ''
    if ($hex) {
      foreach ($n in ($pnp | Where-Object { $_.InstanceId -match $hex })) {
        if (-not $pnpId -and $n.InstanceId -match '^(BTHENUM\\DEV_|BTHLE\\DEV_)') { $pnpId = $n.InstanceId; $cls = [string]$n.Class }
        if ($null -eq $battery) { try { $b = (Get-PnpDeviceProperty -InstanceId $n.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' -ErrorAction Stop).Data; if ($null -ne $b -and "$b" -ne '') { $battery = [int]$b } } catch {} }
      }
    }
    $o = @{ name = [string]$d.Name; address = $addr; connected = $conn; le = $le; battery = $battery; id = $pnpId }
    $seen[$key] = $o
    [void]$out.Add($o)
  }
  , $out
}

# ---------- graphics cards (driver, memory) ----------
function Get-Gpus {
  $mem = @{}
  try {
    Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue | ForEach-Object {
      try {
        $p = Get-ItemProperty -Path $_.PSPath -ErrorAction Stop
        if ($p.DriverDesc) {
          $m = $p.'HardwareInformation.qwMemorySize'
          if (-not $m) { $m2 = $p.'HardwareInformation.MemorySize'; if ($m2 -is [byte[]]) { $m = [BitConverter]::ToUInt32($m2, 0) } else { $m = $m2 } }
          if ($m) { $mem[[string]$p.DriverDesc] = [long]$m }
        }
      } catch {}
    }
  } catch {}
  , @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object {
      $v = $mem[[string]$_.Name]; if (-not $v) { $v = [long]$_.AdapterRAM }
      @{ name = [string]$_.Name; driver = [string]$_.DriverVersion; date = $(if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { '' }); vram = [long]$v; id = [string]$_.PNPDeviceID;
         mode = [string]$_.VideoModeDescription; refresh = [int]$_.CurrentRefreshRate; status = [string]$_.Status }
    })
}

# ---------- Wi-Fi ----------
$script:wifiAdapter = $null; $script:wifiNets = @{}
function Get-WifiAdapter {
  Init-WinRT
  $null = [Windows.Devices.WiFi.WiFiAdapter, Windows.Devices.WiFi, ContentType = WindowsRuntime]
  if (-not $script:wifiAdapter) {
    $acc = Await ([Windows.Devices.WiFi.WiFiAdapter]::RequestAccessAsync()) ([Windows.Devices.WiFi.WiFiAccessStatus])
    if ([string]$acc -ne 'Allowed') { throw "Windows no deja a SurfBar ver las redes ($acc). Activa Configuración → Privacidad → Ubicación → «Permitir que las apps de escritorio accedan a tu ubicación»." }
    $ads = Await ([Windows.Devices.WiFi.WiFiAdapter]::FindAllAdaptersAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.WiFi.WiFiAdapter]])
    if ($ads.Count -lt 1) { throw 'Este equipo no tiene Wi-Fi' }
    $script:wifiAdapter = $ads[0]
  }
  $script:wifiAdapter
}
function Get-Connection {
  Init-WinRT
  $null = [Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType = WindowsRuntime]
  $p = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
  if (-not $p) { return $null }
  $bars = $null; try { $bars = [int]$p.GetSignalBars() } catch {}
  $metered = $false; try { $metered = ([string]$p.GetConnectionCost().NetworkCostType) -ne 'Unrestricted' } catch {}
  @{ name = [string]$p.ProfileName; wifi = [bool]$p.IsWlanConnectionProfile; bars = $bars; level = [string]$p.GetNetworkConnectivityLevel(); metered = $metered }
}
function Get-WifiNetworks {
  $ad = Get-WifiAdapter
  Await-Action ($ad.ScanAsync())
  $cur = ''; try { $cur = [string](Get-Connection).name } catch {}
  $best = @{}
  foreach ($n in $ad.NetworkReport.AvailableNetworks) {
    if (-not $n.Ssid) { continue }
    if ($best.ContainsKey($n.Ssid) -and $best[$n.Ssid].NetworkRssiInDecibelMilliwatts -ge $n.NetworkRssiInDecibelMilliwatts) { continue }
    $best[$n.Ssid] = $n
  }
  $script:wifiNets = $best
  , @($best.Values | Sort-Object { - $_.NetworkRssiInDecibelMilliwatts } | ForEach-Object {
      $auth = [string]$_.SecuritySettings.NetworkAuthenticationType
      @{ ssid = [string]$_.Ssid; bars = [int]$_.SignalBars; secure = ($auth -ne 'Open80211' -and $auth -ne 'None'); auth = $auth; connected = ($_.Ssid -eq $cur); ghz = [math]::Round($_.ChannelCenterFrequencyInKilohertz / 1000000, 1) }
    })
}
function Connect-Wifi($ssid, $password) {
  $ad = Get-WifiAdapter
  $n = $script:wifiNets[$ssid]
  if (-not $n) { $null = Get-WifiNetworks; $n = $script:wifiNets[$ssid] }
  if (-not $n) { throw 'Esa red ya no está al alcance' }
  $kind = [Windows.Devices.WiFi.WiFiReconnectionKind]::Automatic
  if ($password) {
    $null = [Windows.Security.Credentials.PasswordCredential, Windows.Security.Credentials, ContentType = WindowsRuntime]
    $cred = New-Object Windows.Security.Credentials.PasswordCredential
    $cred.Password = [string]$password
    $op = $ad.ConnectAsync($n, $kind, $cred)
  } else { $op = $ad.ConnectAsync($n, $kind) }
  $t = $script:asTaskOp.MakeGenericMethod([Windows.Devices.WiFi.WiFiConnectionResult]).Invoke($null, @($op))
  if (-not $t.Wait(30000)) { throw 'La red no respondió a tiempo' }
  [string]$t.Result.ConnectionStatus
}

# ---------- USB drives, including USB hard disks and SSDs ----------
function Get-UsbDrives {
  $out = @{}
  foreach ($d in @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2' -ErrorAction SilentlyContinue)) { $out[$d.DeviceID] = $d }
  try {
    foreach ($dd in @(Get-CimInstance Win32_DiskDrive -Filter "InterfaceType='USB'" -ErrorAction Stop)) {
      foreach ($part in @(Get-CimAssociatedInstance -InputObject $dd -ResultClassName Win32_DiskPartition -ErrorAction SilentlyContinue)) {
        foreach ($ld in @(Get-CimAssociatedInstance -InputObject $part -ResultClassName Win32_LogicalDisk -ErrorAction SilentlyContinue)) { $out[$ld.DeviceID] = $ld }
      }
    }
  } catch {}
  , @($out.Values | Sort-Object DeviceID | ForEach-Object { @{ letter = $_.DeviceID; label = [string]$_.VolumeName; size = [long]$_.Size; free = [long]$_.FreeSpace; fixed = ([int]$_.DriveType -eq 3) } })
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

function Test-Protected($p) {
  $blocked = 'System','Idle','smss','csrss','wininit','winlogon','services','lsass','svchost','dwm','fontdrvhost','Registry','Memory Compression','explorer','SearchHost','ShellExperienceHost','StartMenuExperienceHost','sihost','ctfmon','MsMpEng','powershell','SurfBar','electron','pwsh','SecurityHealthSystray','RuntimeBroker','taskhostw','dllhost','conhost'
  try {
    return ($p.Id -eq $selfPid -or $p.Id -eq $PID -or $blocked -contains $p.ProcessName -or $p.SessionId -ne [Diagnostics.Process]::GetCurrentProcess().SessionId -or !$p.Path -or $p.Path.StartsWith("$env:windir\", [StringComparison]::OrdinalIgnoreCase))
  } catch { return $true }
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

# Quick tweaks: each one is a Windows setting the user can switch back at any time (same values as Configuración)
function Get-Tweaks {
  $pers = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction SilentlyContinue
  $gb = Get-ItemProperty 'HKCU:\Software\Microsoft\GameBar' -ErrorAction SilentlyContinue
  $anim = [SurfNative.Win]::GetAnimations()
  return @{
    transparency = ($null -eq $pers.EnableTransparency -or $pers.EnableTransparency -ne 0)
    animations = $anim
    gameMode = ($null -eq $gb.AutoGameModeEnabled -or $gb.AutoGameModeEnabled -ne 0)
  }
}
function Set-Tweak([string]$id, [bool]$on) {
  switch ($id) {
    'transparency' { Set-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -Name EnableTransparency -Value ([int]$on) -Type DWord; [SurfNative.Win]::BroadcastThemeChange(); return $true }
    'animations' { [SurfNative.Win]::SetAnimations($on); return $true }
    'gameMode' { if (-not (Test-Path 'HKCU:\Software\Microsoft\GameBar')) { New-Item 'HKCU:\Software\Microsoft\GameBar' -Force | Out-Null }; Set-ItemProperty 'HKCU:\Software\Microsoft\GameBar' -Name AutoGameModeEnabled -Value ([int]$on) -Type DWord; return $true }
  }
  throw "unknown tweak $id"
}

function Get-RadioStates {
  $o = @{}
  try { foreach ($r in (Get-Radios)) { $o[[string]$r.Kind] = ([string]$r.State -eq 'On') } } catch {}
  $o
}

# ---------- command dispatch ----------
$selfPid = [int]$env:SURFBAR_PID
[SurfNative.Win]::Physical()
# What Windows looked like before SurfBar hid its taskbar ({ state, work }). Set while the taskbar is hidden, so
# that if SurfBar dies without quitting (crash, Task Manager) the helper can give the taskbar back (see the end).
$script:guard = $null
function Set-Own($list) { [SurfNative.Win]::Own.Clear(); foreach ($h in @($list)) { if ($h) { [void][SurfNative.Win]::Own.Add([long]$h) } } }

# Windows' own Explorer: the options people look for, each one the same value its Options window writes
$script:exAdv = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
$script:exCab = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\CabinetState'
$script:exMain = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer'
$script:exMenu = 'HKCU:\Software\Classes\CLSID\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}'
# id = path, value name, value when on, value when off, value Windows assumes when it is missing
$script:exTweaks = @{
  ext = @($script:exAdv, 'HideFileExt', 0, 1, 1); hidden = @($script:exAdv, 'Hidden', 1, 2, 2); thispc = @($script:exAdv, 'LaunchTo', 1, 2, 2)
  compact = @($script:exAdv, 'UseCompactMode', 1, 0, 0); checks = @($script:exAdv, 'AutoCheckSelect', 1, 0, 0); fullpath = @($script:exCab, 'FullPath', 1, 0, 0)
  faststart = @("$($script:exMain)\Serialize", 'StartupDelayInMSec', 0, $null, 10000)
  recent = @($script:exMain, 'ShowRecent', 1, 0, 1); frequent = @($script:exMain, 'ShowFrequent', 1, 0, 1)
}
function Get-ExTweaks {
  $o = @{ classicmenu = (Test-Path "$($script:exMenu)\InprocServer32") }
  foreach ($k in $script:exTweaks.Keys) { $t = $script:exTweaks[$k]; $v = $null; try { $v = (Get-ItemProperty $t[0] -Name $t[1] -ErrorAction Stop).($t[1]) } catch {}; if ($null -eq $v) { $v = $t[4] }; $o[$k] = ($v -eq $t[2]) }
  return $o
}
function Set-ExTweak([string]$id, [bool]$on) {
  if ($id -eq 'classicmenu') {
    if ($on) { New-Item "$($script:exMenu)\InprocServer32" -Force -Value '' | Out-Null } elseif (Test-Path $script:exMenu) { Remove-Item $script:exMenu -Recurse -Force }
  } else {
    $t = $script:exTweaks[$id]; if (-not $t) { throw "unknown tweak $id" }
    if (-not (Test-Path $t[0])) { New-Item $t[0] -Force | Out-Null }
    if (-not $on -and $null -eq $t[3]) { Remove-ItemProperty $t[0] -Name $t[1] -ErrorAction SilentlyContinue } # Windows' own value is having none
    else { Set-ItemProperty $t[0] -Name $t[1] -Value $(if ($on) { $t[2] } else { $t[3] }) -Type DWord }
  }
  [SurfNative.WinX]::Changed($null)
  # open Explorer windows redraw with the new option
  try { foreach ($w in @((New-Object -ComObject Shell.Application).Windows())) { $w.Refresh() } } catch {}
  return $true
}

function Invoke-Cmd($cmd, $a) {
  switch ($cmd) {
    'ping' { return 'pong' }
    'tick' {
      $o = @{ windows = $(Set-Own $a.own; [SurfNative.Win]::List($selfPid)); fullscreen = [SurfNative.Win]::ForegroundFullscreen($selfPid); saver = [SurfNative.Win]::Saver(); covered = [SurfNative.Desk]::Covered(); net = (Get-NetBytes) }
      try { $o.volume = [math]::Round([SurfNative.Audio]::GetVolume() * 100); $o.muted = [SurfNative.Audio]::GetMute(0) } catch { $o.volume = $null }
      if ($a.using) { $o.using = [SurfNative.Sense]::Using() }
      if ($a.lang) { $o.lang = [SurfNative.Sense]::Lang() }
      if ($a.bars) {
        if ($a.taskbar -and $script:peeking) { [SurfNative.Win]::ShowTaskbar($false); $script:peeking = $false }
        $o.space = [SurfNative.Win]::Snapshot($false)
        if ($a.check -and $o.space) { $o.cleared = [SurfNative.Win]::KeepClear($selfPid) }
      }
      return $o
    }
    'media.get' { try { return (Get-Media) } catch { return $null } }
    'media.art' { return (Get-MediaArt) }
    'media.seek' { $s = Get-MediaSession; if (-not $s) { return $false }; return (Await ($s.TryChangePlaybackPositionAsync([long]([double]$a.sec * 10000000))) ([bool])) }
    'attention' { [SurfNative.Sense]::Attention = [bool]$a.on; if ($a.on) { [SurfNative.Sense]::Start() }; return $true }
    'hand' { [SurfNative.Hand]::Set([bool]$a.drag, [bool]$a.shake, [bool]$a.center, $selfPid); return $true }
    'lang.next' { [SurfNative.Win]::Combo(0x5B, 0x20); return $true }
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
    'db.read' { return [SurfNative.Db]::Read([string]$a.path, [string]$a.sql) }
    'win.bottom' { foreach ($h in @($a.hwnds)) { [SurfNative.Win]::ToBottom([long]$h) }; return $true }
    'focus' { return [SurfNative.Win]::Focus([long]$a.hwnd, [bool]$a.toggle) }
    'close' { [SurfNative.Win]::Close([long]$a.hwnd); return $true }
    'key' {
      switch ($a.name) {
        'start' { [SurfNative.Win]::Key(0x5B) }
        'showDesktop' { [SurfNative.Win]::Combo(0x5B, 0x44) }
        'screenshot' { Start-Process 'ms-screenclip:' }
        'project' { [SurfNative.Win]::Combo(0x5B, 0x50) }
        'taskView' { [SurfNative.Win]::Combo(0x5B, 0x09) }
        'notifications' { [SurfNative.Win]::Combo(0x5B, 0x4E) }
        'quickSettings' { [SurfNative.Win]::Combo(0x5B, 0x41) }
        'cast' { [SurfNative.Win]::Combo(0x5B, 0x4B) }
        'emoji' { [SurfNative.Win]::Combo(0x5B, 0xBE) }
        'clipboard' { [SurfNative.Win]::Combo(0x5B, 0x56) }
        'widgets' { [SurfNative.Win]::Combo(0x5B, 0x57) }
        'newDesktop' { [SurfNative.Win]::Combo3(0x5B, 0x11, 0x44) }
        'nextDesktop' { [SurfNative.Win]::Combo3(0x5B, 0x11, 0x27) }
        'prevDesktop' { [SurfNative.Win]::Combo3(0x5B, 0x11, 0x25) }
        'closeDesktop' { [SurfNative.Win]::Combo3(0x5B, 0x11, 0x73) }
        default { throw "unknown key $($a.name)" }
      }
      return $true
    }
    'toggles.get' {
      $r = Get-RadioStates
      $mic = $null; try { $mic = -not [SurfNative.Audio]::GetMute(1) } catch {}
      $mute = $null; try { $mute = [SurfNative.Audio]::GetMute(0) } catch {}
      $air = Get-AirplaneMode
      if ($null -eq $air) { $air = ($r.Count -gt 0 -and -not ($r.Values -contains $true)) }
      return @{ wifi = $r['WiFi']; bluetooth = $r['Bluetooth']; airplane = $air; mic = $mic; mute = $mute;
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
    'tweaks.get' { return (Get-Tweaks) }
    'tweak.set' { return (Set-Tweak ([string]$a.id) ([bool]$a.value)) }
    'dns.flush' { Clear-DnsClientCache -ErrorAction SilentlyContinue; return $true }
    'desk.view.get' {
      $v = [SurfNative.Win]::DeskViewGet(); if (-not $v) { return $null }
      $p = $v.Split('|'); return @{ size = $p[0]; autoArrange = ($p[1] -eq '1'); grid = ($p[2] -eq '1'); cell = [int]$p[3] }
    }
    'desk.view.set' {
      $cur = [SurfNative.Win]::DeskViewGet(); if (-not $cur) { return $false }
      $p = $cur.Split('|')
      $sizes = @{ xl = 0x704D; l = 0x704F; m = 0x704E; s = 0x7050 }
      if ($a.size -and $sizes.ContainsKey([string]$a.size) -and $a.size -ne $p[0]) { [void][SurfNative.Win]::DeskViewCmd($sizes[[string]$a.size]) }
      if ($null -ne $a.autoArrange -and [bool]$a.autoArrange -ne ($p[1] -eq '1')) { [void][SurfNative.Win]::DeskViewCmd(0x7071) }
      if ($null -ne $a.grid -and [bool]$a.grid -ne ($p[2] -eq '1')) { [void][SurfNative.Win]::DeskViewCmd(0x7074) }
      return $true
    }
    'winkey' { [SurfNative.WinKey]::Enable([bool]$a.on, [bool]$a.numbers, [int]$a.combo); Start-Sleep -Milliseconds 150; return [SurfNative.WinKey]::Active }
    'canvas.enable' { if ($null -ne $a.x) { [SurfNative.Canvas]::SetOffset([int]$a.x, [int]$a.y) }; [SurfNative.Canvas]::Enable([bool]$a.on, [long]$a.pid); Start-Sleep -Milliseconds 150; return [SurfNative.Canvas]::Active }
    'canvas.list' { return @{ x = [SurfNative.Canvas]::X; y = [SurfNative.Canvas]::Y; wins = @([SurfNative.Canvas]::List() | ForEach-Object { @{ t = $_.t; x = $_.x; y = $_.y; w = $_.w; h = $_.h } }) } }
    'canvas.center' { if ($a.now) { [SurfNative.Canvas]::CenterNow() } else { [SurfNative.Canvas]::Center() }; return $true }
    'canvas.go' { [SurfNative.Canvas]::Go([int]$a.dx, [int]$a.dy); return $true }
    'tray.start' { return [SurfNative.Tray]::Start() }
    'tray.stop' { [SurfNative.Tray]::Stop(); return $true }
    'tray.list' { return , @([SurfNative.Tray]::List() | ForEach-Object { @{ key = $_.key; tip = $_.tip; png = $_.png; pid = $_.pid; path = $_.path; changed = $_.changed } }) }
    'tray.click' { return [SurfNative.Tray]::Click([string]$a.key, [string]$a.button) }
    'audio.devices' { return @{ out = @([SurfNative.Audio]::Devices(0)); in = @([SurfNative.Audio]::Devices(1)) } }
    'audio.default' { if (-not ([string]$a.id).StartsWith('{')) { throw 'Dispositivo no válido' }; [SurfNative.Audio]::SetDefault([string]$a.id); return $true }
    'audio.mixer' { return , @([SurfNative.Audio]::Mixer()) }
    'audio.app' { return [SurfNative.Audio]::SetSession([int]$a.pid, $(if ($null -ne $a.volume) { [int]$a.volume } else { -1 }), $(if ($null -ne $a.mute) { [int][bool]$a.mute } else { -1 })) }
    'mic.get' { $v = $null; try { $v = [math]::Round([SurfNative.Audio]::GetVolume(1) * 100) } catch {}; return $v }
    'mic.set' { [SurfNative.Audio]::SetVolume(1, [float]($a.value / 100.0)); return $true }
    'devices.list' { return (Get-Devices) }
    'device.props' { if (-not $a.id) { throw 'Falta el dispositivo' }; return (Get-DeviceProps ([string]$a.id)) }
    'bt.list' { return (Get-Bluetooth) }
    'gpu.list' { return (Get-Gpus) }
    'printers.list' { return , @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue | ForEach-Object { @{ name = [string]$_.Name; isDefault = [bool]$_.Default; offline = [bool]$_.WorkOffline; status = [int]$_.PrinterStatus; network = [bool]$_.Network; port = [string]$_.PortName } }) }
    'printer.default' {
      $p = @(Get-CimInstance Win32_Printer -ErrorAction Stop | Where-Object { $_.Name -eq [string]$a.name }) | Select-Object -First 1
      if (-not $p) { throw 'Impresora no encontrada' }
      $null = Invoke-CimMethod -InputObject $p -MethodName SetDefaultPrinter -ErrorAction Stop
      return $true
    }
    'net.info' { try { return (Get-Connection) } catch { return $null } }
    'wifi.list' { return (Get-WifiNetworks) }
    'wifi.connect' { return (Connect-Wifi ([string]$a.ssid) ([string]$a.password)) }
    'wifi.disconnect' { (Get-WifiAdapter).Disconnect(); return $true }
    'taskbar.peek' { $script:peeking = [bool]$a.show; [SurfNative.Win]::ShowTaskbar([bool]$a.show); return $true }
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
    'usb.list' { return (Get-UsbDrives) }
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
    'procs.names' { return , @([Diagnostics.Process]::GetProcesses() | ForEach-Object { try { $_.ProcessName } finally { $_.Dispose() } }) }
    'procs.top' {
      $samples = @{}; $clock = [Diagnostics.Stopwatch]::StartNew()
      foreach ($p in [Diagnostics.Process]::GetProcesses()) {
        try { $samples[$p.Id] = @($p.StartTime.Ticks, $p.TotalProcessorTime.TotalSeconds, $clock.Elapsed.TotalSeconds) } catch {} finally { $p.Dispose() }
      }
      Start-Sleep -Milliseconds 600
      $list = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $selfPid -and $_.Id -ne $PID } | Group-Object ProcessName | ForEach-Object {
        $ws = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum
        $cpu = 0.0; $measured = $false; $protected = $false
        foreach ($p in $_.Group) {
          if (Test-Protected $p) { $protected = $true }
          try {
            $old = $samples[$p.Id]
            if ($old -and $old[0] -eq $p.StartTime.Ticks) {
              $cpu += ($p.TotalProcessorTime.TotalSeconds - $old[1]) / ($clock.Elapsed.TotalSeconds - $old[2])
              $measured = $true
            }
          } catch {}
        }
        $main = $_.Group | Where-Object { $_.MainWindowTitle } | Select-Object -First 1
        $path = ''; try { $path = ($_.Group | Select-Object -First 1).Path } catch {}
        @{ name = $_.Name; count = $_.Count; memMB = [math]::Round($ws / 1MB); cpu = $(if ($measured) { [math]::Round(100 * $cpu / [Environment]::ProcessorCount, 1) }); title = $(if ($main) { $main.MainWindowTitle } else { '' }); path = $path; protected = $protected }
      } | Sort-Object { $_.memMB } -Descending
      return , @($list)
    }
    'procs.close' {
      if (!$a.name -or [Management.Automation.WildcardPattern]::ContainsWildcardCharacters($a.name)) { throw 'Nombre no válido' }
      $ps = @(Get-Process -Name $a.name -ErrorAction SilentlyContinue)
      foreach ($p in $ps) { if ($p.ProcessName -ne $a.name -or (Test-Protected $p)) { throw 'Proceso del sistema protegido' } }
      $asked = 0
      foreach ($p in $ps) {
        if ($a.force) { try { $p.Kill(); $asked++ } catch {} }
        elseif ($p.MainWindowHandle -ne 0) { if ($p.CloseMainWindow()) { $asked++ } }
      }
      # asking is not closing: an app with unsaved work stays open, so only what really ended counts
      $clock = [Diagnostics.Stopwatch]::StartNew(); $left = $ps
      while ($asked -and $left.Count -and $clock.ElapsedMilliseconds -lt 2000) { Start-Sleep -Milliseconds 100; $left = @($left | Where-Object { !$_.HasExited }) }
      return $(if ($asked) { $ps.Count - $left.Count } else { 0 })
    }
    'brightness.get' {
      try { return [int](Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness } catch { return $null }
    }
    'brightness.set' {
      $v = [byte][math]::Max(0, [math]::Min(100, [int]$a.value))
      Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = $v } -ErrorAction Stop | Out-Null
      return $true
    }
    # 3.0: windows
    'winx.list' { Set-Own $a.own; return , @([SurfNative.WinX]::List($selfPid)) }
    'winx.place' { $n = 0; foreach ($r in @($a.rects)) { if ([SurfNative.WinX]::Place([long]$r.hwnd, [int]$r.x, [int]$r.y, [int]$r.w, [int]$r.h)) { $n++ } }; return $n }
    'winx.show' { foreach ($h in @($a.hwnds)) { [SurfNative.WinX]::Show([long]$h, [int]$a.cmd) }; return $true }
    'winx.pin' { [SurfNative.WinX]::Pin([long]$a.hwnd, [bool]$a.on); return $true }
    'winx.fade' { $n = 0; foreach ($h in @($a.hwnds)) { if ([SurfNative.WinX]::Fade([long]$h, [int]$a.pct)) { $n++ } }; return $n }
    'winx.style' { $bad = 0; foreach ($w in @($a.wins)) { if ([SurfNative.WinX]::Style([long]$w.hwnd, [int]$w.border, [int]$w.caption, [int]$w.text, [int]$a.corner) -ne 0) { $bad++ } }; return $bad }
    'winx.restore' { [SurfNative.WinX]::RestoreAll(); return $true }
    'explorer.tweaks' { return (Get-ExTweaks) }
    'explorer.tweak' { return (Set-ExTweak ([string]$a.id) ([bool]$a.value)) }
    'shell.changed' { [SurfNative.WinX]::Changed([string]$a.path); return $true }
    'drives' { return , @([IO.DriveInfo]::GetDrives() | Where-Object { $_.IsReady } | ForEach-Object { @{ path = $_.Name; label = $_.VolumeLabel; type = [string]$_.DriveType; total = $_.TotalSize; free = $_.AvailableFreeSpace } }) }
    # the same file clipboard Explorer uses, so copy here and paste there works both ways
    'clip.files' {
      Add-Type -AssemblyName System.Windows.Forms
      if (-not [Windows.Forms.Clipboard]::ContainsFileDropList()) { return @{ files = @(); cut = $false } }
      $cut = $false; try { $m = [Windows.Forms.Clipboard]::GetDataObject().GetData('Preferred DropEffect'); if ($m) { $cut = (($m.ReadByte() -band 2) -ne 0) } } catch {}
      return @{ files = @([Windows.Forms.Clipboard]::GetFileDropList()); cut = $cut }
    }
    'clip.setfiles' {
      Add-Type -AssemblyName System.Windows.Forms
      if (-not @($a.files).Count) { [Windows.Forms.Clipboard]::Clear(); return $true }
      $d = New-Object Windows.Forms.DataObject; $l = New-Object System.Collections.Specialized.StringCollection
      foreach ($f in @($a.files)) { [void]$l.Add([string]$f) }
      $d.SetFileDropList($l); $e = if ($a.cut) { 2 } else { 5 }
      $d.SetData('Preferred DropEffect', (New-Object IO.MemoryStream (, [byte[]]($e, 0, 0, 0))))
      [Windows.Forms.Clipboard]::SetDataObject($d, $true); return $true
    }
    'file.verb' {
      $i = Get-Item -LiteralPath $a.path -Force -ErrorAction Stop
      $psi = New-Object Diagnostics.ProcessStartInfo
      $psi.FileName = $i.FullName; $psi.UseShellExecute = $true
      if ($a.verb -eq 'canPrint') { return ($psi.Verbs -contains 'print') }
      if ($a.verb -eq 'runas' -and $i.Extension -match '^\.(exe|bat|cmd|msi|ps1)$') {
        if ($i.Extension -eq '.ps1') { $psi.FileName = "$PSHOME\powershell.exe"; $psi.Arguments = '-NoProfile -File "' + $i.FullName + '"' }
        if ($i.Extension -eq '.msi') { $psi.FileName = "$env:SystemRoot\System32\msiexec.exe"; $psi.Arguments = '/i "' + $i.FullName + '"' }
        $psi.Verb = 'runas'
      } elseif ($a.verb -eq 'print' -and $psi.Verbs -contains 'print') { $psi.Verb = 'print' }
      else { throw 'Acción no disponible' }
      [void][Diagnostics.Process]::Start($psi); return $true
    }
    'shell.menu' { try { return [SurfNative.ShellMenu]::Show([string[]]@($a.paths), [bool]$a.background, [int]$a.x, [int]$a.y, [bool]$a.extended, [string]$a.mode, [string]$a.verb) } catch { throw $_.Exception.GetBaseException().Message } }
    'shell.busy' { return [SurfNative.ShellMenu]::Busy() }
    'file.details' {
      $total = 0L; $ro = @(); $hid = @()
      foreach ($p in $a.paths) {
        $attr = [IO.File]::GetAttributes($p)
        $ro += [bool]($attr -band [IO.FileAttributes]::ReadOnly); $hid += [bool]($attr -band [IO.FileAttributes]::Hidden)
        $n = [SurfNative.FileSpace]::Allocated($p)
        if ($n -lt 0) { $total = -1 } elseif ($total -ge 0) { $total += $n }
      }
      return @{ disk = $total; readOnly = $ro; hidden = $hid }
    }
    'file.volume' {
      if ($a.path -notmatch '^[A-Z]:\\$' -or $a.label -notmatch '^[\p{L}\p{N} _-]{1,11}$') { throw 'Nombre de disco no válido' }
      $drive = New-Object IO.DriveInfo($a.path)
      if ($drive.DriveType -notin 'Removable','Fixed') { throw 'No puedes cambiar ese disco' }
      $drive.VolumeLabel = $a.label; return $true
    }
    'file.props' { $i = Get-Item -LiteralPath $a.path -Force; $sh = New-Object -ComObject Shell.Application; $sh.Namespace([IO.Path]::GetDirectoryName($i.FullName)).ParseName($i.Name).InvokeVerb('properties'); return $true }
    'bars.reserve' { return [SurfNative.Win]::Configure([int]$a.work.x, [int]$a.work.y, [int[]]$a.work.edges, $false) }
    'bars.release' { [SurfNative.Win]::Release(); return $true }
    'taskbar.probe' { return [SurfNative.Win]::Probe([long]$a.hwnd) }
    'taskbar.recompute' { return [SurfNative.Win]::Snapshot($true) }
    'taskbar.get' { return @{ primary = [SurfNative.Win]::Primary(); state = [SurfNative.Win]::GetTaskbarState(); visible = [SurfNative.Win]::TaskbarVisible(); work = [SurfNative.Win]::GetWorkArea() } }
    'taskbar.hide' {
      if ($a.saved) { $script:guard = $a.saved }
      return [SurfNative.Win]::Configure([int]$a.work.x, [int]$a.work.y, [int[]]$a.work.edges, [bool]$a.saved)
    }
    'taskbar.restore' {
      [SurfNative.Win]::Release()
      [SurfNative.Win]::ShowTaskbar($true)
      [SurfNative.Win]::SetTaskbarState([int]$a.state)
      [SurfNative.Win]::RestoreWork([int[]]$a.work, [int[]]$a.primary)
      $script:guard = $null
      return $true
    }
    default { throw "unknown command $cmd" }
  }
}

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()
while ($true) {
  try { $line = [Console]::In.ReadLine() } catch { break }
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
  try { [Console]::Out.WriteLine($out); [Console]::Out.Flush() } catch { break }
}

# The parent may have died before it could release its reservations.
try { [SurfNative.Win]::Release() } catch { }
try { [SurfNative.WinX]::RestoreAll(); [SurfNative.Hand]::Small() } catch { }
try { [SurfNative.Canvas]::CenterNow() } catch { }
try { if ([SurfNative.Tray]::Running) { [SurfNative.Tray]::Stop() } } catch { }
if ($script:guard) {
  try {
    [SurfNative.Win]::ShowTaskbar($true)
    $st = 2; if ($null -ne $script:guard.state) { $st = [int]$script:guard.state }
    [SurfNative.Win]::SetTaskbarState($st)
    [SurfNative.Win]::RestoreWork([int[]]$script:guard.work, [int[]]$script:guard.primary)
  } catch { }
}
