// Tempo de trabalho: qual programa está em uso e há quanto tempo ninguém mexe no teclado ou no mouse.
// Não é um .exe: o PowerShell do Windows compila este código em memória (Add-Type), por isso só C# 5.
// Só lê o título da janela da frente e o relógio de inatividade. Não vê teclas, cliques nem o conteúdo da tela.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Central {
  public static class Janela {
    [StructLayout(LayoutKind.Sequential)] struct Entrada { public uint tamanho; public uint quando; }
    delegate bool Filha(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Filha f, IntPtr l);
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Entrada e);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint acesso, bool herda, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr p, uint f, StringBuilder s, ref uint n);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr p);

    static string Programa(uint pid) {
      IntPtr p = OpenProcess(0x1000, false, pid); // só o nome do programa; vale também para os abertos como administrador
      if (p == IntPtr.Zero) return "";
      try { StringBuilder s = new StringBuilder(1024); uint n = 1024; return QueryFullProcessImageNameW(p, 0, s, ref n) ? s.ToString() : ""; }
      finally { CloseHandle(p); }
    }

    static string Texto(string s) {
      StringBuilder b = new StringBuilder("\"");
      foreach (char c in s ?? "") {
        if (c == '"' || c == '\\') b.Append('\\').Append(c);
        else if (c < ' ' || char.IsSurrogate(c)) b.Append("\\u").Append(((int)c).ToString("x4"));
        else b.Append(c);
      }
      return b.Append('"').ToString();
    }

    static string Icone(string exe) {
      try {
        using (Icon i = Icon.ExtractAssociatedIcon(exe)) using (Bitmap b = i.ToBitmap()) using (MemoryStream m = new MemoryStream()) {
          b.Save(m, ImageFormat.Png);
          return Convert.ToBase64String(m.ToArray());
        }
      } catch { return ""; }
    }

    static string Nome(string exe) {
      try { FileVersionInfo v = FileVersionInfo.GetVersionInfo(exe); return !string.IsNullOrWhiteSpace(v.FileDescription) ? v.FileDescription.Trim() : (v.ProductName ?? "").Trim(); }
      catch { return ""; }
    }

    public static void Vigiar(int intervalo) {
      StreamWriter sai = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
      sai.AutoFlush = true;
      HashSet<string> vistos = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      while (true) {
        IntPtr h = GetForegroundWindow();
        string exe = "", titulo = "";
        if (h != IntPtr.Zero) {
          uint pid; GetWindowThreadProcessId(h, out pid);
          exe = Programa(pid);
          StringBuilder t = new StringBuilder(512); GetWindowTextW(h, t, 512); titulo = t.ToString();
          // apps da Loja ficam dentro de uma moldura do Windows: o programa de verdade é o dono da janela de dentro
          if (exe.EndsWith("\\ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase)) {
            uint dono = 0;
            EnumChildWindows(h, delegate(IntPtr f, IntPtr l) { uint q; GetWindowThreadProcessId(f, out q); if (q == pid) return true; dono = q; return false; }, IntPtr.Zero);
            string dentro = dono != 0 ? Programa(dono) : "";
            if (dentro != "") exe = dentro;
          }
        }
        Entrada e = new Entrada(); e.tamanho = (uint)Marshal.SizeOf(typeof(Entrada));
        uint parado = GetLastInputInfo(ref e) ? unchecked((uint)Environment.TickCount - e.quando) : 0;
        try {
          if (exe != "" && vistos.Add(exe)) sai.WriteLine("{\"novo\":" + Texto(exe) + ",\"nome\":" + Texto(Nome(exe)) + ",\"icone\":\"" + Icone(exe) + "\"}");
          sai.WriteLine("{\"exe\":" + Texto(exe) + ",\"titulo\":" + Texto(titulo) + ",\"parado\":" + parado + "}");
        } catch (IOException) { return; } // a Central fechou
        Thread.Sleep(intervalo);
      }
    }
  }
}
