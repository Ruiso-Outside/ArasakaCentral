// node --test: do resultado do Whisper ao texto e às legendas, a escolha do pacote do motor e o download conferido.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const L = require("../module/web/js/legendas.js");
const criarMotor = require("../module/motor.js");

const tk = (text, a, b) => ({ text, offsets: { from: a, to: b } });
const seg = (text, a, b, tokens) => ({ text, offsets: { from: a, to: b }, tokens });

test("lê o resultado do Whisper e junta os pedaços em palavras", () => {
  const r = L.lerWhisper({ transcription: [seg(" Olá, transcrição.", 1000, 3000, [tk("[_BEG_]", 1000, 1000), tk(" Olá", 1000, 1400), tk(",", 1400, 1500), tk(" trans", 1600, 2000), tk("crição", 2000, 2800), tk(".", 2800, 3000), tk("[_TT_150]", 3000, 3000)])] });
  assert.deepEqual(r, [{ s: 1, e: 3, t: "Olá, transcrição.", p: [[1, 1.5, "Olá,"], [1.6, 3, " transcrição."]] }]);
});

test("com o detector de fala, as palavras voltam para o tempo do arquivo", () => {
  // silêncio até 10 s e entre 11 e 20 s: o motor ouviu tudo colado
  const fala = [[0, 1, 10], [1.2, 2.2, 20]];
  const t = [seg(" Oi. Tudo bem?", 10000, 21000, [tk(" Oi", 0, 500), tk(".", 500, 1100), tk(" Tudo", 1150, 1700), tk(" bem", 1700, 2100), tk("?", 2100, 2200)])];
  assert.deepEqual(L.lerWhisper({ fala, transcription: t })[0].p, [[10, 11, "Oi."], [20, 20.5, " Tudo"], [20.5, 21, " bem?"]]);
  const certo = [seg(" Tudo bem", 20000, 21000, [tk(" Tudo", 20000, 20500), tk(" bem", 20500, 21000)])]; // motor que já converte
  assert.deepEqual(L.lerWhisper({ fala, transcription: certo })[0].p, [[20, 20.5, "Tudo"], [20.5, 21, " bem"]]);
});

test("horário de palavra fora do trecho não é usado; marcas sem fala somem; repetição em série vira uma", () => {
  const fora = L.lerWhisper({ transcription: [seg(" Oi gente", 60000, 62000, [tk(" Oi", 100, 200), tk(" gente", 200, 400)])] });
  assert.equal(fora[0].p, undefined);
  assert.equal(L.lerWhisper({ transcription: [seg(" [BLANK_AUDIO]", 0, 1000), seg(" (música)", 1000, 2000), seg(" ♪", 2000, 3000), seg(" ...", 3000, 4000)] }).length, 0);
  assert.equal(L.lerWhisper({ transcription: [0, 1, 2, 3, 4].map((i) => seg(" Obrigado.", i * 1000, i * 1000 + 900)) }).length, 1);
  assert.equal(L.lerWhisper({ transcription: [0, 1].map((i) => seg(" Sim.", i * 1000, i * 1000 + 900)) }).length, 2);
});

const LONGO = { s: 10, e: 40, t: "Bom dia a todos, hoje vamos falar sobre o orçamento do próximo ano, que precisa ser aprovado até sexta. Depois disso, cada equipe apresenta o que falta para fechar o projeto e quem fica responsável por cada parte do trabalho." };
test("legendas cabem em duas linhas, não se atropelam e não perdem palavra", () => {
  for (const colunas of [26, 42]) {
    const c = L.legendas([LONGO, { s: 40, e: 41, t: "Certo?" }], { colunas });
    for (const [i, x] of c.entries()) {
      assert.ok(x.l.length <= 2 && x.l.every((l) => l.length <= colunas), JSON.stringify(x));
      assert.ok(x.e > x.s && x.e - x.s <= 6.5, JSON.stringify(x));
      if (c[i + 1]) assert.ok(x.e <= c[i + 1].s + 0.001);
    }
    assert.equal(c.flatMap((x) => x.l).join(" "), LONGO.t + " Certo?");
  }
});

test("japonês e chinês quebram sem espaços", () => {
  const t = "これはとても長い字幕のテストです。画面からはみ出さないように二行に分けて表示する必要があります。";
  const c = L.legendas([{ s: 0, e: 12, t }], { colunas: 42 });
  assert.equal(c.flatMap((x) => x.l).join(""), t);
  assert.ok(c.every((x) => x.l.every((l) => [...l].length <= 21)));
});

test("SRT, VTT e texto", () => {
  const s = [{ s: 3661.5, e: 3663, t: "A < B & C", v: 0 }, { s: 3663, e: 3665, t: "Certo.", v: 1 }];
  assert.equal(L.srt(s), "1\n01:01:01,500 --> 01:01:03,000\nA < B & C\n\n2\n01:01:03,000 --> 01:01:05,000\nCerto.\n");
  assert.match(L.vtt(s), /^WEBVTT\n\n01:01:01\.500 --> 01:01:03\.000\nA &lt; B &amp; C\n/);
  assert.equal(L.txt(s, { horarios: true, nomes: ["Eu", "Ana"] }), "[1:01:01] Eu: A < B & C\n\n[1:01:03] Ana: Certo.\n");
  assert.equal(L.txt([{ s: 0, e: 1, t: "Um." }, { s: 1, e: 2, t: "Dois." }, { s: 9, e: 10, t: "Três." }]), "Um. Dois.\n\nTrês.\n");
});

test("quem falou sai do volume de cada canal", () => {
  const vol = [...Array(10).fill([900, 10]), ...Array(10).fill([20, 500])];
  assert.deepEqual(L.quemFalou([{ s: 0, e: 1, t: "a" }, { s: 1, e: 2, t: "b" }, { s: 5, e: 6, t: "c" }], vol, 0.1).map((x) => x.v), [0, 1, undefined]);
});

const pasta = () => fs.mkdtempSync(path.join(os.tmpdir(), "transcricao-"));
test("pacote do motor: o deste sistema e, com placa, o CUDA que o driver aceita", { skip: process.arch !== "x64" }, () => {
  const m = criarMotor(pasta()), assets = ["whisper-bin-x64.zip", "whisper-bin-Win32.zip", "whisper-blas-bin-x64.zip", "whisper-bin-win-cuda-11.8.0-x64.zip", "whisper-bin-win-cuda-12.4.0-x64.zip", "whisper-bin-win-cuda-13.3.0-x64.zip", "whisper-bin-ubuntu-x64.tar.gz"].map((name) => ({ name }));
  const e = (o) => m.escolherPacote(assets, o).name;
  if (process.platform !== "win32") return assert.equal(e({}), "whisper-bin-ubuntu-x64.tar.gz");
  assert.equal(e({}), "whisper-bin-x64.zip");
  assert.equal(e({ placa: true, cuda: 12.8 }), "whisper-bin-win-cuda-12.4.0-x64.zip");
  assert.equal(e({ placa: true, cuda: 13.3 }), "whisper-bin-win-cuda-13.3.0-x64.zip");
  assert.throws(() => e({ placa: true, cuda: 10 }), /driver/);
});

test("download continua de onde parou e só vale com o SHA-256 certo", async () => {
  const dados = crypto.randomBytes(300000), sha = crypto.createHash("sha256").update(dados).digest("hex");
  let pedidos = [];
  const srv = http.createServer((q, r) => {
    pedidos.push(q.headers.range || "tudo");
    const ini = Number((/bytes=(\d+)-/.exec(q.headers.range || "") || [])[1] || 0);
    r.writeHead(ini ? 206 : 200, { "content-length": dados.length - ini });
    if (!ini) { r.write(dados.subarray(0, 100000)); return setTimeout(() => r.destroy(), 100); } // cai no meio
    r.end(dados.subarray(ini));
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${srv.address().port}/x`, dir = pasta(), m = criarMotor(dir), o = { avanco() {} };
  try {
    await m.baixar({ url, dest: path.join(dir, "a.bin"), sha, tamanho: dados.length }, o);
    assert.deepEqual(fs.readFileSync(path.join(dir, "a.bin")), dados);
    assert.equal(pedidos[0], "tudo"); assert.match(pedidos[1], /^bytes=\d+-$/);
    await assert.rejects(m.baixar({ url, dest: path.join(dir, "b.bin"), sha: "0".repeat(64), tamanho: dados.length }, o), /defeito/);
    assert.ok(!fs.existsSync(path.join(dir, "b.bin")));
  } finally { srv.close(); srv.closeAllConnections(); }
});
