// Versão e novidades de um repositório que publica o próprio Release (a Central e a Segurança).
// Uso, dentro do repositório: node versao.js <arquivo com "version"> --notas <arquivo.md>
// Grava a versão escolhida no arquivo (só na cópia do GitHub Actions; o repositório não muda).
const fs = require("fs");
const C = require("./comum");

const arq = process.argv[2], notas = process.argv[process.argv.indexOf("--notas") + 1];
const app = { repo: process.env.GITHUB_REPOSITORY || "", versao: arq };
const tags = C.git(".", "tag", "--list", "v*").split("\n").filter((t) => /^v\d+\.\d+\.\d+$/.test(t));
const ultima = C.maior(tags);
const texto = fs.readFileSync(arq, "utf8");
const versao = C.proximaVersao(C.versaoNoTexto(app, texto), ultima.replace(/^v/, ""));
fs.writeFileSync(arq, C.trocarVersao(app, texto, versao));
let log = "";
try { log = C.git(".", "log", "--no-merges", "--pretty=%s", "-n", "60", ultima === "0.0.0" ? "HEAD" : `${ultima}..HEAD`); } catch { /* sem histórico */ }
fs.writeFileSync(notas, (C.novidades(log) || "Correções e melhorias.") + "\n");
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `versao=${versao}\n`);
console.log(`${ultima} -> v${versao}\n${fs.readFileSync(notas, "utf8")}`);
