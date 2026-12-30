// Entrada da guitarra: junta os canais num só, devolve na hora para o fone e manda uma cópia para quem avalia.
class Captura extends AudioWorkletProcessor {
  constructor() {
    super();
    this.porta = null; this.buf = new Float32Array(512); this.n = 0; this.t = 0; this.forca = [0, 0];
    this.port.onmessage = (e) => { if (e.data.porta) this.porta = e.data.porta; };
  }
  process(entradas, saidas) {
    const e = entradas[0], s = saidas[0][0];
    if (!e || !e.length || !s) return true;
    // interfaces de guitarra costumam usar só um canal: soma os dois, ou fica com o que tem som
    const a = e[0], b = e[1];
    if (b) {
      let x = 0, y = 0;
      for (let i = 0; i < a.length; i++) { x += a[i] * a[i]; y += b[i] * b[i]; }
      this.forca[0] = this.forca[0] * 0.99 + x; this.forca[1] = this.forca[1] * 0.99 + y;
    }
    const [x, y] = this.forca, ga = !b || y < x * 0.01 ? 1 : x < y * 0.01 ? 0 : 0.5, gb = b ? 1 - ga : 0;
    for (let i = 0; i < a.length; i++) {
      const v = s[i] = a[i] * ga + (b ? b[i] * gb : 0);
      if (!this.n) this.t = currentTime + i / sampleRate;
      this.buf[this.n++] = v;
      if (this.n === this.buf.length) {
        if (this.porta) { const c = this.buf.slice(); this.porta.postMessage({ t: this.t, s: c }, [c.buffer]); }
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor("captura", Captura);
