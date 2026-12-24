// Canal de atualização: o que as três etapas (olhar, montar, publicar) têm em comum. Só usa o Node.
// Visão geral em docs/DEVELOPERS.md, "Canal de atualização".
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const DONO = "Ruiso-Outside";
const TENTATIVAS = 3; // depois disso, só um commit novo (ou "Run workflow") tenta de novo

const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
const lerJson = (f, padrao) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch { return padrao; } };
const gravarJson = (f, v) => { fs.mkdirSync(path.dirname(path.resolve(f)), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 1) + "\n"); };

// apps.json com os padrões de cada tipo preenchidos.
// "repo" é a chave no canal.json; "origem" é o repositório de verdade, quando o módulo mora numa pasta de outro (modulos/ aqui na Central)
function apps() {
  const j = lerJson(path.join(__dirname, "apps.json"));
  return [
    ...j.modulos.map((a) => ({ pasta: ".", versao: "package.json", montar: ["node", "scripts/make-module.js"], windows: false, ...a, tipo: "modulo" })),
    ...j.apps.map((a) => ({ padrao: 'VERSION = "([^"]+)"', windows: false, ...a, tipo: "app" })),
  ].map((a) => ({ ...a, origem: a.origem || a.repo, dentro: !!a.origem }));
}

// nos módulos de uma pasta, o arquivo da versão fica dentro dela
const arquivoDaVersao = (app) => (app.dentro ? `${app.pasta}/${app.versao}` : app.versao);

const partes = (v) => String(v || "0").replace(/^v/, "").split(".").map((x) => parseInt(x, 10) || 0);
function comparar(a, b) {
  const x = partes(a), y = partes(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}
const maior = (lista) => lista.filter(Boolean).reduce((m, v) => (comparar(v, m) > 0 ? v : m), "0.0.0");

// A versão do código vale quando é mais nova que a publicada (é assim que se escolhe um 2.0.0); senão, sobe a correção
function proximaVersao(codigo, publicada) {
  if (/^\d+\.\d+\.\d+$/.test(codigo) && comparar(codigo, publicada) > 0) return codigo;
  const [a, b, c] = partes(publicada);
  return `${a}.${b || 0}.${(c || 0) + 1}`;
}

const expressao = (app) => new RegExp(app.padrao || '"version"\\s*:\\s*"([^"]+)"');
function versaoNoTexto(app, texto) {
  const m = expressao(app).exec(texto);
  if (!m) throw new Error(`${app.repo}: não achei a versão em ${app.versao}`);
  return m[1];
}
function trocarVersao(app, texto, nova) {
  const m = expressao(app).exec(texto);
  if (!m) throw new Error(`${app.repo}: não achei a versão em ${app.versao}`);
  return texto.slice(0, m.index) + m[0].replace(m[1], () => nova) + texto.slice(m.index + m[0].length);
}

// O que não muda nada para quem usa o app não vira versão nova
const IGNORAR = /(^|\/)(\.github|tests?|preview)\/|\.md$|(^|\/)(\.gitignore|\.gitattributes|catalog-entry\.json)$/i;
// Marca do conteúdo de um commit (a partir de "git ls-tree -r")
function impressao(lsTree) {
  const linhas = lsTree.split("\n").filter(Boolean).filter((l) => !IGNORAR.test(l.slice(l.indexOf("\t") + 1)));
  return crypto.createHash("sha256").update(linhas.sort().join("\n")).digest("hex");
}

// Novidades: os títulos dos commits, sem os de rotina
function novidades(log) {
  const l = [...new Set(log.split("\n").map((x) => x.trim()).filter((x) => x && !/^(Versão \d|Merge |README)/i.test(x)))];
  return l.slice(0, 15).map((x) => "- " + x).join("\n");
}

const sha256 = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

// Leitura da API do GitHub (o token do Actions lê qualquer repositório público)
async function api(url) {
  const t = process.env.GH_TOKEN;
  const r = await fetch("https://api.github.com/" + url, { headers: { Accept: "application/vnd.github+json", "User-Agent": "central-canal", ...(t ? { Authorization: "Bearer " + t } : {}) } });
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status} em ${url}`);
  return r.json();
}

module.exports = { DONO, TENTATIVAS, git, lerJson, gravarJson, apps, arquivoDaVersao, comparar, maior, proximaVersao, versaoNoTexto, trocarVersao, impressao, novidades, sha256, api };
