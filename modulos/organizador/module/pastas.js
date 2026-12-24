// Pastas do sistema: onde ficam os Downloads e quais pastas o Organizador se recusa a mexer.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");

const IS_WIN = process.platform === "win32";
const rodar = (exe, args) => new Promise((ok) => execFile(exe, args, { windowsHide: true, timeout: 8000, encoding: "utf8" }, (e, out) => ok(e ? "" : out)));
const real = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
const chave = (p) => { const r = path.resolve(p); return IS_WIN || process.platform === "darwin" ? r.toLowerCase() : r; };
const mesma = (a, b) => chave(a) === chave(b);
const dentro = (p, base) => { const r = path.relative(chave(base), chave(p)); return r === "" || (!r.startsWith("..") && !path.isAbsolute(r)); };

// A pessoa pode ter levado os Downloads para outro disco: vale o que o sistema diz
async function downloads() {
  let p = "";
  if (IS_WIN) {
    const reg = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe");
    const m = /REG_(?:EXPAND_)?SZ\s+(.+)/.exec(await rodar(reg, ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders", "/v", "{374DE290-123F-4565-9164-39C4925E467B}"]));
    if (m) p = m[1].trim().replace(/%([^%]+)%/g, (t, v) => process.env[v] || t);
  } else p = (await rodar("xdg-user-dir", ["DOWNLOAD"])).trim();
  const casa = os.homedir();
  for (const c of [p, path.join(casa, "Downloads")]) if (c && !mesma(c, casa) && fs.existsSync(c)) return c;
  return null;
}

// Mover arquivos destas pastas quebraria o sistema ou os programas. Devolve o motivo, ou null se pode
function proibida(p) {
  const r = real(p), casa = real(os.homedir());
  if (path.parse(r).root === r) return "Escolha uma pasta, não o disco inteiro";
  if (dentro(casa, r)) return "Escolha uma pasta dentro da sua, como Downloads ou Documentos";
  const E = process.env;
  const sistema = IS_WIN
    ? [E.SystemRoot || "C:\\Windows", E.ProgramFiles, E["ProgramFiles(x86)"], E.ProgramW6432, E.ProgramData, path.join(casa, "AppData")]
    : ["/bin", "/boot", "/dev", "/etc", "/lib", "/lib64", "/opt", "/proc", "/root", "/run/systemd", "/sbin", "/snap", "/sys", "/usr", "/var"].filter((d) => !dentro(casa, d));
  if (sistema.filter(Boolean).some((d) => dentro(r, real(d)))) return "Esta pasta é do sistema ou de programas";
  if (dentro(r, casa) && path.relative(casa, r).split(path.sep).some((x) => x.startsWith("."))) return "Esta pasta é do sistema ou de programas";
  return null;
}

module.exports = { downloads, proibida, mesma, dentro, chave };
