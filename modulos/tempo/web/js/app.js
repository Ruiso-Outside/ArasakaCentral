// Tempo de trabalho · tela.
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const call = async (ch, ...a) => { const r = await piphin.invoke(ch, ...a); if (!r.ok) throw new Error(r.error); return r.data; };
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, "err"); } };

const S = { aba: "horas", e: null, r: null, ver: "dia", ref: null, por: "projetos", abertos: new Set() };
let pedido = 0;

// ---------------------------------------------------------------- datas e durações
const chave = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const data = (k) => new Date(k + "T12:00");
const mais = (k, n) => { const d = data(k); d.setDate(d.getDate() + n); return chave(d); };
const hoje = () => chave(new Date());
const dur = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? "< 1 min" : m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m / 60} h`; };
const relogio = (t) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const diaTexto = (k, o = { weekday: "long", day: "numeric", month: "long" }) => data(k).toLocaleDateString("pt-BR", o);
function periodo() {
  const k = S.ref;
  if (S.ver === "dia") return [k, k];
  if (S.ver === "semana") { const s = mais(k, -((data(k).getDay() + 6) % 7)); return [s, mais(s, 6)]; } // de segunda a domingo
  const d = data(k); return [chave(new Date(d.getFullYear(), d.getMonth(), 1, 12)), chave(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12))];
}
function andar(n) {
  if (S.ver === "mes") { const d = data(S.ref); S.ref = chave(new Date(d.getFullYear(), d.getMonth() + n, 1, 12)); }
  else S.ref = mais(S.ref, S.ver === "semana" ? 7 * n : n);
  if (S.ref > hoje()) S.ref = hoje();
}

// ---------------------------------------------------------------- avisos e janelas
function toast(texto, tipo = "") {
  const el = document.createElement("div");
  el.className = "toast " + tipo; el.textContent = texto;
  $("#toasts").appendChild(el); setTimeout(() => el.remove(), 5000);
}
const modal = $("#modal"), caixa = $("#modalBox");
const abrirModal = (html) => { caixa.innerHTML = html; modal.hidden = false; const f = $("[autofocus]", caixa); if (f) f.focus(); };
const fecharModal = () => { modal.hidden = true; caixa.innerHTML = ""; };
modal.addEventListener("mousedown", (e) => { if (e.target === modal) fecharModal(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) fecharModal(); });
const confirmar = (titulo, texto, sim) => new Promise((ok) => {
  abrirModal(`<h3>${titulo}</h3><p>${texto}</p><div class="modal-actions"><button class="btn" data-n autofocus>Cancelar</button><button class="btn danger" data-y>${sim}</button></div>`);
  $("[data-y]", caixa).onclick = () => { fecharModal(); ok(true); };
  $("[data-n]", caixa).onclick = () => { fecharModal(); ok(false); };
});

// ---------------------------------------------------------------- pedaços
const projeto = (id) => S.e.projetos.find((p) => p.id === id);
const corDe = (id) => { const p = projeto(id); return p ? "c" + p.cor : "cn"; };
const nomeProj = (id) => { const p = projeto(id); return p ? `<span data-noi18n>${esc(p.nome)}</span>` : "<span>Sem projeto</span>"; };
const nomeApp = (a) => (S.e.programas[a] && S.e.programas[a].nome) || String(a).replace(/\.exe$/, "");
const icone = (a) => { const p = S.e.programas[a]; return p && p.icone ? `<img class="ico" alt="" src="data:image/png;base64,${esc(p.icone)}">` : `<i class="ico i ${a ? "i-app-window" : "i-pencil"}"></i>`; };
const opcoes = (escolhido, vazio) => `<option value="">${vazio}</option>` + S.e.projetos.map((p) => `<option value="${esc(p.id)}" data-noi18n ${p.id === escolhido ? "selected" : ""}>${esc(p.nome)}</option>`).join("");
const programasPorNome = () => Object.entries(S.e.programas).sort((a, b) => a[1].nome.localeCompare(b[1].nome));

function pintarAgora() {
  const e = S.e, a = e.agora, el = $("#agora");
  if (!e.ligado) { el.innerHTML = ""; return; }
  const txt = { contando: () => `<span class="cor ${corDe(a.p)}"></span><span class="trunc" data-noi18n title="${esc(nomeApp(a.app))}">${esc(nomeApp(a.app))}</span>`,
    pausado: () => "<span>Pausado</span>", ausente: () => "<span>Esperando você voltar</span>", fora: () => `<span class="trunc" data-noi18n>${esc(nomeApp(a.app))}</span><span class="badge">Não conta</span>`, parado: () => "<span>Ligando...</span>", erro: () => `<span class="dot err"></span><span>O Windows não deixou ler as janelas</span>` }[a.estado]();
  el.innerHTML = `<div class="txt">${txt}</div>
    <select id="fixo" aria-label="Projeto de agora" title="Projeto de agora" ${e.pausado ? "disabled" : ""}>${opcoes(e.fixo, "Projeto automático")}</select>
    <button class="btn sm icon" data-act="pausar" title="${e.pausado ? "Voltar a contar" : "Pausar"}"><i class="i ${e.pausado ? "i-play" : "i-pause"}"></i></button>`;
}

function linhaDoDia(r) {
  if (!r.linha.length) return "";
  const H = 3600000, a = new Date(r.linha[0].s), zero = a.setHours(a.getHours(), 0, 0, 0), fim = Math.max(zero + 4 * H, Math.ceil((r.fim - zero) / H) * H + zero), pct = (t) => (100 * (t - zero)) / (fim - zero);
  const passo = Math.ceil((fim - zero) / H / 12);
  let horas = "";
  for (let t = zero; t <= fim; t += passo * H) horas += `<span class="num" style="left:${pct(t)}%">${relogio(t)}</span>`;
  return `<div class="linha"><div class="faixa">${r.linha.map((x, i) => `<b class="${corDe(x.p)}" data-trecho="${i}" style="left:${pct(x.s)}%;width:${pct(x.e) - pct(x.s)}%"></b>`).join("")}</div><div class="horas" data-noi18n>${horas}</div></div>`;
}
function colunas(r) {
  if (!r.total) return "";
  const maior = Math.max(...r.dias.map((d) => d.ms)) / 3600000, passo = [0.25, 0.5, 1, 2, 3, 4, 6].find((p) => maior / p <= 4) || 6, topo = Math.ceil(maior / passo) * passo, alt = 186;
  let grade = "";
  for (let h = 0; h <= topo + 1e-6; h += passo) grade += `<div class="grade" style="top:${alt - (alt * h) / topo}px"><span class="num" data-noi18n>${h ? dur(h * 3600000) : "0"}</span></div>`;
  const ordem = r.projetos.map((g) => g.id); // a mesma ordem em todas as colunas
  return `<div class="colunas">${grade}${r.dias.map((d, i) => {
    const partes = ordem.filter((p) => d.projetos[p]), util = alt - 2 * Math.max(0, partes.length - 1);
    const rotulo = S.ver === "semana" ? diaTexto(d.dia, { weekday: "short", day: "numeric" }) : i % 3 === 0 ? String(data(d.dia).getDate()) : "";
    return `<button class="col ${d.dia === hoje() ? "hoje" : ""}" data-act="ir-dia" data-dia="${d.dia}" data-col="${i}" aria-label="${esc(diaTexto(d.dia) + ": " + dur(d.ms))}" ${d.ms ? "" : "disabled"}><div class="barra">${partes.map((p) => `<i class="${corDe(p)}" style="height:${(util * d.projetos[p]) / 3600000 / topo}px"></i>`).join("")}</div><span class="num" data-noi18n>${esc(rotulo)}</span></button>`;
  }).join("")}</div>
  <div class="legenda">${ordem.slice(0, 12).map((p) => `<span><i class="cor ${corDe(p)}"></i>${nomeProj(p)}</span>`).join("")}</div>`;
}

// ---------------------------------------------------------------- telas
const inicio = () => `<div class="inicio"><h1>Para onde foram as suas horas</h1>
  <ul><li><i class="i i-app-window"></i><span>A cada 5 segundos, anota o programa que você está usando e o título da janela. Não vê o que você digita nem o que está na tela.</span></li>
    <li><i class="i i-timer"></i><span>Só conta enquanto você mexe no PC. Jogos ficam de fora, porque já são contados no app Jogos.</span></li>
    <li><i class="i i-lock"></i><span>Tudo fica neste PC, e você pode pausar ou apagar quando quiser.</span></li></ul>
  <button class="btn primary lg" data-act="comecar">Começar a contar</button></div>`;

function item(j) {
  const nome = j.tit ? `<span class="nome trunc" data-noi18n title="${esc(j.tit)}">${esc(j.tit)}</span>` : j.manual ? `<span class="nome">Adicionado à mão</span>` : `<span class="nome trunc" data-noi18n>${esc(nomeApp(j.app))}</span>`;
  const marca = S.por === "programas" ? `<span class="cor ${corDe(j.p)}"></span>` : icone(j.app);
  const botao = j.manual ? `<button class="btn ghost" data-act="tirar-manual" data-id="${esc(j.manual)}">Tirar</button>`
    : `<button class="btn ghost" data-act="por" data-app="${esc(j.app)}" data-tit="${esc(j.tit)}" data-p="${esc(j.p)}">${j.p ? "Mudar projeto" : "Pôr num projeto"}</button>`;
  return `<div class="item">${marca}${nome}${botao}<span class="muted num v" data-noi18n>${dur(j.ms)}</span></div>`;
}
function horas() {
  const vazio = !Object.keys(S.e.programas).length && !(S.r && S.r.total);
  if (!S.e.ligado && vazio) return inicio();
  const r = S.r, [de, ate] = periodo();
  const nome = S.ver === "dia" ? (S.ref === hoje() ? "Hoje" : S.ref === mais(hoje(), -1) ? "Ontem" : diaTexto(S.ref)) : S.ver === "semana" ? `${diaTexto(de, { day: "numeric", month: "short" })} – ${diaTexto(ate, { day: "numeric", month: "short" })}` : diaTexto(de, { month: "long", year: "numeric" });
  const barra = `<div class="periodo"><div class="seg">${[["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"]].map(([v, n]) => `<button data-act="ver" data-v="${v}" class="${S.ver === v ? "on" : ""}">${n}</button>`).join("")}</div><span class="grow"></span>
    <button class="btn ghost icon" data-act="antes" title="Anterior"><i class="i i-chevron-left"></i></button><span class="nome">${nome}</span><button class="btn ghost icon" data-act="depois" title="Seguinte" ${ate >= hoje() ? "disabled" : ""}><i class="i i-chevron-right"></i></button></div>`;
  if (!r) return barra;
  const feitos = r.dias.filter((d) => d.ms).length;
  const sub = !r.total ? "" : S.ver === "dia" ? (r.inicio ? `<span>${`das ${relogio(r.inicio)} às ${relogio(r.fim)}`}</span>` : "") : `<span>${`média de ${dur(r.total / feitos)} por dia trabalhado`}</span>`;
  const grupos = r[S.por], maior = grupos.length ? grupos[0].ms : 1;
  return `${S.e.ligado ? "" : `<div class="p-banner info" style="margin-bottom:22px"><i class="i i-timer"></i><div class="grow">A contagem está desligada.</div><button class="btn sm" data-act="comecar">Ligar</button></div>`}${barra}
    <div class="topo"><div><h1 class="total" data-noi18n>${r.total ? dur(r.total) : "0 min"}</h1><p class="lead">${sub}</p></div>
      <div class="acoes"><button class="btn" data-act="adicionar"><i class="i i-plus"></i>Adicionar tempo</button><button class="btn" data-act="exportar" ${r.total ? "" : "disabled"}><i class="i i-download"></i>Exportar</button></div></div>
    ${S.ver === "dia" ? linhaDoDia(r) : colunas(r)}
    ${!r.total ? `<p class="vazio">Nada contado neste período.</p>` : `<div class="cab-lista"><div class="seg"><button data-act="por-lista" data-v="projetos" class="${S.por === "projetos" ? "on" : ""}">Por projeto</button><button data-act="por-lista" data-v="programas" class="${S.por === "programas" ? "on" : ""}">Por programa</button></div></div>
    <div class="lista">${grupos.map((g) => { const k = S.por + g.id, ab = S.abertos.has(k), proj = S.por === "projetos"; return `<div class="grupo-t ${ab ? "aberto" : ""} ${proj ? corDe(g.id) : ""}">
      <button class="abre" data-act="abre" data-k="${esc(k)}" aria-expanded="${ab}">${proj ? `<span class="cor"></span>` : icone(g.id)}<b class="trunc">${proj ? nomeProj(g.id) : g.id ? `<span data-noi18n>${esc(nomeApp(g.id))}</span>` : "<span>Adicionado à mão</span>"}</b><span class="medida"><i style="width:${(100 * g.ms) / maior}%"></i></span><span class="num v" data-noi18n title="${Math.round((100 * g.ms) / r.total)}%">${dur(g.ms)}</span><i class="i i-chevron-down"></i></button>
      ${ab ? `<div class="itens">${g.janelas.map(item).join("")}${g.outras ? `<div class="item"><span class="nome faint">Outras janelas</span><span class="muted num v" data-noi18n>${dur(g.outras)}</span></div>` : ""}</div>` : ""}</div>`; }).join("")}</div>`}`;
}

function projetos() {
  const l = S.e.projetos;
  return `<div class="topo"><div><h1>Projetos</h1><p class="lead">Cada janela vai para um projeto pelo texto do título ou pelo programa. Mudar um projeto também reorganiza as horas antigas.</p></div><button class="btn primary" data-act="editar"><i class="i i-plus"></i>Novo projeto</button></div>
    ${l.length ? `<div class="lista">${l.map((p) => `<div class="proj c${p.cor}"><span class="cor"></span><div class="txt"><b data-noi18n>${esc(p.nome)}</b><p class="trunc">${[p.palavras.length ? `<span>título com <span data-noi18n>${esc(p.palavras.join(", "))}</span></span>` : "", p.programas.length ? `<span data-noi18n>${esc(p.programas.map(nomeApp).join(", "))}</span>` : ""].filter(Boolean).join(" · ") || "<span>Sem regras: só recebe tempo quando você escolhe este projeto</span>"}</p></div>
      <button class="btn ghost icon sm" data-act="editar" data-id="${esc(p.id)}" title="Editar"><i class="i i-pencil"></i></button></div>`).join("")}</div>`
    : `<div class="p-empty"><i class="i i-folder-kanban"></i><h3>Nenhum projeto ainda</h3><p>Por exemplo: um cliente, um jogo que você está fazendo ou os estudos.</p></div>`}`;
}
function editar(p) {
  const novo = !p; p = p ? structuredClone(p) : { nome: "", palavras: [], programas: [], cor: null };
  const livre = [1, 2, 3, 4, 5, 6, 7, 8].find((c) => !S.e.projetos.some((x) => x.cor === c)) || 0;
  if (p.cor === null) p.cor = livre;
  const progs = programasPorNome().filter(([id, a]) => a.modo !== "fora" || p.programas.includes(id));
  abrirModal(`<h3>${novo ? "Novo projeto" : "Editar projeto"}</h3>
    <div class="grupo"><span>Nome</span><input type="text" id="pNome" maxlength="60" value="${esc(p.nome)}" autofocus></div>
    <div class="grupo"><span>Cor</span><div class="cores">${[1, 2, 3, 4, 5, 6, 7, 8, 0].map((c) => `<button class="c${c} ${p.cor === c ? "on" : ""}" data-cor="${c}" aria-label="Cor ${c}"></button>`).join("")}</div></div>
    <div class="grupo"><span>O título da janela contém (uma destas palavras)</span><input type="text" id="pPalavras" value="${esc(p.palavras.join(", "))}" placeholder="site da padaria, padaria.com"></div>
    ${progs.length ? `<div class="grupo"><span>Tudo o que for feito nestes programas</span><div class="progs">${progs.map(([id, a]) => `<label><input type="checkbox" value="${esc(id)}" ${p.programas.includes(id) ? "checked" : ""}>${icone(id)}<span class="trunc" data-noi18n>${esc(a.nome)}</span></label>`).join("")}</div></div>` : ""}
    <div class="modal-actions">${novo ? "" : `<button class="btn danger" id="pExcluir"><i class="i i-trash-2"></i>Excluir</button><span class="grow"></span>`}<button class="btn" id="pCancelar">Cancelar</button><button class="btn primary" id="pSalvar">Salvar</button></div>`);
  $$("[data-cor]", caixa).forEach((b) => (b.onclick = () => { p.cor = Number(b.dataset.cor); $$("[data-cor]", caixa).forEach((x) => x.classList.toggle("on", x === b)); }));
  $("#pCancelar").onclick = fecharModal;
  if (!novo) $("#pExcluir").onclick = guard(async () => {
    if (!(await confirmar("Excluir o projeto?", "As horas continuam guardadas e passam para Sem projeto.", "Excluir"))) return;
    S.e = await call("excluir-projeto", p.id); await carregar();
  });
  $("#pSalvar").onclick = guard(async () => {
    S.e = await call("salvar-projeto", { ...p, nome: $("#pNome").value, palavras: $("#pPalavras").value, programas: $$(".progs input:checked", caixa).map((x) => x.value) });
    fecharModal(); await carregar();
  });
}

// o pedaço do título que costuma dizer o projeto: "app.js - meu-site - Visual Studio Code" -> "meu-site"
function palpite(tit, app) {
  const n = nomeApp(app).toLowerCase(), l = tit.split(/\s+[-–—|·•]\s+/).map((x) => x.trim()).filter((x) => x && !n.includes(x.toLowerCase()) && !x.toLowerCase().includes(n));
  return (l.length > 1 && /\.\w{1,5}$/.test(l[0]) ? l[1] : l[0] || tit).slice(0, 80);
}
function porNumProjeto(app, tit, atual) {
  let modo = tit ? "titulo" : "programa";
  abrirModal(`<h3>Pôr num projeto</h3>
    <div class="grupo"><span>Projeto</span><select id="qProj">${S.e.projetos.map((p) => `<option value="${esc(p.id)}" data-noi18n ${p.id === atual ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}<option value="">Novo projeto</option></select><input type="text" id="qNome" maxlength="60" placeholder="Nome do projeto"></div>
    ${tit ? `<div class="grupo"><span>O que vai para ele</span><div class="seg" id="qModo"><button data-v="titulo">Janelas com este texto</button><button data-v="programa">Tudo deste programa</button></div></div>` : ""}
    <div class="grupo" id="qTit"><input type="text" id="qPalavra" value="${esc(palpite(tit, app))}" aria-label="Texto do título"><span>Deixe só a parte que se repete neste projeto.</span></div>
    <div class="grupo" id="qApp"><div class="row">${icone(app)}<span data-noi18n>${esc(nomeApp(app))}</span></div></div>
    <div class="modal-actions"><button class="btn" id="qCancelar">Cancelar</button><button class="btn primary" id="qSalvar">Salvar</button></div>`);
  const pinta = () => { $$("#qModo button").forEach((b) => b.classList.toggle("on", b.dataset.v === modo)); $("#qTit").hidden = modo !== "titulo"; $("#qApp").hidden = modo !== "programa"; $("#qNome").hidden = !!$("#qProj").value; };
  $$("#qModo button").forEach((b) => (b.onclick = () => { modo = b.dataset.v; pinta(); }));
  $("#qProj").onchange = pinta; $("#qCancelar").onclick = fecharModal; pinta();
  if (!$("#qProj").value) $("#qNome").focus();
  $("#qSalvar").onclick = guard(async () => {
    S.e = await call("regra", { id: $("#qProj").value, nome: $("#qNome").value, ...(modo === "titulo" ? { palavra: $("#qPalavra").value } : { programa: app }) });
    fecharModal(); await carregar();
  });
}
function adicionar() {
  const dia = S.ver === "dia" ? S.ref : hoje();
  abrirModal(`<h3>Adicionar tempo</h3><p>Para o trabalho longe do PC, como uma reunião ou uma visita.</p>
    <div class="dois"><div class="grupo"><span>Projeto</span><select id="aProj">${opcoes("", "Sem projeto")}</select></div><div class="grupo"><span>Dia</span><input type="date" id="aDia" value="${dia}" max="${hoje()}"></div></div>
    <div class="grupo"><span>Quanto tempo</span><div class="dur"><input type="number" id="aH" min="0" max="24" value="1" aria-label="Horas" autofocus><span>horas</span><input type="number" id="aM" min="0" max="59" value="0" aria-label="Minutos"><span>minutos</span></div></div>
    <div class="grupo"><span>O que foi</span><input type="text" id="aNota" maxlength="120" placeholder="Reunião com o cliente"></div>
    <div class="modal-actions"><button class="btn" id="aCancelar">Cancelar</button><button class="btn primary" id="aSalvar">Adicionar</button></div>`);
  $("#aCancelar").onclick = fecharModal;
  $("#aSalvar").onclick = guard(async () => {
    await call("adicionar", { p: $("#aProj").value, dia: $("#aDia").value, minutos: 60 * Number($("#aH").value) + Number($("#aM").value), nota: $("#aNota").value });
    fecharModal(); await carregar();
  });
}

const chaveAjuste = (id, titulo, texto, ligado) => `<div class="set"><div><h4>${titulo}</h4><p>${texto}</p></div><label class="switch"><input type="checkbox" data-aj="${id}" ${ligado ? "checked" : ""} aria-label="${titulo}"><span></span></label></div>`;
function ajustes() {
  const e = S.e, l = programasPorNome();
  return `<div class="topo"><h1>Ajustes</h1></div><div class="settings">
    ${chaveAjuste("ligado", "Contar o tempo", "Tudo fica guardado só neste PC.", e.ligado)}
    <div class="set"><div><h4>Parar de contar quando eu sair</h4><p>Depois destes minutos sem teclado nem mouse, o tempo termina na última vez que você mexeu no PC.</p></div><input type="number" id="limite" min="1" max="120" value="${e.limite}" aria-label="Minutos sem mexer"></div>
    ${chaveAjuste("fundo", "Continuar com a janela fechada", "A Central fica escondida perto do relógio, contando.", e.fundo)}
    ${S.comWindows === null ? "" : chaveAjuste("comWindows", "Iniciar com o Windows", "Liga a Central junto com o PC, para não perder o começo do dia.", S.comWindows)}
    ${chaveAjuste("titulos", "Guardar o título das janelas", "É o que separa projetos dentro do mesmo programa. Janelas anônimas do navegador nunca são guardadas.", e.titulos)}
  </div>
  ${l.length ? `<h2 class="secao">Programas</h2><p class="lead" style="margin-bottom:12px">Use “Contar mesmo parado” em chamadas de vídeo e “Não contar” no que não é trabalho.</p>
  <div class="lista">${l.map(([id, a]) => `<div class="ajuste-prog">${icone(id)}<span class="nome trunc" data-noi18n>${esc(a.nome)}</span>${a.jogo ? `<span class="badge">Jogo</span>` : ""}<select data-modo="${esc(id)}" aria-label="Como contar">${[["normal", "Contar"], ["sempre", "Contar mesmo parado"], ["fora", "Não contar"]].map(([v, n]) => `<option value="${v}" ${a.modo === v ? "selected" : ""}>${n}</option>`).join("")}</select></div>`).join("")}</div>` : ""}
  <div class="settings" style="margin-top:32px"><div class="set"><div><h4>Apagar as horas</h4><p>Apaga tudo o que foi contado e adicionado. Os projetos ficam.</p></div><button class="btn danger" data-act="apagar"><i class="i i-trash-2"></i>Apagar</button></div></div>`;
}

function render() {
  if (!S.e) return;
  const rolagem = $$(".itens").map((x) => x.scrollTop), topo = $("#content").scrollTop;
  esconderDica();
  $("#content").innerHTML = `<div class="wrap">${{ horas, projetos, ajustes }[S.aba]()}</div>`;
  $$(".itens").forEach((x, i) => { x.scrollTop = rolagem[i] || 0; });
  $("#content").scrollTop = topo;
  pintarAgora();
}
async function carregar() {
  const meu = ++pedido, r = await call("relatorio", ...periodo());
  if (meu !== pedido) return;
  S.r = r; render();
}
// enquanto a pessoa olha o dia de hoje, os números andam sozinhos
setInterval(() => {
  const ocupado = !modal.hidden || document.hidden || (document.activeElement && document.activeElement.tagName === "SELECT") || !$("#dica").hidden;
  if (S.aba === "horas" && S.e && S.e.ligado && !ocupado && periodo()[1] >= hoje()) carregar().catch(() => {});
}, 15000);

// ---------------------------------------------------------------- dica dos gráficos
function esconderDica() { $("#dica").hidden = true; }
document.addEventListener("mousemove", (e) => {
  const x = e.target.closest && e.target.closest("[data-trecho],[data-col]"), d = $("#dica");
  if (!x || !S.r) return esconderDica();
  const k = x.dataset.trecho !== undefined ? "t" + x.dataset.trecho : "c" + x.dataset.col;
  if (d.hidden || d.dataset.k !== k) {
    d.dataset.k = k;
    if (k[0] === "t") { const t = S.r.linha[x.dataset.trecho]; if (!t) return; d.innerHTML = `<b>${nomeProj(t.p)}</b><div class="muted"><span class="num" data-noi18n>${relogio(t.s)} – ${relogio(t.e)}</span><span class="num" data-noi18n>${dur(t.ms)}</span></div>`; }
    else { const c = S.r.dias[x.dataset.col]; if (!c || !c.ms) return esconderDica(); d.innerHTML = `<b data-noi18n>${esc(diaTexto(c.dia))} · ${dur(c.ms)}</b>${Object.entries(c.projetos).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([p, ms]) => `<div class="muted"><i class="cor ${corDe(p)}"></i>${nomeProj(p)}<span class="num" data-noi18n>${dur(ms)}</span></div>`).join("")}`; }
    d.hidden = false;
  }
  d.style.left = Math.min(e.clientX + 14, innerWidth - d.offsetWidth - 10) + "px";
  d.style.top = (e.clientY + 18 + d.offsetHeight > innerHeight ? e.clientY - d.offsetHeight - 12 : e.clientY + 18) + "px";
});
document.addEventListener("mouseleave", esconderDica);

// ---------------------------------------------------------------- ações
const acoes = {
  comecar: async () => { S.e = await call("ligar", true); S.ref = hoje(); await carregar(); },
  pausar: async () => { S.e = await call("pausar", !S.e.pausado); pintarAgora(); },
  ver: async (b) => { S.ver = b.dataset.v; S.abertos.clear(); await carregar(); },
  antes: async () => { andar(-1); await carregar(); },
  depois: async () => { andar(1); await carregar(); },
  "ir-dia": async (b) => { S.ver = "dia"; S.ref = b.dataset.dia; await carregar(); },
  "por-lista": (b) => { S.por = b.dataset.v; render(); },
  abre: (b) => { const k = b.dataset.k; if (!S.abertos.delete(k)) S.abertos.add(k); render(); },
  por: (b) => porNumProjeto(b.dataset.app, b.dataset.tit, b.dataset.p),
  adicionar, editar: (b) => editar(b.dataset.id ? projeto(b.dataset.id) : null),
  "tirar-manual": async (b) => { await call("tirar-manual", b.dataset.id); await carregar(); },
  exportar: async () => { const f = await call("exportar", ...periodo()); if (f) { toast("Planilha salva", "ok"); call("mostrar", f); } },
  apagar: async () => { if (await confirmar("Apagar todas as horas?", "Não dá para desfazer.", "Apagar")) { await call("apagar-tudo"); S.r = null; await carregar(); toast("Horas apagadas", "ok"); } },
};
document.addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b && !b.disabled) guard(acoes[b.dataset.act])(b); });
document.addEventListener("change", guard(async (e) => {
  const x = e.target, d = x.dataset;
  if (x.id === "fixo") { S.e = await call("fixar", x.value); x.blur(); pintarAgora(); }
  else if (x.id === "limite") { S.e = await call("ajustar", { limite: x.value }); x.value = S.e.limite; }
  else if (d.modo) { S.e = await call("modo", d.modo, x.value); x.blur(); await carregar(); }
  else if (d.aj === "ligado") { S.e = await call("ligar", x.checked); pintarAgora(); }
  else if (d.aj) { const r = await call("ajustar", { [d.aj]: x.checked }); if ("comWindows" in r) S.comWindows = r.comWindows; S.e = r; }
}));
$$(".p-subnav [data-tab]").forEach((b) => (b.onclick = guard(async () => {
  S.aba = b.dataset.tab; $$(".p-subnav [data-tab]").forEach((x) => x.classList.toggle("active", x === b));
  $("#content").scrollTop = 0; render();
  if (S.aba === "horas") await carregar();
})));

piphin.on("agora", (a) => { if (S.e) { S.e.agora = a; if ((document.activeElement || {}).id !== "fixo") pintarAgora(); } });
piphin.on("programas", (p) => { if (S.e) S.e.programas = p; });
piphin.on("estado", (e) => { S.e = e; });
guard(async () => { S.e = await call("estado"); S.comWindows = S.e.comWindows ?? null; S.ref = hoje(); await carregar(); })();
