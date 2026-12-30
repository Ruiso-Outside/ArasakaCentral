// Trabalhador que lê a tablatura e toca a banda, para a tela não engasgar.
"use strict";
importScripts("../vendor/alphaTab.min.js", "partitura.js");
let musica = null, som = null, sf = null;
const FAZER = {
  sons: ({ dados }) => { sf = dados; },
  abrir: ({ dados }) => { musica = Partitura.abrir(dados); som = null; return Partitura.resumo(musica); },
  faixa: ({ i, k, aparar }) => Partitura.faixa(musica, i, k, { aparar }),
  tocar: (o) => { som = Partitura.somDaBanda(musica, { ...o, sf }); },
  pedaco: ({ ms }) => som && som.pedaco(ms),
};
onmessage = ({ data: { n, fazer, ...o } }) => {
  if (!n) return; // mensagens do próprio alphaTab
  try {
    const r = FAZER[fazer](o);
    postMessage({ n, r }, fazer === "pedaco" && r ? ["banda", "guia"].filter((k) => r[k]).map((k) => (r[k] = r[k].slice()).buffer) : []);
  } catch (e) { postMessage({ n, erro: (e && e.message) || String(e) }); }
};
