// Transcrição · som: lê qualquer áudio ou vídeo e entrega 16 kHz ao motor; grava microfone e som do PC em canais separados.
"use strict";
(() => {
  const chamar = async (ch, ...a) => { const r = await piphin.invoke(ch, ...a); if (!r.ok) throw new Error(r.error); return r.data; };
  const carregados = new Map();
  const biblioteca = (nome) => {
    if (!carregados.has(nome)) carregados.set(nome, new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = `vendor/${nome}.js`; s.onload = ok;
      s.onerror = () => { carregados.delete(nome); no(new Error("Não deu para carregar uma parte do app")); };
      document.head.append(s);
    }));
    return carregados.get(nome);
  };

  // ---------------------------------------------------------------- ler (a Mediabunny lê por partes: arquivos de horas não enchem a memória)
  let lendo = null;
  async function ler({ id, url, canais }) {
    if (lendo) lendo.parar();
    const eu = (lendo = { id, fora: false, parar() { this.fora = true; if (this.conv) this.conv.cancel().catch(() => {}); } });
    let input = null;
    try {
      await biblioteca("mediabunny");
      const MB = Mediabunny;
      input = new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.UrlSource(url) });
      const faixa = await input.getPrimaryAudioTrack().catch(() => { throw new Error("Não deu para abrir este arquivo (corrompido ou formato desconhecido)"); });
      if (!faixa) throw new Error("Este arquivo não tem som");
      if (["ac3", "eac3"].includes(faixa.codec)) await biblioteca("ac3"); // som de filmes em MKV
      const duracao = await input.computeDuration();
      const saida = new WritableStream({ write: (c) => chamar("ler-dados", id, c.data, c.position) });
      const output = new MB.Output({ format: new MB.WavOutputFormat(), target: new MB.StreamTarget(saida, { chunked: true, chunkSize: 4 * 1024 * 1024 }) });
      const conv = await MB.Conversion.init({ input, output, tracks: "primary", showWarnings: false, video: { discard: true }, subtitle: { discard: true },
        audio: { codec: "pcm-s16", numberOfChannels: canais, sampleRate: 16000, forceTranscode: true } });
      if (!conv.isValid) throw new Error("Este PC não consegue ler o som deste arquivo");
      eu.conv = conv;
      if (eu.fora) return;
      conv.onProgress = (v) => Som.aoLer(id, v);
      await conv.execute();
      if (!eu.fora) await chamar("ler-fim", id, duracao);
    } catch (e) {
      if (!eu.fora) await chamar("ler-erro", id, e.message).catch(() => {});
    } finally { if (input) input.dispose(); if (lendo === eu) lendo = null; }
  }
  piphin.on("ler", ler);
  piphin.on("ler-parar", (id) => { if (lendo && lendo.id === id) lendo.parar(); });

  // ---------------------------------------------------------------- gravar
  let g = null;
  async function somDoPc() {
    if (!/Linux/.test(navigator.userAgent)) {
      const d = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 1 }, audio: true });
      if (!d.getAudioTracks().length) { d.getTracks().forEach((t) => t.stop()); throw new Error("O som do PC não está disponível"); }
      return d;
    }
    // no Linux o som do PC é gravado pelo "Monitor" da saída de som (PipeWire/PulseAudio)
    const mon = (await microfones(true)).find((d) => /^monitor/i.test(d.label));
    if (!mon) throw new Error("O som do PC não está disponível");
    return navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: mon.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  }
  async function microfones(todos) {
    let l = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
    if (l.length && !l.some((d) => d.label)) { // os nomes só aparecem depois de uma permissão
      try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); l = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput"); } catch { /* sem microfone */ }
    }
    return todos ? l : l.filter((d) => !/^monitor/i.test(d.label) && d.deviceId !== "communications");
  }

  async function gravar({ mic, som, micId }) {
    if (g) throw new Error("Já existe uma gravação em andamento");
    if (!mic && !som) throw new Error("Escolha o microfone, o som do PC ou os dois");
    const eu = (g = { fluxos: [], medidores: [] });
    let aberta = false;
    try {
      await biblioteca("mediabunny");
      const MB = Mediabunny;
      await chamar("gravar-inicio", { som, canais: mic && som ? 2 : 1 }); aberta = true;
      const fontes = [];
      if (mic) {
        const m = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: micId ? { exact: micId } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
          .catch(() => { throw new Error("O microfone não respondeu. Confira se ele está ligado e liberado no sistema."); });
        eu.fluxos.push(m); fontes.push(["mic", m]);
      }
      if (som) { const s = await somDoPc(); eu.fluxos.push(s); fontes.push(["som", s]); }
      const ac = (eu.ac = new AudioContext({ sampleRate: 48000 }));
      const destino = new MediaStreamAudioDestinationNode(ac, { channelCount: fontes.length });
      const junta = new ChannelMergerNode(ac, { numberOfInputs: fontes.length });
      fontes.forEach(([nome, s], i) => {
        const mono = new GainNode(ac, { channelCount: 1, channelCountMode: "explicit" }), med = new AnalyserNode(ac, { fftSize: 1024 });
        new MediaStreamAudioSourceNode(ac, { mediaStream: new MediaStream(s.getAudioTracks()) }).connect(mono).connect(junta, 0, i);
        mono.connect(med); eu.medidores.push([nome, med]);
      });
      junta.connect(destino);
      const alvo = new WritableStream({ write: (c) => chamar("gravar-dados", c.data, c.position) });
      eu.output = new MB.Output({ format: new MB.OggOutputFormat(), target: new MB.StreamTarget(alvo, { chunked: true, chunkSize: 64 * 1024 }) });
      const trilha = destino.stream.getAudioTracks()[0];
      eu.fonte = new MB.MediaStreamAudioTrackSource(trilha, { codec: "opus", bitrate: 48000 * fontes.length });
      eu.fonte.errorPromise.catch((e) => { Som.aoFalhar(e); });
      eu.output.addAudioTrack(eu.fonte);
      await eu.output.start();
      eu.t0 = performance.now();
    } catch (e) {
      soltar(eu); g = null;
      if (aberta) await chamar("gravar-fim", false).catch(() => {});
      throw e;
    }
  }
  function soltar(x) { for (const f of x.fluxos) f.getTracks().forEach((t) => t.stop()); if (x.ac) x.ac.close().catch(() => {}); }
  async function parar() {
    const eu = g;
    if (!eu || !eu.t0) return null;
    g = null;
    try { await eu.output.finalize(); } finally { soltar(eu); }
    return chamar("gravar-fim", true);
  }
  // tempo e volume, para a barra de cima
  function medir() {
    if (!g || !g.t0) return null;
    const r = { s: (performance.now() - g.t0) / 1000 };
    for (const [nome, med] of g.medidores) { const b = new Float32Array(med.fftSize); med.getFloatTimeDomainData(b); r[nome] = Math.min(1, Math.sqrt(b.reduce((a, v) => a + v * v, 0) / b.length) * 6); }
    return r;
  }
  window.Som = { chamar, gravar, parar, medir, microfones, aoLer: () => {}, aoFalhar: () => {} };
})();
