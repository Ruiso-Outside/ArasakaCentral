// Transcrição · o motor: whisper.cpp (programa pronto do projeto oficial, baixado uma vez) e os modelos do Whisper.
// Se a IA local já tiver o Whisper instalado, o programa e os modelos dela são usados, sem baixar de novo.
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn, execFile } = require("child_process");
const { StringDecoder } = require("string_decoder");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const { readJson } = require("./safe-file");

const WIN = process.platform === "win32";
const EXE = WIN ? ["whisper-cli.exe", "main.exe"] : ["whisper-cli"];
const HF = "https://huggingface.co/";
// da melhor para a mais leve; os mesmos arquivos que a IA local usa
const MODELOS = [
  { id: "maxima", nome: "Máxima", arquivo: "ggml-large-v3-turbo-q5_0.bin", mb: 550 },
  { id: "equilibrada", nome: "Equilibrada", arquivo: "ggml-small-q8_0.bin", mb: 250 },
  { id: "rapida", nome: "Rápida", arquivo: "ggml-base-q8_0.bin", mb: 80 },
];
const VAD = "ggml-silero-v6.2.0.bin"; // detector de fala: pula silêncio e música, onde o Whisper inventa texto
const urlDe = (arquivo) => (arquivo === VAD ? `${HF}ggml-org/whisper-vad/resolve/main/${VAD}` : `${HF}ggerganov/whisper.cpp/resolve/main/${arquivo}`);
const cancelado = () => Object.assign(new Error("Cancelado"), { cancelado: true });

function achar(dir, nomes, nivel = 0) {
  let l = [];
  try { l = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const n of nomes) { const f = l.find((e) => !e.isDirectory() && e.name.toLowerCase() === n); if (f) return path.join(dir, f.name); }
  if (nivel < 4) for (const e of l) if (e.isDirectory()) { const f = achar(path.join(dir, e.name), nomes, nivel + 1); if (f) return f; }
  return null;
}
const rodar = (cmd, args, opts = {}) => new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout: 20000, maxBuffer: 8e6, ...opts }, (e, out, err) => ok({ erro: e, texto: String(out || "") + String(err || "") })));

module.exports = (dataDir, log = () => {}) => {
  const PROG = path.join(dataDir, "motor"), MOD = path.join(dataDir, "modelos");

  // pasta da IA local (escolhida pela pessoa e guardada no config.json dela)
  function iaLocal() {
    const cfg = path.join(process.env.APPDATA || process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "LLM Local", "config.json");
    let home = "";
    try { home = JSON.parse(fs.readFileSync(cfg, "utf8").replace(/^\uFEFF/, "")).homeDir || ""; } catch { /* sem a IA local */ }
    return home ? { prog: path.join(home, "engine", "whisper"), mod: path.join(home, "models", "whisper") } : null;
  }

  function programa() {
    for (const [dir, de] of [[PROG, "aqui"], [(iaLocal() || {}).prog, "ia"]]) {
      const exe = dir && achar(dir, EXE);
      if (!exe) continue;
      let v = "";
      try { v = de === "ia" ? fs.readFileSync(path.join(dir, "version.txt"), "utf8").trim() : readJson(path.join(dir, "versao.json"), {}).pacote || ""; } catch { /* sem o arquivo de versão */ }
      return { exe, de, placa: /cuda/i.test(v), versao: v };
    }
    return null;
  }
  function modelo(arquivo) {
    for (const d of [MOD, (iaLocal() || {}).mod]) {
      if (!d) continue;
      for (const f of [path.join(d, arquivo), path.join(d, "vad", arquivo)]) if (fs.existsSync(f)) return f;
    }
    return null;
  }

  let gpu; // { nome, cuda } ou null
  async function placa() {
    if (gpu !== undefined) return gpu;
    const nome = await rodar("nvidia-smi", ["--query-gpu=name", "--format=csv,noheader"]);
    if (nome.erro || !nome.texto.trim()) return (gpu = null);
    const m = /CUDA[^:\n]*Version:\s*([\d.]+)/i.exec((await rodar("nvidia-smi", [])).texto);
    return (gpu = { nome: nome.texto.trim().split("\n")[0].trim(), cuda: m ? parseFloat(m[1]) : 0 });
  }
  async function estado() {
    const p = programa(), g = WIN ? await placa() : null;
    return { programa: p && { de: p.de, placa: p.placa, versao: p.versao }, gpu: g && g.nome,
      modelos: MODELOS.map((m) => ({ ...m, pronto: !!modelo(m.arquivo) })), sugerido: g || os.cpus().length >= 16 ? "maxima" : "equilibrada" };
  }

  // ---------------------------------------------------------------- baixar
  const CAB = { "User-Agent": "central-transcricao" };
  async function sha256(file) { const h = crypto.createHash("sha256"); await pipeline(fs.createReadStream(file), h); return h.digest("hex"); }

  // continua de onde parou e só vale quando o SHA-256 informado pela origem confere
  async function baixar({ url, dest, sha, tamanho }, { sinal, avanco }) {
    if (fs.existsSync(dest)) return;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (!sha && url.startsWith(HF)) {
      const r = await fetch(url, { method: "HEAD", redirect: "manual", headers: CAB, signal: sinal });
      sha = (/^"?([0-9a-f]{64})"?$/.exec(r.headers.get("x-linked-etag") || "") || [])[1];
      tamanho = Number(r.headers.get("x-linked-size")) || tamanho;
    }
    if (!sha) throw new Error("O site não informou a conferência do arquivo. Tente de novo mais tarde.");
    const tmp = dest + ".parcial";
    for (let tentativa = 0; ; tentativa++) {
      let tem = 0;
      try { tem = fs.statSync(tmp).size; } catch { /* do começo */ }
      if (tamanho && tem >= tamanho) break;
      try {
        const r = await fetch(url, { headers: { ...CAB, ...(tem ? { Range: `bytes=${tem}-` } : {}) }, signal: sinal });
        if (!r.ok) throw new Error(`O site respondeu ${r.status}`);
        if (r.status !== 206) tem = 0;
        const total = tamanho || tem + Number(r.headers.get("content-length") || 0);
        const corpo = Readable.fromWeb(r.body);
        corpo.on("data", (c) => { tem += c.length; avanco(tem, total); });
        await pipeline(corpo, fs.createWriteStream(tmp, { flags: r.status === 206 ? "a" : "w" }), { signal: sinal });
        break;
      } catch (e) {
        if (sinal && sinal.aborted) throw cancelado();
        if (e.code === "ENOSPC") throw new Error("Não há espaço no disco para baixar");
        if (tentativa >= 4) throw new Error(`O download não terminou: ${e.message}`);
        await new Promise((ok) => setTimeout(ok, 1500 * (tentativa + 1)));
      }
    }
    if ((await sha256(tmp)) !== sha) { fs.rmSync(tmp, { force: true }); throw new Error("O arquivo baixado veio com defeito. Tente de novo."); }
    fs.renameSync(tmp, dest);
  }

  // pacote certo do Release do whisper.cpp para este PC
  function escolherPacote(assets, { placa: usarPlaca, cuda }) {
    const nome = (re) => assets.filter((a) => re.test(a.name));
    if (!WIN) return nome(process.arch === "arm64" ? /^whisper-bin-ubuntu-arm64\.tar\.gz$/ : /^whisper-bin-ubuntu-x64\.tar\.gz$/)[0];
    if (process.arch === "arm64") return nome(/^whisper-bin-win-cpu-arm64\.zip$/)[0] || nome(/^whisper-bin-x64\.zip$/)[0];
    if (usarPlaca) {
      const v = (a) => parseFloat(/cuda-(\d+\.\d+)/.exec(a.name)[1]);
      const servem = nome(/^whisper-bin-win-cuda-\d+\.\d+[\d.]*-x64\.zip$/).filter((a) => !cuda || v(a) <= cuda).sort((a, b) => v(b) - v(a));
      if (servem.length) return servem[0];
      throw new Error("Não há versão do motor para o driver desta placa. Atualize o driver da NVIDIA ou use o processador.");
    }
    return nome(/^whisper-bin-x64\.zip$/)[0];
  }

  async function instalarPrograma(usarPlaca, { sinal, avanco }) {
    const r = await fetch("https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=10", { headers: { ...CAB, Accept: "application/vnd.github+json" }, signal: sinal });
    if (!r.ok) throw new Error(`O GitHub respondeu ${r.status}. Tente de novo em alguns minutos.`);
    const g = usarPlaca ? await placa() : null;
    let rel, a, erro;
    for (rel of await r.json()) { // o último Release pode ainda estar sem os arquivos
      if (rel.draft || rel.prerelease) continue;
      try { a = escolherPacote(rel.assets || [], { placa: usarPlaca, cuda: g && g.cuda }); } catch (e) { erro = erro || e; }
      if (a) break;
    }
    if (!a) throw erro || new Error("O whisper.cpp não publicou o programa para este sistema");
    const pacote = path.join(dataDir, "baixando", a.name);
    await baixar({ url: a.browser_download_url, dest: pacote, sha: (/^sha256:([0-9a-f]{64})$/.exec(a.digest || "") || [])[1], tamanho: a.size }, { sinal, avanco });
    const novo = PROG + ".novo";
    fs.rmSync(novo, { recursive: true, force: true }); fs.mkdirSync(novo, { recursive: true });
    const tar = WIN ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
    const x = await rodar(tar, ["-xf", pacote, "-C", novo], { timeout: 300000 });
    const exe = achar(novo, EXE);
    if (x.erro || !exe) throw new Error("Não deu para abrir o pacote do motor");
    if (!(await opcoes(exe)).size) throw new Error("O motor baixado não abriu neste PC");
    fs.writeFileSync(path.join(novo, "versao.json"), JSON.stringify({ pacote: `${rel.tag_name} (${a.name})` }));
    fs.rmSync(PROG, { recursive: true, force: true });
    fs.renameSync(novo, PROG);
    fs.rmSync(path.join(dataDir, "baixando"), { recursive: true, force: true });
  }

  // instala só o que falta. avanco({ etapa, feito, total })
  async function instalar({ modelo: id, placa: usarPlaca, trocar }, { sinal, avanco }) {
    const m = MODELOS.find((x) => x.id === id);
    if (id && !m) throw new Error("Qualidade desconhecida");
    const etapa = (nome) => ({ sinal, avanco: (feito, total) => avanco({ etapa: nome, feito, total }) });
    if (trocar || !programa()) { avanco({ etapa: "motor", feito: 0, total: 0 }); await instalarPrograma(!!usarPlaca, etapa("motor")); }
    if (!modelo(VAD)) await baixar({ url: urlDe(VAD), dest: path.join(MOD, "vad", VAD) }, etapa("motor"));
    if (m && !modelo(m.arquivo)) { avanco({ etapa: "modelo", feito: 0, total: 0 }); await baixar({ url: urlDe(m.arquivo), dest: path.join(MOD, m.arquivo) }, etapa("modelo")); }
  }
  function apagarModelo(id) {
    const m = MODELOS.find((x) => x.id === id);
    if (m) fs.rmSync(path.join(MOD, m.arquivo), { force: true }); // os da IA local não são mexidos
  }

  // ---------------------------------------------------------------- transcrever
  const ajuda = new Map();
  async function opcoes(exe) {
    const k = exe + fs.statSync(exe).mtimeMs;
    if (!ajuda.has(k)) ajuda.set(k, new Set((await rodar(exe, ["--help"], { cwd: path.dirname(exe) })).texto.match(/--[a-z-]+/g) || []));
    return ajuda.get(k);
  }
  // O programa do Windows não abre caminhos com acento: os arquivos são passados pelo caminho relativo à pasta do trabalho
  // e, se ainda assim houver acento, por uma segunda entrada (hard link) para o mesmo arquivo ali dentro.
  function caminho(file, dir) {
    let r = path.relative(dir, file) || file;
    if (WIN && /[^\x20-\x7e]/.test(r)) { r = path.basename(file); const l = path.join(dir, r); if (!fs.existsSync(l)) { try { fs.linkSync(file, l); } catch { fs.copyFileSync(file, l); } } }
    return r;
  }

  // dir: pasta do trabalho com o audio.wav (16 kHz, mono). Devolve o JSON do Whisper.
  async function transcrever({ dir, qualidade, idioma, termos, vad = true, sinal, avanco, aoVivo }) {
    const p = programa(), m = MODELOS.find((x) => x.id === qualidade), arq = m && modelo(m.arquivo);
    if (!p || !arq) throw Object.assign(new Error("Falta baixar o motor de transcrição"), { semMotor: true });
    const tem = await opcoes(p.exe), detector = vad && modelo(VAD);
    const saida = path.join(dir, "saida.json");
    fs.rmSync(saida, { force: true });
    const nucleos = os.cpus().length;
    const args = ["-m", caminho(arq, dir), "-f", "audio.wav", "-l", idioma || "auto", "-ojf", "-of", "saida", "-pp",
      "-t", String(Math.min(8, Math.max(2, Math.floor(nucleos / 2))))];
    if (detector && tem.has("--vad") && tem.has("--vad-model")) args.push("--vad", "--vad-model", caminho(detector, dir));
    if (tem.has("--suppress-nst")) args.push("--suppress-nst");
    const guia = String(termos || "").replace(/\s+/g, " ").trim().slice(0, 600);
    if (guia) { args.push("--prompt", guia); if (tem.has("--carry-initial-prompt")) args.push("--carry-initial-prompt"); }
    else args.push("-mc", "0"); // sem o texto anterior como dica, um erro não se repete pelo resto da gravação
    let cmd = args;
    if (guia) { fs.writeFileSync(path.join(dir, "args.txt"), args.join("\n") + "\n"); cmd = ["@args.txt"]; } // acentos: o programa lê UTF-8 do arquivo, não da linha de comando
    log("whisper", p.versao, args.join(" "));

    const fala = []; // partes com fala que o detector achou: [início colado, fim colado, início no arquivo] (veja legendas.js)
    await new Promise((ok, no) => {
      const env = { ...process.env, ...(WIN ? {} : { LD_LIBRARY_PATH: [path.dirname(p.exe), process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") }) };
      const proc = spawn(p.exe, cmd, { cwd: dir, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env });
      try { os.setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* sem permissão */ }
      const parar = () => proc.kill();
      if (sinal) sinal.addEventListener("abort", parar);
      const linhas = (fluxo, fn) => { const d = new StringDecoder("utf8"); let r = ""; fluxo.on("data", (c) => { const l = (r + d.write(c)).split(/[\r\n]+/); r = l.pop(); l.forEach(fn); }); };
      const fim = [];
      linhas(proc.stdout, (l) => {
        const x = /^\[(\d+):(\d+):(\d+\.\d+) --> (\d+):(\d+):(\d+\.\d+)\]\s*(.*)$/.exec(l);
        if (x && x[7].trim()) aoVivo({ s: x[1] * 3600 + x[2] * 60 + +x[3], e: x[4] * 3600 + x[5] * 60 + +x[6], t: x[7].trim() });
      });
      linhas(proc.stderr, (l) => {
        const f = /vad_segment_info: orig_start: ([\d.]+), orig_end: [\d.]+, vad_start: ([\d.]+), vad_end: ([\d.]+)/.exec(l);
        if (f) return void fala.push([+f[2], +f[3], +f[1]]);
        const x = /progress\s*=\s*(\d+)%/.exec(l); if (x) avanco(Number(x[1]) / 100); else if (l.trim()) { fim.push(l.trim()); if (fim.length > 12) fim.shift(); }
      });
      proc.on("error", (e) => no(new Error(`O motor não abriu: ${e.message}`)));
      proc.on("close", (code) => {
        if (sinal) sinal.removeEventListener("abort", parar);
        if (sinal && sinal.aborted) return no(cancelado());
        if (code === 0 && fs.existsSync(saida)) return ok();
        log("whisper falhou", code, fim.join(" | "));
        no(new Error(/alloc|out of memory/i.test(fim.join(" ")) ? "Faltou memória para esta qualidade. Escolha uma mais leve nos Ajustes." : `O motor parou no meio (código ${code})`));
      });
    });
    // um caractere cortado no meio não pode perder a transcrição inteira
    return { ...JSON.parse(fs.readFileSync(saida, "utf8")), fala };
  }

  return { estado, instalar, apagarModelo, transcrever, placa, escolherPacote, baixar, MODELOS };
};
