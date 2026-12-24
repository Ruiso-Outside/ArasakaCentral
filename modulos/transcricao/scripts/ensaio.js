// Ensaio de ponta a ponta: abre o módulo no ModuleHost de verdade da Central, baixa o motor, transcreve fala real
// (test/fala.mp4 e test/reuniao.ogg, discurso de domínio público de John F. Kennedy), corrige, exporta e grava pelo microfone.
// Uso: npx electron scripts/ensaio.js [--motor pasta-com-whisper-cli] [--telas pasta] [--qualidade rapida]
const { app, BrowserWindow, protocol, net, dialog } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");

const AQUI = path.join(__dirname, ".."), CENTRAL = path.join(AQUI, "..", "..");
const args = process.argv.slice(2), op = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const TELAS = op("--telas"), MOTOR = op("--motor"), QUALIDADE = op("--qualidade") || "rapida";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "transcrição-")); // com acento de propósito: é o caso de "C:\Users\João"
app.setPath("userData", path.join(TMP, "userdata"));
app.commandLine.appendSwitch("use-fake-ui-for-media-stream"); app.commandLine.appendSwitch("use-fake-device-for-media-stream");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
process.env.APPDATA = process.env.XDG_CONFIG_HOME = path.join(TMP, "config"); // sem o motor da IA local deste PC
protocol.registerSchemesAsPrivileged([{ scheme: "piphin", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

let falhas = 0;
const ver = (nome, ok, extra = "") => { if (!ok) falhas++; console.log(`  ${ok ? "ok   " : "FALHA"} ${nome}${extra ? "  " + extra : ""}`); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(fn, ms, nome) { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error("Tempo esgotado: " + nome); await espera(300); } }

app.whenReady().then(async () => {
  const limite = setTimeout(() => { console.log("tempo esgotado"); app.exit(2); }, 25 * 60000);
  try { await main(); } catch (e) { falhas++; console.log("ERRO", e); const l = path.join(TMP, "logs", "transcricao.log"); if (fs.existsSync(l)) console.log(fs.readFileSync(l, "utf8").slice(-3000)); }
  clearTimeout(limite);
  console.log(falhas ? `${falhas} falhas` : "tudo certo");
  app.exit(falhas ? 1 : 0);
});

async function main() {
  const { ModuleHost } = require(path.join(CENTRAL, "lib", "modules.js")), { MediaLibrary } = require(path.join(CENTRAL, "lib", "library.js"));
  protocol.handle("piphin", (req) => { const f = path.join(CENTRAL, "web", "ui", path.normalize(new URL(req.url).pathname)); return fs.existsSync(f) ? net.fetch(pathToFileURL(f).href) : new Response("", { status: 404 }); });
  const win = new BrowserWindow({ width: 1280, height: 820, show: true, backgroundColor: "#07070f" });
  await win.loadURL("about:blank");
  fs.cpSync(path.join(AQUI, "module"), path.join(TMP, "modules", "transcricao"), { recursive: true });
  fs.cpSync(path.join(AQUI, "i18n"), path.join(TMP, "modules", "transcricao", "i18n"), { recursive: true });
  const host = new ModuleHost({ dir: path.join(TMP, "modules"), dataDir: path.join(TMP, "dados"), logDir: path.join(TMP, "logs"), hubVersion: require(path.join(CENTRAL, "package.json")).version, getWindow: () => win });
  host.library = new MediaLibrary({ file: path.join(TMP, "midia.json"), nativeImage: require("electron").nativeImage });
  host.insetLeft = 0;
  if (process.env.IDIOMA) host.lang = process.env.IDIOMA;
  host.on("focus", (id) => host.show(id));
  const dados = path.join(TMP, "dados", "transcricao"), docs = path.join(TMP, "gravações");
  fs.mkdirSync(dados, { recursive: true });
  fs.writeFileSync(path.join(dados, "prefs.json"), JSON.stringify({ gravacoes: docs }));
  if (MOTOR) fs.cpSync(MOTOR, dados, { recursive: true });
  const amostra = (n) => { const f = path.join(TMP, n); fs.copyFileSync(path.join(AQUI, "test", n), f); return f; };

  await host.start("transcricao");
  await host.show("transcricao");
  const wc = host.mods.get("transcricao").view.webContents, erros = [];
  wc.on("console-message", (e) => { if (e.level === "error") erros.push(e.message.slice(0, 300)); });
  const js = (c) => wc.executeJavaScript(c, true), chamar = (ch, ...a) => js(`Som.chamar(${[ch, ...a].map((x) => JSON.stringify(x)).join(",")})`);
  const foto = async (n) => { if (!TELAS) return; await espera(500); fs.mkdirSync(TELAS, { recursive: true }); 
    try { fs.writeFileSync(path.join(TELAS, n + ".png"), (await wc.capturePage()).toPNG()); } catch (e) { console.log("  sem a foto", n, e.message || e); } }; // servidor sem placa de vídeo
  const lista = async () => host.callTool("transcricao", "list_transcriptions", {});
  await ate(() => js("window.PRONTA === true"), 20000, "tela");
  await foto("1-comeco");

  // ---- vídeo: sem motor, o app pede a qualidade; depois de baixar, a fila anda sozinha
  const video = amostra("fala.mp4");
  await chamar("add-paths", [video]);
  if (!(await chamar("motor")).programa) {
    await ate(() => js(`!!document.querySelector(".modal .modelos")`), 10000, "pedir a qualidade");
    await foto("2-qualidade");
    await js(`document.querySelector('.modal [data-id="${QUALIDADE}"]').click(); document.querySelector(".modal .btn.primary").click()`);
    await espera(4000); await foto("3-baixando");
    const m = await ate(async () => { const e = await js(`[...document.querySelectorAll(".toast.err")].map((x) => x.textContent).join()`); if (e) throw new Error(e); const x = await chamar("motor"); return x.programa && x.modelos.find((y) => y.id === QUALIDADE).pronto && x; }, 15 * 60000, "baixar o motor");
    ver("motor baixado e conferido", true, m.programa.versao);
  }
  const pronto = (i) => ate(async () => { const x = (await lista())[i]; if (x.state === "erro") throw new Error(x.error); return x.state === "pronto" && x; }, 6 * 60000, "transcrever");
  const v = await pronto(0);
  const texto = (await host.callTool("transcricao", "get_transcript", { id: v.id })).text;
  ver("vídeo transcrito", /ask not what your country can do for you/i.test(texto.replace(/[,.]/g, "")), texto.trim());
  ver("idioma e duração", v.language === "en" && v.duration === "0:11", `${v.language} ${v.duration}`);
  const t = (await chamar("abrir", v.id)).trechos;
  const ws = t.flatMap((g) => g.p || []);
  ver("palavras com horário em ordem", ws.length > 15 && ws.every((w, i) => w[1] >= w[0] && (!i || w[0] >= ws[i - 1][0]) && w[1] < 11.5), `${ws.length} palavras em ${t.length} trechos`);
  const ditas = (p) => ws.filter((w) => w[2].trim().toLowerCase().replace(/[^a-z]/g, "") === p).map((w) => w[0]);
  const asks = ditas("ask"), perto = (a, b) => Math.abs(a - b) < 0.8; // na gravação: "ask not" aos 3,3 s e "ask what you" aos 8,1 s
  ver("palavras no segundo em que foram ditas", asks.length === 2 && perto(asks[0], 3.3) && perto(asks[1], 8.1), ws.map((w) => `${w[0]}${w[2]}`).join(" "));
  await js(`document.querySelector("video").currentTime = 4`); await espera(800);
  ver("legenda por cima do vídeo", (await js(`document.querySelector(".leg span").textContent`)).length > 5);
  await foto("4-texto");

  // ---- corrigir: dividir, juntar, trocar e desfazer; depois exportar
  const n0 = t.length, tela = () => js(`[...document.querySelectorAll(".trecho p")].map((p) => p.textContent)`), junto = async () => (await tela()).join(" ");
  const antes = await junto();
  const tecla = (k) => js(`document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "${k}", bubbles: true, cancelable: true }))`);
  await js(`(() => { const p = document.querySelector(".trecho p"); p.focus(); getSelection().collapse(p.firstChild, p.textContent.indexOf(" ", 8)); })()`);
  await tecla("Enter");
  ver("Enter divide o trecho", (await tela()).length === n0 + 1 && (await junto()) === antes);
  await tecla("Backspace");
  ver("Backspace junta de volta", (await tela()).length === n0 && (await junto()) === antes);
  await js(`busca.value = "country"; por.value = "nation"; document.querySelector(".ferramentas .btn").click()`);
  ver("trocar tudo", /your nation can do for you/i.test(await junto()));
  await js("desfazer.click()"); ver("desfazer", (await junto()) === antes);
  await espera(1200);
  const srt = path.join(TMP, "saída.srt");
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: srt });
  await chamar("exportar", v.id, "srt");
  const s = fs.readFileSync(srt, "utf8");
  ver("legenda SRT salva", /^\ufeff1\n00:00:0\d,\d{3} --> /.test(s) && /country/.test(s));

  // ---- reunião gravada em dois canais: quem falou
  await chamar("gravar-inicio", { som: false, canais: 2 });
  await js(`(async () => { const b = new Uint8Array(${JSON.stringify([...fs.readFileSync(path.join(AQUI, "test", "reuniao.ogg"))])}); await Som.chamar("gravar-dados", b, 0); return Som.chamar("gravar-fim", true); })()`);
  const r = await pronto(0), rt = await chamar("abrir", r.id);
  ver("reunião: primeiro o microfone, depois o som do PC", rt.trechos[0].v === 0 && rt.trechos.at(-1).v === 1, JSON.stringify(rt.trechos.map((g) => [g.v, g.t])));
  await js(`document.querySelector(".item").click()`); await espera(800); await foto("5-reuniao");

  // ---- gravação de verdade pelo microfone (aparelho falso do Chromium: apitos, sem fala)
  await js(`Som.gravar({ mic: true, som: false, micId: "" })`); await espera(4000);
  const nivel = await js("Som.medir()"); await js("Som.parar()");
  const g = await pronto(0);
  ver("gravação pelo microfone", nivel.s > 3 && nivel.mic !== undefined && /^0:0[345]$/.test(g.duration) && g.file.endsWith(".ogg"), `${g.duration} ${path.basename(g.file)}`);

  // ---- parar no meio e arquivo que não é áudio
  await chamar("add-paths", [video]); await espera(300);
  await chamar("parar", (await lista())[0].id); await ate(async () => (await lista())[0].state === "parado", 10000, "parar");
  ver("parar no meio", true);
  const ruim = path.join(TMP, "ruim.mp3"); fs.writeFileSync(ruim, "isto não é áudio");
  await chamar("add-paths", [ruim]);
  const e = await ate(async () => { const x = (await lista())[0]; return x.state === "erro" && x; }, 20000, "erro");
  ver("arquivo estragado explica o erro", /corrompido|abrir/.test(e.error), e.error);
  await js(`document.querySelector(".item").click()`); await foto("6-erro");
  await js(`document.querySelector('[data-tab="ajustes"]').click()`); await espera(1500); await foto("7-ajustes");
  ver("nada sobra na pasta de trabalho", !fs.existsSync(path.join(dados, "trabalho")) || !fs.readdirSync(path.join(dados, "trabalho")).length);
  ver("sem erros na tela", !erros.length, [...new Set(erros)].join(" | "));
  await host.stop("transcricao");
}
