// Pergunta ao Windows, a cada 5 s, qual janela está na frente. Um único PowerShell fica em segundo plano (win/janela.cs).
const path = require("path");
const { spawn } = require("child_process");

const INTERVALO = 5000;
const POWERSHELL = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const COMANDO = `$ErrorActionPreference='Stop';Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition ([IO.File]::ReadAllText($env:CENTRAL_JANELA));[Central.Janela]::Vigiar(${INTERVALO})`;

function vigiarJanela({ aoVer, aoConhecer, aoParar = () => {}, log = () => {} }) {
  let proc = null, parado = true, espera = null;
  function ligar() {
    parado = false;
    if (proc || process.platform !== "win32") return;
    clearTimeout(espera);
    const p = proc = spawn(POWERSHELL, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", COMANDO],
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CENTRAL_JANELA: path.join(__dirname, "win", "janela.cs") } });
    let resto = "", erro = "";
    p.stdout.setEncoding("utf8");
    p.stderr.setEncoding("utf8");
    p.stderr.on("data", (d) => { erro = (erro + d).slice(-2000); });
    p.stdout.on("data", (d) => {
      if (proc !== p) return;
      resto += d;
      for (let i; (i = resto.indexOf("\n")) >= 0;) {
        const linha = resto.slice(0, i).trim();
        resto = resto.slice(i + 1);
        if (!linha.startsWith("{")) continue;
        try { const m = JSON.parse(linha); if (m.novo) aoConhecer(m); else aoVer(m); } catch (e) { log("linha", e); }
      }
    });
    const fim = () => {
      if (proc !== p) return;
      proc = null;
      if (parado) return;
      log("o leitor de janelas parou", erro.trim());
      aoParar();
      espera = setTimeout(ligar, 10000);
    };
    p.on("error", (e) => { erro += e.message; fim(); });
    p.on("exit", fim);
  }
  function desligar() { parado = true; clearTimeout(espera); if (proc) { const p = proc; proc = null; p.kill(); } }
  return { ligar, desligar };
}

module.exports = { vigiarJanela, INTERVALO };
