// Som: entrada da guitarra, saída para o fone, banda de acompanhamento e metrônomo, tudo no mesmo relógio.
"use strict";
const Som = (() => {
  const ouvintes = new Map();
  const on = (nome, fn) => { if (!ouvintes.has(nome)) ouvintes.set(nome, []); ouvintes.get(nome).push(fn); };
  const avisar = (nome, d) => { for (const f of ouvintes.get(nome) || []) f(d); };

  let ctx = null, fluxo = null, fonte = null, no = null, ganhos = {}, vol = { guitarra: 0.8, banda: 0.8, guia: 0.5, metronomo: 0.5 }, ligadoOuvir = true;
  const ouvidor = new Worker("js/trabalho-ouvido.js"), leitor = new Worker("js/trabalho-musica.js");
  ouvidor.onmessage = ({ data: m }) => { if (m.nota) avisar("nota", m); if (m.ataque != null) avisar("ataque", m.ataque); if ("nivel" in m) avisar("nivel", m); };
  let n = 0; const esperas = new Map();
  leitor.onmessage = ({ data: m }) => { const e = m && esperas.get(m.n); if (!e) return; esperas.delete(m.n); if (m.erro) e[1](new Error(m.erro)); else e[0](m.r); };
  const pedir = (fazer, o = {}) => new Promise((ok, falha) => { esperas.set(++n, [ok, falha]); leitor.postMessage({ n, fazer, ...o }); });

  async function contexto() {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: 0 });
      await ctx.audioWorklet.addModule("js/captura.worklet.js");
      for (const k of Object.keys(vol)) { const g = ctx.createGain(); g.connect(ctx.destination); ganhos[k] = g; }
      acertarVolumes();
    }
    if (ctx.state !== "running") await ctx.resume();
    return ctx;
  }
  function acertarVolumes() {
    if (!ctx) return;
    const v = { ...vol, guitarra: ligadoOuvir ? vol.guitarra * 1.5 : 0, banda: vol.banda * 4, guia: vol.guia * 4 }; // o sintetizador sai baixo
    for (const k in v) ganhos[k].gain.setTargetAtTime(v[k], ctx.currentTime, 0.02);
  }
  async function aparelhos() {
    let l = await navigator.mediaDevices.enumerateDevices();
    if (l.some((d) => d.kind === "audioinput" && !d.label)) {
      try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); l = await navigator.mediaDevices.enumerateDevices(); } catch { /* sem entrada */ }
    }
    const so = (tipo) => l.filter((d) => d.kind === tipo && d.deviceId !== "default" && d.deviceId !== "communications").map((d) => ({ id: d.deviceId, nome: d.label || "Sem nome" }));
    return { entradas: so("audioinput"), saidas: so("audiooutput") };
  }
  async function saida(id) {
    await contexto();
    try { await ctx.setSinkId(id || ""); return true; } catch { await ctx.setSinkId("").catch(() => {}); return !id; }
  }
  function soltarEntrada() {
    if (fluxo) for (const t of fluxo.getTracks()) { t.onended = null; t.stop(); }
    if (fonte) fonte.disconnect();
    if (no) { no.disconnect(); no.port.postMessage({ porta: null }); }
    fluxo = fonte = no = null;
  }
  async function entrada(id) {
    soltarEntrada();
    if (!id) return false;
    await contexto();
    const f = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: id }, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 }, latency: { ideal: 0 } } });
    soltarEntrada(); // trocou de novo enquanto abria
    fluxo = f;
    fonte = ctx.createMediaStreamSource(f);
    no = new AudioWorkletNode(ctx, "captura", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    const canal = new MessageChannel();
    no.port.postMessage({ porta: canal.port1 }, [canal.port1]);
    ouvidor.postMessage({ porta: canal.port2, taxa: ctx.sampleRate }, [canal.port2]);
    fonte.connect(no).connect(ganhos.guitarra);
    f.getAudioTracks()[0].onended = () => { soltarEntrada(); avisar("caiu"); };
    return true;
  }
  const saindo = () => (ctx ? ctx.outputLatency || ctx.baseLatency || 0 : 0); // do relógio até o fone
  function atrasoDoFone() { // da corda até o fone, passando pelo PC
    const s = fluxo ? fluxo.getAudioTracks()[0].getSettings() : {};
    return Math.round(((s.latency || 0.01) + saindo() + (ctx ? ctx.baseLatency : 0)) * 1000);
  }
  function clique(quando, forte) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = forte ? 1568 : 1046; g.gain.setValueAtTime(0.0001, quando);
    g.gain.exponentialRampToValueAtTime(forte ? 0.7 : 0.45, quando + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, quando + 0.05);
    o.connect(g).connect(ganhos.metronomo); o.start(quando); o.stop(quando + 0.06);
    return o;
  }
  async function tom(midi) { // som de referência do afinador
    await contexto();
    const t = ctx.currentTime + 0.02, g = ctx.createGain(); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    [1, 2, 3].forEach((h) => { const o = ctx.createOscillator(), k = ctx.createGain(); o.frequency.value = 440 * 2 ** ((midi - 69) / 12) * h; k.gain.value = 1 / h; o.connect(k).connect(g); o.start(t); o.stop(t + 1.9); });
  }

  // toca um trecho da banda em pedaços, já pedindo os próximos. Devolve o instante em que a música começa
  let tocando = null;
  function parar() {
    if (!tocando) return;
    const t = tocando; tocando = null; clearInterval(t.relogio);
    for (const s of t.fontes) { try { s.stop(); } catch { /* já parou */ } }
  }
  async function tocar({ faixa, velocidade, transpor, de, ate, contagem = [], cliques = [] }) {
    parar();
    const eu = tocando = { fontes: new Set(), relogio: 0 };
    await contexto();
    await pedir("tocar", { faixa, velocidade, transpor, de, ate, taxa: ctx.sampleRate });
    const PEDACO = 1000, prontos = [await pedir("pedaco", { ms: PEDACO })];
    if (tocando !== eu) return null;
    const pre = contagem.length ? contagem.at(-1).fim : 0;
    const inicio = ctx.currentTime + 0.12 + pre;
    const guardar = (s) => { eu.fontes.add(s); s.onended = () => eu.fontes.delete(s); };
    for (const c of contagem) guardar(clique(inicio - pre + c.t, c.forte));
    let k = 0, acabou = false, pedindo = false, ic = 0;
    const por = (p) => {
      for (const parte of ["banda", "guia"]) {
        const s = p[parte]; if (!s || !s.length) continue;
        const b = ctx.createBuffer(2, s.length / 2, ctx.sampleRate), l = b.getChannelData(0), r = b.getChannelData(1);
        for (let i = 0; i < l.length; i++) { l[i] = s[2 * i]; r[i] = s[2 * i + 1]; }
        const f = ctx.createBufferSource(); f.buffer = b; f.connect(ganhos[parte]);
        const t = inicio + p.t, atraso = ctx.currentTime - t;
        if (atraso < b.duration) { f.start(Math.max(t, 0), Math.max(0, atraso)); guardar(f); }
      }
    };
    let ate_ = 0;
    const receber = (p) => { if (!p) { acabou = true; return; } const tam = (p.banda || p.guia).length / 2 / ctx.sampleRate; por({ ...p, t: ate_ }); ate_ += tam; k++; };
    receber(prontos[0]);
    const passo = async () => {
      if (tocando !== eu) return;
      const ja = ctx.currentTime - inicio;
      while (ic < cliques.length && cliques[ic].t < ja + 1.5) { const c = cliques[ic++]; if (c.t >= ja) guardar(clique(inicio + c.t, c.forte)); }
      if (pedindo || acabou) return;
      pedindo = true;
      try { while (!acabou && tocando === eu && ate_ < ctx.currentTime - inicio + 8) { const p = await pedir("pedaco", { ms: PEDACO }); if (tocando === eu) receber(p); } }
      finally { pedindo = false; }
    };
    eu.relogio = setInterval(passo, 250); passo();
    return inicio;
  }

  navigator.mediaDevices.addEventListener("devicechange", () => avisar("aparelhos"));
  return {
    on, contexto, aparelhos, saida, entrada, soltarEntrada, atrasoDoFone, saindo, clique, tom, tocar, parar, pedir,
    temEntrada: () => !!fluxo,
    agora: () => (ctx ? ctx.currentTime : 0),
    ouvidor: (m) => ouvidor.postMessage(m),
    volumes(v) { Object.assign(vol, v); acertarVolumes(); }, volume: (k) => vol[k],
    ouvir(sim) { ligadoOuvir = sim; acertarVolumes(); },
  };
})();
