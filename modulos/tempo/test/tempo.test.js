// node --test: a contagem com um relógio de mentira e, no Windows, o leitor de janelas de verdade.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { criarContagem, chaveDia } = require("../module/contagem");
const { vigiarJanela } = require("../module/janela");
const R = require("../module/relatorio");
const { partes, activate } = require("../module/backend");

const S = 1000, MIN = 60 * S, LIMITE = 5 * MIN;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "tempo-"));
const em = (h, m = 0, d = 10) => new Date(2026, 2, d, h, m).getTime();
// lê a cada 5 s, de `de` até `ate`; parado(t) diz há quanto tempo ninguém mexe
function usar(c, de, ate, x, parado = () => 0) { for (let t = de; t <= ate; t += 5 * S) c.ver({ app: "code.exe", tit: "a", parado: parado(t), ...x }, t, LIMITE); }
const soma = (c, k) => c.dia(k).reduce((n, x) => n + x.e - x.s, 0);

test("troca de janela divide o tempo sem perder nem contar duas vezes", () => {
  const c = criarContagem({ dir: tmp() });
  usar(c, em(9), em(10), {}); usar(c, em(10), em(10, 30), { app: "chrome.exe", tit: "b" });
  assert.equal(soma(c, "2026-03-10"), 90 * MIN);
  assert.deepEqual(c.dia("2026-03-10").map((x) => [x.app, (x.e - x.s) / MIN]), [["code.exe", 60], ["chrome.exe", 30]]);
});

test("quem sai do PC para de contar na última vez que mexeu", () => {
  const c = criarContagem({ dir: tmp() });
  usar(c, em(9), em(10), {});
  usar(c, em(10), em(10, 40), { tit: "outra" }, (t) => t - em(10)); // uma janela abriu sozinha e ninguém mexeu
  assert.equal(soma(c, "2026-03-10"), 60 * MIN);
  usar(c, em(10, 40), em(11), {});
  assert.equal(soma(c, "2026-03-10"), 80 * MIN);
});

test("pausa curta para ler conta; chamada de vídeo conta mesmo parada", () => {
  const c = criarContagem({ dir: tmp() });
  usar(c, em(9), em(9, 4), {}, (t) => t - em(9)); usar(c, em(9, 4), em(9, 10), {});
  assert.equal(soma(c, "2026-03-10"), 10 * MIN);
  usar(c, em(14), em(15), { app: "zoom.exe", sempre: true }, (t) => t - em(14));
  assert.equal(soma(c, "2026-03-10"), 70 * MIN);
});

test("PC dormindo não conta, e a meia-noite separa os dias", () => {
  const c = criarContagem({ dir: tmp() });
  usar(c, em(9), em(9, 10), {}); usar(c, em(13), em(13, 10), {});
  assert.equal(soma(c, "2026-03-10"), 20 * MIN);
  usar(c, em(23, 50), em(0, 20, 11), {});
  assert.equal(soma(c, "2026-03-10"), 30 * MIN); assert.equal(soma(c, "2026-03-11"), 20 * MIN);
  const d = criarContagem({ dir: tmp() }); // saiu antes da meia-noite, percebido depois
  usar(d, em(23, 50), em(23, 58), {}); usar(d, em(23, 58), em(0, 30, 11), {}, (t) => t - em(23, 58));
  assert.equal(soma(d, "2026-03-10"), 8 * MIN); assert.equal(soma(d, "2026-03-11"), 0);
});

test("salvar e abrir de novo dá os mesmos trechos", () => {
  const dir = tmp(), c = criarContagem({ dir });
  usar(c, em(9), em(9, 10), { tit: 'aspas " e 日本' }); usar(c, em(9, 10), em(9, 20), { p: "x", sempre: true });
  c.parar(); c.salvar();
  assert.deepEqual(criarContagem({ dir }).dia("2026-03-10"), c.dia("2026-03-10"));
});

const projetos = [
  { id: "a", nome: "Site", cor: 1, palavras: ["padaria"], programas: [] },
  { id: "b", nome: "App", cor: 2, palavras: ["app padaria", "api"], programas: ["code.exe"] },
];
test("regras: palavra mais longa, depois programa; palavra inteira, sem ligar para acento", () => {
  const p = R.criarClassificador(projetos), de = (tit, app = "chrome.exe", x = {}) => p({ tit, app, ...x });
  assert.equal(de("PADÁRIA do Zé - Chrome"), "a");
  assert.equal(de("App Padaria - Chrome"), "b");
  assert.equal(de("Rapidez no trabalho"), "");
  assert.equal(de("docs/api: rotas"), "b");
  assert.equal(de("padaria", "code.exe"), "a");
  assert.equal(de("qualquer", "code.exe"), "b");
  assert.equal(de("padaria", "code.exe", { p: "b" }), "b");
  assert.equal(de("padaria", "code.exe", { p: "apagado" }), "a");
});

test("relatório soma igual por projeto, por programa e por dia, e exporta", () => {
  const trechos = { "2026-03-10": [{ s: em(9), e: em(10), app: "code.exe", tit: "x" }, { s: em(10), e: em(10, 30), app: "chrome.exe", tit: "padaria" }, { s: em(11), e: em(12), app: "jogo.exe", tit: "" }] };
  const r = R.montar({ de: "2026-03-09", ate: "2026-03-15", dia: (k) => trechos[k] || [], projetos, conta: (a) => a !== "jogo.exe", manuais: [{ id: "m", dia: "2026-03-12", ms: 30 * MIN, p: "a", nota: "Reunião" }] });
  assert.equal(r.total, 120 * MIN); assert.equal(r.dias.length, 7);
  for (const g of [r.projetos, r.programas, r.dias]) assert.equal(g.reduce((n, x) => n + x.ms, 0), r.total);
  assert.deepEqual(r.projetos.map((g) => [g.id, g.ms / MIN]).sort(), [["a", 60], ["b", 60]]);
  const t = R.csv(r, { nomeProjeto: (p) => p + ";=", nomePrograma: (a) => a || "=mão", titulos: ["Dia", "Projeto", "Programa", "Horas"] });
  assert.match(t, /^\ufeffDia;Projeto;Programa;Horas\r\n/); assert.match(t, /2026-03-10;"b;=";code\.exe;1,00/); assert.match(t, /;'=mão;0,50/);
});

test("jogos ficam de fora, ferramentas instaladas pelas mesmas lojas não", () => {
  for (const p of ["D:\\SteamLibrary\\steamapps\\common\\Hades\\Hades.exe", "C:\\Program Files\\Epic Games\\Fortnite\\x.exe", "C:\\XboxGames\\Halo\\h.exe"]) assert.equal(partes.ehJogo(p), true, p);
  for (const p of ["C:\\Program Files\\Epic Games\\UE_5.6\\Engine\\UnrealEditor.exe", "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender\\blender.exe", "C:\\Windows\\explorer.exe"]) assert.equal(partes.ehJogo(p), false, p);
});

test("título limpo e janela anônima", () => {
  assert.equal(partes.limpar("(12) Caixa de entrada"), "Caixa de entrada");
  assert.equal(partes.limpar("● main.js - site"), "main.js - site");
  assert.equal(partes.limpar("45% concluído"), "concluído");
  for (const t of ["Banco - Google Chrome (Incognito)", "Nova guia - [InPrivate]", "Banco - Navegação anônima"]) assert.ok(partes.ANONIMA.test(t), t);
  assert.ok(!partes.ANONIMA.test("Contrato privado - Word"));
});

test("módulo: regras criadas depois reorganizam as horas antigas; apagar limpa tudo", async () => {
  const dataDir = tmp(), f = {}, paradas = [], hoje = chaveDia(Date.now());
  fs.mkdirSync(path.join(dataDir, "dias"));
  const s = new Date(hoje + "T00:00").getTime();
  fs.writeFileSync(path.join(dataDir, "dias", hoje + ".json"), JSON.stringify({ v: 1, trechos: [[s, s + 60 * MIN, 0, 1, -1, 0]], textos: ["code.exe", "loja - VS Code"] }));
  fs.writeFileSync(path.join(dataDir, "programas.json"), JSON.stringify({ "code.exe": { nome: "VS Code", icone: "", jogo: false } }));
  await activate({ dataDir, handle: (n, fn) => { f[n] = fn; }, emit() {}, log() {}, onStop: (x) => paradas.push(x), host: { keepAlive() {}, getStartWithWindows: async () => false } });
  try {
    assert.equal((await f.estado()).ligado, false);
    assert.equal(f.relatorio(hoje, hoje).projetos[0].id, "");
    const e = f.regra({ nome: "Loja", palavra: "loja" }), id = e.projetos[0].id;
    assert.equal(f.relatorio(hoje, hoje).projetos[0].id, id);
    assert.throws(() => f["salvar-projeto"]({ nome: "LOJA" }), /Já existe/);
    f.regra({ nome: "Outro", palavra: "Loja" }); // a palavra muda de projeto
    assert.deepEqual(f.relatorio(hoje, hoje).projetos.map((g) => g.id), [(await f.estado()).projetos[1].id]);
    f.adicionar({ p: id, dia: hoje, minutos: 90, nota: "Visita" });
    assert.deepEqual(f["tool:work_time_report"]({}).projects, [{ project: "Loja", hours: 1.5 }, { project: "Outro", hours: 1 }]);
    f.modo("code.exe", "fora");
    assert.equal(f.relatorio(hoje, hoje).total, 90 * MIN);
    f["apagar-tudo"]();
    assert.equal(f.relatorio(hoje, hoje).total, 0);
    assert.equal(f["tool:work_time_now"]().counting, false);
  } finally { for (const p of paradas) p(); }
});

test("Windows: lê a janela da frente, o programa e o tempo parado", { skip: process.platform !== "win32", timeout: 120000 }, async () => {
  const titulo = "Projeto Pão 日本 " + Date.now(), vistos = [], apps = [], erros = [];
  const janela = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-Command",
    `Add-Type -AssemblyName System.Windows.Forms;$f=New-Object Windows.Forms.Form;$f.Text=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(titulo).toString("base64")}'));$f.TopMost=$true;$f.Add_Shown({$f.Activate()});[Windows.Forms.Application]::Run($f)`], { windowsHide: false, stdio: "ignore" });
  let leitor;
  try {
    await new Promise((ok, erro) => {
      const fim = setTimeout(() => erro(new Error("não achou a janela: " + JSON.stringify({ vistos: vistos.slice(-3), apps: apps.map((a) => a.novo), erros }))), 90000);
      leitor = vigiarJanela({ aoConhecer: (a) => apps.push(a), log: (...a) => erros.push(a.join(" ")), aoVer: (v) => { vistos.push(v); if (v.titulo === titulo) { clearTimeout(fim); ok(); } } });
      leitor.ligar();
    });
    const v = vistos.at(-1), a = apps.find((x) => x.novo === v.exe);
    assert.match(v.exe, /\\powershell\.exe$/i);
    assert.ok(Number.isInteger(v.parado) && v.parado >= 0);
    assert.ok(a.nome.length > 3, a.nome);
    assert.equal(Buffer.from(a.icone, "base64").subarray(1, 4).toString(), "PNG");
  } finally { if (leitor) leitor.desligar(); janela.kill(); }
});
