// Transforma as leituras (janela da frente e tempo parado) em trechos de trabalho, um arquivo por dia.
// Um trecho é { s, e, app, tit, p?, sempre? }: início, fim, programa, título e, se a pessoa fixou, o projeto.
const fs = require("fs");
const path = require("path");
const { readJson, writeJson } = require("./safe-file");
const { INTERVALO } = require("./janela");

const chaveDia = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const viradaDoDia = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const DIA = /^\d{4}-\d\d-\d\d$/;

// guarda os textos uma vez só por dia: um dia cheio ocupa poucas dezenas de KB
function empacotar(trechos) {
  const textos = [], idx = new Map();
  const n = (s) => { if (!idx.has(s)) idx.set(s, textos.push(s) - 1); return idx.get(s); };
  return { v: 1, trechos: trechos.map((x) => [x.s, x.e, n(x.app), n(x.tit), x.p ? n(x.p) : -1, x.sempre ? 1 : 0]), textos };
}
const abrir = (d) => (d && Array.isArray(d.trechos) && Array.isArray(d.textos)
  ? d.trechos.map(([s, e, a, t, p, z]) => ({ s, e, app: d.textos[a], tit: d.textos[t], ...(p >= 0 ? { p: d.textos[p] } : {}), ...(z ? { sempre: true } : {}) })) : []);

function criarContagem({ dir }) {
  const pasta = path.join(dir, "dias"), dias = new Map(), mudou = new Set();
  const arquivo = (k) => path.join(pasta, k + ".json");
  const dia = (k) => { if (!DIA.test(k)) return []; if (!dias.has(k)) dias.set(k, abrir(readJson(arquivo(k), null))); return dias.get(k); };
  let atual = null, ultima = 0;

  function novo(agora, x) {
    const k = chaveDia(agora);
    atual = { s: agora, e: agora, app: x.app, tit: x.tit, ...(x.p ? { p: x.p } : {}), ...(x.sempre ? { sempre: true } : {}) };
    dia(k).push(atual); mudou.add(k);
  }
  function estender(ate) {
    const zero = viradaDoDia(ate);
    if (atual.s < zero) { // passou da meia-noite: o resto é do dia novo
      atual.e = zero; mudou.add(chaveDia(atual.s));
      novo(zero, atual);
    }
    atual.e = ate; mudou.add(chaveDia(ate));
  }
  // a pessoa saiu: o tempo termina na última vez que ela mexeu no PC
  function cortar(em) {
    for (const k of new Set([chaveDia(ultima), chaveDia(em)])) {
      const l = dia(k);
      while (l.length && l.at(-1).e > em && !l.at(-1).sempre) { mudou.add(k); if (l.at(-1).s >= em) l.pop(); else l.at(-1).e = em; }
    }
  }

  // x: { app, tit, p, sempre, parado } ou app vazio quando não há nada para contar
  function ver(x, agora, limite) {
    const passou = agora - ultima, seguido = passou >= 0 && passou <= INTERVALO * 4; // mais que isso: o PC dormiu
    ultima = agora;
    if (!seguido) atual = null;
    if (!x.sempre && x.parado >= limite) { if (atual) { estender(agora); cortar(agora - x.parado); atual = null; } return false; }
    if (atual) estender(agora);
    if (!x.app) { atual = null; return false; }
    if (!atual || atual.app !== x.app || atual.tit !== x.tit || (atual.p || "") !== (x.p || "") || !!atual.sempre !== !!x.sempre) novo(agora, x);
    return true;
  }
  const parar = () => { atual = null; };
  function salvar() {
    for (const k of [...mudou]) { writeJson(arquivo(k), empacotar(dia(k).filter((x) => x.e > x.s || x === atual))); mudou.delete(k); }
    const hoje = chaveDia(Date.now());
    if (dias.size > 70) for (const k of dias.keys()) if (k !== hoje && !mudou.has(k)) dias.delete(k); // relatórios antigos não ficam na memória
  }
  function apagarTudo() { atual = null; dias.clear(); mudou.clear(); fs.rmSync(pasta, { recursive: true, force: true }); }
  return { ver, parar, salvar, dia, apagarTudo };
}

module.exports = { criarContagem, chaveDia, viradaDoDia, DIA };
