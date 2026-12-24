// Abre cada módulo no ModuleHost de verdade da Central, com pastas temporárias, e confere:
//   o motor liga, a tela carrega, cada aba abre sem erro e as ferramentas só de leitura (as que a IA usa) respondem.
// Nada é instalado nem mudado no PC: só entram em cena as ferramentas marcadas "readOnly" e sem campos obrigatórios.
// Uso: npx electron test/modulos.js <pasta com os piphin-module-*.zip> [--only id,id] [--shots pasta] [--report arquivo.json]
const { app, BrowserWindow, protocol, net, dialog, shell } = require("electron");
const { execFileSync } = require("child_process");
const { pathToFileURL } = require("url");
const fs = require("fs");
const os = require("os");
const path = require("path");

const CENTRAL = path.join(__dirname, "..");
const args = process.argv.slice(2).filter((a) => a !== "." && !/modulos\.js$/.test(a));
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const ZIPS = path.resolve(args.find((a, i) => !a.startsWith("--") && !(args[i - 1] || "").startsWith("--")) || ".");
const ONLY = (opt("--only") || "").split(",").filter(Boolean);
const SHOTS = opt("--shots") && path.resolve(opt("--shots"));
const REPORT = opt("--report") && path.resolve(opt("--report"));
const TOOL_LIMIT = 45000;

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "central-modulos-"));
app.setPath("userData", path.join(TMP, "userdata"));
app.commandLine.appendSwitch("disable-gpu-sandbox");
protocol.registerSchemesAsPrivileged([{ scheme: "piphin", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
// um teste não pode ficar parado numa janela nem abrir o navegador
dialog.showMessageBox = async (_w, o) => ({ response: (o || _w).cancelId ?? 0 });
dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
dialog.showSaveDialog = async () => ({ canceled: true });
shell.openExternal = async () => {};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const limit = (p, ms, what) => Promise.race([p, wait(ms).then(() => { throw new Error(`${what}: passou de ${ms / 1000} s`); })]);
// ferramentas que dependem de um aparelho que o PC do teste não tem: a resposta certa é este aviso
const SEM_APARELHO = { "netwatch:audit_phone": /^Nenhum celular conectado/ };
const results = [];
const arquivos = {}; // id -> pacote testado (o canal de atualização usa para saber o que pode publicar)
let incompleto = false;

function unzip(zip, dir) {
  fs.mkdirSync(dir, { recursive: true });
  if (process.platform === "win32") execFileSync(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe"), ["-xf", zip, "-C", dir]);
  else execFileSync("python3", ["-c", "import sys,zipfile;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", zip, dir]);
}

// itens de menu/abas da tela, achados pelo jeito que os módulos marcam a navegação
const TABS = `[...document.querySelectorAll("[data-tab],[data-view],[data-nav],[data-page],.p-subnav button,nav button,.tabs button")].filter((e) => e.offsetParent && !e.disabled)`;

// Sem placa de vídeo, o Chromium às vezes ainda não desenhou o primeiro quadro e a captura falha (UnknownVizError)
async function capture(wc) {
  for (let i = 0; ; i++) {
    try { return await wc.capturePage(); }
    catch (e) { if (i >= 4) throw e; wc.invalidate(); await wait(500); }
  }
}

async function testModule(host, id) {
  const r = { id, ok: true, checks: [] };
  const check = (name, ok, extra = "") => {
    r.checks.push({ name, ok, extra });
    if (!ok) r.ok = false;
    console.log(`  ${ok ? "ok   " : "FALHA"} ${name}${extra ? "  " + String(extra).slice(0, 300) : ""}`);
  };
  try { await limit(host.start(id), 60000, "ligar o motor"); check("motor ligou", true); }
  catch (e) { check("motor ligou", false, e.message); return r; }

  const m = host.mods.get(id);
  await limit(host.show(id), 60000, "abrir a tela");
  const wc = m.view.webContents;
  const errors = [];
  const onMsg = (e) => { if (e.level === "error" && !/Autofill|ResizeObserver loop|net::ERR_|Failed to load resource/.test(e.message)) errors.push(e.message.slice(0, 300)); };
  wc.on("console-message", onMsg);
  if (wc.isLoading()) await limit(new Promise((ok) => wc.once("did-stop-loading", ok)), 60000, "carregar a tela").catch((e) => errors.push(e.message));
  await wait(2500);
  const js = (code) => limit(wc.executeJavaScript(code, true), 15000, "tela");
  const shot = async (n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${id}-${n}.png`), (await capture(wc)).toPNG()); } };
  try {
    const text = await js("document.body.innerText.trim().length");
    check("tela com conteúdo", text > 20, `${text} letras`);
    await shot(0);
    const n = Math.min(20, await js(`${TABS}.length`));
    const seen = [];
    for (let i = 0; i < n; i++) {
      const name = await js(`(() => { const e = ${TABS}[${i}]; if (!e) return null; e.click(); return (e.innerText || e.title || "").trim().split("\\n")[0]; })()`);
      if (name == null) break;
      await wait(700);
      seen.push(name);
      await shot(i + 1);
    }
    check("abas abrem", true, seen.join(", ") || "tela única");
  } catch (e) { check("navegar pela tela", false, e.message); }
  check("sem erros na tela", !errors.length, [...new Set(errors)].join(" | "));

  for (const t of m.manifest.tools || []) {
    if (!t.readOnly || ((t.input && t.input.required) || []).length) continue;
    const t0 = Date.now();
    try {
      const out = await limit(host.callTool(id, t.name, {}), TOOL_LIMIT, t.name);
      check(`ferramenta ${t.name}`, out !== undefined, `${Date.now() - t0} ms  ${JSON.stringify(out).slice(0, 160)}`);
    } catch (e) { const aviso = SEM_APARELHO[`${id}:${t.name}`]; check(`ferramenta ${t.name}`, !!aviso && aviso.test(e.message), e.message); }
  }
  check("motor continua ligado", host.status().find((x) => x.id === id).state === "running", host.status().find((x) => x.id === id).error || "");
  await limit(host.stop(id), 20000, "desligar").then(() => check("motor desligou", true), (e) => check("motor desligou", false, e.message));
  return r;
}

async function main() {
  const { ModuleHost } = require(path.join(CENTRAL, "lib", "modules.js"));
  const { MediaLibrary } = require(path.join(CENTRAL, "lib", "library.js"));
  const { nativeImage } = require("electron");
  protocol.handle("piphin", (req) => {
    const u = new URL(req.url), f = path.join(CENTRAL, "web", "ui", path.normalize(u.pathname));
    return fs.existsSync(f) ? net.fetch(pathToFileURL(f).href) : new Response("", { status: 404 });
  });
  const win = new BrowserWindow({ width: 1360, height: 860, show: true, backgroundColor: "#07070f" });
  await win.loadURL("about:blank");
  const dir = path.join(TMP, "modules");
  const ids = [];
  let outros = 0;
  for (const f of fs.readdirSync(ZIPS).filter((x) => /^piphin-module-.*\.zip$/.test(x)).sort()) {
    const tmp = path.join(TMP, "x" + ids.length);
    unzip(path.join(ZIPS, f), tmp);
    const mf = JSON.parse(fs.readFileSync(path.join(tmp, "module.json"), "utf8").replace(/^\uFEFF/, ""));
    if (ONLY.length && !ONLY.includes(mf.id)) continue;
    if (mf.platforms && !mf.platforms.includes(process.platform)) { console.log(`\n${mf.id}: não é para este sistema`); outros++; continue; }
    fs.mkdirSync(dir, { recursive: true });
    fs.renameSync(tmp, path.join(dir, mf.id));
    ids.push(mf.id);
    arquivos[mf.id] = f;
  }
  if (!ids.length && !outros) throw new Error("nenhum módulo em " + ZIPS);
  const host = new ModuleHost({ dir, dataDir: path.join(TMP, "data"), logDir: path.join(TMP, "logs"),
    hubVersion: require(path.join(CENTRAL, "package.json")).version, getWindow: () => win });
  host.library = new MediaLibrary({ file: path.join(TMP, "midia.json"), nativeImage });
  host.insetLeft = 0;
  { // o PDF que os módulos pedem à Central (ctx.host.htmlToPdf)
    const t0 = Date.now();
    let ok = false, extra;
    try {
      const bytes = Buffer.from(await limit(host.htmlToPdf(`<html><head><style>@page { size: A4; }</style><link rel="stylesheet" href="piphin://ui/fonts/fonts.css"></head><body style="font-family: 'Mona Sans'">Olá<p style="break-before: page">Página 2</p></body></html>`), 70000, "htmlToPdf"), "base64"), pdf = bytes.toString("latin1");
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, "html-vira-pdf.pdf"), bytes); }
      const paginas = (pdf.match(/\/Type\s*\/Page\b(?!s)/g) || []).length, fonte = /\+Mona-?Sans/.test(pdf);
      ok = pdf.startsWith("%PDF-") && paginas === 2 && fonte; extra = `${paginas} páginas, ${fonte ? "com" : "sem"} a fonte do kit (${[...new Set([...pdf.matchAll(/\/(?:FontName|BaseFont|FontFamily)\s*(\/[^\s/>]+|\([^)]*\))/g)].map((m) => m[1]))].join(" ") || "sem nome"}), ${Date.now() - t0} ms`;
    } catch (e) { extra = e.message; }
    console.log(`Central\n  ${ok ? "ok   " : "FALHA"} HTML vira PDF  ${extra}`);
    if (!ok) results.push({ id: "central", ok: false, checks: [{ name: "HTML vira PDF", ok, extra }] });
  }
  for (const id of ids) {
    console.log(`\n${id}`);
    try { results.push(await testModule(host, id)); }
    catch (e) { console.log("  FALHA", e.message); results.push({ id, ok: false, checks: [{ name: "teste", ok: false, extra: e.message }] }); }
    const log = path.join(TMP, "logs", id + ".log");
    if (!results.at(-1).ok && fs.existsSync(log)) console.log(fs.readFileSync(log, "utf8").split("\n").slice(-15).join("\n"));
  }
}

app.whenReady().then(async () => {
  try { await main(); } catch (e) { incompleto = true; console.log("ERRO", e); results.push({ id: "teste", ok: false, checks: [] }); }
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${results.length - bad.length} de ${results.length} módulos sem falhas${bad.length ? ": conferir " + bad.map((r) => r.id).join(", ") : ""}`);
  if (REPORT) fs.mkdirSync(path.dirname(REPORT), { recursive: true });
  if (REPORT) fs.writeFileSync(REPORT, JSON.stringify({ platform: process.platform, incompleto, arquivos, results }, null, 1));
  app.exit(bad.length ? 1 : 0);
});
