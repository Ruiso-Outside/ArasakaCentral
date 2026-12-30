// Avaliador: junta o que o Ouvido escutou com o que a tablatura pede e diz, nota por nota, se saiu certo.
// eventos: [{ i, t, midis, folga, livre, ligada }], t em segundos no relógio do áudio que entra (já com o atraso descontado).
//   folga: semitons a mais aceitos (bends) · livre: vale só o ataque (nota morta, harmônico) · ligada: não precisa de palhetada
// Resultado: { i, r: "certa" | "errada" | "perdida", desvio, atraso }. Uma nota errada pode virar certa enquanto a janela dela está aberta.
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./ouvido.js"));
  else raiz.Avaliador = fabrica(raiz.Ouvido);
})(typeof self !== "undefined" ? self : this, (ouvido) => {
  "use strict";
  const { conferir } = ouvido;
  const VIDA = 0.26; // quanto tempo depois do ataque ainda dá para reconhecer a altura
  const mesmas = (a, b) => a && b && a.midis.length === b.midis.length && a.midis.every((m, k) => m === b.midis[k]);

  function criarAvaliador({ eventos = [], janela = 0.15, avisar }) {
    const ev = eventos.map((e) => ({ ...e, r: null, desvio: 0, erro: 0 }));
    let ataques = [], primeiro = 0;
    let volume = 0; // volume logo depois do último ataque

    const dar = (e, r, desvio, atraso) => { e.r = r; e.desvio = desvio; avisar({ i: e.i, r, desvio, atraso }); };
    const abertos = (t) => { const l = []; for (let k = primeiro; k < ev.length && ev[k].t <= t + janela; k++) if (ev[k].t >= t - janela) l.push(ev[k]); return l; };
    const maisPerto = (l, t) => l.reduce((a, b) => (!a || Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), null);

    // um ataque ouvido: procura a nota que ele tocou; sem nenhuma, conta como erro da nota mais próxima
    function olhar(a, q) {
      const idade = q.t - a.t;
      if (a.nota || idade > VIDA || (a.proximo && q.t > a.proximo + 0.03)) return;
      const cand = abertos(a.t).filter((e) => e.r !== "certa");
      const livre = maisPerto(cand.filter((e) => e.livre), a.t);
      if (livre && livre === maisPerto(cand, a.t)) { a.nota = livre; return dar(livre, "certa", 0, a.t - livre.t); }
      if (!q.longo) return;
      // o espectro curto enxerga mais cedo; o longo separa melhor as notas graves
      const sal = idade >= 0.07 ? q.longo : idade >= 0.045 ? q.curto : null;
      if (!sal) return;
      const vistos = cand.filter((e) => !e.livre).map((e) => ({ e, c: conferir(sal, e.midis, e.folga) }));
      const boa = maisPerto(vistos.filter((x) => x.c.ok).map((x) => x.e), a.t);
      if (boa) { a.nota = boa; return dar(boa, "certa", 0, a.t - boa.t); }
      if (idade >= 0.09) {
        const perto = maisPerto(vistos.map((x) => x.e), a.t), v = vistos.find((x) => x.e === perto);
        if (v && v.c.melhor > 0.16) { a.votos = a.votos || {}; a.votos[v.c.desvio] = (a.votos[v.c.desvio] || 0) + 1; a.alvo = perto; }
      }
    }
    function encerrar(a) { // o ataque passou sem bater com nota nenhuma
      if (a.nota || !a.alvo || a.alvo.r) return;
      const d = Object.entries(a.votos).sort((x, y) => y[1] - x[1])[0];
      dar(a.alvo, "errada", Number(d[0]), a.t - a.alvo.t);
    }

    return {
      eventos: ev,
      quadro(q) {
        if (q.ataque != null) { const u = ataques.at(-1); if (u) u.proximo = q.ataque; ataques.push({ t: q.ataque }); volume = 0; }
        for (const a of ataques) olhar(a, q);
        while (ataques.length && q.t - ataques[0].t > VIDA) encerrar(ataques.shift());
        const u = ataques.at(-1); if (u && q.t - u.t < 0.12) volume = Math.max(volume, q.rms);
        if (q.longo) for (const e of ev.slice(primeiro, primeiro + 12)) { // já soava antes da hora? (a tônica dentro do acorde anterior): então só um ataque prova que foi tocada
          const falta = e.t - q.t;
          if (falta > 0.05 && falta < 0.14 && !e.livre && conferir(q.longo, e.midis, e.folga).ok) e.soava = true;
        }
        if (q.longo) for (let k = primeiro; k < ev.length && ev[k].t - 0.03 <= q.t; k++) {
          const e = ev[k], idade = q.t - e.t;
          if (idade < 0) continue;
          if (e.r === "certa" || idade < 0.06 || idade > janela + 0.12) continue;
          const seguinte = ev[k + 1]; // depois que a próxima começa, o som já é dela
          if (seguinte && q.t > Math.max(seguinte.t - 0.02, e.t + 0.09)) continue;
          // sem ataque claro também vale: ligadas (hammer-on, pull-off, slide), a altura que mudou para a certa na hora certa
          // e notas repetidas num som tão distorcido que nem abaixa entre uma palhetada e outra
          const repetida = k > 0 && mesmas(e, ev[k - 1]) && ev[k - 1].r === "certa" && e.t - ev[k - 1].t < 0.35 && volume && q.rms > volume * 0.8;
          const mudou = k > 0 && !e.soava && !mesmas(e, ev[k - 1]) && !ev[k - 1].livre && ev[k - 1].r === "certa";
          if ((e.ligada || repetida || mudou) && !e.livre && conferir(q.longo, e.midis, e.folga).ok && !(mudou && conferir(q.longo, ev[k - 1].midis).ok)) dar(e, "certa", 0, null);
        }
        while (primeiro < ev.length && q.t > ev[primeiro].t + janela + VIDA + 0.05) { const e = ev[primeiro++]; if (!e.r) dar(e, "perdida", 0, null); }
      },
      acabou: () => primeiro >= ev.length,
    };
  }

  // Passo a passo: a música espera. Avisa quando a nota pedida soa, ou quantas casas faltam.
  function criarEspera({ avisar }) {
    let alvo = null, ataque = null, votos = {}, desde = 0;
    return {
      pedir(e, agora) { alvo = e; ataque = null; votos = {}; desde = agora; },
      quadro(q) {
        if (!alvo) return;
        if (q.ataque != null && q.ataque > desde - 0.02) { ataque = q.ataque; votos = {}; if (alvo.livre) { const i = alvo.i; alvo = null; return avisar({ i, r: "certa", desvio: 0 }); } }
        if (!q.longo || (ataque == null && !alvo.ligada)) return;
        const idade = q.t - (ataque ?? desde);
        if (idade < 0.07 || (idade > 0.5 && !alvo.ligada)) return;
        const c = conferir(q.longo, alvo.midis, alvo.folga);
        if (c.ok) { const i = alvo.i; alvo = null; return avisar({ i, r: "certa", desvio: 0 }); }
        if (c.melhor > 0.16 && ataque != null) { votos[c.desvio] = (votos[c.desvio] || 0) + 1; if (votos[c.desvio] === 6) avisar({ i: alvo.i, r: "errada", desvio: c.desvio }); }
      },
    };
  }

  return { criarAvaliador, criarEspera };
});
