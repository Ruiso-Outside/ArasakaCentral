// Ouvido: transforma o som da guitarra em ataques (a palhetada) e na força de cada nota da escala.
// Sem tela e sem áudio do navegador: roda no trabalhador (trabalho-ouvido.js) e nos testes.
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Ouvido = fabrica();
})(typeof self !== "undefined" ? self : this, () => {
  "use strict";
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  const midiDe = (f) => 69 + 12 * Math.log2(f / 440);

  // FFT real simples (radix-2); devolve só o módulo das frequências
  function criarFFT(n) {
    const bits = Math.log2(n), rev = new Uint32Array(n), cos = new Float64Array(n / 2), sen = new Float64Array(n / 2);
    const re = new Float64Array(n), im = new Float64Array(n), janela = new Float64Array(n), mag = new Float32Array(n / 2 + 1);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); rev[i] = r; }
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sen[i] = Math.sin((2 * Math.PI * i) / n); }
    for (let i = 0; i < n; i++) janela[i] = (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)) * (4 / n);
    return (anel, fim) => { // anel: memória circular (tamanho potência de 2); fim: posição depois da última amostra
      const mask = anel.length - 1;
      for (let i = 0; i < n; i++) { re[rev[i]] = anel[(fim - n + i) & mask] * janela[i]; im[i] = 0; }
      for (let t = 2; t <= n; t <<= 1) {
        const m = t >> 1, passo = n / t;
        for (let i = 0; i < n; i += t) for (let j = 0, k = 0; j < m; j++, k += passo) {
          const a = i + j, b = a + m, x = re[b] * cos[k] + im[b] * sen[k], y = im[b] * cos[k] - re[b] * sen[k];
          re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
        }
      }
      for (let i = 0; i <= n / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
      return mag;
    };
  }

  const GRAVE = 26, AGUDA = 96; // D1 a C7: de sete cordas em drop A até a última casa
  const PARCIAIS = 14;

  function criarOuvido({ taxa }) {
    const anel = new Float32Array(16384), mask = anel.length - 1;
    let pos = 0, desde = 0;
    const PASSO = 256;
    const espectros = [4096, 2048].map((n) => ({ n, fft: criarFFT(n), branco: new Float32Array(n / 2 + 1), acum: new Float64Array(n / 2 + 2), sal: new Float32Array(AGUDA + 1) }));
    // ataques: quanto o espectro cresceu em relação a uns 27 ms antes (janela longa, para a batida das notas graves não enganar)
    const rapida = criarFFT(2048), LAG = 5, F0 = Math.round((700 * 2048) / taxa), F1 = Math.round((8000 * 2048) / taxa);
    const passados = Array.from({ length: LAG }, () => new Float32Array(F1 + 2)), fluxos = new Float32Array(40), ordem = new Float32Array(40);
    let nf = 0, ultimoAtaque = -1, forcaAtaque = 0, antes = { v: 0, t: 0, alto: false }, antes2 = 0, piso = 1e-4, volta = 0;

    // espectro "achatado": cada pico vale pela altura sobre a vizinhança, para a distorção e o timbre não mandarem
    function achatar(e) {
      const mag = e.fft(anel, pos), N = e.n / 2, larg = Math.max(6, Math.round((180 * e.n) / taxa));
      for (let i = 0; i <= N; i++) e.acum[i + 1] = e.acum[i] + mag[i];
      let maior = 0;
      for (let i = 0; i <= N; i++) if (mag[i] > maior) maior = mag[i];
      const chao = maior * 0.002 + 1e-7;
      for (let i = 0; i <= N; i++) {
        const a = Math.max(0, i - larg), b = Math.min(N, i + larg);
        const media = (e.acum[b + 1] - e.acum[a]) / (b - a + 1);
        e.branco[i] = Math.min(3, mag[i] / (media + chao)) * Math.min(1, (mag[i] / (maior * 0.02 + 1e-9)) ** 0.5);
      }
    }
    const ler = (e, f) => { const x = (f * e.n) / taxa, i = x | 0, r = x - i; return i + 1 > e.n / 2 ? 0 : e.branco[i] * (1 - r) + e.branco[i + 1] * r; };
    // força de cada nota: o que há nos harmônicos dela menos o que há no meio do caminho entre eles
    function notas(e) {
      for (let m = GRAVE; m <= AGUDA; m++) {
        const f = hz(m);
        let s = 0, pesos = 0;
        for (let k = 1; k <= PARCIAIS; k++) {
          const g = f * k;
          if (g > 5200) break;
          const p = 0.88 ** (k - 1) * (g < 110 ? 0.5 : 1); // graves muito baixos quase não passam pelo captador nem pela caixa
          const pico = Math.max(ler(e, g), 0.92 * ler(e, g * 1.0087), 0.92 * ler(e, g / 1.0087)); // aceita 15 centésimos de desafinação
          s += p * (pico - 0.5 * (ler(e, f * (k - 0.5)) + ler(e, f * (k + 0.5))));
          pesos += p;
        }
        e.sal[m] = Math.max(0, s / pesos);
      }
      return e.sal;
    }

    function passo(tempo, quadros) {
      let soma = 0;
      for (let i = 0; i < 1024; i++) { const v = anel[(pos - 1024 + i) & mask]; soma += v * v; }
      const rms = Math.sqrt(soma / 1024);
      piso = rms < piso ? piso * 0.9 + rms * 0.1 : Math.min(piso * 1.0004, 0.01); // chiado de fundo: desce depressa e sobe bem devagar
      const porta = Math.max(0.0015, piso * 3);
      const tocando = rms > porta;

      const mag = rapida(anel, pos), velho = passados[nf % LAG];
      let fluxo = 0;
      for (let i = F0; i < F1; i++) {
        const l = Math.log1p(3000 * mag[i]), m = Math.max(velho[i - 1], velho[i], velho[i + 1]); // vizinhos: um vibrato não é ataque
        if (l > m) fluxo += l - m;
      }
      fluxo = nf < LAG ? 0 : fluxo / (F1 - F0);
      for (let i = F0 - 1; i <= F1; i++) velho[i] = Math.log1p(3000 * mag[i]);
      ordem.set(fluxos); ordem.sort();
      // o ataque é o pico do crescimento; logo depois dele, só outro de força parecida conta
      let ataque = null;
      if (antes.alto && antes.v > antes2 && antes.v >= fluxo && antes.t - ultimoAtaque > 0.05 && antes.v > forcaAtaque * Math.exp((ultimoAtaque - antes.t) / 0.08)) {
        ataque = antes.t - 0.025; ultimoAtaque = antes.t; forcaAtaque = antes.v * 0.8;
      }
      antes2 = antes.v;
      antes = { v: fluxo, t: tempo, alto: tocando && fluxo > ordem[20] * 2 + 0.03 };
      fluxos[nf++ % fluxos.length] = fluxo;

      volta ^= 1;
      const q = { t: tempo, rms, tocando, ataque, longo: null, curto: null };
      if (volta && tocando) { for (const e of espectros) { achatar(e); notas(e); } q.longo = espectros[0].sal; q.curto = espectros[1].sal; }
      if (volta || ataque != null) quadros(q);
    }

    return {
      // tempo: o instante da primeira amostra do bloco, em segundos. Os quadros reaproveitam a memória: use na hora
      ouvir(bloco, tempo, quadros) {
        for (let i = 0; i < bloco.length; i++) {
          anel[pos & mask] = bloco[i]; pos++;
          if (++desde >= PASSO) { desde = 0; passo(tempo + (i + 1) / taxa, quadros); }
        }
      },
      // afinador: frequência da corda (autocorrelação normalizada), ou null se não houver uma nota clara
      frequencia(min = 40, max = 700) {
        const D = 4, n = 1280, fr = taxa / D, x = new Float32Array(n + Math.ceil(fr / min) + 2), total = x.length;
        for (let i = 0; i < total; i++) { let s = 0; for (let j = 0; j < D; j++) s += anel[(pos - (total - i) * D + j) & mask]; x[i] = s / D; }
        let media = 0; for (const v of x) media += v; media /= total; for (let i = 0; i < total; i++) x[i] -= media;
        const a = Math.floor(fr / max), b = Math.ceil(fr / min), r = new Float32Array(b + 2);
        for (let L = a - 1; L <= b + 1; L++) { let c = 0, e = 0; for (let i = 0; i < n; i++) { c += x[i] * x[i + L]; e += x[i] * x[i] + x[i + L] * x[i + L]; } r[L] = e > 1e-7 ? (2 * c) / e : 0; }
        let topo = 0; for (let L = a; L <= b; L++) if (r[L] >= r[L - 1] && r[L] >= r[L + 1] && r[L] > topo) topo = r[L];
        if (topo < 0.8) return null;
        let L0 = 0; for (let L = a; L <= b; L++) if (r[L] >= r[L - 1] && r[L] >= r[L + 1] && r[L] > topo * 0.93) { L0 = L; break; }
        // ajuste fino na taxa inteira
        const N = 4096, c0 = L0 * D, rr = [];
        for (let L = c0 - 6; L <= c0 + 6; L++) { let c = 0, e = 0; for (let i = 0; i < N; i++) { const u = anel[(pos - N - L + i) & mask], v = anel[(pos - N + i) & mask]; c += u * v; e += u * u + v * v; } rr.push(e ? (2 * c) / e : 0); }
        let k = 1; for (let i = 1; i < rr.length - 1; i++) if (rr[i] > rr[k]) k = i;
        const d = rr[k - 1] - 2 * rr[k] + rr[k + 1], pico = c0 - 6 + k + (d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (rr[k - 1] - rr[k + 1])) / d)) : 0);
        return taxa / pico;
      },
    };
  }

  // Compara o que soou com o que era para soar: quanto as notas pedidas explicam o som, e se outra altura explicaria melhor.
  // Devolve { ok, desvio }: desvio é quantas casas acima (+) ou abaixo (-) a pessoa tocou.
  function conferir(sal, midis, folga = 0) {
    const forca = (s) => { let t = 0; for (const m of midis) t += sal[Math.max(GRAVE, Math.min(AGUDA, m + s))]; return t / midis.length; };
    let melhor = -1, desvio = 0;
    for (let s = -11; s <= 11; s++) { const v = forca(s); if (v > melhor) { melhor = v; desvio = s; } }
    let aqui = -1; for (let s = 0; s <= folga; s++) aqui = Math.max(aqui, forca(s));
    return { ok: aqui > 0.16 && aqui >= melhor * 0.8, certeza: aqui, melhor, desvio: aqui >= melhor * 0.8 ? 0 : desvio };
  }

  return { criarOuvido, conferir, hz, midiDe, GRAVE, AGUDA };
});
