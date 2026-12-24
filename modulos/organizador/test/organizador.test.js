// node --test: arquivos de verdade numa pasta temporária. Nada fora dela é tocado.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const R = require("../module/regras");
const P = require("../module/pastas");
const { criarMotor } = require("../module/motor");

function cena(arquivos) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "organizador-")), pasta = path.join(raiz, "Downloads");
  fs.mkdirSync(pasta);
  for (const [n, c, data] of arquivos) { const p = path.join(pasta, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c ?? n); if (data) fs.utimesSync(p, new Date(data), new Date(data)); }
  const motor = criarMotor({ dataDir: path.join(raiz, "dados"), proibida: () => null });
  const tudo = () => fs.readdirSync(pasta, { recursive: true, withFileTypes: true }).map((d) => path.relative(pasta, path.join(d.parentPath, d.name)).split(path.sep).join("/") + (d.isDirectory() ? "/" : "")).sort();
  const organizar = (regras, o) => motor.executar("manual", pasta, motor.previa(pasta, regras, o).mover.map((m) => ({ ...m, de: path.join(pasta, m.nome) })));
  return { raiz, pasta, motor, tudo, organizar, ler: (n) => fs.readFileSync(path.join(pasta, n), "utf8") };
}
const regra = (o) => R.validar({ nome: "x", destino: "X", ...o });

test("organiza por tipo, deixa o resto e desfaz tudo, inclusive as pastas criadas", async () => {
  const c = cena([["foto.JPG"], ["nota.pdf"], ["música.mp3"], ["setup.exe"], ["sem-regra.xyz"], ["Projeto/index.html"], ["desktop.ini"], [".oculto"]]);
  const antes = c.tudo(), r = await c.organizar(R.padrao());
  assert.equal(r.movidos, 4);
  assert.deepEqual(c.tudo(), [".oculto", "Documentos/", "Documentos/nota.pdf", "Imagens/", "Imagens/foto.JPG", "Instaladores/", "Instaladores/setup.exe", "Músicas/", "Músicas/música.mp3", "Projeto/", "Projeto/index.html", "desktop.ini", "sem-regra.xyz"].sort());
  assert.equal(c.motor.previa(c.pasta, R.padrao()).mover.length, 0);
  const d = await c.motor.desfazer(r.id);
  assert.equal(d.voltaram.length, 4);
  assert.deepEqual(c.tudo(), antes);
  assert.equal(c.motor.historico()[0].podeDesfazer, 0);
});

test("nunca sobrescreve: nem ao organizar, nem ao desfazer", async () => {
  const c = cena([["a.png", "novo"], ["Imagens/a.png", "antigo"], ["Imagens/a (2).png", "outro"], ["b.tar.gz", "z"], ["Compactados/b.tar.gz", "velho"]]);
  const r = await c.organizar(R.padrao());
  assert.equal(c.ler("Imagens/a.png"), "antigo"); assert.equal(c.ler("Imagens/a (2).png"), "outro"); assert.equal(c.ler("Imagens/a (3).png"), "novo");
  assert.equal(c.ler("Compactados/b (2).tar.gz"), "z");
  fs.writeFileSync(path.join(c.pasta, "a.png"), "chegou depois");
  await c.motor.desfazer(r.id);
  assert.equal(c.ler("a.png"), "chegou depois"); assert.equal(c.ler("a (2).png"), "novo"); assert.equal(c.ler("b.tar.gz"), "z");
});

test("a primeira regra que serve vale; condições somam; dá para mandar deixar", () => {
  const c = cena([["Boleto Março.pdf"], ["artigo.pdf"], ["contrato.pdf"], ["velho.log", "x", "2020-05-03T12:00:00"], ["novo.log"]]);
  const regras = [regra({ nome: "Boletos", contem: "BOLETO, fatura", tipos: ["documentos"], destino: "Contas" }), regra({ nome: "Contratos", contem: ["contrato"], acao: "deixar" }),
    regra({ exts: ".log", dias: 30, destino: "Antigos", datas: "mes" }), ...R.padrao()];
  const v = c.motor.previa(c.pasta, regras), para = Object.fromEntries(v.mover.map((m) => [m.nome, path.relative(c.pasta, m.para).split(path.sep).join("/")]));
  assert.deepEqual(para, { "Boleto Março.pdf": "Contas/Boleto Março.pdf", "artigo.pdf": "Documentos/artigo.pdf", "velho.log": "Antigos/2020/05/velho.log" });
  assert.equal(v.ficam.find((f) => f.nome === "contrato.pdf").motivo, "a regra manda deixar aqui");
});

test("download pela metade, atalho e arquivo recém-chegado ficam", () => {
  const c = cena([["filme.mkv.part"], ["filme.mkv", ""], ["x.zip.crdownload"], ["Jogo.lnk"], ["pronto.zip"]]);
  assert.deepEqual(c.motor.previa(c.pasta, R.padrao()).mover.map((m) => m.nome), ["pronto.zip"]);
  assert.equal(c.motor.previa(c.pasta, R.padrao(), { espera: 60000 }).mover.length, 0);
});

test("arquivo que mudou depois da prévia não sai do lugar", async () => {
  const c = cena([["a.png", "1"], ["b.png", "2"]]);
  const m = c.motor.previa(c.pasta, R.padrao()).mover.map((x) => ({ ...x, de: path.join(c.pasta, x.nome) }));
  fs.writeFileSync(path.join(c.pasta, "a.png"), "mudou de tamanho");
  const r = await c.motor.executar("manual", c.pasta, m);
  assert.equal(r.movidos, 1); assert.equal(r.falhas[0].nome, "a.png"); assert.equal(c.ler("a.png"), "mudou de tamanho");
});

test("queda de energia no meio: o histórico descobre pelo disco o que foi movido", async () => {
  const c = cena([["a.png"], ["b.png"]]);
  const r = await c.organizar(R.padrao());
  const f = path.join(c.raiz, "dados", "movimentos", r.id + ".jsonl");
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").split("\n").filter((l) => !l.includes('"foi"')).join("\n") + '{"t":"va');
  assert.equal((await c.motor.desfazer(r.id)).voltaram.length, 2);
  assert.deepEqual(c.tudo(), ["a.png", "b.png"]);
});

test("desfazer um arquivo só, e avisar quando ele não está mais lá", async () => {
  const c = cena([["a.png"], ["b.png"]]);
  const r = await c.organizar(R.padrao()), a = c.motor.ler(r.id).itens.find((x) => x.de.endsWith("a.png"));
  await c.motor.desfazer(r.id, [a.i]);
  assert.deepEqual(c.tudo(), ["Imagens/", "Imagens/b.png", "a.png"]);
  fs.rmSync(path.join(c.pasta, "Imagens", "b.png"));
  const d = await c.motor.desfazer(r.id);
  assert.equal(d.falhas.length, 1); assert.equal(d.voltaram.length, 0);
});

test("duplicados: acha pelo conteúdo, fica o de nome simples e não olha dentro de outras pastas", async () => {
  const grande = "x".repeat(100000);
  const c = cena([["foto (1).jpg", "igual", "2020-01-01"], ["foto.jpg", "igual", "2021-01-01"], ["Imagens/outra.jpg", "igual", "2022-01-01"], ["Programa/dll.jpg", "igual"], ["g1.bin", grande + "a"], ["g2.bin", grande + "b"], ["vazio1.txt", ""], ["vazio2.txt", ""]]);
  const g = await c.motor.duplicados(c.pasta, R.padrao());
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].arquivos.map((a) => path.basename(a.path)), ["foto.jpg", "outra.jpg", "foto (1).jpg"]);
});

test("regras inválidas e pastas do sistema são recusadas", () => {
  for (const o of [{ exts: "a", destino: "../fora" }, { exts: "a", destino: "" }, { exts: "a", destino: "a:b" }, { exts: "a", destino: "CON" }, { destino: "X" }, { nome: "", exts: "a" }]) assert.throws(() => regra(o), JSON.stringify(o));
  const casa = os.homedir();
  for (const p of [path.parse(casa).root, casa, path.dirname(casa), process.platform === "win32" ? process.env.SystemRoot : "/etc", path.join(casa, process.platform === "win32" ? "AppData" : ".config")]) assert.ok(P.proibida(p), p);
  assert.equal(P.proibida(path.join(casa, "Downloads")), null);
});

// O motor inteiro como a Central o liga, com uma pasta de verdade e a Central de mentira
test("módulo: escolher na prévia, modo automático respeita o que foi desfeito, IA pede confirmação", async (tt) => {
  const base = path.join(os.homedir(), "organizador-teste-" + process.pid), dataDir = path.join(base, "dados"), pasta = path.join(base, "Soltos");
  fs.mkdirSync(pasta, { recursive: true }); fs.mkdirSync(dataDir);
  tt.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dataDir, "config.json"), JSON.stringify({ pastas: [{ id: "p", path: pasta, auto: false }], regras: R.padrao(), espera: 10, deixar: [] }));
  for (const n of ["a.png", "b.png", "c.pdf"]) fs.writeFileSync(path.join(pasta, n), n);
  tt.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const h = new Map(), avisos = [], paradas = [];
  let resposta = 1, vivo = null;
  await require("../module/backend").activate({ dataDir, handle: (n, f) => h.set(n, f), emit() {}, log: (...a) => assert.fail(a.map(String).join(" ")), onStop: (f) => paradas.push(f),
    host: { keepAlive: (l) => { vivo = l; }, notify: (_, x) => avisos.push(x), messageBox: async () => resposta } });
  tt.after(() => paradas.forEach((f) => f()));
  const v = await h.get("previa")("p");
  const r = await h.get("organizar")("p", v.mover.filter((m) => m.nome !== "b.png"));
  assert.equal(r.movidos, 2); assert.ok(fs.existsSync(path.join(pasta, "b.png")));
  await h.get("desfazer")(r.id);
  await assert.rejects(h.get("tool:organize_folder")({}), /não autorizou/);
  assert.equal(h.get("tool:organizer_preview")({}).will_move, 3);
  // automático: só leva o b.png; os outros dois a pessoa trouxe de volta
  const cfg = path.join(dataDir, "config.json");
  assert.equal(JSON.parse(fs.readFileSync(cfg)).deixar.length, 2);
  h.get("automatico")("p", true); assert.equal(vivo, true);
  const agora = Date.now(); tt.mock.method(Date, "now", () => agora + 11 * 60000);
  tt.mock.timers.tick(3000);
  for (let i = 0; i < 100 && !avisos.length; i++) await new Promise(setImmediate);
  assert.deepEqual(avisos, ["1 arquivo organizado em Soltos"]);
  assert.deepEqual(fs.readdirSync(pasta).sort(), ["Imagens", "a.png", "c.pdf"]);
  resposta = 0;
  assert.equal((await h.get("tool:organize_folder")({})).moved, 2);
  assert.equal((await h.get("tool:undo_organize")({})).restored, 2);
  h.get("automatico")("p", false); assert.equal(vivo, false);
});
