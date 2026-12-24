// Publica a versão do package.json: push, tag vX.Y.Z e Release com os dois .zip de dist\.
// No dia a dia quem publica é o GitHub, ao entrar mudança no main (.github/workflows/central.yml, com --no-actions).
// À mão, se for preciso: npm run dist  e depois  npm run release -- notas.md
// Token: variável GH_TOKEN ou, se não houver, o login do GitHub salvo no Git (Credential Manager).
const { execFileSync } = require("child_process");
const fs = require("fs");
const https = require("https");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const V = require(path.join(ROOT, "package.json")).version;
const OWNER = "Ruiso-Outside", REPO = "ArasakaCentral", TAG = "v" + V;
// o pacote do Linux (npm run dist:linux) entra quando existir
const LINUX = `Central-${V}-linux-x64.tar.gz`;
const ASSETS = [`Central-${V}-win-x64.zip`, `hub-app-${V}.zip`, ...(fs.existsSync(path.join(ROOT, "dist", LINUX)) ? [LINUX] : [])];
const NO_ACTIONS = process.argv.includes("--no-actions"); // o código já está no GitHub: só cria o Release (e a tag) neste commit
const notesFile = process.argv.slice(2).find((a) => !a.startsWith("--"));
const NOTES = (notesFile ? fs.readFileSync(notesFile, "utf8").trim() + "\n\n" : "") +
  `**Instalar:** baixe \`Central-${V}-win-x64.zip\`, extraia numa pasta fixa e abra o \`Central.exe\`.\n` +
  "**Antes de extrair:** clique com o botão direito no `.zip`, escolha **Propriedades**, marque **Desbloquear** e clique em OK. " +
  "Sem isso, com o Controle Inteligente de Aplicativos ligado, o Windows bloqueia os atalhos da Central (dá para desbloquear depois pelo aviso na tela Início).\n" +
  (ASSETS.includes(LINUX) ? `**Linux:** baixe \`${LINUX}\`, extraia numa pasta fixa (ex.: \`~/Aplicativos\`) e rode \`bash instalar.sh\` dentro dela.\n` : "") +
  "Quem já tem a Central (ou o Piphin Hub) recebe esta versão sozinho (atualização automática).";

const env = { ...process.env, GCM_INTERACTIVE: "never", GIT_TERMINAL_PROMPT: "0" };
function token() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  const cred = execFileSync("git", ["credential", "fill"], { input: "protocol=https\nhost=github.com\n\n", env }).toString();
  const t = (cred.match(/^password=(.*)$/m) || [])[1];
  if (!t) throw new Error("sem token: defina GH_TOKEN ou faça login no GitHub pelo Git");
  return t;
}
const TOKEN = token();
const HEADERS = { Authorization: "Bearer " + TOKEN, Accept: "application/vnd.github+json", "User-Agent": "Piphin-Hub-release" };

async function api(method, url, body) {
  const r = await fetch(url, { method, headers: HEADERS, body });
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error(`${method} ${url} -> ${r.status} ${text.slice(0, 300)}`), { status: r.status });
  return text ? JSON.parse(text) : null;
}

// envio em fluxo, sem limite de tempo (o .zip completo tem ~150 MB)
function upload(uploadUrl, file) {
  const name = path.basename(file), size = fs.statSync(file).size;
  const url = new URL(uploadUrl.replace(/\{.*\}$/, "") + "?name=" + encodeURIComponent(name));
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: "POST", headers: { ...HEADERS, "Content-Type": "application/zip", "Content-Length": size } }, (res) => {
      let t = "";
      res.on("data", (c) => (t += c));
      res.on("end", () => (res.statusCode < 300 ? resolve(JSON.parse(t)) : reject(new Error(`upload ${name}: ${res.statusCode} ${t.slice(0, 300)}`))));
    });
    req.on("error", reject);
    let sent = 0, last = 0;
    fs.createReadStream(file)
      .on("data", (c) => { sent += c.length; const p = Math.floor((sent / size) * 10); if (p > last) { last = p; process.stdout.write(`  ${name}: ${p * 10}%\n`); } })
      .pipe(req);
  });
}

(async () => {
  for (const a of ASSETS) if (!fs.existsSync(path.join(ROOT, "dist", a))) throw new Error(`falta dist\\${a} (rode npm run dist)`);
  const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { stdio: "inherit", env });
  if (!NO_ACTIONS) {
    git("push", "origin", "main");
    const tags = execFileSync("git", ["-C", ROOT, "tag", "--list", TAG]).toString().trim();
    if (!tags) git("tag", TAG);
    git("push", "origin", TAG);
  }

  // rascunho até todos os arquivos subirem: ninguém vê a versão nova pela metade
  let rel = (await api("GET", `https://api.github.com/repos/${OWNER}/${REPO}/releases?per_page=30`)).find((r) => r.tag_name === TAG);
  if (!rel) rel = await api("POST", `https://api.github.com/repos/${OWNER}/${REPO}/releases`, JSON.stringify({ tag_name: TAG, name: "Central " + V, body: NOTES, draft: true, ...(NO_ACTIONS ? { target_commitish: process.env.GITHUB_SHA } : {}) }));
  console.log("release:", rel.html_url);
  for (const name of ASSETS) {
    const old = (rel.assets || []).find((a) => a.name === name);
    if (old && old.state === "uploaded") { console.log("já enviado:", name); continue; }
    if (old) await api("DELETE", `https://api.github.com/repos/${OWNER}/${REPO}/releases/assets/${old.id}`); // envio que caiu no meio
    const a = await upload(rel.upload_url, path.join(ROOT, "dist", name));
    if (a.state !== "uploaded" || a.size !== fs.statSync(path.join(ROOT, "dist", name)).size) throw new Error("envio incompleto: " + name);
    console.log("enviado:", a.name, a.size, a.digest || "");
  }
  if (rel.draft) rel = await api("PATCH", `https://api.github.com/repos/${OWNER}/${REPO}/releases/${rel.id}`, JSON.stringify({ draft: false, make_latest: "true" }));
  console.log("publicado:", rel.html_url);
})().catch((e) => { console.error("ERRO:", e.message, (e.cause && e.cause.code) || ""); process.exit(1); });
