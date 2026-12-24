// Transcrição · do resultado do Whisper ao texto e às legendas. Sem dependências: roda na tela, no motor e nos testes.
//   trecho  { s, e, t, p?, v? }   início e fim em segundos, texto, palavras [[início, fim, " texto"]] e quem falou (0 ou 1)
"use strict";
((raiz, fabrica) => {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Legendas = fabrica();
})(typeof self === "undefined" ? this : self, () => {
  const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff66-\uff9f\u0e00-\u0e7f]/;
  // chinês e japonês ocupam o dobro na tela
  const largura = (t) => { let n = 0; for (const c of t) n += /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uff60]/.test(c) ? 2 : 1; return n; };
  const arred = (x) => Math.round(x * 100) / 100;

  // palavras sem horário certo (texto corrigido à mão): o tempo do trecho é dividido pelo tamanho de cada uma
  function repartir(seg) {
    const partes = String(seg.t).trim().match(CJK.test(seg.t) ? /\s*\S\p{M}*/gu : /\s*\S+/g) || [];
    const total = partes.reduce((n, p) => n + p.length, 0) || 1, dur = seg.e - seg.s;
    let feito = 0;
    return partes.map((p, i) => { const a = seg.s + dur * feito / total; feito += p.length; return [arred(a), arred(seg.s + dur * feito / total), i ? p : p.trimStart()]; });
  }
  const palavras = (seg) => (seg.p && seg.p.length && seg.p.map((w) => w[2]).join("").trim() === String(seg.t).trim() ? seg.p : repartir(seg));

  // Com o detector, o Whisper ouve só as partes com fala, coladas, e o horário das palavras sai nesse tempo colado (o dos
  // trechos já vem no tempo do arquivo). "fala" diz onde cada parte estava: [[início colado, fim colado, início no arquivo]].
  function noArquivo(fala, a, b) {
    const meio = (a + b) / 2, longe = (f) => Math.max(f[0] - meio, meio - f[1], 0);
    const f = fala.reduce((m, x) => (longe(x) < longe(m) ? x : m)), por = (x) => Math.min(f[1], Math.max(f[0], x)) - f[0] + f[2];
    return [por(a), por(b)];
  }

  // saída "-ojf" do whisper-cli
  function lerWhisper(json) {
    const segs = [], lidos = (json && json.transcription) || [];
    // só converte se isso aproxima as palavras dos trechos: uma versão futura do motor pode já trazer o horário certo
    const erro = (fala) => lidos.reduce((n, x) => {
      const k = (x.tokens || []).find((y) => y.offsets && !/^\[_.*\]$/.test(y.text));
      if (!k) return n;
      const a = k.offsets.from / 1000, b = k.offsets.to / 1000;
      return n + Math.abs((fala ? noArquivo(fala, a, b)[0] : a) - x.offsets.from / 1000);
    }, 0);
    const fala = json && json.fala && json.fala.length && erro(json.fala) < erro(null) ? json.fala : null;
    for (const x of lidos) {
      const t = String(x.text || "").trim(), s = x.offsets.from / 1000, e = Math.max(x.offsets.to / 1000, s + 0.1);
      // só sinais ("...", "♪") ou marcas do Whisper ("[BLANK_AUDIO]", "(música)") não são fala
      if (!/[\p{L}\p{N}]/u.test(t) || /^[[(][^\])]*[\])]$/.test(t)) continue;
      const p = [];
      let certo = true, antes = s;
      for (const k of x.tokens || []) {
        if (/^\[_.*\]$/.test(k.text) || !k.text) continue;
        let a = k.offsets ? k.offsets.from / 1000 : -1, b = k.offsets ? k.offsets.to / 1000 : -1;
        if (fala && a >= 0) [a, b] = noArquivo(fala, a, b);
        if (a < s - 0.5 || b > e + 0.5 || a < antes - 0.5) certo = false;
        const nova = !p.length || /^\s/.test(k.text) || (CJK.test(k.text) && !/^[\p{P}]/u.test(k.text));
        const ini = Math.min(e, Math.max(antes, a)), fim = Math.min(e, Math.max(ini, b));
        if (nova) p.push([arred(ini), arred(fim), k.text]); else { const u = p[p.length - 1]; u[2] += k.text; u[1] = arred(fim); }
        antes = ini;
      }
      if (p.length) p[0][2] = p[0][2].trimStart();
      const seg = { s: arred(s), e: arred(e), t };
      if (certo && p.length && p.map((w) => w[2]).join("").trim() === t) seg.p = p;
      segs.push(seg);
    }
    return semRepeticao(segs);
  }

  // em trechos difíceis o Whisper pode repetir a mesma frase sem parar: quatro ou mais iguais viram uma
  function semRepeticao(segs) {
    const out = [];
    for (let i = 0; i < segs.length;) {
      let j = i;
      while (j < segs.length && segs[j].t === segs[i].t) j++;
      if (j - i >= 4) out.push(segs[i]); else out.push(...segs.slice(i, j));
      i = j;
    }
    return out;
  }

  // quem falou: canal 0 é o microfone, canal 1 é o som do PC. "volume" traz a força dos dois a cada "passo" segundos.
  function quemFalou(segs, volume, passo) {
    for (const g of segs) {
      let a = 0, b = 0;
      for (let i = Math.floor(g.s / passo); i < Math.min(volume.length, Math.ceil(g.e / passo)); i++) { a += volume[i][0]; b += volume[i][1]; }
      if (a || b) g.v = a > b ? 0 : 1;
    }
    return segs;
  }

  // ---------------------------------------------------------------- legendas
  // quebra em linhas de até "max"; null se passar de "linhas"
  function quebrar(texto, max, linhas) {
    const partes = texto.match(CJK.test(texto) && !/\s/.test(texto.trim()) ? /\S\p{M}*\p{P}*/gu : /\S+\s*/gu) || [];
    const out = [];
    for (const p of partes) {
      const u = out.length - 1;
      if (u >= 0 && largura((out[u] + p).trimEnd()) <= max) out[u] += p; else out.push(p);
    }
    if (out.length > linhas) return null;
    if (out.length === 2) { // duas linhas parecidas leem melhor que uma cheia e uma palavra solta
      let melhor = null;
      for (let i = 1; i < partes.length; i++) {
        const a = partes.slice(0, i).join("").trimEnd(), b = partes.slice(i).join("").trimEnd(), la = largura(a), lb = largura(b);
        if (la > max || lb > max) continue;
        const custo = Math.abs(la - lb) - (/[,.;:!?…]$/.test(a) ? 8 : 0);
        if (!melhor || custo < melhor.custo) melhor = { custo, l: [a, b] };
      }
      if (melhor) return melhor.l;
    }
    return out.map((l) => l.trim());
  }

  function legendas(segs, opcoes) {
    const { colunas = 42, linhas = 2, maximo = 6, minimo = 1 } = opcoes || {};
    const cabe = (ws) => quebrar(ws.map((w) => w[2]).join("").trim(), colunas, linhas);
    const out = [];
    for (const g of segs) {
      let atual = [];
      const fechar = (n) => { const ws = atual.slice(0, n); atual = atual.slice(n); if (ws.length) out.push({ s: ws[0][0], e: ws[ws.length - 1][1], ws, v: g.v }); };
      for (const w of palavras(g)) {
        const u = atual[atual.length - 1];
        if (u && w[0] - u[1] > 0.8) fechar(atual.length); // pausa na fala
        else if (u && /[.!?…]$/.test(u[2]) && largura(atual.map((x) => x[2]).join("")) >= colunas) fechar(atual.length); // fim de frase
        else if (u && (!cabe([...atual, w]) || w[1] - atual[0][0] > maximo)) {
          // corta na última vírgula da segunda metade, se houver
          let n = atual.length;
          for (let i = atual.length - 1; i > atual.length / 2; i--) if (/[,;:.!?]$/.test(atual[i - 1][2])) { n = i; break; }
          fechar(n);
        }
        atual.push(w);
      }
      fechar(atual.length);
    }
    return out.map((c, i) => {
      const prox = out[i + 1], texto = c.ws.map((w) => w[2]).join("").trim();
      let e = Math.max(c.e, c.s + minimo);
      if (prox) e = Math.min(e, Math.max(prox.s, c.s + 0.1));
      return { s: c.s, e, l: quebrar(texto, colunas, linhas) || [texto], v: c.v };
    });
  }

  // ---------------------------------------------------------------- saída
  const n2 = (n, c = 2) => String(n).padStart(c, "0");
  function relogio(s, sep) {
    const ms = Math.round(s * 1000);
    return `${n2(Math.floor(ms / 3600000))}:${n2(Math.floor(ms / 60000) % 60)}:${n2(Math.floor(ms / 1000) % 60)}${sep}${n2(ms % 1000, 3)}`;
  }
  const curto = (s) => { s = Math.floor(s); const r = `${Math.floor(s / 60) % 60}:${n2(s % 60)}`; return s >= 3600 ? `${Math.floor(s / 3600)}:${r.padStart(5, "0")}` : r; };

  const srt = (segs, o) => legendas(segs, o).map((c, i) => `${i + 1}\n${relogio(c.s, ",")} --> ${relogio(c.e, ",")}\n${c.l.join("\n")}\n`).join("\n");
  const vtt = (segs, o) => {
    const limpo = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return "WEBVTT\n\n" + legendas(segs, o).map((c) => `${relogio(c.s, ".")} --> ${relogio(c.e, ".")}\n${limpo(c.l.join("\n"))}\n`).join("\n");
  };
  // parágrafos: mudam com quem fala, com uma pausa ou quando já estão longos
  function paragrafos(segs) {
    const out = [];
    for (const g of segs) {
      const u = out[out.length - 1];
      if (u && u.v === g.v && g.s - u.e < 2 && !(u.t.length > 450 && /[.!?…。？！]$/.test(u.t))) { u.t += (/[\u3040-\u30ff\u3400-\u9fff]$/.test(u.t) ? "" : " ") + g.t.trim(); u.e = g.e; }
      else out.push({ s: g.s, e: g.e, v: g.v, t: g.t.trim() });
    }
    return out;
  }
  function txt(segs, { horarios = false, nomes = null } = {}) {
    return paragrafos(segs).map((p) => {
      const cab = [horarios ? `[${curto(p.s)}]` : "", nomes && p.v !== undefined ? `${nomes[p.v]}:` : ""].filter(Boolean).join(" ");
      return (cab ? cab + " " : "") + p.t;
    }).join("\n\n") + "\n";
  }
  return { lerWhisper, semRepeticao, quemFalou, palavras, quebrar, legendas, paragrafos, srt, vtt, txt, relogio, curto };
});
