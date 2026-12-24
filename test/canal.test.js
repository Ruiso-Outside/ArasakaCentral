// npm test: as decisões do canal de atualização, sem rede.
const test = require("node:test");
const assert = require("node:assert");
const https = require("https");
const { EventEmitter } = require("events");
const C = require("../canal/comum");
const { estadoDosTestes } = require("../canal/olhar");
const { motivoDosTestes, idDoPacote } = require("../canal/publicar");

test("próxima versão: a do código manda quando é mais nova; senão, sobe a correção", () => {
  assert.equal(C.proximaVersao("2.0.0", "1.12.3"), "2.0.0");
  assert.equal(C.proximaVersao("1.4.1", "1.4.1"), "1.4.2");
  assert.equal(C.proximaVersao("1.4.1", "1.4.9"), "1.4.10");
  assert.equal(C.proximaVersao("1.10.0", "1.9.9"), "1.10.0");
  assert.equal(C.maior(["v1.9.0", "v1.10.0", null, "1.2.0"]), "v1.10.0");
});

test("troca só a versão do app, em cada formato", () => {
  const de = (repo) => C.apps().find((a) => a.repo === repo);
  assert.equal(C.trocarVersao(de("ArasakaOptics"), '{ "name": "x", "version": "1.4.3", "dep": "1.4.3" }', "1.4.4"), '{ "name": "x", "version": "1.4.4", "dep": "1.4.3" }');
  assert.equal(C.trocarVersao(de("ArasakaShard"), 'A = 1\nVERSION = "1.1.0"\n', "1.1.1"), 'A = 1\nVERSION = "1.1.1"\n');
  assert.equal(C.trocarVersao(de("ArasakaBiomonitor"), "<Version>1.7.0</Version>", "1.7.1"), "<Version>1.7.1</Version>");
  assert.equal(C.trocarVersao(de("ArasakaHolo"), 'const VERSION = "2.8.1";', "2.8.2"), 'const VERSION = "2.8.2";');
  assert.throws(() => C.trocarVersao(de("ArasakaShard"), "nada", "1.0.0"));
});

test("documentação e testes não viram versão nova; código vira", () => {
  const a = "100644 blob aaa\tmodule/backend.js\n100644 blob bbb\tREADME.md\n100644 blob ccc\ttest/x.js";
  assert.equal(C.impressao(a), C.impressao(a.replace("bbb", "ddd").replace("ccc", "eee")));
  assert.notEqual(C.impressao(a), C.impressao(a.replace("aaa", "fff")));
});

test("todo app público do catálogo está no canal, menos os Servidores (o agente das máquinas vem do Release)", () => {
  const cat = require("../catalog.json");
  const repos = new Set([...cat.apps, ...cat.modules].filter((a) => !a.private).map((a) => a.source.repo.split("/")[1]).filter((r) => r !== "ArasakaDatafort"));
  assert.deepEqual([...repos].sort(), C.apps().map((a) => a.repo).sort());
});

test("apps de janela esperam os testes do repositório", () => {
  assert.equal(estadoDosTestes([]), "esperar");
  assert.equal(estadoDosTestes([{ status: "in_progress" }]), "esperar");
  assert.equal(estadoDosTestes([{ status: "completed", conclusion: "success" }]), "ok");
  assert.equal(estadoDosTestes([{ status: "completed", conclusion: "success" }, { status: "completed", conclusion: "failure" }]), "falhou");
});

test("módulo só sai se passou em todos os sistemas para os quais serve", () => {
  const item = { tipo: "modulo" }, zip = "piphin-module-foto-1.4.4.zip";
  const rel = (platform, ok, id = "foto") => ({ platform, arquivos: { [id]: zip }, results: [{ id, ok, checks: [{ name: "motor ligou", ok }] }] });
  assert.equal(motivoDosTestes(item, [zip], [rel("win32", true), rel("linux", true)]), null);
  assert.match(motivoDosTestes(item, [zip], [rel("win32", false), rel("linux", true)]), /Windows: motor ligou/);
  assert.ok(motivoDosTestes(item, [zip], []));
  assert.ok(motivoDosTestes(item, [zip], [{ platform: "linux", arquivos: {}, results: [] }]));
  assert.ok(motivoDosTestes(item, [zip], [rel("win32", true), { platform: "linux", incompleto: true, arquivos: {}, results: [] }]));
  assert.equal(motivoDosTestes(item, [zip], [rel("win32", true), { platform: "linux", arquivos: {}, results: [] }]), null);
  assert.equal(idDoPacote("piphin-module-llm-1.38.0.zip"), "llm");
});

// ---- o lado da Central, com o GitHub de mentira
const SHA = "a".repeat(64);
function comRede(rotas, fn) {
  const get = https.get, pedidos = [];
  https.get = (url, _o, cb) => {
    pedidos.push(url);
    const res = new EventEmitter();
    const corpo = rotas(url);
    Object.assign(res, { statusCode: corpo == null ? 404 : 200, headers: {}, resume() {}, setEncoding() {} });
    setImmediate(() => { cb(res); res.emit("data", JSON.stringify(corpo ?? {})); res.emit("end"); });
    return new EventEmitter();
  };
  delete require.cache[require.resolve("../lib/sources")];
  return fn(require("../lib/sources"), pedidos).finally(() => { https.get = get; });
}
const APP = { source: { type: "github", repo: "Ruiso-Outside/ArasakaOptics", asset: "^piphin-module-foto-.*\\.zip$" } };
const canalJson = (f) => ({ schema: 1, apps: { ArasakaOptics: { version: "1.4.4", files: [{ name: "piphin-module-foto-1.4.4.zip", url: "https://github.com/Ruiso-Outside/ArasakaCentral/releases/download/canal/x.zip", size: 1, sha256: SHA, ...f }] } } });
const release = { tag_name: "v1.4.3", assets: [{ name: "piphin-module-foto-1.4.3.zip", browser_download_url: "https://github.com/r", size: 1, digest: "sha256:" + SHA }] };
const rotas = (canal) => (u) => (u.includes("/canal/canal.json") ? canal : release);

test("a Central usa o canal, com uma consulta para todos os apps", () => comRede(rotas(canalJson()), async (S, pedidos) => {
  const r = await Promise.all([1, 2, 3].map(() => S.latest(APP, { force: true })));
  assert.equal(r[0].version, "1.4.4");
  assert.equal(r[0].sha256, SHA);
  assert.equal(pedidos.length, 1);
}));
test("canal fora do ar: vale o Release", () => comRede(rotas(null), async (S) => assert.equal((await S.latest(APP, {})).version, "1.4.3")));
test("canal sem SHA-256 ou com endereço estranho é ignorado", async () => {
  for (const f of [{ sha256: null }, { url: "https://exemplo.com/x.zip" }]) await comRede(rotas(canalJson(f)), async (S) => assert.equal((await S.latest(APP, {})).version, "1.4.3"));
});
test("app privado nunca passa pelo canal", () => comRede(rotas(canalJson()), async (S, pedidos) => {
  await S.latest({ ...APP, private: true }, { token: "x" });
  assert.ok(!pedidos.some((u) => u.includes("canal.json")));
}));
