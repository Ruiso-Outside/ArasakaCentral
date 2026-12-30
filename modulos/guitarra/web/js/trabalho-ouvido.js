// Trabalhador que ouve a guitarra: recebe o som direto do worklet e avisa a tela.
"use strict";
importScripts("ouvido.js", "avaliador.js");
let ouvido = null, juiz = null, afinador = false, ataques = false, n = 0, pico = 0;

function quadro(q) {
  if (juiz) juiz.quadro(q);
  if (ataques && q.ataque != null) postMessage({ ataque: q.ataque });
  pico = Math.max(pico, q.rms);
  if (++n % 8 === 0) { // umas 12 vezes por segundo
    postMessage({ nivel: pico, freq: afinador ? (q.tocando ? ouvido.frequencia() : null) : undefined });
    pico = 0;
  }
}
onmessage = ({ data: m }) => {
  if (m.porta) { ouvido = Ouvido.criarOuvido({ taxa: m.taxa }); m.porta.onmessage = ({ data }) => ouvido.ouvir(data.s, data.t, quadro); }
  if (m.avaliar) { const s = m.sessao; juiz = Avaliador.criarAvaliador({ eventos: m.avaliar, avisar: (r) => postMessage({ nota: r, sessao: s }) }); }
  if (m.esperar) { const s = m.sessao; juiz = Avaliador.criarEspera({ avisar: (r) => postMessage({ nota: r, sessao: s }) }); }
  if (m.pedir && juiz && juiz.pedir) juiz.pedir(m.pedir, m.agora);
  if (m.parar) juiz = null;
  if ("afinador" in m) afinador = m.afinador;
  if ("ataques" in m) ataques = m.ataques;
};
