// Etapa 1: vê o main de cada app e decide o que montar.
// Uso: node canal/olhar.js <canal.json atual> <plano.json> [--de-novo] [--so Repo,Repo]
//   --de-novo  tenta outra vez o que já falhou o máximo de vezes
//   --ensaio "ramo1 ramo2 main"  monta todos, do primeiro ramo que existir em cada repositório (nada é publicado)
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const C = require("./comum");

const [, , canalFile, planoFile, ...resto] = process.argv;
const DE_NOVO = resto.includes("--de-novo");
const ENSAIO = resto.includes("--ensaio") ? resto[resto.indexOf("--ensaio") + 1].split(/\s+/).filter(Boolean) : null;
const SO = resto.includes("--so") ? resto[resto.indexOf("--so") + 1].split(",").filter(Boolean) : [];

// Os apps de janela têm testes próprios no repositório: só sai o que passou neles
function estadoDosTestes(runs) {
  if (!runs.length || runs.some((r) => r.status !== "completed")) return "esperar";
  return runs.every((r) => ["success", "neutral", "skipped"].includes(r.conclusion)) ? "ok" : "falhou";
}

async function olhar(app, canal) {
  const url = `https://github.com/${C.DONO}/${app.origem}`;
  const ramos = new Map(execFileSync("git", ["ls-remote", "--heads", url], { encoding: "utf8" }).split("\n").filter(Boolean).map((l) => l.split("\t")).map(([c, r]) => [r.replace("refs/heads/", ""), c]));
  const ramo = (ENSAIO || []).find((r) => ramos.has(r)) || "main";
  const commit = ramos.get(ramo);
  if (!commit) throw new Error("sem branch main");
  const atual = canal.apps[app.repo];
  if (atual && atual.commit === commit) return null;
  const falha = canal.falhas[app.repo];
  const jaFalhou = falha && falha.commit === commit ? falha : null;
  if (jaFalhou && !jaFalhou.externo && jaFalhou.tentativas >= C.TENTATIVAS && !DE_NOVO) return null;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canal-"));
  try {
    execFileSync("git", ["clone", "-q", "--filter=blob:none", "--no-checkout", "--single-branch", "--branch", ramo, url, dir]);
    // módulo que mora numa pasta: só ela conta, e as tags do repositório são de outro programa
    const so = app.dentro ? ["--", app.pasta] : [];
    const arvore = (ref) => C.git(dir, "ls-tree", "-r", ref, ...so);
    const marca = (ref) => C.impressao(arvore(ref));
    if (app.dentro && !arvore(commit)) return null; // a pasta ainda não chegou neste branch
    const release = app.dentro ? "0.0.0" : C.maior(C.git(dir, "tag", "--list", "v*").split("\n").filter((t) => /^v\d+\.\d+\.\d+$/.test(t)));
    const base = { repo: app.repo, tipo: app.tipo, commit, impressao: marca(commit) };
    if (!ENSAIO && atual && atual.impressao === base.impressao) return { ...base, acao: "igual" }; // só documentação ou testes
    if (!ENSAIO && !atual && release !== "0.0.0" && marca(release) === base.impressao) return { ...base, acao: "aproveitar", versao: release.replace(/^v/, "") }; // o último Release já é isto

    if (app.tipo === "app" && !ENSAIO) {
      const r = await C.api(`repos/${C.DONO}/${app.repo}/commits/${commit}/check-runs?per_page=100`);
      const estado = estadoDosTestes(r.check_runs);
      if (estado === "esperar") { console.log(`${app.repo}: esperando os testes do repositório`); return null; }
      if (estado === "falhou" && jaFalhou && jaFalhou.externo) return null; // já avisado; se os testes forem refeitos e passarem, sai
      if (estado === "falhou") return { ...base, acao: "falhou", externo: true, motivo: "os testes do repositório falharam" };
    }
    const publicada = C.maior([release, atual && atual.version]).replace(/^v/, "");
    const versao = C.proximaVersao(C.versaoNoTexto(app, C.git(dir, "show", `${commit}:${C.arquivoDaVersao(app)}`)), publicada);
    const desde = atual ? atual.commit : release !== "0.0.0" ? release : null;
    let log = "";
    try { log = C.git(dir, "log", "--no-merges", "--pretty=%s", "-n", "60", desde ? `${desde}..${commit}` : commit, ...so); } catch { /* o histórico foi reescrito */ }
    return { ...base, acao: "montar", versao, novidades: C.novidades(log) || "Correções e melhorias." };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

if (require.main === module) (async () => {
  const canal = { apps: {}, falhas: {}, ...C.lerJson(canalFile, {}) };
  const itens = [];
  for (const app of C.apps().filter((a) => !SO.length || SO.includes(a.repo))) {
    try {
      const r = await olhar(app, canal);
      if (r) { itens.push(r); console.log(`${app.repo}: ${r.acao}${r.versao ? " " + r.versao : ""}`); }
    } catch (e) { console.log(`::warning::${app.repo}: ${e.message.split("\n")[0]}`); } // sem rede: a próxima rodada vê de novo
  }
  C.gravarJson(planoFile, { itens });
  if (process.env.GITHUB_OUTPUT) {
    const montar = itens.filter((i) => i.acao === "montar");
    const win = new Set(C.apps().filter((a) => a.tipo === "modulo" && a.windows).map((a) => a.repo));
    fs.appendFileSync(process.env.GITHUB_OUTPUT, [
      `montar=${JSON.stringify(montar.map((i) => ({ repo: i.repo, so: win.has(i.repo) ? "windows-latest" : "ubuntu-latest" })))}`,
      `modulos=${montar.some((i) => i.tipo === "modulo")}`,
      `mudou=${itens.length > 0}`, ""].join("\n"));
  }
})().catch((e) => { console.error(e); process.exit(1); });

module.exports = { estadoDosTestes, olhar };
