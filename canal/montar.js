// Etapa 2: monta o pacote de um app no commit e na versão do plano.
// Uso: node canal/montar.js <plano.json> <Repo> <pasta de saída>
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const C = require("./comum");

function montar(app, item, saida) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canal-"));
  // no Windows o git trocaria os fins de linha, e os scripts do Linux dentro do pacote parariam de funcionar
  execFileSync("git", ["clone", "-q", "-c", "core.autocrlf=false", `https://github.com/${C.DONO}/${app.origem}`, dir], { stdio: "inherit" });
  C.git(dir, "checkout", "-q", item.commit);
  const arq = path.join(dir, C.arquivoDaVersao(app));
  fs.writeFileSync(arq, C.trocarVersao(app, fs.readFileSync(arq, "utf8"), item.versao));
  fs.mkdirSync(saida, { recursive: true });

  if (app.tipo === "modulo") {
    const pasta = path.join(dir, app.pasta);
    execFileSync(app.montar[0], app.montar.slice(1), { cwd: pasta, stdio: "inherit" });
    const zips = fs.readdirSync(path.join(pasta, "dist")).filter((f) => /^piphin-module-.*\.zip$/.test(f) && f.endsWith(`-${item.versao}.zip`));
    if (zips.length !== 1) throw new Error(`${app.repo}: esperava um pacote ${item.versao} em dist, achei ${zips.length}`);
    fs.copyFileSync(path.join(pasta, "dist", zips[0]), path.join(saida, zips[0]));
  } else {
    // igual ao release.yml dos apps de janela: a pasta do repositório dentro de uma pasta com o nome dele
    const palco = fs.mkdtempSync(path.join(os.tmpdir(), "palco-")), nome = app.repo;
    C.git(dir, "archive", "--format=tar", "-o", path.join(palco, "a.tar"), item.commit);
    fs.mkdirSync(path.join(palco, nome));
    execFileSync("tar", ["-xf", path.join(palco, "a.tar"), "-C", path.join(palco, nome)]);
    fs.copyFileSync(arq, path.join(palco, nome, app.versao));
    for (const f of ["preview", ".github"]) fs.rmSync(path.join(palco, nome, f), { recursive: true, force: true });
    const out = path.resolve(saida);
    execFileSync("tar", ["-C", palco, "-czf", path.join(out, `${nome}-v${item.versao}-linux.tar.gz`), nome]);
    if (app.windows) execFileSync("zip", ["-qr", path.join(out, `${nome}-v${item.versao}-windows.zip`), nome], { cwd: palco });
  }
  console.log(fs.readdirSync(saida).join("\n"));
}

const [, , planoFile, repo, saida] = process.argv;
montar(C.apps().find((a) => a.repo === repo), C.lerJson(planoFile).itens.find((i) => i.repo === repo), saida);
