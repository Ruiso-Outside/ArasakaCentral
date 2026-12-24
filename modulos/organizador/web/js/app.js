// Organizador · tela. A prévia é a tela principal: a pessoa vê para onde cada arquivo vai antes de mover qualquer coisa.
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const call = async (ch, ...a) => { const r = await piphin.invoke(ch, ...a); if (!r.ok) throw new Error(r.error); return r.data; };
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, "err"); } };
const tamanho = (b) => { const f = (v, d = 0) => v.toLocaleString("pt-BR", { maximumFractionDigits: d }); return b >= 1e9 ? f(b / 1e9, 1) + " GB" : b >= 1e6 ? f(b / 1e6, b < 1e7 ? 1 : 0) + " MB" : f(Math.max(b ? 1 : 0, b / 1e3)) + " KB"; };
const nArquivos = (n) => (n === 1 ? "1 arquivo" : `${n.toLocaleString("pt-BR")} arquivos`);
const base = (p) => p.split(/[\\/]/).filter(Boolean).pop() || p;
const pai = (p) => p.replace(/[\\/][^\\/]*$/, "") || p;
const soma = (l) => l.reduce((n, x) => n + x.size, 0);

const S = { aba: "organizar", e: null, pasta: null, previa: null, erro: null, fora: new Set(), abertos: new Set(), feito: null, historico: null, runs: new Map(), dup: null, dupFora: new Set(), procurando: false };
let pedido = 0;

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
  abrirModal(`<h3>${titulo}</h3><p>${texto}</p><div class="modal-actions"><button class="btn" data-n>Cancelar</button><button class="btn primary" data-y autofocus>${sim}</button></div>`);
  $("[data-y]", caixa).onclick = () => { fecharModal(); ok(true); };
  $("[data-n]", caixa).onclick = () => { fecharModal(); ok(false); };
});
async function ocupado(titulo, fn) {
  const t = setTimeout(() => { $("#busyTitle").textContent = titulo; $("#busyText").textContent = ""; $("#busyBar").style.width = "0"; $("#busy").hidden = false; }, 250);
  try { return await fn(); } finally { clearTimeout(t); $("#busy").hidden = true; }
}
function mostrarFalhas(falhas) {
  if (!falhas.length) return;
  abrirModal(`<h3>${falhas.length === 1 ? "1 arquivo ficou onde estava" : `${falhas.length} arquivos ficaram onde estavam`}</h3>
    <div class="lista"><div class="itens" style="border:0">${falhas.map((f) => `<div class="item"><span class="nome trunc" data-noi18n>${esc(f.nome)}</span><span class="faint">${esc(f.motivo)}</span></div>`).join("")}</div></div>
    <div class="modal-actions"><button class="btn primary" data-n autofocus>Fechar</button></div>`);
  $("[data-n]", caixa).onclick = fecharModal;
}

// ---------------------------------------------------------------- dados
piphin.on("andamento", ({ n, total }) => { $("#busyBar").style.width = (100 * n) / Math.max(1, total) + "%"; $("#busyText").textContent = `${n} / ${total}`; });
piphin.on("estado", (e) => { S.e = e; });
piphin.on("historico", (h) => { S.historico = h; S.runs.clear(); if (S.aba === "historico") render(); });
piphin.on("arquivos", (id) => { if (!id || id === S.pasta) carregarPrevia(); });
addEventListener("focus", () => { if (S.aba === "organizar" && modal.hidden && $("#busy").hidden) carregarPrevia(); });

const pastaAtual = () => S.e.pastas.find((p) => p.id === S.pasta);
async function carregarPrevia() {
  const id = S.pasta, meu = ++pedido;
  let v = null, erro = null;
  if (id) try { v = await call("previa", id); } catch (e) { erro = e.message; }
  if (meu !== pedido || id !== S.pasta) return; // já pediram outra
  const antes = JSON.stringify([S.previa, S.erro]);
  S.previa = v; S.erro = erro;
  if (S.aba === "organizar" && antes !== JSON.stringify([v, erro])) render();
}
function escolherPasta(id) { S.pasta = id; S.previa = null; S.erro = null; S.feito = null; S.dup = null; S.fora.clear(); S.dupFora.clear(); S.abertos.clear(); render(); carregarPrevia(); }

// ---------------------------------------------------------------- telas
const pastasHtml = () => `<div class="pastas">${S.e.pastas.map((p) => `<button class="pasta ${p.id === S.pasta ? "on" : ""}" data-act="pasta" data-id="${esc(p.id)}" title="${esc(p.path)}"><i class="i i-folder"></i><span class="trunc" data-noi18n>${esc(p.nome)}</span>${p.auto ? `<span class="dot ok" title="Organiza sozinho"></span>` : ""}</button>`).join("")}
  <button class="pasta" data-act="add-pasta"><i class="i i-folder-plus"></i>Adicionar pasta</button></div>`;
const semPasta = () => `<div class="p-empty"><i class="i i-folder-tree"></i><h3>Escolha uma pasta para arrumar</h3><p>Downloads, Área de Trabalho ou qualquer outra. Você vê a prévia antes, e nada é apagado.</p><button class="btn primary" data-act="add-pasta"><i class="i i-folder-plus"></i>Adicionar pasta</button></div>`;

function grupos() {
  const m = new Map();
  for (const a of S.previa.mover) { const d = pai(a.para); if (!m.has(d)) m.set(d, []); m.get(d).push(a); }
  return [...m].map(([dir, itens]) => ({ dir, itens })).sort((a, b) => b.itens.length - a.itens.length);
}
function nomeDoDestino(dir) { const p = pastaAtual().path; return dir.startsWith(p) ? dir.slice(p.length).replace(/^[\\/]+/, "") : dir; }
const marcados = () => S.previa.mover.filter((a) => !S.fora.has(a.nome));

function organizar() {
  if (!S.e.pastas.length) return semPasta();
  const p = pastaAtual();
  let corpo, titulo = "Olhando a pasta...", acao = "";
  if (S.erro) { titulo = "Não deu para abrir a pasta"; corpo = `<div class="p-banner err"><i class="i i-triangle-alert"></i><div class="grow">${esc(S.erro)}</div></div>`; }
  else if (!S.previa) corpo = `<div class="progress indet"><i></i></div>`;
  else {
    const n = S.previa.mover.length, m = marcados();
    titulo = !n ? "Tudo no lugar" : n === 1 ? "1 arquivo para arrumar" : `${n.toLocaleString("pt-BR")} arquivos para arrumar`;
    if (n) acao = `<button class="btn primary lg" data-act="organizar" ${m.length ? "" : "disabled"}>${m.length === 1 ? "Organizar 1 arquivo" : `Organizar ${m.length.toLocaleString("pt-BR")} arquivos`}</button>`;
    const linhas = grupos().map(({ dir, itens }, i) => {
      const aberto = S.abertos.has(dir), dentro = itens.filter((a) => !S.fora.has(a.nome)).length;
      return `<div class="destino ${aberto ? "aberto" : ""}"><div class="cab"><input type="checkbox" data-grupo="${i}" ${dentro ? "checked" : ""} ${dentro && dentro < itens.length ? "data-meio" : ""} aria-label="Incluir este destino">
        <button class="abre" data-act="abre" data-dir="${esc(dir)}"><i class="i i-folder"></i><b class="trunc" data-noi18n title="${esc(dir)}">${esc(nomeDoDestino(dir))}</b><span class="grow"></span><span class="muted num">${nArquivos(itens.length)}</span><span class="faint num" data-noi18n>${tamanho(soma(itens))}</span><i class="i i-chevron-down seta"></i></button></div>
        ${aberto ? `<div class="itens">${itens.map((a) => `<label class="item"><input type="checkbox" data-arq="${esc(a.nome)}" ${S.fora.has(a.nome) ? "" : "checked"}><span class="nome trunc" data-noi18n title="${esc(a.nome)}">${esc(a.nome)}</span>${base(a.para) !== a.nome ? `<span class="faint">vira <span data-noi18n>${esc(base(a.para))}</span></span>` : ""}<span class="faint num" data-noi18n>${tamanho(a.size)}</span></label>`).join("")}</div>` : ""}</div>`;
    }).join("");
    const f = S.previa.ficam, ab = S.abertos.has("*");
    const ficam = f.length ? `<div class="destino parado ${ab ? "aberto" : ""}"><div class="cab"><button class="abre" data-act="abre" data-dir="*"><i class="i i-minus"></i><b>Ficam onde estão</b><span class="grow"></span><span class="faint num">${nArquivos(f.length)}</span><i class="i i-chevron-down seta"></i></button></div>
      ${ab ? `<div class="itens">${f.map((a) => `<div class="item"><span class="nome trunc" data-noi18n title="${esc(a.nome)}">${esc(a.nome)}</span><span class="faint">${esc(a.motivo)}</span></div>`).join("")}</div>` : ""}</div>` : "";
    corpo = linhas || ficam ? `<div class="lista">${linhas}${ficam}</div>` : `<p class="muted">Nenhum arquivo solto nesta pasta. As subpastas ficam sempre como estão.</p>`;
  }
  return `${pastasHtml()}
    <div class="topo"><div><h1>${titulo}</h1><div class="caminho"><span class="trunc" data-noi18n>${esc(p.path)}</span><button class="btn ghost icon sm" data-act="abrir-pasta" title="Abrir a pasta"><i class="i i-folder-open"></i></button><button class="btn ghost icon sm" data-act="tirar-pasta" title="Tirar da lista"><i class="i i-x"></i></button></div></div><div class="acoes">${acao}</div></div>
    ${S.feito ? `<div class="feito"><i class="i i-circle-check"></i><div class="grow">${S.feito.movidos === 1 ? "1 arquivo organizado" : `${S.feito.movidos.toLocaleString("pt-BR")} arquivos organizados`}</div><button class="btn sm" data-act="desfazer" data-id="${S.feito.id}"><i class="i i-rotate-ccw"></i>Desfazer</button></div>` : ""}
    ${corpo}
    <div class="auto"><div><h4>Organizar sozinho</h4><p>Com a Central aberta, mesmo escondida perto do relógio, cada arquivo novo vai para o lugar depois de <input type="number" id="espera" min="1" max="1440" value="${S.e.espera}" aria-label="Minutos de espera"> minutos parado.</p></div>
      <label class="switch"><input type="checkbox" id="auto" ${p.auto ? "checked" : ""} aria-label="Organizar sozinho"><span></span></label></div>`;
}

function resumo(r) {
  const c = [];
  const tipos = [...r.tipos.map((x) => S.e.tipos[x].nome), ...r.exts.map((x) => "." + x)];
  // regra de um tipo só: as extensões dizem mais do que repetir o nome
  if (r.tipos.length === 1 && tipos.length === 1) c.push(`<span data-noi18n>${esc(S.e.tipos[r.tipos[0]].exts.slice(0, 6).join(", "))}...</span>`);
  else if (tipos.length) c.push(`<span>${tipos.map((x) => `<span>${esc(x)}</span>`).join(", ")}</span>`);
  if (r.contem.length) c.push(`<span>nome com <span data-noi18n>${esc(r.contem.join(", "))}</span></span>`);
  if (r.dias) c.push(`<span>${r.dias === 1 ? "há mais de 1 dia" : `há mais de ${r.dias} dias`}</span>`);
  if (r.mb) c.push(`<span>${`maiores que ${r.mb} MB`}</span>`);
  return c.join(" · ");
}
function regras() {
  const l = S.e.regras;
  return `<div class="topo"><div><h1>Regras</h1><p class="lead">Valem para todas as pastas. Cada arquivo segue a primeira regra que servir, de cima para baixo.</p></div><button class="btn primary" data-act="nova-regra"><i class="i i-plus"></i>Nova regra</button></div>
    ${l.length ? `<div class="lista">${l.map((r, i) => `<div class="regra ${r.ligada ? "" : "desligada"}"><span class="ordem num">${i + 1}</span><div class="txt"><b data-noi18n>${esc(r.nome)}</b><p class="trunc">${resumo(r)}</p></div>
      ${r.acao === "deixar" ? `<span class="muted">Deixar onde está</span>` : `<span class="muted trunc" style="max-width:260px" title="${esc(r.destino)}"><i class="i i-folder"></i> <span data-noi18n>${esc(r.destino)}${r.datas ? S.e.sep + (r.datas === "ano" ? "2026" : "2026" + S.e.sep + "12") : ""}</span></span>`}
      <div class="bts"><button class="btn ghost icon sm" data-act="sobe" data-id="${r.id}" title="Subir" ${i ? "" : "disabled"}><i class="i i-chevron-up"></i></button><button class="btn ghost icon sm" data-act="desce" data-id="${r.id}" title="Descer" ${i < l.length - 1 ? "" : "disabled"}><i class="i i-chevron-down"></i></button><button class="btn ghost icon sm" data-act="editar-regra" data-id="${r.id}" title="Editar"><i class="i i-pencil"></i></button></div>
      <label class="switch"><input type="checkbox" data-liga="${r.id}" ${r.ligada ? "checked" : ""} aria-label="Usar esta regra"><span></span></label></div>`).join("")}</div>` : `<div class="p-empty"><i class="i i-list-checks"></i><h3>Nenhuma regra</h3><p>Sem regras, nenhum arquivo sai do lugar.</p></div>`}`;
}

function editarRegra(r) {
  const nova = !r;
  r = r ? structuredClone(r) : { nome: "", ligada: true, tipos: [], exts: [], contem: [], dias: 0, mb: 0, acao: "mover", destino: "", datas: "" };
  abrirModal(`<h3>${nova ? "Nova regra" : "Editar regra"}</h3>
    <div class="grupo"><span>Nome</span><input type="text" id="rNome" maxlength="60" value="${esc(r.nome)}" placeholder="Boletos" autofocus></div>
    <div class="grupo"><span>Tipos de arquivo</span><div class="chips">${Object.entries(S.e.tipos).map(([id, x]) => `<button class="chip ${r.tipos.includes(id) ? "active" : ""}" data-tipo="${id}">${esc(x.nome)}</button>`).join("")}</div>
      <input type="text" id="rExts" value="${esc(r.exts.join(", "))}" placeholder="Outras extensões: blend, fbx, stl"></div>
    <div class="grupo"><span>O nome contém (uma destas palavras)</span><input type="text" id="rContem" value="${esc(r.contem.join(", "))}" placeholder="boleto, fatura"></div>
    <div class="dois"><div class="grupo"><span>Parado há mais de (dias)</span><input type="number" id="rDias" min="0" value="${r.dias || ""}"></div><div class="grupo"><span>Maior que (MB)</span><input type="number" id="rMb" min="0" value="${r.mb || ""}"></div></div>
    <div class="grupo"><span>O que fazer</span><div class="seg" id="rAcao"><button data-v="mover" class="${r.acao === "mover" ? "on" : ""}">Mover para uma pasta</button><button data-v="deixar" class="${r.acao === "deixar" ? "on" : ""}">Deixar onde está</button></div></div>
    <div id="rDestinoBox"><div class="grupo"><span>Pasta de destino</span><div class="combotao"><input type="text" id="rDestino" value="${esc(r.destino)}" placeholder="Contas"><button class="btn" id="rEscolher"><i class="i i-folder-open"></i>Escolher</button></div><span>Só um nome cria uma subpasta dentro da pasta organizada.</span></div>
      <div class="grupo"><span>Separar por data</span><div class="seg" id="rDatas"><button data-v="">Não separar</button><button data-v="ano">Por ano</button><button data-v="mes">Por ano e mês</button></div></div></div>
    <div class="modal-actions">${nova ? "" : `<button class="btn danger" id="rExcluir"><i class="i i-trash-2"></i>Excluir</button><span class="grow"></span>`}<button class="btn" id="rCancelar">Cancelar</button><button class="btn primary" id="rSalvar">Salvar</button></div>`);
  const seg = (id, campo) => { const pinta = () => { $$(`#${id} button`).forEach((b) => b.classList.toggle("on", b.dataset.v === r[campo])); $("#rDestinoBox").hidden = r.acao === "deixar"; }; $$(`#${id} button`).forEach((b) => (b.onclick = () => { r[campo] = b.dataset.v; pinta(); })); pinta(); };
  seg("rAcao", "acao"); seg("rDatas", "datas");
  $$("[data-tipo]", caixa).forEach((b) => (b.onclick = () => { const t = b.dataset.tipo; r.tipos = r.tipos.includes(t) ? r.tipos.filter((x) => x !== t) : [...r.tipos, t]; b.classList.toggle("active"); }));
  $("#rEscolher").onclick = guard(async () => { const p = await call("escolher-destino"); if (p) $("#rDestino").value = p; });
  $("#rCancelar").onclick = fecharModal;
  if (!nova) $("#rExcluir").onclick = guard(async () => { S.e = await call("excluir-regra", r.id); fecharModal(); render(); carregarPrevia(); });
  $("#rSalvar").onclick = guard(async () => {
    S.e = await call("salvar-regra", { ...r, nome: $("#rNome").value, exts: $("#rExts").value, contem: $("#rContem").value, dias: $("#rDias").value, mb: $("#rMb").value, destino: $("#rDestino").value });
    fecharModal(); render(); carregarPrevia();
  });
}

const dupSaem = () => (S.dup || []).flatMap((g) => g.arquivos.slice(1)).filter((a) => !S.dupFora.has(a.path));
function duplicados() {
  if (!S.e.pastas.length) return semPasta();
  const p = pastaAtual(), saem = dupSaem();
  let corpo = "";
  if (S.procurando) corpo = `<div class="progress indet"><i></i></div>`;
  else if (S.dup && !S.dup.length) corpo = `<div class="p-empty"><i class="i i-circle-check"></i><h3>Nenhum arquivo repetido</h3></div>`;
  else if (S.dup) corpo = `<div class="lista">${S.dup.slice(0, 300).map((g) => `<div class="grupo-dup">${g.arquivos.map((a, i) => { const onde = a.path.slice(p.path.length + 1); return i
    ? `<label class="item"><input type="checkbox" data-dup="${esc(a.path)}" ${S.dupFora.has(a.path) ? "" : "checked"}><span class="nome trunc" data-noi18n title="${esc(a.path)}">${esc(onde)}</span><span class="faint">cópia</span><span class="faint num" data-noi18n>${tamanho(a.size)}</span></label>`
    : `<div class="item"><i class="i i-check" style="width:16px"></i><b class="nome trunc" data-noi18n title="${esc(a.path)}">${esc(onde)}</b><span class="faint">fica</span><span class="faint num" data-noi18n>${tamanho(a.size)}</span></div>`; }).join("")}</div>`).join("")}</div>`;
  const achou = S.dup && S.dup.length;
  return `${pastasHtml()}<div class="topo"><div><h1>${achou ? (saem.length === 1 ? "1 cópia para separar" : `${saem.length} cópias para separar`) : "Arquivos repetidos"}</h1>
      <p class="lead">Compara o conteúdo, não só o nome, dos arquivos soltos e das pastas das regras. As cópias vão para a pasta Duplicados, e você decide se apaga.</p></div>
    <div class="acoes"><button class="btn ${achou ? "" : "primary"}" data-act="procurar-dup" ${S.procurando ? "disabled" : ""}><i class="i i-search"></i>Procurar</button>${achou ? `<button class="btn primary" data-act="separar-dup" ${saem.length ? "" : "disabled"}>${`Separar ${tamanho(soma(saem))}`}</button>` : ""}</div></div>
    ${S.feito && S.feito.dup ? `<div class="feito"><i class="i i-circle-check"></i><div class="grow">${S.feito.movidos === 1 ? "1 cópia separada" : `${S.feito.movidos} cópias separadas`}</div><button class="btn sm" data-act="desfazer" data-id="${S.feito.id}"><i class="i i-rotate-ccw"></i>Desfazer</button></div>` : ""}${corpo}`;
}

const quando = (ms) => new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const TIPO = { manual: "Organização", automatico: "Automático", duplicados: "Duplicados" };
function historico() {
  const h = S.historico;
  if (!h) return `<div class="progress indet"><i></i></div>`;
  return `<div class="topo"><div><h1>Histórico</h1><p class="lead">Tudo o que mudou de lugar. Desfazer devolve os arquivos para onde estavam.</p></div></div>
    ${h.length ? `<div class="lista">${h.map((r) => { const itens = S.runs.get(r.id); return `<div class="destino ${itens ? "aberto" : ""}"><div class="cab"><button class="abre" data-act="ver-run" data-id="${r.id}"><i class="i i-history"></i><b class="num" data-noi18n>${esc(quando(r.em))}</b><span class="muted">${TIPO[r.tipo] || ""}</span><span class="faint trunc" data-noi18n title="${esc(r.pasta)}">${esc(base(r.pasta))}</span><span class="grow"></span><span class="muted num">${nArquivos(r.total)}</span><i class="i i-chevron-down seta"></i></button>
      ${r.podeDesfazer ? `<button class="btn sm" data-act="desfazer" data-id="${r.id}"><i class="i i-rotate-ccw"></i>Desfazer</button>` : `<span class="badge">Desfeito</span>`}</div>
      ${itens ? `<div class="itens">${itens.map((x) => `<div class="item pode"><span class="nome trunc" data-noi18n title="${esc(x.de)}">${esc(base(x.de))}</span><span class="faint trunc" style="max-width:45%" data-noi18n title="${esc(x.para)}">${esc(pai(x.para))}</span>${x.estado === "movido" ? `<button class="btn ghost icon sm" data-act="mostrar" data-p="${esc(x.para)}" title="Mostrar na pasta"><i class="i i-folder-open"></i></button><button class="btn ghost icon sm" data-act="desfazer" data-id="${r.id}" data-i="${x.i}" title="Devolver só este"><i class="i i-rotate-ccw"></i></button>` : `<span class="badge">Desfeito</span>`}</div>`).join("")}</div>` : ""}</div>`; }).join("")}</div>`
    : `<div class="p-empty"><i class="i i-history"></i><h3>Nada foi movido ainda</h3></div>`}`;
}

function render() {
  if (!S.e) return;
  const rolagem = $$(".itens").map((x) => x.scrollTop);
  $("#content").innerHTML = `<div class="wrap">${{ organizar, regras, duplicados, historico }[S.aba]()}</div>`;
  $$(".itens").forEach((x, i) => { x.scrollTop = rolagem[i] || 0; });
  $$("[data-meio]").forEach((x) => { x.indeterminate = true; });
}

// ---------------------------------------------------------------- ações
const acoes = {
  pasta: (b) => escolherPasta(b.dataset.id),
  "add-pasta": async () => { const id = await call("adicionar-pasta"); if (id) { S.e = await call("estado"); escolherPasta(id); } },
  "tirar-pasta": async () => { S.e = await call("remover-pasta", S.pasta); escolherPasta((S.e.pastas[0] || {}).id || null); },
  "abrir-pasta": () => call("abrir-pasta", S.pasta),
  abre: (b) => { const d = b.dataset.dir; if (!S.abertos.delete(d)) S.abertos.add(d); render(); },
  organizar: async () => {
    const itens = marcados();
    const r = await ocupado("Organizando...", () => call("organizar", S.pasta, itens));
    S.feito = r.movidos ? r : null; S.previa = null; S.fora.clear(); S.abertos.clear();
    render(); await carregarPrevia(); mostrarFalhas(r.falhas);
  },
  desfazer: async (b) => {
    const r = await ocupado("Devolvendo os arquivos...", () => call("desfazer", b.dataset.id, b.dataset.i === undefined ? null : [Number(b.dataset.i)]));
    if (S.feito && S.feito.id === b.dataset.id) S.feito = null;
    S.dup = null;
    toast(r.voltaram === 1 ? "1 arquivo voltou para onde estava" : `${r.voltaram} arquivos voltaram para onde estavam`, r.voltaram ? "ok" : "");
    render(); carregarPrevia(); mostrarFalhas(r.falhas);
  },
  "nova-regra": () => editarRegra(null),
  "editar-regra": (b) => editarRegra(S.e.regras.find((r) => r.id === b.dataset.id)),
  sobe: async (b) => { S.e = await call("mover-regra", b.dataset.id, -1); render(); carregarPrevia(); },
  desce: async (b) => { S.e = await call("mover-regra", b.dataset.id, 1); render(); carregarPrevia(); },
  "procurar-dup": async () => {
    const id = S.pasta; S.procurando = true; S.dup = null; S.feito = null; S.dupFora.clear(); render();
    try { const g = await call("duplicados", id); if (id === S.pasta) S.dup = g; } finally { S.procurando = false; render(); }
  },
  "separar-dup": async () => {
    const r = await ocupado("Separando as cópias...", () => call("separar-duplicados", S.pasta, dupSaem()));
    S.dup = null; S.feito = r.movidos ? { ...r, dup: true } : null; render(); mostrarFalhas(r.falhas);
  },
  "ver-run": async (b) => { const id = b.dataset.id; if (!S.runs.delete(id)) S.runs.set(id, await call("detalhe", id)); render(); },
  mostrar: (b) => call("mostrar", b.dataset.p),
};
document.addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b && !b.disabled) guard(acoes[b.dataset.act])(b); });

document.addEventListener("change", guard(async (e) => {
  const x = e.target, d = x.dataset;
  if (d.arq !== undefined) { if (x.checked) S.fora.delete(d.arq); else S.fora.add(d.arq); render(); }
  else if (d.grupo !== undefined) { for (const a of grupos()[d.grupo].itens) if (x.checked) S.fora.delete(a.nome); else S.fora.add(a.nome); render(); }
  else if (d.dup !== undefined) { if (x.checked) S.dupFora.delete(d.dup); else S.dupFora.add(d.dup); render(); }
  else if (d.liga !== undefined) { S.e = await call("salvar-regra", { ...S.e.regras.find((r) => r.id === d.liga), ligada: x.checked }); render(); carregarPrevia(); }
  else if (x.id === "espera") { S.e = await call("espera", x.value); x.value = S.e.espera; }
  else if (x.id === "auto") {
    const n = S.previa ? S.previa.mover.length : 0;
    // ligar vale também para o que já está na pasta: a pessoa precisa saber antes
    if (x.checked && n && !(await confirmar("Organizar sozinho?", n === 1 ? "O arquivo que já está na pasta também vai para o lugar, sem perguntar. Dá para desfazer no Histórico." : `Os ${n.toLocaleString("pt-BR")} arquivos que já estão na pasta também vão para o lugar, sem perguntar. Dá para desfazer no Histórico.`, "Ligar"))) { x.checked = false; return; }
    S.e = await call("automatico", S.pasta, x.checked); render();
  }
}));

$$(".p-subnav [data-tab]").forEach((b) => (b.onclick = guard(async () => {
  S.aba = b.dataset.tab; $$(".p-subnav [data-tab]").forEach((x) => x.classList.toggle("active", x === b));
  if (S.feito && !!S.feito.dup !== (S.aba === "duplicados")) S.feito = null;
  render();
  if (S.aba === "organizar") carregarPrevia();
  if (S.aba === "historico" && !S.historico) { S.historico = await call("historico"); render(); }
})));

guard(async () => { S.e = await call("estado"); escolherPasta((S.e.pastas[0] || {}).id || null); })();
