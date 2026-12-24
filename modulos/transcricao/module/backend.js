// Transcrição como módulo da Central. Divisão do trabalho:
//   tela (web/)        abre qualquer áudio ou vídeo com os codecs do Chromium e devolve o som em 16 kHz; grava reuniões; edita o texto
//   motor.js           whisper.cpp num processo à parte
//   aqui               fila, arquivos no disco, exportação, Mídia da Central e ferramentas da IA
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const { readJson, writeJson, writeFile } = require("./safe-file");
const L = require("./web/js/legendas.js");
const criarMotor = require("./motor");

const AUDIO = ["mp3", "m4a", "wav", "ogg", "oga", "opus", "flac", "aac", "weba"];
const VIDEO = ["mp4", "m4v", "mov", "mkv", "webm", "ts", "m2ts", "mts"];
const MIME = { mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", aac: "audio/aac", weba: "audio/webm",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", mkv: "video/x-matroska", webm: "video/webm" };
const ext = (f) => path.extname(String(f)).slice(1).toLowerCase();
const PASSO = 0.1; // segundos entre as medidas de volume (quem falou)

// Pastas do usuário: no Linux seguem o idioma do sistema pelo user-dirs.dirs
function userDir(name) {
  const en = path.join(os.homedir(), name);
  if (process.platform !== "linux" || fs.existsSync(en)) return en;
  try {
    const cfg = fs.readFileSync(path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "user-dirs.dirs"), "utf8");
    const m = new RegExp(`^XDG_${name.toUpperCase()}_DIR="(.+)"`, "m").exec(cfg);
    const d = m && m[1].replace(/^\$HOME/, os.homedir());
    if (d && path.isAbsolute(d)) return d;
  } catch { /* sem user-dirs.dirs */ }
  return en;
}

exports.activate = (ctx) => {
  const PREFS = path.join(ctx.dataDir, "prefs.json"), INDICE = path.join(ctx.dataDir, "lista.json");
  const TEXTOS = path.join(ctx.dataDir, "textos"), TRABALHO = path.join(ctx.dataDir, "trabalho");
  const PADRAO = { idioma: "auto", qualidade: "", termos: "", notificar: true, gravacoes: path.join(userDir("Documents"), "Transcrição"), mic: true, som: true, micId: "", colunas: 42, horarios: true };
  let prefs = { ...PADRAO, ...readJson(PREFS, {}) };
  const lib = ctx.host.library || null;
  const motor = criarMotor(ctx.dataDir, (...a) => ctx.log(...a));

  // ---------------------------------------------------------------- lista
  // item: { id, titulo, arquivo, video, criado, duracao, idioma, qualidade, estado, erro, canais, nomes }
  // estado: fila | lendo | transcrevendo | pronto | erro | parado
  let itens = readJson(INDICE, []).filter((x) => x && x.id);
  for (const x of itens) if (["fila", "lendo", "transcrevendo"].includes(x.estado)) x.estado = "parado"; // a Central fechou no meio
  fs.rmSync(TRABALHO, { recursive: true, force: true });
  const achar = (id) => { const x = itens.find((i) => i.id === id); if (!x) throw new Error("Transcrição não encontrada"); return x; };
  const textoDe = (id) => path.join(TEXTOS, id + ".json");
  const trechos = (id) => readJson(textoDe(id), { trechos: [] }).trechos;
  const guardar = () => writeJson(INDICE, itens);
  const publico = (x) => ({ ...x, existe: fs.existsSync(x.arquivo) });
  const mudou = (x) => { guardar(); ctx.emit("item", publico(x)); };

  // ---------------------------------------------------------------- servidor de arquivos (127.0.0.1, endereço com token): a tela toca e lê por "Range"
  const token = crypto.randomBytes(16).toString("hex");
  let base = "";
  const server = http.createServer((req, res) => {
    const m = /^\/([0-9a-f]+)\/([0-9a-f]+)$/.exec(String(req.url).split("?")[0]);
    const item = m && m[1] === token ? itens.find((i) => i.id === m[2]) : null;
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Range", "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges" };
    if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
    let st = null;
    try { st = item && fs.statSync(item.arquivo); } catch { /* sumiu */ }
    if (!st) { res.writeHead(404, cors); return res.end(); }
    const head = { ...cors, "Accept-Ranges": "bytes", "Content-Type": MIME[ext(item.arquivo)] || "application/octet-stream", "Cache-Control": "no-store" };
    const r = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
    let ini = 0, fim = st.size - 1, code = 200;
    if (r && (r[1] || r[2])) {
      ini = r[1] ? Number(r[1]) : Math.max(0, st.size - Number(r[2]));
      fim = r[1] && r[2] ? Math.min(Number(r[2]), st.size - 1) : st.size - 1;
      if (ini >= st.size) { res.writeHead(416, { ...head, "Content-Range": `bytes */${st.size}` }); return res.end(); }
      code = 206; head["Content-Range"] = `bytes ${ini}-${fim}/${st.size}`;
    }
    head["Content-Length"] = Math.max(0, fim - ini + 1);
    res.writeHead(code, head);
    if (req.method === "HEAD" || !st.size) return res.end();
    const s = fs.createReadStream(item.arquivo, { start: ini, end: fim });
    s.on("error", () => res.destroy()); res.on("close", () => s.destroy());
    s.pipe(res);
  });
  const servindo = new Promise((ok) => server.listen(0, "127.0.0.1", () => { base = `http://127.0.0.1:${server.address().port}/${token}/`; ok(); }));
  ctx.onStop(() => { server.close(); server.closeAllConnections(); });

  // ---------------------------------------------------------------- pôr na fila
  function juntar(lista, extra = {}) {
    const novos = []; let fora = 0;
    for (const p of lista || []) {
      const f = path.resolve(String(p));
      let ok = false;
      try { ok = fs.statSync(f).isFile() && [...AUDIO, ...VIDEO].includes(ext(f)); } catch { /* não existe */ }
      if (!ok) { fora++; continue; }
      const x = { id: crypto.randomBytes(8).toString("hex"), titulo: path.basename(f, path.extname(f)), arquivo: f, video: VIDEO.includes(ext(f)), criado: Date.now(), duracao: 0,
        idioma: extra.idioma || prefs.idioma, estado: "fila", canais: extra.canais || 1 };
      itens.unshift(x); novos.push(x.id);
      mudou(x);
    }
    andar();
    return { novos, fora };
  }
  ctx.handle("add-paths", (l) => juntar(l));
  ctx.handle("pick", async () => juntar(await ctx.host.openDialog({ title: "Escolher áudios ou vídeos para transcrever", properties: ["openFile", "multiSelections"],
    filters: [{ name: "Áudios e vídeos", extensions: [...AUDIO, ...VIDEO] }] })));
  ctx.handle("pick-library", async () => {
    if (!lib) throw new Error("Atualize a Central para usar a Mídia");
    return juntar(((await lib.pick({ kinds: ["audio", "video"], multi: true, title: "Transcrever da Mídia" })) || []).map((i) => i.path));
  });

  // ---------------------------------------------------------------- fila: um de cada vez
  let atual = null; // { id, sinal, ler }
  let falta = false; // esperando a pessoa baixar o motor
  let telaPronta = false, visivel = false;
  const esperas = new Set(); // ferramentas da IA esperando um item
  ctx.host.on("view-shown", () => { visivel = true; });
  ctx.host.on("view-hidden", () => { visivel = false; });

  async function andar() {
    if (atual || !telaPronta) return;
    const x = [...itens].reverse().find((i) => i.estado === "fila"); // a ordem em que entraram
    if (!x) { ctx.host.keepAlive(!!gravando).catch(() => {}); return; }
    const aborto = new AbortController();
    atual = { id: x.id, aborto };
    try {
      const est = await motor.estado(), qualidade = prefs.qualidade || (est.modelos.find((m) => m.pronto) || {}).id;
      if (!est.programa || !est.modelos.some((m) => m.id === qualidade && m.pronto)) {
        falta = true; atual = null; ctx.emit("precisa-motor", est);
        for (const e of [...esperas]) e(x);
        return;
      }
      falta = false;
      ctx.host.keepAlive(true, "transcrevendo").catch(() => {});
      await processar(x, qualidade, aborto.signal);
      Object.assign(x, { estado: "pronto", erro: "" });
    } catch (e) {
      if (e.cancelado) Object.assign(x, { estado: "parado", erro: "" });
      else { Object.assign(x, { estado: "erro", erro: e.message }); ctx.log("transcrever", e); }
    }
    fs.rmSync(path.join(TRABALHO, x.id), { recursive: true, force: true });
    atual = null;
    if (itens.includes(x)) mudou(x);
    for (const e of [...esperas]) e(x);
    if (prefs.notificar && !visivel && ["pronto", "erro"].includes(x.estado)) ctx.host.notify(x.estado === "pronto" ? "Transcrição pronta" : "A transcrição falhou", x.titulo).catch(() => {});
    andar();
  }

  async function processar(x, qualidade, sinal) {
    if (!fs.existsSync(x.arquivo)) throw new Error("O arquivo não está mais no lugar");
    const dir = path.join(TRABALHO, x.id);
    fs.mkdirSync(dir, { recursive: true });
    Object.assign(x, { estado: "lendo", erro: "", qualidade }); mudou(x);
    ctx.emit("ao-vivo", { id: x.id, limpar: true });
    const wav = path.join(dir, "audio.wav");
    await servindo;
    x.duracao = await new Promise((ok, no) => {
      sinal.addEventListener("abort", () => { ctx.emit("ler-parar", x.id); no(Object.assign(new Error("Cancelado"), { cancelado: true })); });
      atual.ler = { ok, no, fd: fs.openSync(wav, "w"), pedir: () => ctx.emit("ler", { id: x.id, url: base + x.id, canais: x.canais }) };
      atual.ler.pedir();
    }).finally(() => { if (atual.ler) fs.closeSync(atual.ler.fd); atual.ler = null; });
    const volume = x.canais === 2 ? await separarCanais(wav) : null;
    x.estado = "transcrevendo"; mudou(x);
    let ultimo = 0;
    const json = await motor.transcrever({ dir, qualidade, idioma: x.idioma, termos: prefs.termos, vad: !x.semDetector, sinal,
      avanco: (v) => { if (Date.now() - ultimo > 250 || v >= 1) { ultimo = Date.now(); ctx.emit("avanco", { id: x.id, v }); } },
      aoVivo: (t) => ctx.emit("ao-vivo", { id: x.id, trecho: t }) });
    const lista = L.lerWhisper(json);
    if (volume) { L.quemFalou(lista, volume, PASSO); x.nomes = x.nomes || [ctx.t("Eu"), ctx.t("Outros")]; }
    x.falado = (json.result && json.result.language) || x.idioma;
    x.vazio = !lista.length;
    writeJson(textoDe(x.id), { trechos: lista });
  }

  // gravação da reunião: canal esquerdo é o microfone, direito é o som do PC. Vira mono para o Whisper e sobra o volume de cada um.
  async function separarCanais(wav) {
    const tmp = wav + ".2";
    fs.renameSync(wav, tmp);
    const fd = fs.openSync(tmp, "r"), out = fs.openSync(wav, "w"), volume = [];
    try {
      const { inicio, tamanho } = dadosDoWav(fd);
      const quadros = Math.floor(tamanho / 4), POR = Math.round(16000 * PASSO), bloco = Buffer.alloc(POR * 4 * 50);
      fs.writeSync(out, cabecalhoWav(quadros), 0, 44, 0);
      for (let feito = 0; feito < quadros;) {
        const n = Math.floor(fs.readSync(fd, bloco, 0, Math.min(bloco.length, (quadros - feito) * 4), inicio + feito * 4) / 4);
        if (!n) break;
        const mono = Buffer.alloc(n * 2);
        for (let i = 0; i < n; i += POR) {
          let a = 0, b = 0;
          for (let j = i; j < Math.min(n, i + POR); j++) {
            const e = bloco.readInt16LE(j * 4), d = bloco.readInt16LE(j * 4 + 2);
            a += e * e; b += d * d;
            mono.writeInt16LE(Math.max(-32768, Math.min(32767, e + d)), j * 2);
          }
          volume.push([a, b]);
        }
        fs.writeSync(out, mono, 0, mono.length, 44 + feito * 2);
        feito += n;
        await new Promise(setImmediate);
      }
    } finally { fs.closeSync(fd); fs.closeSync(out); fs.rmSync(tmp, { force: true }); }
    return volume;
  }

  const doAtual = (id) => { if (!atual || atual.id !== id || !atual.ler) throw new Error("Cancelado"); return atual.ler; };
  ctx.handle("ler-dados", (id, dados, pos) => {
    const l = doAtual(id), b = Buffer.from(dados.buffer || dados, dados.byteOffset || 0, dados.byteLength);
    for (let n = 0; n < b.length;) n += fs.writeSync(l.fd, b, n, b.length - n, pos + n);
    return true;
  });
  ctx.handle("ler-fim", (id, duracao) => { doAtual(id).ok(Number(duracao) || 0); return true; });
  ctx.handle("ler-erro", (id, msg) => { doAtual(id).no(new Error(msg)); return true; });
  ctx.handle("parar", (id) => {
    const x = achar(id);
    if (atual && atual.id === id) atual.aborto.abort();
    else if (x.estado === "fila") { x.estado = "parado"; mudou(x); }
    return true;
  });
  ctx.handle("refazer", async (id, opcoes = {}) => {
    const x = achar(id);
    if (atual && atual.id === id) throw new Error("Esta transcrição está em andamento");
    if (x.editado) {
      const r = await ctx.host.messageBox({ type: "warning", message: "Transcrever de novo?", detail: "O texto que você corrigiu será trocado pelo novo.", buttons: ["Transcrever de novo", "Cancelar"], defaultId: 1, cancelId: 1 });
      if (r !== 0) return false;
    }
    if (opcoes.idioma) x.idioma = opcoes.idioma;
    Object.assign(x, { estado: "fila", erro: "", editado: false, semDetector: !!opcoes.semDetector }); mudou(x);
    andar();
    return true;
  });
  ctx.onStop(() => { if (atual) atual.aborto.abort(); if (baixando) baixando.abort(); });

  // ---------------------------------------------------------------- ler, corrigir e apagar
  ctx.handle("abrir", async (id) => { await servindo; return { item: publico(achar(id)), trechos: trechos(id), url: base + id }; });
  ctx.handle("salvar", (id, m) => {
    const x = achar(id);
    if (typeof m.titulo === "string" && m.titulo.trim()) x.titulo = m.titulo.trim().slice(0, 200);
    if (Array.isArray(m.nomes) && m.nomes.length === 2) x.nomes = m.nomes.map((n) => String(n).slice(0, 60));
    if (Array.isArray(m.trechos) && !["lendo", "transcrevendo"].includes(x.estado)) { writeJson(textoDe(id), { trechos: m.trechos }); x.editado = true; x.vazio = !m.trechos.length; }
    guardar();
    return publico(x);
  });
  ctx.handle("apagar", async (id) => {
    const x = achar(id);
    if (x.estado === "pronto") {
      const r = await ctx.host.messageBox({ type: "warning", message: "Apagar esta transcrição?", detail: "O texto será apagado. O áudio ou vídeo original continua no PC.", buttons: ["Apagar", "Cancelar"], defaultId: 1, cancelId: 1 });
      if (r !== 0) return false;
    }
    itens = itens.filter((i) => i !== x);
    if (atual && atual.id === id) atual.aborto.abort();
    guardar();
    for (const f of [textoDe(id), textoDe(id) + ".bak"]) fs.rmSync(f, { force: true });
    return true;
  });
  ctx.handle("mostrar", (id) => ctx.host.showItem(achar(id).arquivo));

  // ---------------------------------------------------------------- texto e legenda em arquivo
  const FORMATOS = { txt: "Texto", srt: "Legenda SRT", vtt: "Legenda VTT" };
  const seguro = (s) => String(s || "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "").slice(0, 150) || "transcricao";
  function conteudo(x, formato) {
    const t = trechos(x.id);
    if (!t.length) throw new Error("Esta transcrição está vazia");
    if (formato === "txt") return L.txt(t, { horarios: prefs.horarios, nomes: x.nomes });
    return L[formato](t, { colunas: prefs.colunas });
  }
  ctx.handle("exportar", async (id, formato) => {
    const x = achar(id);
    if (!FORMATOS[formato]) throw new Error("Formato desconhecido");
    const dados = conteudo(x, formato);
    let dir = path.dirname(x.arquivo);
    if (!fs.existsSync(dir)) dir = prefs.gravacoes;
    const f = await ctx.host.saveDialog({ title: "Salvar a transcrição", defaultPath: path.join(dir, `${seguro(x.titulo)}.${formato}`), filters: [{ name: FORMATOS[formato], extensions: [formato] }] });
    if (!f) return null;
    writeFile(f, (formato === "vtt" ? "" : "\ufeff") + dados); // com BOM, os players e o Bloco de Notas acertam os acentos
    return f;
  });
  ctx.handle("copiar", (id) => conteudo(achar(id), "txt"));

  // O Vídeo lê a legenda que está ao lado do vídeo, com o mesmo nome
  const temVideo = async () => (ctx.host.openers ? (await ctx.host.openers("video")).some((o) => o.id === "video") : false);
  ctx.handle("levar-ao-video", async (id) => {
    const x = achar(id), dados = "\ufeff" + conteudo(x, "srt"), f = x.arquivo.replace(/\.[^.\\/]+$/, "") + ".srt";
    if (!fs.existsSync(x.arquivo)) throw new Error("O arquivo não está mais no lugar");
    if (fs.existsSync(f) && fs.readFileSync(f, "utf8") !== dados && x.legenda !== f) {
      const r = await ctx.host.messageBox({ type: "question", message: "Trocar a legenda que já existe?", detail: path.basename(f), buttons: ["Trocar", "Cancelar"], defaultId: 1, cancelId: 1 });
      if (r !== 0) return false;
    }
    try { writeFile(f, dados); } catch { throw new Error("Não deu para gravar a legenda na pasta do vídeo"); }
    x.legenda = f; guardar();
    await ctx.host.openIn("video", { path: x.arquivo, title: x.titulo });
    return true;
  });

  // ---------------------------------------------------------------- gravar reunião (a tela grava; aqui vai para o disco pedaço a pedaço)
  let gravando = null;
  ctx.handle("gravar-inicio", async ({ som, canais }) => {
    if (gravando) throw new Error("Já existe uma gravação em andamento");
    fs.mkdirSync(prefs.gravacoes, { recursive: true });
    const d = new Date(), n = (v) => String(v).padStart(2, "0");
    const nome = `${ctx.t("Gravação")} ${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())} ${n(d.getHours())}h${n(d.getMinutes())}`;
    let f = path.join(prefs.gravacoes, nome + ".ogg");
    for (let i = 2; fs.existsSync(f); i++) f = path.join(prefs.gravacoes, `${nome} (${i}).ogg`);
    gravando = { arquivo: f, fd: fs.openSync(f, "wx"), canais: canais === 2 ? 2 : 1, tamanho: 0 };
    await ctx.host.keepAlive(true, "gravando").catch(() => {});
    if (som) await ctx.host.setCaptureSource({ id: "", audio: true });
    return f;
  });
  ctx.handle("gravar-dados", (dados, pos) => {
    if (!gravando) throw new Error("Nenhuma gravação em andamento");
    const b = Buffer.from(dados.buffer || dados, dados.byteOffset || 0, dados.byteLength);
    for (let n = 0; n < b.length;) n += fs.writeSync(gravando.fd, b, n, b.length - n, pos + n);
    gravando.tamanho = Math.max(gravando.tamanho, pos + b.length);
    return true;
  });
  function fecharGravacao(guardarArquivo) {
    const g = gravando;
    if (!g) return null;
    gravando = null;
    fs.closeSync(g.fd);
    if (!guardarArquivo || !g.tamanho) { fs.rmSync(g.arquivo, { force: true }); andar(); return null; }
    if (lib) lib.add([{ path: g.arquivo, title: path.basename(g.arquivo, ".ogg"), sub: ctx.t("Gravação"), tags: ["transcricao"] }]).catch((e) => ctx.log("mídia", e));
    return juntar([g.arquivo], { canais: g.canais }).novos[0];
  }
  ctx.handle("gravar-fim", (ok) => fecharGravacao(ok));
  ctx.onStop(() => { if (gravando) { fs.closeSync(gravando.fd); gravando = null; } }); // o que já foi gravado fica na pasta

  // ---------------------------------------------------------------- motor e ajustes
  let baixando = null;
  ctx.handle("motor", () => motor.estado());
  ctx.handle("instalar", async (o) => {
    if (baixando) throw new Error("Já há um download em andamento");
    if (o.trocar && atual) throw new Error("Espere a transcrição terminar para trocar o motor");
    baixando = new AbortController();
    let t = 0;
    try {
      await motor.instalar(o, { sinal: baixando.signal, avanco: (a) => { if (Date.now() - t > 200) { t = Date.now(); ctx.emit("baixando", a); } } });
      if (o.modelo) ajustar({ qualidade: o.modelo });
    } catch (e) { if (baixando.signal.aborted) return null; throw e; }
    finally { baixando = null; ctx.emit("baixando", null); }
    andar();
    return motor.estado();
  });
  ctx.handle("instalar-parar", () => { if (baixando) baixando.abort(); return true; });
  ctx.handle("apagar-modelo", (id) => { if (atual) throw new Error("Espere a transcrição terminar"); motor.apagarModelo(id); return motor.estado(); });
  function ajustar(m) {
    for (const k of Object.keys(m || {})) if (k in PADRAO) prefs[k] = m[k];
    writeJson(PREFS, prefs, 1);
    return prefs;
  }
  ctx.handle("prefs", (m) => (m ? ajustar(m) : prefs));
  ctx.handle("pasta-gravacoes", async () => {
    const d = await ctx.host.openDialog({ title: "Onde guardar as gravações", defaultPath: prefs.gravacoes, properties: ["openDirectory", "createDirectory"] });
    return d && d[0] ? ajustar({ gravacoes: d[0] }) : prefs;
  });

  // ---------------------------------------------------------------- tela, "Abrir no Transcrição" e IA
  let chamar = [];
  ctx.handle("ui-ready", async () => {
    // tela recarregada (troca de idioma): a leitura recomeça; a gravação que estava aberta é guardada
    if (gravando) fecharGravacao(true);
    telaPronta = true;
    const c = chamar; chamar = [];
    c.forEach((f) => f());
    if (atual && atual.ler) atual.ler.pedir(); else andar();
    return { prefs, itens: itens.map(publico), midia: !!lib, video: await temVideo(), motor: await motor.estado(), falta: falta || itens.some((i) => i.estado === "fila") && !atual, linux: process.platform === "linux" };
  });
  async function abrirTela() {
    if (telaPronta) return;
    const espera = new Promise((ok, no) => { chamar.push(ok); setTimeout(() => no(new Error("A tela da Transcrição não abriu")), 20000); });
    await ctx.host.focus();
    await espera;
  }
  ctx.host.on("open-file", (f) => { const r = juntar([f.path]); if (r.novos[0]) ctx.emit("mostrar", r.novos[0]); });

  ctx.handle("tool:list_transcriptions", () => itens.map((x) => ({ id: x.id, title: x.titulo, state: x.estado, error: x.erro || undefined, duration: L.curto(x.duracao || 0), language: x.falado || x.idioma, date: new Date(x.criado).toISOString(), file: x.arquivo })));
  const PARTE = 24000;
  function ler(x, parte = 1) {
    if (x.estado !== "pronto") return { id: x.id, title: x.titulo, state: x.estado, error: x.erro || undefined };
    const t = trechos(x.id), texto = t.length ? L.txt(t, { horarios: true, nomes: x.nomes }) : "", partes = [];
    let p = "";
    for (const par of texto.split("\n\n")) { if (p && p.length + par.length > PARTE) { partes.push(p); p = ""; } p += (p ? "\n\n" : "") + par; }
    partes.push(p);
    const n = Math.min(partes.length, Math.max(1, Number(parte) || 1));
    return { id: x.id, title: x.titulo, duration: L.curto(x.duracao), part: n, parts: partes.length, text: partes[n - 1] };
  }
  ctx.handle("tool:get_transcript", (a) => ler(achar(String(a.id || "")), a.part));
  ctx.handle("tool:transcribe_file", async (a) => {
    await abrirTela();
    const { novos } = juntar([a.path], { idioma: /^[a-z]{2,3}$/.test(a.language || "") ? a.language : undefined });
    if (!novos.length) throw new Error("Arquivo não encontrado ou formato não suportado");
    const x = achar(novos[0]);
    // a Central espera no máximo 5 minutos por uma ferramenta
    await new Promise((ok) => {
      const fim = () => { clearTimeout(t); esperas.delete(ver); ok(); }, ver = (y) => { if (y === x) fim(); }, t = setTimeout(fim, 4.5 * 60000);
      esperas.add(ver);
    });
    if (falta) return { id: x.id, state: "fila", note: "Falta baixar o motor de transcrição. Peça para a pessoa abrir o app Transcrição e escolher a qualidade." };
    return ler(x);
  });
};

// ---------------------------------------------------------------- WAV
function dadosDoWav(fd) {
  const total = fs.fstatSync(fd).size, h = Buffer.alloc(8);
  for (let p = 12; p + 8 <= total;) {
    fs.readSync(fd, h, 0, 8, p);
    const n = h.readUInt32LE(4);
    if (h.toString("latin1", 0, 4) === "data") return { inicio: p + 8, tamanho: Math.min(n || Infinity, total - p - 8) };
    p += 8 + n + (n & 1);
  }
  throw new Error("O som não pôde ser lido");
}
function cabecalhoWav(quadros) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + quadros * 2, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(quadros * 2, 40);
  return h;
}
