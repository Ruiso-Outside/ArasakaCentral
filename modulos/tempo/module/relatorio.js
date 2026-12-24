// De trechos a horas: aplica as regras dos projetos e soma. As regras valem na leitura, então um projeto criado hoje
// também organiza o que foi contado antes.
const { chaveDia } = require("./contagem");

const simples = (s) => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const LETRA = /[\p{L}\p{N}]/u;
// a palavra inteira: "api" não casa com "rapidez"
function contem(texto, palavra) {
  for (let i = texto.indexOf(palavra); i >= 0; i = texto.indexOf(palavra, i + 1)) {
    if (!(LETRA.test(palavra[0]) && i && LETRA.test(texto[i - 1])) && !(LETRA.test(palavra.at(-1)) && LETRA.test(texto[i + palavra.length] || ""))) return true;
  }
  return false;
}

// Projeto de uma janela: o fixado pela pessoa; senão, a palavra mais longa que aparece no título; senão, o programa
function criarClassificador(projetos) {
  const ids = new Set(projetos.map((p) => p.id));
  const palavras = projetos.flatMap((p) => p.palavras.map((w) => ({ w: simples(w), id: p.id }))).filter((x) => x.w).sort((a, b) => b.w.length - a.w.length);
  const programas = new Map(projetos.flatMap((p) => p.programas.map((a) => [a, p.id])));
  const memo = new Map();
  return (x) => {
    if (x.p && ids.has(x.p)) return x.p;
    const k = x.app + "|" + x.tit;
    if (!memo.has(k)) {
      const t = simples(x.tit), achou = palavras.find((r) => contem(t, r.w));
      memo.set(k, achou ? achou.id : programas.get(x.app) || "");
    }
    return memo.get(k);
  };
}

function diasEntre(de, ate) {
  const l = [], d = new Date(de + "T12:00");
  for (let k = chaveDia(d); k <= ate && l.length < 800; d.setDate(d.getDate() + 1), k = chaveDia(d)) l.push(k);
  return l;
}

const JANELAS = 60;
function montar({ de, ate, dia, manuais = [], projetos, conta = () => true }) {
  const projetoDe = criarClassificador(projetos), porProjeto = new Map(), porPrograma = new Map(), dias = [], linha = [];
  const uma = de === ate;
  const grupo = (m, id) => m.get(id) || m.set(id, { id, ms: 0, janelas: new Map() }).get(id);
  const somar = (g, x, p, ms) => {
    g.ms += ms;
    const k = x.manual || `${x.app}|${x.tit}|${p}`, j = g.janelas.get(k);
    if (j) j.ms += ms; else g.janelas.set(k, { app: x.app, tit: x.tit, p, ms, ...(x.manual ? { manual: x.manual } : {}) });
  };
  let total = 0, inicio = 0, fim = 0;
  for (const k of diasEntre(de, ate)) {
    const d = { dia: k, ms: 0, projetos: {}, programas: {} };
    const por = (x, p, ms) => {
      d.ms += ms; d.projetos[p] = (d.projetos[p] || 0) + ms;
      const c = d.programas[p] = d.programas[p] || {}; c[x.app] = (c[x.app] || 0) + ms;
      somar(grupo(porProjeto, p), x, p, ms); somar(grupo(porPrograma, x.app), x, p, ms);
    };
    for (const x of dia(k)) {
      const ms = x.e - x.s;
      if (ms <= 0 || !conta(x.app)) continue;
      const p = projetoDe(x);
      por(x, p, ms);
      if (!uma) continue;
      inicio = inicio || x.s; fim = x.e;
      const u = linha.at(-1); // interrupções de menos de 1 minuto não picotam a linha do dia
      if (u && u.p === p && x.s - u.e < 60000) { u.e = x.e; u.ms += ms; } else linha.push({ s: x.s, e: x.e, p, ms });
    }
    for (const m of manuais) if (m.dia === k) por({ app: "", tit: m.nota, manual: m.id }, projetoDe({ p: m.p, app: "", tit: "" }), m.ms);
    total += d.ms; dias.push(d);
  }
  const lista = (m) => [...m.values()].sort((a, b) => b.ms - a.ms).map((g) => {
    const j = [...g.janelas.values()].sort((a, b) => b.ms - a.ms);
    return { ...g, janelas: j.slice(0, JANELAS), outras: j.slice(JANELAS).reduce((n, x) => n + x.ms, 0) };
  });
  return { de, ate, total, inicio, fim, dias, linha, projetos: lista(porProjeto), programas: lista(porPrograma) };
}

// planilha para o Excel em português: ponto e vírgula e vírgula decimal
function csv(r, { nomeProjeto, nomePrograma, titulos }) {
  const campo = (v) => { const s = /^[=+\-@\t]/.test(v) ? "'" + v : v; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const linhas = [titulos];
  for (const d of r.dias) for (const [p, apps] of Object.entries(d.programas)) for (const [a, ms] of Object.entries(apps)) {
    if (ms >= 30000) linhas.push([d.dia, nomeProjeto(p), nomePrograma(a), (ms / 3600000).toFixed(2).replace(".", ",")]);
  }
  return "\ufeff" + linhas.map((l) => l.map(campo).join(";")).join("\r\n") + "\r\n";
}

module.exports = { montar, csv, criarClassificador, contem, simples, diasEntre };
