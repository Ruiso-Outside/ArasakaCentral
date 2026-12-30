// Partitura: lê o arquivo (Guitar Pro 3 a 8, MusicXML) com o alphaTab e entrega só o que a tela e o avaliador precisam,
// com os horários em segundos na velocidade original e as repetições já desdobradas. Também gera o som da banda.
// Cordas: a posição 0 é a mais aguda, como na tablatura.
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica;
  else raiz.Partitura = fabrica(raiz.alphaTab);
})(typeof self !== "undefined" ? self : this, (at) => {
  "use strict";
  const serve = (s) => !s.isPercussion && s.tuning && s.tuning.length >= 6 && s.tuning.length <= 8;
  const temNotas = (s) => s.bars.some((b) => b.voices.some((v) => v.beats.some((x) => x.notes.length)));

  function abrir(dados) { // Uint8Array de um arquivo ou texto alphaTex (as aulas)
    const ajustes = new at.Settings();
    let score;
    if (typeof dados === "string") { const i = new at.importer.AlphaTexImporter(); i.initFromString(dados, ajustes); score = i.readScore(); }
    else score = at.importer.ScoreLoader.loadScoreFromBytes(dados, ajustes);
    const midi = new at.midi.MidiFile(), g = new at.midi.MidiFileGenerator(score, ajustes, new at.midi.AlphaSynthMidiFileHandler(midi, true));
    g.generate();
    const barras = g.tickLookup.masterBars;
    // mapa de tempo: [tick, segundos, bpm]
    const mapa = [];
    for (const b of barras) for (const c of b.tempoChanges) {
      const u = mapa.at(-1);
      if (!u) mapa.push([c.tick, 0, c.tempo]);
      else if (u[2] !== c.tempo && c.tick > u[0]) mapa.push([c.tick, u[1] + ((c.tick - u[0]) * 60) / (960 * u[2]), c.tempo]);
      else if (c.tick === u[0]) u[2] = c.tempo;
    }
    if (!mapa.length) mapa.push([0, 0, score.tempo || 120]);
    const seg = (tick) => { let k = mapa.length - 1; while (k > 0 && mapa[k][0] > tick) k--; const [t, s, b] = mapa[k]; return s + ((tick - t) * 60) / (960 * b); };
    return { score, midi, barras, seg, ajustes };
  }

  function resumo({ score, barras, seg }) {
    const faixas = [];
    score.tracks.forEach((t, i) => t.staves.forEach((s, k) => {
      if (serve(s) && temNotas(s)) faixas.push({ i, k, nome: t.name || `Guitarra ${i + 1}`, cordas: s.tuning.map((m) => m + (s.capo || 0)), capo: s.capo || 0, tamanho: s.bars.reduce((n, b) => n + b.voices.reduce((m, v) => m + v.beats.reduce((x, y) => x + y.notes.length, 0), 0), 0) });
    }));
    return { titulo: score.title || "", artista: score.artist || "", bpm: Math.round(score.tempo), duracao: seg(barras.at(-1).end), compassos: score.masterBars.length, faixas };
  }

  function faixa({ score, barras, seg }, i, k, { aparar } = {}) {
    const staff = score.tracks[i].staves[k], n = staff.tuning.length;
    const compassos = [], pulsos = [], porTick = new Map();
    let fim = 0;
    barras.forEach((b, idx) => {
      const mb = b.masterBar;
      compassos.push({ t: seg(b.start), fim: seg(b.end), tick: b.start, tickFim: b.end, numero: mb.index + 1, parte: mb.section ? mb.section.text || mb.section.marker || "" : "" });
      const passo = (960 * 4) / mb.timeSignatureDenominator;
      for (let t = b.start, j = 0; t < b.end - 1; t += passo, j++) pulsos.push({ t: seg(t), forte: j === 0 });
      const bar = staff.bars[mb.index];
      if (!bar) return;
      for (const v of bar.voices) for (const be of v.beats) {
        if (be.isEmpty || !be.notes.length || be.graceType) continue;
        const a = b.start + be.playbackStart, z = Math.min(b.end, a + be.playbackDuration);
        if (a >= b.end) continue;
        const e = porTick.get(a) || { tick: a, fim: z, notas: [], pm: true, ligada: true, livre: false, folga: 0, tremulo: false, nome: be.chord ? be.chord.name : "", letra: be.text || "" };
        for (const x of be.notes) {
          const c = n - x.string;
          if (c < 0 || c >= n) continue;
          if (x.isTieDestination) { // continua a anterior: só estica
            const ant = [...porTick.values()].reverse().find((p) => p.tick < a && p.notas.some((y) => y.c === c));
            if (ant) ant.fim = Math.max(ant.fim, z);
            continue;
          }
          const natural = x.harmonicType !== 0, deslize = x.slideOrigin && x.slideOrigin.slideOutType === 2;
          e.notas.push({ c, casa: x.fret, morta: x.isDead, harm: natural, mudo: x.isPalmMute });
          e.fim = Math.max(e.fim, z);
          if (!x.isPalmMute) e.pm = false;
          if (!x.hammerPullOrigin && !deslize) e.ligada = false;
          if (natural || be.hasWhammyBar) e.livre = true;
          if (x.hasBend) e.folga = Math.max(e.folga, Math.ceil(Math.max(0, ...x.bendPoints.map((p) => p.value)) / 2));
          if (x.slideInType || (x.slideOutType && x.slideOutType !== 2) || x.vibrato) e.folga = Math.max(e.folga, 1);
        }
        if (be.isTremolo) e.tremulo = true;
        if (e.notas.length) porTick.set(a, e);
      }
      fim = b.end;
    });
    const notas = [...porTick.values()].sort((a, b) => a.tick - b.tick).map((e, j) => {
      const soam = e.notas.filter((x) => !x.morta);
      return { i: j, t: seg(e.tick), fim: seg(e.fim), notas: e.notas.sort((a, b) => a.c - b.c), pm: e.pm, ligada: e.ligada, folga: e.folga, livre: e.livre || !soam.length, nome: e.nome, letra: e.letra };
    });
    if (aparar && notas.length) { // as faixas de uma cifra têm tamanhos diferentes: cada uma acaba na sua última nota
      while (compassos.at(-1).t > notas.at(-1).t) compassos.pop();
      fim = compassos.at(-1).tickFim; while (pulsos.at(-1).t >= seg(fim) - 0.001) pulsos.pop();
    }
    return { cordas: staff.tuning.map((m) => m + (staff.capo || 0)), capo: staff.capo || 0, compassos, pulsos, notas, duracao: seg(fim) };
  }

  // Som em pedaços, em duas partes separadas: a banda e a guitarra que a pessoa está aprendendo (volumes independentes na tela)
  function somDaBanda(m, { faixa: alvo, velocidade = 1, transpor = 0, de = 0, ate = 0, sozinha = false, taxa, sf }) {
    const midi = new at.midi.MidiFile();
    new at.midi.MidiFileGenerator(m.score, m.ajustes, new at.midi.AlphaSynthMidiFileHandler(midi, true)).generate();
    for (const t of midi.tracks) for (const e of t.events) if (e instanceof at.midi.TempoChangeEvent) e.beatsPerMinute *= velocidade;
    const canais = (t) => [t.playbackInfo.primaryChannel, t.playbackInfo.secondaryChannel];
    const partes = [false, true].map((guia) => {
      const o = new at.synth.AudioExportOptions();
      o.sampleRate = taxa; o.soundFonts = [sf]; o.metronomeVolume = 0;
      m.score.tracks.forEach((t, i) => {
        for (const c of canais(t)) {
          o.trackVolume.set(c, (i === alvo) === guia && !(sozinha && i !== alvo) ? 1 : 0);
          if (transpor && !t.staves[0].isPercussion) o.trackTranspositionPitches.set(c, transpor);
        }
      });
      if (de || ate) { const r = new at.synth.PlaybackRange(); r.startTick = de; r.endTick = ate; o.playbackRange = r; }
      const x = new at.synth.AlphaSynthAudioExporter(o);
      x.loadMidiFile(midi); x.setup();
      return x;
    });
    return { pedaco: (ms) => { const [banda, guia] = partes.map((x) => { const c = x.render(ms); return c ? c.samples : null; }); return banda || guia ? { banda, guia } : null; } };
  }

  return { abrir, resumo, faixa, somDaBanda };
});
