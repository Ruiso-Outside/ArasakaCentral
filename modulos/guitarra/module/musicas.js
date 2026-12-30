// As músicas da pessoa: cópias dos arquivos de tablatura e o que foi treinado em cada uma.
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");
const { readJson, writeJson } = require("./safe-file");

const TIPOS = ["gp", "gp3", "gp4", "gp5", "gpx", "musicxml", "mxl"];
const tipoDe = (p) => { const e = path.extname(p).slice(1).toLowerCase(); return TIPOS.includes(e) ? e : null; };
const LIMITE = 30 * 1024 * 1024;

function criarMusicas(dir) {
  const pasta = path.join(dir, "musicas"), INDICE = path.join(dir, "musicas.json");
  let lista = readJson(INDICE, []);
  if (!Array.isArray(lista)) lista = [];
  const salvar = () => writeJson(INDICE, lista, 1);
  const achar = (id) => { const m = lista.find((x) => x.id === id); if (!m) throw new Error("Essa música não está mais na lista"); return m; };
  const arquivo = (m) => path.join(pasta, `${m.id}.${m.tipo}`);
  return {
    lista: () => lista,
    adicionar(origem) {
      const tipo = tipoDe(origem);
      if (!tipo) throw new Error("Este arquivo não é de tablatura. Use Guitar Pro (.gp, .gpx, .gp5, .gp4, .gp3) ou MusicXML");
      if (fs.statSync(origem).size > LIMITE) throw new Error("O arquivo é grande demais para ser uma tablatura");
      const dados = fs.readFileSync(origem);
      const marca = crypto.createHash("sha256").update(dados).digest("hex");
      const igual = lista.find((x) => x.marca === marca);
      if (igual) return { ...igual, repetida: true };
      const m = { id: crypto.randomBytes(6).toString("hex"), tipo, marca, titulo: path.basename(origem, path.extname(origem)).replace(/[_]+/g, " ").trim(), artista: "", nova: true, quando: Date.now() };
      fs.mkdirSync(pasta, { recursive: true });
      fs.writeFileSync(arquivo(m), dados);
      lista = [m, ...lista]; salvar();
      return m;
    },
    ler: (id) => new Uint8Array(fs.readFileSync(arquivo(achar(id)))),
    // o que a leitura do arquivo descobriu, ou a escolha da faixa
    completar(id, { titulo, artista, cordas, faixa, duracao }) {
      const m = achar(id);
      if (titulo) m.titulo = String(titulo).slice(0, 200);
      if (artista != null) m.artista = String(artista).slice(0, 200);
      if (Array.isArray(cordas)) m.cordas = cordas.slice(0, 8).map(Number);
      if (faixa != null) m.faixa = Number(faixa);
      if (duracao) m.duracao = Number(duracao);
      delete m.nova; salvar();
      return m;
    },
    remover(id) { const m = achar(id); lista = lista.filter((x) => x !== m); salvar(); fs.rmSync(arquivo(m), { force: true }); },
  };
}

// A pessoa pode ter levado os Downloads para outro disco: vale o que o sistema diz
const rodar = (exe, args) => new Promise((ok) => execFile(exe, args, { windowsHide: true, timeout: 8000, encoding: "utf8" }, (e, out) => ok(e ? "" : out)));
async function downloads() {
  let p = "";
  if (process.platform === "win32") {
    const reg = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe");
    const m = /REG_(?:EXPAND_)?SZ\s+(.+)/.exec(await rodar(reg, ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders", "/v", "{374DE290-123F-4565-9164-39C4925E467B}"]));
    if (m) p = m[1].trim().replace(/%([^%]+)%/g, (t, v) => process.env[v] || t);
  } else p = (await rodar("xdg-user-dir", ["DOWNLOAD"])).trim();
  const casa = os.homedir();
  for (const c of [p, path.join(casa, "Downloads")]) if (c && path.resolve(c) !== path.resolve(casa) && fs.existsSync(c)) return c;
  return null;
}

// Depois de "Procurar", espera a tablatura cair na pasta de Downloads. Só olha nomes novos e para sozinho
function vigiar(pasta, aoChegar, { cada = 1500, por = 20 * 60000 } = {}) {
  const ver = () => { const r = new Map(); try { for (const n of fs.readdirSync(pasta)) if (tipoDe(n)) { const s = fs.statSync(path.join(pasta, n)); if (s.isFile()) r.set(n, `${s.size}:${s.mtimeMs}`); } } catch { /* pasta sumiu */ } return r; };
  let antes = ver();
  const vistos = new Map(antes), fim = Date.now() + por;
  const relogio = setInterval(() => {
    const agora = ver();
    for (const [n, marca] of agora) if (vistos.get(n) !== marca && antes.get(n) === marca && !marca.startsWith("0:")) { vistos.set(n, marca); aoChegar(path.join(pasta, n)); } // tamanho parado: terminou de baixar
    antes = agora;
    if (Date.now() > fim) clearInterval(relogio);
  }, cada);
  return () => clearInterval(relogio);
}

module.exports = { criarMusicas, downloads, vigiar, tipoDe, TIPOS };
