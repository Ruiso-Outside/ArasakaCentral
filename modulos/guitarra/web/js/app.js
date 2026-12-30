// Guitarra · tela.
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const call = async (ch, ...a) => { const r = await piphin.invoke(ch, ...a); if (!r.ok) throw new Error(r.error); return r.data; };
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, "err"); } };

const S = { aba: "musicas", cfg: null, treino: {}, musicas: [], busca: "", esperando: false, ap: { entradas: [], saidas: [] }, nivel: 0, freq: null, cordaFixa: null };
let T = null; // a música aberta

// ---------------------------------------------------------------- avisos e janelas
function toast(texto, tipo = "") {
  const el = document.createElement("div");
  el.className = "toast " + tipo; el.textContent = texto;
  $("#toasts").appendChild(el); setTimeout(() => el.remove(), 5000);
}
const modal = $("#modal"), caixa = $("#modalBox");
let aoFechar = null;
const abrirModal = (html, fechou) => { caixa.innerHTML = html; modal.hidden = false; aoFechar = fechou || null; const f = $("[autofocus]", caixa); if (f) f.focus(); };
const fecharModal = () => { modal.hidden = true; caixa.innerHTML = ""; const f = aoFechar; aoFechar = null; if (f) f(); };
modal.addEventListener("mousedown", (e) => { if (e.target === modal) fecharModal(); });

// ---------------------------------------------------------------- notas e afinações
const NOMES = Aulas.NOMES, nomeNota = (m) => NOMES[((m % 12) + 12) % 12];
const E6 = [64, 59, 55, 50, 45, 40], menos = (l, n) => l.map((x) => x - n), drop = (n) => [...menos(E6.slice(0, 5), n), 38 - n];
const AFINACOES = [["E padrão", E6], ["Eb padrão", menos(E6, 1)], ["D padrão", menos(E6, 2)], ["C# padrão", menos(E6, 3)], ["C padrão", menos(E6, 4)], ["B padrão", menos(E6, 5)],
  ["Drop D", drop(0)], ["Drop C#", drop(1)], ["Drop C", drop(2)], ["Drop B", drop(3)], ["Drop A#", drop(4)], ["Drop A", drop(5)],
  ["B padrão (7 cordas)", [...E6, 35]], ["Drop A (7 cordas)", [...E6, 33]], ["F# padrão (8 cordas)", [...E6, 35, 30]]];
const igual = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const listaNotas = (a) => [...a].reverse().map(nomeNota).join(" ");
const nomeAfinacao = (a) => { const x = AFINACOES.find(([, n]) => igual(n, a)); return x ? x[0] : listaNotas(a); };
// a guitarra da pessoa contra a da música: a diferença de cada corda, em semitons
function comparar(cordas) {
  const u = S.cfg.afinacao, dif = cordas.map((m, c) => (c < u.length ? u[c] - m : null)), v = dif.filter((d) => d != null);
  return { igual: v.every((d) => !d), toda: v.every((d) => d === v[0]) ? v[0] : null, dif, falta: cordas.length > u.length };
}

const ajustar = async (n) => { Object.assign(S.cfg, n); S.cfg = await call("ajustar", n); };
const tempoTxt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const melhorTxt = (id) => { const t = S.treino[id]; return t && t.melhor ? `<span class="melhor num ${t.melhor.pct >= 80 ? "ok" : ""}" data-noi18n>${t.melhor.pct}%${t.melhor.vel < 100 ? ` · ${t.melhor.vel}%<i class="i i-gauge"></i>` : ""}</span>` : `<span class="melhor faint">Ainda não treinada</span>`; };

// ---------------------------------------------------------------- telas
function semGuitarra() {
  return Som.temEntrada() ? "" : `<div class="p-banner info"><i class="i i-headphones"></i><div class="grow">Ligue a sua guitarra ao PC para o app ouvir o que você toca.</div><button class="btn sm primary" data-act="aba" data-v="som">Ligar guitarra</button></div>`;
}
function listaMusicas() {
  const q = S.busca.trim().toLowerCase(), l = S.musicas.filter((m) => !q || `${m.titulo} ${m.artista}`.toLowerCase().includes(q));
  if (!l.length) return q ? "" : `<div class="p-empty"><i class="i i-music"></i><h3>Nenhuma música ainda</h3><p>Procure uma acima. Enquanto isso, as aulas já estão prontas para tocar.</p><button class="btn" data-act="aba" data-v="aulas">Ver as aulas</button></div>`;
  return `<div class="lista">${l.map((m) => { const c = m.cordas && comparar(m.cordas); return `<div class="linha"><button class="abre" data-act="tocar" data-id="${m.id}"><span class="play"><i class="i i-play"></i></span>
    <span class="txt"><b class="trunc" data-noi18n>${esc(m.titulo)}</b><span class="muted trunc" data-noi18n>${esc(m.artista)}</span></span>
    ${m.cordas ? `<span class="badge ${c.igual ? "ok" : ""}" title="${c.igual ? "Igual à da sua guitarra" : "Diferente da sua guitarra"}">${esc(nomeAfinacao(m.cordas))}</span>` : ""}${melhorTxt(m.id)}</button>
    <button class="btn ghost icon" data-act="remover" data-id="${m.id}" title="Remover da lista"><i class="i i-trash-2"></i></button></div>`; }).join("")}</div>`;
}
const passos = () => (!S.esperando ? "" : `<div class="passos"><ol><li>Abra a música no Cifra Club, que apareceu no navegador. Se tiver escolha, prefira a versão com tablatura.</li><li><span>Na página, aperte</span> <kbd data-noi18n>Ctrl A</kbd> <span>e depois</span> <kbd data-noi18n>Ctrl C</kbd><span>, para copiar tudo.</span></li><li>Volte para cá: a música entra sozinha.</li></ol>
  <div class="row"><button class="btn primary" data-act="ja-copiei">Já copiei</button><button class="btn ghost" data-act="desistir">Cancelar</button></div></div>`);
let lendo = false;
async function trazer(pedir, avisa) { // a música copiada, da área de transferência ou colada na tela
  if (lendo || T) return;
  lendo = true;
  try {
    const m = await pedir();
    if (!m) { if (avisa) toast("Não achei tablatura nem acordes no que foi copiado. Na página da música, aperte Ctrl A e depois Ctrl C.", "err"); return; }
    Object.assign(S, await call("estado")); S.esperando = false; S.busca = ""; S.aba = "musicas"; pintar();
    await abrirMusica(m);
  } finally { lendo = false; }
}
const verCopia = (avisa) => trazer(() => call("ver-copia", S.busca), avisa);
const abrirMusica = async (m) => { const d = await call("ler", m.id); await abrir(m.id, m.titulo, m.artista, m.tipo === "cifra" ? new TextDecoder().decode(d) : d, m.faixa, null, m.tipo === "cifra"); };
const TELAS = {
  musicas: () => `<div class="wrap"><h1 class="grande">Qual música você quer tocar?</h1>
    <form id="procurar" class="procurar"><div class="search grow"><i class="i i-search"></i><input id="busca" type="search" placeholder="Slipknot, Duality..." value="${esc(S.busca)}" autocomplete="off"></div>
      <button class="btn primary lg">Procurar no Cifra Club</button><button type="button" class="btn lg" data-act="escolher"><i class="i i-folder-open"></i>Abrir arquivo</button></form>
    <p class="lead">A busca abre no navegador, só com músicas do Cifra Club. É de graça e em português.</p>
    ${passos()}${semGuitarra()}<div id="lista">${listaMusicas()}</div></div>`,
  aulas: () => { const niveis = [...new Set(Aulas.LISTA.map((a) => a.nivel))];
    return `<div class="wrap">${semGuitarra()}${niveis.map((n) => `<h2 class="secao">${n}</h2><div class="lista">${Aulas.LISTA.filter((a) => a.nivel === n).map((a) => `<div class="linha"><button class="abre aula" data-act="aula" data-id="${a.id}"><span class="play"><i class="i i-play"></i></span>
      <span class="txt"><b>${a.nome}</b><span class="muted">${a.dica}</span></span>${melhorTxt("aula:" + a.id)}</button></div>`).join("")}</div>`).join("")}</div>`; },
  afinacao: () => { const a = S.cfg.afinacao, i = AFINACOES.findIndex(([, n]) => igual(n, a));
    return `<div class="wrap estreita"><div class="p-head"><div><h1>Afinação da sua guitarra</h1><p>O app usa esta afinação para saber qual nota cada casa faz.</p></div>
      <select id="afinacao" aria-label="Afinação da sua guitarra">${AFINACOES.map(([n], k) => `<option value="${k}" ${k === i ? "selected" : ""}>${n}</option>`).join("")}${i < 0 ? `<option selected>Do meu jeito</option>` : ""}</select></div>
    ${semGuitarra()}<div class="afinador"><div class="nota" id="afNota" data-noi18n>–</div><div class="regua"><div class="meio"></div><div class="agulha" id="afAgulha"></div></div><p id="afTexto" class="lead">Toque uma corda solta</p></div>
    <div class="cordas" style="--n:${a.length}">${[...a].map((m, c) => ({ m, c })).reverse().map(({ m, c }) => `<div class="corda ${S.cordaFixa === c ? "on" : ""}" data-corda="${c}" style="--c:${Pista.CORES[c]}">
      <button class="nome" data-act="ouvir-corda" data-c="${c}" title="Ouvir a nota certa"><b data-noi18n>${nomeNota(m)}<sub>${Math.floor(m / 12) - 1}</sub></b><i class="i i-volume-2"></i></button>
      <div class="passo"><button class="btn ghost icon sm" data-act="mudar-corda" data-c="${c}" data-d="-1" title="Meio tom abaixo"><i class="i i-minus"></i></button><button class="btn ghost icon sm" data-act="mudar-corda" data-c="${c}" data-d="1" title="Meio tom acima"><i class="i i-plus"></i></button></div></div>`).join("")}</div></div>`; },
  som: () => { const op = (l, id, vazio) => `<option value="">${vazio}</option>` + l.map((d) => `<option value="${esc(d.id)}" data-noi18n ${d.id === id ? "selected" : ""}>${esc(d.nome)}</option>`).join("");
    const lig = Som.temEntrada(), fone = lig ? Som.atrasoDoFone() : 0;
    return `<div class="wrap estreita"><div class="p-head"><div><h1>Ligar a guitarra</h1><p>Guitarra no Cube Baby, e o Cube Baby no PC pelo cabo USB. Ele aparece aqui como uma placa de som.</p></div></div><div class="settings">
      <div class="set col"><div class="row"><div class="grow"><h4>Entrada</h4><p>O aparelho onde a guitarra está ligada.</p></div><select id="entradaSel" aria-label="Entrada">${op(S.ap.entradas, S.cfg.entrada, "Escolher...")}</select></div>
        ${lig ? `<div class="medidor"><i id="medidor"></i></div><p id="medTexto">Toque alguma coisa: a barra tem que mexer.</p>` : ""}</div>
      <div class="set"><div><h4>Saída</h4><p>Onde sai o som: o seu fone ou a caixa.</p></div><select id="saidaSel" aria-label="Saída">${op(S.ap.saidas, S.cfg.saida, "Padrão do sistema")}</select></div>
      <div class="set"><div><h4>Ouvir a guitarra pelo PC</h4><p><span>${lig ? `O som leva cerca de ${fone} ms para chegar ao fone.` : "O som da guitarra sai junto com a banda."}</span> <span>Para não ter atraso nenhum, ligue o fone direto no Cube Baby, escolha ele como saída e desligue esta opção.</span></p></div><label class="switch"><input type="checkbox" id="ouvir" ${S.cfg.ouvir ? "checked" : ""}><span></span></label></div>
      <div class="set"><div><h4>Acertar o tempo</h4><p>${S.cfg.atraso != null ? `Medido: ${Math.round(S.cfg.atraso * 1000)} ms entre a música e a sua palhetada.` : "Cada PC tem um atraso diferente. Meça o seu uma vez para a avaliação ser justa."}</p></div><button class="btn" data-act="calibrar" ${lig ? "" : "disabled"}>${S.cfg.atraso != null ? "Medir de novo" : "Medir"}</button></div>
      <div class="set"><div><h4>Corda grave em cima</h4><p>Mostra as cordas como você vê ao olhar para a guitarra no colo, e não como na tablatura.</p></div><label class="switch"><input type="checkbox" id="inverter" ${S.cfg.graveEmCima ? "checked" : ""}><span></span></label></div></div></div>`; },
};
function pintar() {
  $$("nav .nav").forEach((b) => b.classList.toggle("active", b.dataset.tab === S.aba));
  $("#content").innerHTML = TELAS[S.aba]();
  Som.ouvidor({ afinador: S.aba === "afinacao" && !T });
  pintarEntrada();
}
function pintarEntrada() {
  const d = S.ap.entradas.find((x) => x.id === S.cfg.entrada);
  $("#entrada").innerHTML = Som.temEntrada() ? `<span class="dot ok"></span><span class="trunc" data-noi18n>${esc(d ? d.nome : "")}</span><span class="mini"><i id="mini"></i></span>` : `<span class="dot"></span><span>Guitarra desligada</span>`;
}
const ir = (aba) => { if (T) sair(); S.aba = aba; pintar(); $("#content").scrollTop = 0; };

// ---------------------------------------------------------------- entrada e saída de som
async function ligarEntrada(id, avisa = true) {
  try {
    await Som.entrada(id);
    const nome = (S.ap.entradas.find((d) => d.id === id) || {}).nome || "";
    if (S.cfg.entradaNome !== nome) await ajustar({ entrada: id, entradaNome: nome, atraso: null }); else if (S.cfg.entrada !== id) await ajustar({ entrada: id });
  } catch (e) {
    if (avisa) toast(e.name === "NotAllowedError" ? "O sistema não deixou usar a entrada de som. No Windows: Configurações, Privacidade, Microfone, e permita os aplicativos da área de trabalho." : "Não consegui abrir esta entrada. Confira o cabo e se outro programa não está usando ela.", "err");
  }
  if (!T) pintar(); else pintarEntrada();
}
async function aparelhos() {
  S.ap = await Som.aparelhos();
  // o aparelho volta sozinho quando é ligado de novo, mesmo em outra porta USB (o id muda, o nome não)
  const d = S.cfg.entrada && (S.ap.entradas.find((x) => x.id === S.cfg.entrada) || S.ap.entradas.find((x) => x.nome === S.cfg.entradaNome));
  if (d && !Som.temEntrada()) await ligarEntrada(d.id, false);
  else if (!T && S.aba === "som") pintar();
}
async function calibrar() {
  const PASSO = 0.6, TOTAL = 12, ataques = [];
  await Som.contexto();
  abrirModal(`<h3>Acertar o tempo</h3><p>Você vai ouvir ${TOTAL} batidas. Escute as quatro primeiras e, nas outras, toque uma corda solta junto com cada batida.</p><div class="batidas">${Array.from({ length: TOTAL }, (_, i) => `<i class="${i < 4 ? "so" : ""}"></i>`).join("")}</div><div class="modal-actions"><button class="btn" data-act="fechar">Cancelar</button><button class="btn primary" id="comecar" autofocus>Começar</button></div>`, () => { vivo = false; Som.ouvidor({ ataques: false }); });
  let vivo = true;
  $("#comecar").onclick = async () => {
    $("#comecar").disabled = true;
    Som.volumes({ metronomo: 0.8 }); Som.ouvidor({ ataques: true }); S.aoAtacar = (t) => ataques.push(t);
    const t0 = Som.agora() + 0.4;
    for (let i = 0; i < TOTAL; i++) Som.clique(t0 + i * PASSO, i % 4 === 0);
    const luzes = $$(".batidas i");
    while (vivo && Som.agora() < t0 + TOTAL * PASSO + 0.4) { luzes.forEach((l, i) => l.classList.toggle("on", Som.agora() - Som.saindo() >= t0 + i * PASSO)); await new Promise((r) => setTimeout(r, 30)); }
    aplicarVolumes(); S.aoAtacar = null;
    if (!vivo) return;
    const d = [];
    for (let i = 4; i < TOTAL; i++) { const c = t0 + i * PASSO, a = ataques.filter((x) => x > c - 0.12 && x < c + 0.42).sort((x, y) => Math.abs(x - c - 0.08) - Math.abs(y - c - 0.08))[0]; if (a != null) d.push(a - c); }
    d.sort((x, y) => x - y);
    const meio = d[d.length >> 1], perto = d.filter((x) => Math.abs(x - meio) < 0.06).length;
    if (d.length < 5 || perto < 5) { fecharModal(); return toast("Não deu para medir: as palhetadas ficaram longe das batidas. Tente de novo com calma.", "err"); }
    await ajustar({ atraso: meio });
    fecharModal(); toast("Tempo acertado", "ok"); pintar();
  };
}
const aplicarVolumes = () => { Som.volumes({ guitarra: 0.8, banda: 0.8, guia: 0.5, ...S.cfg.volumes, metronomo: S.cfg.metronomo ? 0.5 : 0 }); Som.ouvir(S.cfg.ouvir); };

// ---------------------------------------------------------------- abrir uma música
async function guardar(lista) { // lê cada arquivo novo para descobrir título, artista e afinação
  let ultima = null, novas = 0;
  for (const m of lista) {
    if (!m.nova) { ultima = m; continue; }
    try {
      const r = await Som.pedir("abrir", { dados: await call("ler", m.id) });
      if (!r.faixas.length) throw new Error("Este arquivo não tem tablatura de guitarra");
      const f = r.faixas.reduce((a, b) => (b.tamanho > a.tamanho ? b : a));
      ultima = await call("completar", m.id, { titulo: r.titulo, artista: r.artista, cordas: f.cordas.map((x) => x - f.capo), faixa: r.faixas.indexOf(f), duracao: r.duracao });
      novas++;
    } catch (e) { await call("remover", m.id); toast(/tablatura de guitarra/.test(e.message) ? "Este arquivo não tem tablatura de guitarra" : "Não consegui ler esta tablatura. Tente baixar outra versão da música.", "err"); }
  }
  Object.assign(S, await call("estado"));
  if (novas) { S.esperando = false; S.busca = ""; toast(novas > 1 ? `${novas} músicas adicionadas` : "Música adicionada", "ok"); }
  if (!T) pintar();
  return ultima;
}
let abrindo = false;
async function abrir(chave, titulo, artista, dados, faixa, aula, cifra) {
  if (abrindo) return;
  abrindo = true;
  try {
    const resumo = await Som.pedir("abrir", { dados });
    T = { chave, titulo, artista, resumo, aula, cifra, vel: 100, modo: cifra && Som.temEntrada() ? "passo" : "tocar", tocando: false, julgadas: new Map(), sessao: 0, pos: 0 };
    const t = S.treino[chave]; if (!t || !t.melhor || t.melhor.pct < 80) T.vel = 70; else T.vel = t.melhor.vel;
    await trocarFaixa(Math.min(faixa || 0, resumo.faixas.length - 1));
  } finally { abrindo = false; }
  $("#content").hidden = true; $("#tocar").hidden = false; Som.ouvidor({ afinador: false });
  pintarTocar(); desenhar();
  if (!aula && !comparar(T.p.cordas.map((x) => x - T.p.capo)).igual) avisoAfinacao();
}
async function trocarFaixa(i) {
  const f = T.resumo.faixas[i];
  parar(); T.faixa = i; T.trilha = f.i;
  T.p = await Som.pedir("faixa", { i: f.i, k: f.k, aparar: !!T.cifra });
  T.px = Pista.escala(T.p.notas); T.de = 0; T.ate = T.p.compassos.length - 1; T.pos = 0; T.julgadas = new Map();
  T.casas = Math.max(12, ...T.p.notas.flatMap((e) => e.notas.map((n) => n.casa))); T.casas = T.casas > 15 ? 24 : T.casas > 12 ? 15 : 12;
  acertarAfinacao();
}
function acertarAfinacao() { // que nota cada casa faz na guitarra da pessoa
  const cruas = T.p.cordas.map((x) => x - T.p.capo), u = S.cfg.afinacao;
  T.cmp = comparar(cruas); T.transpor = T.cmp.toda || 0;
  T.minhas = cruas.map((m, c) => (c < u.length ? u[c] : m) + T.p.capo);
}
function avisoAfinacao() {
  const cruas = T.p.cordas.map((x) => x - T.p.capo), c = T.cmp;
  const mudar = c.dif.map((d, i) => (d ? `<span class="troca" data-noi18n style="--c:${Pista.CORES[i]}">${nomeNota(S.cfg.afinacao[i])} <i class="i i-arrow-right"></i> ${nomeNota(cruas[i])}</span>` : "")).reverse().join("");
  abrirModal(`<h3>Esta música usa outra afinação</h3><dl class="kv"><dt>Música</dt><dd>${esc(nomeAfinacao(cruas))}</dd><dt>Sua guitarra</dt><dd>${esc(nomeAfinacao(S.cfg.afinacao))}</dd></dl>
    ${c.falta ? `<p>Ela também foi escrita para uma guitarra com mais cordas que a sua.</p>` : ""}<p>Para soar igual à original, mude:</p><div class="trocas">${mudar}</div>
    <p>${c.toda != null ? "Se preferir, toque do jeito que está: as casas são as mesmas e a banda muda de tom para acompanhar você." : "Se tocar do jeito que está, algumas notas vão soar diferentes da música."}</p>
    <div class="modal-actions"><button class="btn" data-act="fechar" autofocus>Tocar assim mesmo</button><button class="btn primary" data-act="afinar-para">Afinar a guitarra</button></div>`);
}
function sair() { parar(); T = null; cancelAnimationFrame(quadro); $("#tocar").hidden = true; $("#content").hidden = false; }

function pintarTocar() {
  const f = T.resumo.faixas, cruas = T.p.cordas.map((x) => x - T.p.capo);
  $("#tocar").innerHTML = `<header><button class="btn ghost icon" data-act="voltar" title="Voltar"><i class="i i-chevron-left"></i></button><div class="txt"><b class="trunc" ${T.aula ? "" : "data-noi18n"}>${esc(T.titulo)}</b><span class="muted trunc" data-noi18n>${esc(T.artista)}</span></div>
      ${f.length > 1 ? `<select id="faixa" aria-label="Guitarra da música" data-noi18n>${f.map((x, i) => `<option value="${i}" ${i === T.faixa ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select>` : ""}
      <span class="badge" title="Afinação da música">${esc(nomeAfinacao(cruas))}</span>${T.p.capo ? `<span class="badge">Capotraste na casa ${T.p.capo}</span>` : ""}<span class="grow"></span>
      <div class="placar"><b class="num" id="pct" data-noi18n>–</b><span>de acerto</span><b class="num" id="seguidas" data-noi18n>0</b><span>seguidas</span></div></header>
    ${T.aula ? `<p class="dica-aula">${T.aula.dica}</p>` : ""}${T.cifra ? `<p class="dica-aula"><span>O Cifra Club não informa o ritmo, então ele aqui é aproximado. Ouça a música e comece por Nota por nota.</span></p>` : ""}${semGuitarra()}
    <canvas id="pista"></canvas><canvas id="braco"></canvas>
    <canvas id="mapa" title="Arraste para repetir só um trecho"></canvas>
    <footer><button class="btn primary lg" data-act="play" id="play"></button><button class="btn ghost icon" data-act="inicio" title="Voltar ao começo"><i class="i i-skip-back"></i></button>
      <div class="seg"><button data-act="modo" data-v="tocar" class="${T.modo === "tocar" ? "on" : ""}">${T.cifra ? "No tempo" : "Com a banda"}</button><button data-act="modo" data-v="passo" class="${T.modo === "passo" ? "on" : ""}" title="A música espera você acertar cada nota">Nota por nota</button></div>
      <div class="vel ${T.modo === "passo" ? "off" : ""}"><button class="btn ghost icon sm" data-act="vel" data-d="-5" title="Mais devagar"><i class="i i-minus"></i></button><span class="num" id="vel"></span><button class="btn ghost icon sm" data-act="vel" data-d="5" title="Mais rápido"><i class="i i-plus"></i></button></div>
      <span class="grow"></span><button class="btn ghost" data-act="tudo" id="tudo">Música inteira</button><button class="btn ghost icon" data-act="metronomo" id="metro" title="Metrônomo"><i class="i i-timer"></i></button><button class="btn ghost" data-act="volumes"><i class="i i-sliders-horizontal"></i>Volumes</button></footer>`;
  pintarControles();
}
function pintarControles() {
  if (!T || !$("#play")) return;
  $("#play").innerHTML = T.tocando ? `<i class="i i-pause"></i>Parar` : `<i class="i i-play"></i>Tocar`;
  $("#vel").innerHTML = `<span data-noi18n>${T.vel}%</span>`;
  $("#tudo").hidden = T.de === 0 && T.ate === T.p.compassos.length - 1;
  $("#metro").classList.toggle("ligado", S.cfg.metronomo);
}
function placar() {
  let c = 0, n = 0; for (const j of T.julgadas.values()) { n++; if (j.r === "certa") c++; }
  if ($("#pct")) { $("#pct").textContent = n ? Math.round((100 * c) / n) + "%" : "–"; $("#seguidas").textContent = T.seguidas || 0; }
}

// ---------------------------------------------------------------- tocar e avaliar
const trecho = () => [T.p.compassos[T.de].t, T.p.compassos[T.ate].fim];
const doTrecho = () => { const [a, z] = trecho(); return T.p.notas.filter((e) => e.t >= a - 0.001 && e.t < z - 0.001); };
const evento = (e) => ({ i: e.i, midis: [...new Set(e.notas.filter((n) => !n.morta).map((n) => T.minhas[n.c] + n.casa))], folga: e.folga, livre: e.livre, ligada: e.ligada });
function parar() { if (!T) return; T.tocando = false; T.sessao++; T.alvo = null; Som.parar(); Som.ouvidor({ parar: true }); pintarControles(); }

async function comecar() {
  const eu = ++T.sessao, [a, z] = trecho(), v = T.vel / 100;
  T.tocando = true; T.seguidas = 0; T.julgadas = new Map(); T.atrasos = []; T.inicio = null; T.pos = a; T.erros = 0; placar(); pintarControles();
  await Som.contexto();
  if (T.modo === "passo") {
    if (!Som.temEntrada()) { parar(); return toast("Ligue a guitarra para tocar nota por nota", "err"); }
    T.fila = doTrecho(); Som.ouvidor({ esperar: true, sessao: eu }); return proxima();
  }
  if (!T.sons) { await Som.pedir("sons", { dados: await call("sons-da-banda") }); if (T) T.sons = true; }
  if (!T || T.sessao !== eu) return;
  const pul = T.p.pulsos.filter((p) => p.t >= a - 0.001 && p.t < z - 0.001).map((p) => ({ t: (p.t - a) / v, forte: p.forte }));
  // contagem de um compasso no andamento do trecho
  const passo = pul.length > 1 ? pul[1].t - pul[0].t : 0.5, n = Math.max(2, Math.min(8, pul.findIndex((p, i) => i && p.forte) > 0 ? pul.findIndex((p, i) => i && p.forte) : 4));
  const contagem = Array.from({ length: n }, (_, i) => ({ t: i * passo, forte: !i, fim: n * passo }));
  Som.volumes({ metronomo: 0.5 });
  const t0 = await Som.tocar({ faixa: T.trilha, velocidade: v, transpor: T.transpor, sozinha: !!T.cifra, de: T.p.compassos[T.de].tick, ate: T.p.compassos[T.ate].tickFim, contagem, cliques: pul });
  if (t0 == null || !T || T.sessao !== eu) return;
  setTimeout(() => aplicarVolumes(), Math.max(0, (t0 - Som.agora()) * 1000 - 40)); // a contagem se ouve sempre; o metrônomo, só se estiver ligado
  T.inicio = t0; T.base = a; T.v = v;
  if (Som.temEntrada()) {
    const atraso = S.cfg.atraso != null ? S.cfg.atraso : Som.saindo() + 0.02;
    Som.ouvidor({ sessao: eu, avaliar: doTrecho().map((e) => ({ ...evento(e), t: t0 + (e.t - a) / v + atraso })) });
  }
}
function proxima() {
  const e = T.fila.shift();
  T.alvo = e || null;
  if (!e) { const errou = T.erros; parar(); return fim(errou); }
  Som.ouvidor({ pedir: evento(e), agora: Som.agora() });
}
const casasTxt = (d) => (!d || Math.abs(d) > 7 ? "" : Math.abs(d) === 1 ? (d > 0 ? "1 casa acima" : "1 casa abaixo") : d > 0 ? `${d} casas acima` : `${-d} casas abaixo`);
Som.on("nota", ({ nota: j, sessao }) => {
  if (!T || sessao !== T.sessao) return;
  const antes = T.julgadas.get(j.i);
  if (T.modo === "passo") {
    if (j.r === "certa") { T.seguidas = antes ? 0 : T.seguidas + 1; T.julgadas.set(j.i, antes ? { ...antes, r: "certa", depois: true } : j); proxima(); }
    else { if (!antes) T.erros++; T.julgadas.set(j.i, { ...j, texto: TEXTOS(casasTxt(j.desvio)) }); }
    return placar();
  }
  T.julgadas.set(j.i, { ...j, texto: TEXTOS(casasTxt(j.desvio)) });
  if (j.r === "certa") { T.seguidas++; if (j.atraso != null) T.atrasos.push(j.atraso); } else T.seguidas = 0;
  placar();
});
// o que é desenhado no canvas não passa pelo tradutor da Central: um elemento escondido traduz e guarda
const TEXTOS = (() => { const el = document.createElement("div"); el.className = "tradutor"; el.setAttribute("aria-hidden", "true"); document.body.appendChild(el); const cache = new Map();
  for (let d = -7; d <= 7; d++) { const s = casasTxt(d); if (s) { const x = document.createElement("span"); x.textContent = s; el.appendChild(x); cache.set(s, x); } }
  return (s) => (cache.has(s) ? cache.get(s).textContent : s); })();

function acertos() {
  return T.p.compassos.map((c) => { let n = 0, ok = 0; for (const e of c.notas || (c.notas = T.p.notas.filter((x) => x.t >= c.t - 0.001 && x.t < c.fim - 0.001))) { const j = T.julgadas.get(e.i); if (j) { n++; if (j.r === "certa" && !j.depois) ok++; } } return n ? ok / n : null; });
}
async function fim(errosPasso) {
  const l = [...T.julgadas.values()], certas = l.filter((j) => j.r === "certa" && !j.depois).length, erradas = l.filter((j) => j.r === "errada" || j.depois).length, perdidas = l.length - certas - erradas;
  const inteira = T.de === 0 && T.ate === T.p.compassos.length - 1;
  if (!l.length) return;
  const pct = Math.round((100 * certas) / l.length);
  let recorde = false;
  if (T.modo === "tocar") { const r = await call("resultado", T.chave, { pct, vel: T.vel, inteira }); S.treino[T.chave] = r.treino; recorde = r.recorde; }
  if (!T) return;
  // o pior pedaço: o compasso com menos acertos e os vizinhos, para treinar também a entrada e a saída dele
  const a = acertos(); let w = -1;
  for (let i = T.de; i <= T.ate; i++) if (a[i] != null && a[i] < 0.85 && (w < 0 || a[i] < a[w])) w = i;
  let pior = w < 0 ? null : { de: Math.max(T.de, w - 1), ate: Math.min(T.ate, w + 1) };
  if (pior && pior.de === T.de && pior.ate === T.ate) pior = null;
  const at = (T.atrasos || []).sort((x, y) => x - y), meio = at.length > 5 ? at[at.length >> 1] : 0;
  const quando = Math.abs(meio) < 0.035 ? (certas > 5 && T.modo === "tocar" ? "Você está bem no tempo." : "") : meio > 0 ? "Você está tocando um pouco depois da batida." : "Você está tocando um pouco antes da batida.";
  const proximaVel = T.modo === "tocar" && pct >= 90 && T.vel < 100 ? Math.min(100, T.vel + 10) : 0;
  T.pior = pior; T.proximaVel = proximaVel;
  abrirModal(`<div class="resultado"><div class="num pct ${pct >= 80 ? "ok" : ""}" data-noi18n>${pct}%</div><h3>${recorde ? "Seu melhor resultado até agora" : pct >= 95 ? "Quase perfeito" : pct >= 80 ? "Muito bom" : pct >= 50 ? "Está pegando o jeito" : "Vá mais devagar e repita por partes"}</h3>
    <div class="contas"><span><b class="num" data-noi18n>${certas}</b><span>certas</span></span><span><b class="num" data-noi18n>${erradas}</b><span>erradas</span></span><span><b class="num" data-noi18n>${perdidas}</b><span>não tocadas</span></span></div>
    <p>${quando}</p></div>
    <div class="modal-actions">${pior ? `<button class="btn" data-act="treinar">${`Treinar compassos ${T.p.compassos[pior.de].numero} a ${T.p.compassos[pior.ate].numero}`}</button>` : ""}<button class="btn" data-act="fechar">Fechar</button>
      ${proximaVel ? `<button class="btn primary" data-act="subir" autofocus>${`Tocar a ${proximaVel}%`}</button>` : `<button class="btn primary" data-act="de-novo" autofocus>Tocar de novo</button>`}</div>`);
}

let quadro = 0;
function desenhar() {
  cancelAnimationFrame(quadro);
  quadro = requestAnimationFrame(desenhar);
  if (!T || !T.p) return;
  const [a, z] = trecho();
  if (T.tocando && T.modo === "tocar" && T.inicio != null) {
    const t = Som.agora() - Som.saindo() - T.inicio;
    T.pos = T.base + t * T.v;
    if (T.pos >= z + 0.55 * T.v) { // espera a última nota ser julgada
      const repete = T.de > 0 || T.ate < T.p.compassos.length - 1;
      if (repete && Som.temEntrada()) { const l = [...T.julgadas.values()], c = l.filter((j) => j.r === "certa").length; if (l.length) toast(`Trecho: ${Math.round((100 * c) / l.length)}% de acerto`, "ok"); }
      if (repete) { T.tocando = false; guard(comecar)(); } else { parar(); if (T.julgadas.size) guard(fim)(); else T.pos = a; }
    }
  } else if (T.alvo) T.pos += (T.alvo.t - T.pos) * 0.18;
  const nomes = T.minhas.map((m) => nomeNota(m - T.p.capo)), inv = S.cfg.graveEmCima;
  const k = T.alvo ? T.p.notas.indexOf(T.alvo) : T.p.notas.findIndex((e) => e.t > T.pos - 0.06 && e.t >= a - 0.001);
  Pista.pista($("#pista"), { p: T.p, pos: T.pos, px: T.px, nomes, julgadas: T.julgadas, inv, de: a, ate: z, espera: T.alvo });
  Pista.braco($("#braco"), { p: T.p, agora: T.p.notas[k], depois: T.p.notas[k + 1], nomes, inv, casas: T.casas });
  Pista.mapa($("#mapa"), { p: T.p, acertos: acertos(), pos: T.pos, de: T.de, ate: T.ate });
}

// ---------------------------------------------------------------- medidor e afinador
let ultimaFreq = [], parado = 0;
Som.on("nivel", (m) => {
  const v = Math.min(100, Math.max(0, (20 * Math.log10(m.nivel + 1e-6) + 60) * 1.8));
  for (const id of ["mini", "medidor"]) { const el = document.getElementById(id); if (el) { el.style.width = v + "%"; el.classList.toggle("alto", m.nivel > 0.5); } }
  if (S.aba !== "afinacao" || T || !$("#afNota")) return;
  if (!m.freq) { if (++parado > 12) { ultimaFreq = []; $("#afNota").textContent = "–"; $("#afAgulha").style.opacity = 0; $("#afTexto").textContent = "Toque uma corda solta"; $$(".corda").forEach((c) => c.classList.remove("soando", "certa")); } return; }
  parado = 0; ultimaFreq.push(m.freq); if (ultimaFreq.length > 5) ultimaFreq.shift();
  const f = [...ultimaFreq].sort((x, y) => x - y)[ultimaFreq.length >> 1], midi = 69 + 12 * Math.log2(f / 440), a = S.cfg.afinacao;
  const c = a.reduce((b, n, i) => (Math.abs(n - midi) < Math.abs(a[b] - midi) ? i : b), 0), cent = (midi - a[c]) * 100, ok = Math.abs(cent) < 5;
  $("#afNota").textContent = nomeNota(a[c]); $("#afNota").classList.toggle("ok", ok);
  const ag = $("#afAgulha"); ag.style.opacity = 1; ag.style.left = 50 + Math.max(-50, Math.min(50, cent)) + "%"; ag.classList.toggle("ok", ok);
  $("#afTexto").textContent = ok ? "Afinada" : cent < 0 ? "Aperte a tarraxa: está grave" : "Solte a tarraxa: está aguda";
  $$(".corda").forEach((el) => { const s = +el.dataset.corda === c; el.classList.toggle("soando", s); if (s) el.classList.toggle("certa", ok); });
});
Som.on("ataque", (t) => S.aoAtacar && S.aoAtacar(t));
Som.on("caiu", () => { if (T) { parar(); pintarTocar(); } else pintar(); pintarEntrada(); toast("A guitarra foi desconectada", "err"); });
Som.on("aparelhos", guard(aparelhos));

// ---------------------------------------------------------------- ações
const mudarVel = (d) => { T.vel = Math.max(25, Math.min(150, T.vel + d)); pintarControles(); if (T.tocando && T.modo === "tocar") { clearTimeout(T.reinicio); parar(); T.reinicio = setTimeout(guard(comecar), 500); } };
const ACOES = {
  aba: (b) => ir(b.dataset.v), fechar: fecharModal, voltar: () => { sair(); pintar(); },
  tocar: async (b) => { const m = S.musicas.find((x) => x.id === b.dataset.id); await abrirMusica(m); },
  "ja-copiei": () => verCopia(true),
  desistir: () => { S.esperando = false; pintar(); },
  aula: (b) => { const a = Aulas.LISTA.find((x) => x.id === b.dataset.id); return abrir("aula:" + a.id, a.nome, a.autor || "", Aulas.tex(a, S.cfg.afinacao), 0, a); },
  escolher: async () => { await guardar(await call("escolher")); },
  remover: (b) => { const m = S.musicas.find((x) => x.id === b.dataset.id);
    abrirModal(`<h3>Remover esta música?</h3><p>${`${esc(m.titulo)} sai da lista, junto com os seus resultados nela.`}</p><div class="modal-actions"><button class="btn" data-act="fechar" autofocus>Cancelar</button><button class="btn danger" id="sim">Remover</button></div>`);
    $("#sim").onclick = guard(async () => { fecharModal(); Object.assign(S, await call("remover", m.id)); pintar(); }); },
  "ouvir-corda": (b) => Som.tom(S.cfg.afinacao[+b.dataset.c]),
  "mudar-corda": async (b) => { const a = [...S.cfg.afinacao]; a[+b.dataset.c] += +b.dataset.d; await ajustar({ afinacao: a }); pintar(); },
  calibrar,
  "afinar-para": async () => { const c = T.p.cordas.map((x) => x - T.p.capo); fecharModal(); await ajustar({ afinacao: c }); sair(); S.aba = "afinacao"; pintar(); toast("Afinação trocada", "ok"); },
  play: () => { if (T.tocando) parar(); else return comecar(); },
  inicio: () => { const t = T.tocando; parar(); T.pos = trecho()[0]; T.julgadas = new Map(); T.seguidas = 0; placar(); if (t) return comecar(); },
  modo: (b) => { parar(); T.modo = b.dataset.v; T.julgadas = new Map(); T.pos = trecho()[0]; pintarTocar(); placar(); },
  vel: (b) => mudarVel(+b.dataset.d),
  tudo: () => { parar(); T.de = 0; T.ate = T.p.compassos.length - 1; T.julgadas = new Map(); T.pos = 0; pintarControles(); placar(); },
  metronomo: async () => { await ajustar({ metronomo: !S.cfg.metronomo }); aplicarVolumes(); pintarControles(); },
  volumes: () => { const l = [["guitarra", "Minha guitarra", 0.8], ["banda", "Banda", 0.8], ["guia", "Guitarra da música", 0.5]];
    abrirModal(`<h3>Volumes</h3><div class="vols">${l.map(([k, n, p]) => `<label><span>${n}</span><input type="range" min="0" max="1" step="0.01" data-vol="${k}" value="${S.cfg.volumes[k] ?? p}"></label>`).join("")}</div><p>Abaixe a guitarra da música quando já souber tocar sozinho.</p><div class="modal-actions"><button class="btn primary" data-act="fechar">Pronto</button></div>`, () => ajustar({ volumes: S.cfg.volumes })); },
  "de-novo": () => { fecharModal(); return comecar(); },
  subir: () => { T.vel = T.proximaVel; fecharModal(); return comecar(); },
  treinar: () => { const p = T.pior; T.de = p.de; T.ate = p.ate; T.vel = Math.max(40, T.vel - 20); fecharModal(); return comecar(); },
};
document.addEventListener("click", guard(async (e) => {
  const aba = e.target.closest("[data-tab]"); if (aba) return ir(aba.dataset.tab);
  const b = e.target.closest("[data-act]"); if (b && !b.disabled) await ACOES[b.dataset.act](b);
}));
document.addEventListener("submit", guard(async (e) => {
  e.preventDefault();
  const q = $("#busca").value.trim(); if (!q) return $("#busca").focus();
  S.busca = q;
  S.esperando = true; pintar(); await call("esperar-copia");
  window.open(`https://www.google.com/search?q=${encodeURIComponent(`site:cifraclub.com.br ${q}`)}`);
}));
document.addEventListener("input", (e) => {
  if (e.target.id === "busca") { S.busca = e.target.value; $("#lista").innerHTML = listaMusicas(); }
  if (e.target.dataset.vol) { S.cfg.volumes = { ...S.cfg.volumes, [e.target.dataset.vol]: +e.target.value }; aplicarVolumes(); }
});
document.addEventListener("change", guard(async (e) => {
  const el = e.target;
  if (el.id === "afinacao" && AFINACOES[el.value]) { await ajustar({ afinacao: AFINACOES[el.value][1] }); pintar(); }
  if (el.id === "entradaSel") { if (el.value) await ligarEntrada(el.value); else { Som.soltarEntrada(); await ajustar({ entrada: null }); pintar(); } }
  if (el.id === "saidaSel") { if (!(await Som.saida(el.value))) toast("Não consegui usar esta saída de som", "err"); else await ajustar({ saida: el.value || null }); pintar(); }
  if (el.id === "ouvir") { await ajustar({ ouvir: el.checked }); aplicarVolumes(); }
  if (el.id === "inverter") await ajustar({ graveEmCima: el.checked });
  if (el.id === "faixa") { await trocarFaixa(+el.value); if (!T.aula) await call("completar", T.chave, { faixa: +el.value, cordas: T.p.cordas.map((x) => x - T.p.capo) }).then((m) => { const i = S.musicas.findIndex((x) => x.id === m.id); if (i >= 0) S.musicas[i] = m; }); pintarTocar(); }
}));
document.addEventListener("keydown", guard(async (e) => {
  if (e.key === "Escape") { if (!modal.hidden) return fecharModal(); if (T) { sair(); return pintar(); } }
  if (!T || !modal.hidden || /INPUT|SELECT/.test(e.target.tagName)) return;
  if (e.code === "Space") { e.preventDefault(); if (e.target.blur) e.target.blur(); await ACOES.play(); }
}));
// trecho: arrastar no mapa. Clique simples escolhe um compasso para começar dali até o fim
let arrasto = null;
const compassoEm = (x) => { const r = $("#mapa").getBoundingClientRect(), t = ((x - r.left) / r.width) * T.p.duracao, i = T.p.compassos.findIndex((c) => t < c.fim); return i < 0 ? T.p.compassos.length - 1 : i; };
document.addEventListener("pointerdown", (e) => { if (e.target.id === "mapa") { arrasto = compassoEm(e.clientX); parar(); e.target.setPointerCapture(e.pointerId); T.julgadas = new Map(); T.de = T.ate = arrasto; T.pos = trecho()[0]; pintarControles(); } });
document.addEventListener("pointermove", (e) => { if (arrasto == null || !T) return; const c = compassoEm(e.clientX); T.de = Math.min(arrasto, c); T.ate = Math.max(arrasto, c); T.pos = trecho()[0]; });
document.addEventListener("pointerup", () => { if (arrasto == null) return; arrasto = null; pintarControles(); });
// soltar arquivos
let sobre = 0;
addEventListener("dragenter", (e) => { e.preventDefault(); sobre++; $("#solta").hidden = !!T; });
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("dragleave", () => { if (--sobre <= 0) { sobre = 0; $("#solta").hidden = true; } });
addEventListener("drop", guard(async (e) => { e.preventDefault(); sobre = 0; $("#solta").hidden = true; if (T || !piphin.pathForFile) return; const l = [...e.dataTransfer.files].map((f) => piphin.pathForFile(f)).filter(Boolean); if (l.length) await guardar(await call("adicionar", l)); }));
addEventListener("focus", guard(async () => { if (S.esperando) await verCopia(false); }));
document.addEventListener("paste", guard(async (e) => { // colar a página copiada em qualquer lugar da tela de músicas
  const t = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
  if (T || S.aba !== "musicas" || !modal.hidden || !t.includes("\n")) return;
  e.preventDefault(); await trazer(() => call("colar", t, S.busca), true);
}));
document.addEventListener("visibilitychange", () => { if (document.hidden && T && T.tocando) parar(); });

guard(async () => {
  Object.assign(S, await call("estado"));
  aplicarVolumes(); pintar();
  if (S.cfg.saida) await Som.saida(S.cfg.saida);
  await aparelhos(); pintar();
})();
