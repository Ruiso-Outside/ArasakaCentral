// Regras do Organizador: que arquivos cada uma pega e para onde eles vão. Só decide, não mexe em nada no disco.
const path = require("path");

const TIPOS = {
  imagens: { nome: "Imagens", exts: "jpg jpeg jfif png gif webp avif heic heif bmp tif tiff svg ico raw cr2 cr3 nef arw dng psd xcf kra" },
  videos: { nome: "Vídeos", exts: "mp4 mkv mov avi webm wmv flv m4v mpg mpeg 3gp mts m2ts srt vtt ass" },
  musicas: { nome: "Músicas", exts: "mp3 wav flac ogg opus m4a aac wma aiff mid midi" },
  documentos: { nome: "Documentos", exts: "pdf doc docx odt rtf txt md epub mobi azw3 xls xlsx xlsm ods csv ppt pptx odp" },
  compactados: { nome: "Compactados", exts: "zip rar 7z tar gz tgz bz2 xz zst iso cab" },
  instaladores: { nome: "Instaladores", exts: "exe msi msix msixbundle appx appxbundle appinstaller deb rpm appimage apk dmg pkg flatpakref" },
};
for (const t of Object.values(TIPOS)) t.exts = t.exts.split(" ");

const IS_WIN = process.platform === "win32";
const semAcento = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const extensao = (nome) => path.extname(nome).slice(1).toLowerCase();

// Regras com que a pessoa começa: uma por tipo, cada uma numa subpasta da própria pasta
const padrao = (t = (s) => s) => Object.entries(TIPOS).map(([id, x]) => ({ id, nome: t(x.nome), ligada: true, tipos: [id], exts: [], contem: [], dias: 0, mb: 0, acao: "mover", destino: t(x.nome), datas: "" }));

const lista = (v) => (Array.isArray(v) ? v : String(v || "").split(/[,;\n]/)).map((x) => String(x).trim()).filter(Boolean);
const numero = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

// Nome de subpasta que vale no Windows e no Linux; caminho completo passa como está
function destinoLimpo(d) {
  d = String(d || "").trim();
  if (path.isAbsolute(d) && !(IS_WIN && /^[\\/](?![\\/])/.test(d))) return path.normalize(d);
  const partes = d.split(/[\\/]+/).filter(Boolean);
  if (!partes.length) throw new Error("Escolha a pasta de destino");
  for (const p of partes) {
    if (/^\.+$/.test(p) || /[<>:"|?*\u0000-\u001f]/.test(p) || /[. ]$/.test(p) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p)) throw new Error("O nome da pasta de destino não é válido");
  }
  return partes.join(path.sep);
}

// Confere e arruma o que veio da tela (ou da IA)
function validar(r) {
  const out = {
    id: String(r.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
    nome: String(r.nome || "").trim().slice(0, 60),
    ligada: r.ligada !== false,
    tipos: lista(r.tipos).filter((x) => TIPOS[x]),
    exts: [...new Set(lista(r.exts).flatMap((x) => x.split(/\s+/)).map((x) => x.replace(/^\*?\./, "").toLowerCase()).filter(Boolean))],
    contem: lista(r.contem),
    dias: numero(r.dias), mb: numero(r.mb),
    acao: r.acao === "deixar" ? "deixar" : "mover",
    destino: "", datas: ["ano", "mes"].includes(r.datas) ? r.datas : "",
  };
  if (!out.nome) throw new Error("Dê um nome para a regra");
  if (!out.tipos.length && !out.exts.length && !out.contem.length && !out.dias && !out.mb) throw new Error("Escolha pelo menos uma condição para a regra");
  if (out.acao === "mover") out.destino = destinoLimpo(r.destino);
  return out;
}

// arquivo: { nome, size, mtimeMs }. Todas as condições preenchidas precisam valer
function combina(r, arq, agora) {
  if (r.tipos.length || r.exts.length) {
    const e = extensao(arq.nome);
    if (!e || !(r.exts.includes(e) || r.tipos.some((t) => TIPOS[t].exts.includes(e)))) return false;
  }
  if (r.contem.length) {
    const n = semAcento(arq.nome);
    if (!r.contem.some((c) => n.includes(semAcento(c)))) return false;
  }
  if (r.dias && agora - arq.mtimeMs < r.dias * 86400000) return false;
  if (r.mb && arq.size < r.mb * 1048576) return false;
  return true;
}
const primeira = (regras, arq, agora = Date.now()) => regras.find((r) => r.ligada && combina(r, arq, agora)) || null;

function pastaDeDestino(r, pasta, arq) {
  const base = path.isAbsolute(r.destino) ? r.destino : path.join(pasta, r.destino);
  if (!r.datas) return base;
  const d = new Date(arq.mtimeMs), ano = String(d.getFullYear());
  return r.datas === "ano" ? path.join(base, ano) : path.join(base, ano, String(d.getMonth() + 1).padStart(2, "0"));
}

module.exports = { TIPOS, padrao, validar, primeira, pastaDeDestino, extensao };
