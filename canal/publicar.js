// Etapa 3: põe no ar o que foi montado e passou nos testes, e escreve o canal.json que a Central lê.
// Uso: node canal/publicar.js <canal.json> <plano.json> <pasta dos pacotes> <pasta dos relatórios>
// Nenhum código dos apps roda aqui: é a única etapa que pode escrever no repositório.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const C = require("./comum");

const REPO = process.env.GITHUB_REPOSITORY || `${C.DONO}/ArasakaCentral`;
const TAG = "canal";
const gh = (...a) => execFileSync("gh", [...a, "-R", REPO], { encoding: "utf8" });

const idDoPacote = (arquivo) => (/^piphin-module-(.+)-\d+\.\d+\.\d+\.zip$/.exec(arquivo) || [])[1] || null;

// Módulos: o teste abre cada um na Central, no Windows e no Linux. Sem relatório (a etapa caiu), não publica.
function motivoDosTestes(item, arquivos, relatorios) {
  if (item.tipo !== "modulo") return null;
  if (!relatorios.length) return "os testes não terminaram";
  let vistos = 0;
  for (const r of relatorios) {
    if (r.incompleto) return `os testes não terminaram (${r.platform})`;
    const res = r.results.find((x) => arquivos.some((f) => (r.arquivos || {})[x.id] === f));
    if (!res) continue; // o módulo não é para este sistema
    vistos++;
    if (!res.ok) {
      const c = res.checks.find((x) => !x.ok) || {};
      return `${r.platform === "win32" ? "Windows" : "Linux"}: ${c.name || "teste"}${c.extra ? " (" + String(c.extra).slice(0, 200) + ")" : ""}`;
    }
  }
  return vistos ? null : "nenhum teste abriu o módulo";
}

function falhar(canal, item, motivo) {
  const f = canal.falhas[item.repo];
  canal.falhas[item.repo] = { commit: item.commit, motivo, tentativas: f && f.commit === item.commit ? f.tentativas + 1 : 1, em: new Date().toISOString(), ...(item.externo ? { externo: true } : {}) };
  console.log(`::error::${item.repo}: ${motivo}`);
}

async function main() {
  const [, , canalFile, planoFile, pacotes, relDir] = process.argv;
  const canal = { schema: 1, apps: {}, falhas: {}, ...C.lerJson(canalFile, {}) };
  const relatorios = fs.existsSync(relDir) ? fs.readdirSync(relDir, { recursive: true }).filter((f) => f.endsWith(".json")).map((f) => C.lerJson(path.join(relDir, f))).filter(Boolean) : [];
  const enviar = [];
  let falhas = 0;

  for (const item of C.lerJson(planoFile).itens) {
    const antes = canal.apps[item.repo];
    if (item.acao === "igual") { antes.commit = item.commit; delete canal.falhas[item.repo]; continue; }
    if (item.acao === "falhou") { falhar(canal, item, item.motivo); falhas++; continue; }
    const app = C.apps().find((a) => a.repo === item.repo);
    let files, notas, em, pagina;
    if (item.acao === "aproveitar") { // o que já está publicado no Release é igual ao main: aponta para ele
      const r = await C.api(`repos/${C.DONO}/${item.repo}/releases/tags/v${item.versao}`).catch(() => null);
      const serve = (n) => (app.tipo === "modulo" ? idDoPacote(n) : /-(linux\.tar\.gz|windows\.zip)$/.test(n));
      files = ((r && r.assets) || []).filter((a) => serve(a.name) && /^sha256:/.test(a.digest || "")).map((a) => ({ name: a.name, url: a.browser_download_url, size: a.size, sha256: a.digest.slice(7) }));
      if (!files.length) { console.log(`${item.repo}: o Release v${item.versao} não tem o pacote; fica como está`); continue; }
      notas = r.body || ""; em = r.published_at; pagina = r.html_url;
    } else {
      const dir = path.join(pacotes, item.repo);
      const nomes = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
      const motivo = !nomes.length ? "não deu para montar o pacote" : motivoDosTestes(item, nomes, relatorios);
      if (motivo) { falhar(canal, item, motivo); falhas++; continue; }
      files = nomes.map((n) => ({ name: n, url: `https://github.com/${REPO}/releases/download/${TAG}/${n}`, size: fs.statSync(path.join(dir, n)).size, sha256: C.sha256(path.join(dir, n)) }));
      enviar.push(...nomes.map((n) => path.join(dir, n)));
      notas = item.novidades; em = new Date().toISOString(); pagina = `https://github.com/${C.DONO}/${app.origem}/commits/${item.commit}${app.dentro ? "/" + app.pasta : ""}`;
    }
    canal.apps[item.repo] = { version: item.versao, commit: item.commit, impressao: item.impressao, publishedAt: em, notes: notas, page: pagina, files, anterior: antes ? antes.files.map((f) => f.name) : [] };
    delete canal.falhas[item.repo];
    console.log(`${item.repo}: ${item.versao}`);
  }

  if (enviar.length && !process.env.CANAL_ENSAIO) {
    // os arquivos ficam num pre-release fixo, que o GitHub nunca trata como a versão mais recente da Central
    try { gh("release", "view", TAG); }
    catch { gh("release", "create", TAG, "--prerelease", "--latest=false", "--title", "Canal de atualização", "--notes", "Pacotes montados sozinhos a partir do main de cada app. A Central baixa daqui; não precisa mexer."); }
    gh("release", "upload", TAG, ...enviar, "--clobber");
    // fica a versão atual e a anterior de cada app: quem leu o canal.json há pouco ainda consegue baixar
    const manter = new Set(Object.values(canal.apps).flatMap((a) => [...a.files.map((f) => f.name), ...(a.anterior || [])]));
    for (const a of JSON.parse(gh("release", "view", TAG, "--json", "assets")).assets) if (!manter.has(a.name)) gh("release", "delete-asset", TAG, a.name, "--yes");
  }
  canal.gerado = new Date().toISOString();
  C.gravarJson(canalFile, canal);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `falhas=${falhas}\n`);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { motivoDosTestes, idDoPacote };
