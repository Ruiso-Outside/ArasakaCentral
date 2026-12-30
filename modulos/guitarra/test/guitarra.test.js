// node --test: o ouvido e o avaliador contra uma guitarra sintética (limpa e distorcida), a leitura das tablaturas e o som da banda.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const web = (f) => path.join(__dirname, "..", "web", f);
const Ouvido = require(web("js/ouvido.js")), Avaliador = require(web("js/avaliador.js")), Aulas = require(web("js/aulas.js"));
const at = require(web("vendor/alphaTab.min.js")), Partitura = require(web("js/partitura.js"))(at);
const M = require("../module/musicas.js");

const R = 48000, E6 = [64, 59, 55, 50, 45, 40], DROPB = [61, 56, 52, 47, 42, 35];
let semente = 7; const acaso = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
// corda dedilhada (Karplus-Strong com atraso fracionário)
function corda(som, t, midi, dur, forca = 0.4) {
  const per = R / Ouvido.hz(midi) - 0.5, n = Math.floor(per), fr = per - n, l = Float32Array.from({ length: n + 2 }, () => acaso() * 2 - 1);
  const i0 = Math.round(t * R), tam = Math.round(dur * R); let ant = 0, y1 = 0;
  for (let i = 0, k = 0; i < tam + 300 && i0 + i < som.length; i++) {
    const a = l[k], b = l[(k + 1) % l.length], x = a * (1 - fr) + b * fr, y = 0.5 * (x + ant) * 0.9985; ant = x;
    l[(k + n + 1) % l.length] = y; k = (k + 1) % l.length;
    y1 += (y - y1) * 0.5; som[i0 + i] += forca * y1 * (i > tam ? 1 - (i - tam) / 300 : 1);
  }
}
const distorcer = (s, g) => { let a = 0, b = 0; return s.map((v) => { a += (Math.tanh(v * g) - a) * 0.45; b += (a - b) * 0.45; return b * 0.3 + (acaso() - 0.5) * 0.001; }); };
function tocar(eventos, faz, ganho) {
  let som = new Float32Array(Math.round((eventos.at(-1).t + 1) * R));
  eventos.forEach((e, k) => { const m = faz(e, k); if (m) for (const x of m) corda(som, e.t + (acaso() - 0.5) * 0.03, x, ((eventos[k + 1] || { t: e.t + 0.5 }).t - e.t) * 0.95); });
  if (ganho) som = distorcer(som, ganho);
  const r = new Map(), o = Ouvido.criarOuvido({ taxa: R }), av = Avaliador.criarAvaliador({ eventos, avisar: (x) => r.set(x.i, x) });
  for (let i = 0; i < som.length; i += 512) o.ouvir(som.subarray(i, i + 512), i / R, (q) => av.quadro(q));
  const c = { certa: 0, errada: 0, perdida: 0 }; for (const e of eventos) c[(r.get(e.i) || { r: "perdida" }).r]++;
  return { ...c, r };
}
const eventos = (l, passo) => l.map((m, i) => ({ i, t: 0.5 + i * passo, midis: [].concat(m), folga: 0 }));
const MELODIA = [40, 47, 43, 52, 50, 57, 55, 62, 59, 64, 52, 45, 48, 41, 53, 60], RIFF = [[35, 42, 47], 35, 35, [38, 45, 50], 35, [41, 48, 53], [40, 47, 52], 35];

for (const [nome, ganho] of [["limpo", 0], ["distorcido", 40]]) {
  test(`som ${nome}: notas e power chords certos são reconhecidos`, () => {
    assert.ok(tocar(eventos(MELODIA, 0.22), (e) => e.midis, ganho).certa >= 15);
    assert.ok(tocar(eventos([...RIFF, ...RIFF], 0.2), (e) => e.midis, ganho).certa >= 15);
  });
  test(`som ${nome}: uma casa fora é erro, e o app diz para que lado`, () => {
    for (const d of [1, -1]) {
      const x = tocar(eventos(MELODIA, 0.25), (e) => e.midis.map((m) => m + d), ganho);
      assert.ok(x.certa <= 1, `certas demais: ${x.certa}`);
      assert.ok([...x.r.values()].filter((j) => j.r === "errada" && j.desvio === d).length >= 13);
    }
  });
  test(`som ${nome}: nota não tocada não conta como certa, nem quando a tônica já soava no acorde anterior`, () => {
    const x = tocar(eventos([...RIFF, ...RIFF], 0.25), (e, k) => (k % 2 ? null : e.midis), ganho);
    assert.ok(x.certa >= 7 && x.certa <= 9, JSON.stringify(x));
    const s = tocar(eventos(RIFF, 0.25), () => null, ganho);
    assert.equal(s.certa + s.errada, 0);
  });
}

test("nota por nota: só anda quando a nota pedida soa", () => {
  const som = new Float32Array(R * 2); corda(som, 0.3, 46, 0.6); corda(som, 1.1, 45, 0.6);
  const v = [], o = Ouvido.criarOuvido({ taxa: R }), e = Avaliador.criarEspera({ avisar: (x) => v.push(x) });
  e.pedir({ i: 0, midis: [45], folga: 0 }, 0);
  o.ouvir(som, 0, (q) => e.quadro(q));
  assert.deepEqual(v, [{ i: 0, r: "errada", desvio: 1 }, { i: 0, r: "certa", desvio: 0 }]);
});

test("afinador: acerta a frequência de cada corda, de B1 a E4", () => {
  for (const m of [35, 40, 45, 50, 55, 59, 64]) for (const cent of [-20, 0, 12]) {
    const f = Ouvido.hz(m + cent / 100), som = Float32Array.from({ length: 24000 }, (_, i) => 0.2 * (0.5 * Math.sin((2 * Math.PI * f * i) / R) + Math.sin((4 * Math.PI * f * i) / R + 1) + 0.6 * Math.sin((6 * Math.PI * f * i) / R + 2)));
    const o = Ouvido.criarOuvido({ taxa: R }); o.ouvir(som, 0, () => {});
    assert.ok(Math.abs((Ouvido.midiDe(o.frequencia()) - m) * 100 - cent) < 2, `${m} ${cent}: ${o.frequencia()} em vez de ${f}`);
  }
});

test("todas as aulas abrem em qualquer afinação, com os compassos completos", () => {
  for (const afinacao of [E6, DROPB, [...E6, 35]]) for (const a of Aulas.LISTA) {
    const m = Partitura.abrir(Aulas.tex(a, afinacao)), f = Partitura.faixa(m, 0, 0);
    assert.deepEqual(f.cordas, afinacao);
    assert.ok(f.notas.length > 12);
    for (const b of m.score.tracks[0].staves[0].bars) assert.ok(Math.abs(b.voices[0].calculateDuration() - 3840) < 2, `${a.id}, compasso ${b.index + 1}`);
  }
});

test("lê Guitar Pro: repetições, mudança de andamento, ligadas e afinação; a banda dura o mesmo que a tablatura", () => {
  const aj = new at.Settings(), i = new at.importer.AlphaTexImporter();
  i.initFromString(`\\title "Prova" \\artist "Eu" \\tempo 120
\\track "Baixo" \\staff{tabs} \\tuning (G2 D2 A1 E1) \\instrument 33
.
0.4.1 | 0.4.1 | 0.4.1
\\track "Guitarra" \\staff{tabs} \\tuning (C#4 G#3 E3 B2 F#2 B1) \\instrument 30
.
\\ro 0.6.4 3.6{h}.4 5.6.4 (0.6 0.5).4 | \\rc 2 x.6.2 5.5{b (0 4)}.2 | \\tempo 60 7.6.2 7.6{t}.2`, aj);
  const m = Partitura.abrir(new Uint8Array(new at.exporter.Gp7Exporter().export(i.readScore(), aj)));
  const r = Partitura.resumo(m);
  assert.deepEqual([r.titulo, r.artista, r.faixas.length, r.faixas[0].nome], ["Prova", "Eu", 1, "Guitarra"]);
  const f = Partitura.faixa(m, r.faixas[0].i, r.faixas[0].k);
  assert.deepEqual(f.cordas, DROPB);
  assert.deepEqual(f.compassos.map((c) => c.numero), [1, 2, 1, 2, 3]);
  assert.deepEqual(f.notas.map((e) => +e.t.toFixed(3)), [0, 0.5, 1, 1.5, 2, 3, 4, 4.5, 5, 5.5, 6, 7, 8]);
  assert.deepEqual([f.notas[2].ligada, f.notas[4].livre, f.notas[5].folga, f.notas[3].notas.length], [true, true, 2, 2]);
  assert.equal(f.notas[12].fim, 12); // ligadura junta as duas
  const sf = new Uint8Array(fs.readFileSync(path.join(__dirname, "..", "module", "banda.sf3")));
  for (const [velocidade, esperado] of [[1, 12], [0.5, 24]]) {
    const s = Partitura.somDaBanda(m, { faixa: r.faixas[0].i, velocidade, taxa: 22050, sf }); let n = 0, p, vivo = 0;
    while ((p = s.pedaco(1000))) { n += p.banda.length / 2; for (const v of p.guia) vivo = Math.max(vivo, Math.abs(v)); }
    assert.ok(Math.abs(n / 22050 - esperado) < 0.1, `${n / 22050}`); assert.ok(vivo > 0.01);
  }
});

test("músicas: guarda uma cópia, não repete, recusa o que não é tablatura e pega o que cai em Downloads", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "guitarra-")), baixados = path.join(dir, "Downloads"); fs.mkdirSync(baixados);
  const l = M.criarMusicas(path.join(dir, "dados")), a = path.join(dir, "minha_musica.gp5"); fs.writeFileSync(a, "abc");
  const m = l.adicionar(a); assert.equal(m.titulo, "minha musica"); assert.ok(l.adicionar(a).repetida); assert.equal(l.lista().length, 1);
  assert.throws(() => l.adicionar(path.join(dir, "foto.png")), /tablatura/);
  fs.rmSync(a); assert.equal(Buffer.from(l.ler(m.id)).toString(), "abc");
  fs.writeFileSync(path.join(baixados, "velha.gp"), "1");
  const chegou = []; const parar = M.vigiar(baixados, (p) => chegou.push(path.basename(p)), { cada: 40 });
  fs.writeFileSync(path.join(baixados, "nova.gp.crdownload"), "2"); fs.writeFileSync(path.join(baixados, "nota.txt"), "3");
  await new Promise((r) => setTimeout(r, 120)); fs.renameSync(path.join(baixados, "nova.gp.crdownload"), path.join(baixados, "nova.gp"));
  await new Promise((r) => setTimeout(r, 250)); parar();
  assert.deepEqual(chegou, ["nova.gp"]);
  l.remover(m.id); assert.equal(l.lista().length, 0); assert.equal(fs.readdirSync(path.join(dir, "dados", "musicas")).length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});
