// Propostas · tela: lista de documentos e editor com a folha ao lado. A folha usa o mesmo HTML do PDF (documento.js).
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = Doc.esc;
const call = async (ch, ...a) => { const r = await piphin.invoke(ch, ...a); if (!r.ok) throw new Error(r.error); return r.data; };
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, "err"); } };
const tela = $("#content");

const TIPO = {
  orcamento: { icone: "file-text", nome: "Orçamento", varios: "Orçamentos" },
  contrato: { icone: "file-pen-line", nome: "Contrato", varios: "Contratos" },
  recibo: { icone: "receipt-text", nome: "Recibo", varios: "Recibos" },
};
const ESTADO = { rascunho: ["Rascunho", "off"], enviado: ["Enviado", "info"], aceito: ["Aceito", "ok"], recusado: ["Recusado", "err"], vencido: ["Vencido", "warn"], assinado: ["Assinado", "ok"], encerrado: ["Encerrado", "off"], emitido: ["Emitido", "ok"] };
const FALTA = { eu: "seu nome, em Meus dados", cliente: "o cliente", itens: "um item", objeto: "os serviços", valor: "o valor", referente: "do que é o recibo" };

const S = { aba: "documentos", e: null, filtro: "", busca: "", doc: null, intocado: false };

// ---------------------------------------------------------------- avisos e janelas
function toast(texto, tipo = "", botao, acao) {
  const el = document.createElement("div");
  el.className = "toast " + tipo;
  const s = document.createElement("span"); s.textContent = texto; el.append(s);
  if (botao) { const b = document.createElement("button"); b.className = "btn sm"; b.textContent = botao; b.onclick = () => { el.remove(); acao(); }; el.append(b); }
  $("#toasts").append(el); setTimeout(() => el.remove(), botao ? 9000 : 5000);
}
const modal = $("#modal"), caixa = $("#modalBox");
const abrirModal = (html) => { caixa.innerHTML = html; modal.hidden = false; const f = $("[autofocus]", caixa); if (f) f.focus(); };
const fecharModal = () => { modal.hidden = true; caixa.innerHTML = ""; };
modal.addEventListener("mousedown", (e) => { if (e.target === modal) fecharModal(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) fecharModal(); });
async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); }
  catch { const a = document.createElement("textarea"); a.value = texto; document.body.append(a); a.select(); document.execCommand("copy"); a.remove(); }
}

// ---------------------------------------------------------------- lista
const selo = (d) => { const [nome, c] = ESTADO[Doc.estado(d)]; return `<span class="badge ${c}">${nome}</span>`; };
const carregar = async () => { S.e = await call("estado"); };
function linhasDeDocs() {
  const q = S.busca.trim().toLowerCase();
  const l = S.e.docs.filter((d) => (!S.filtro || d.tipo === S.filtro) && (!q || `${d.numero} ${d.cliente.nome} ${Doc.assunto(d)}`.toLowerCase().includes(q)));
  if (!l.length) return `<p class="muted">Nenhum documento encontrado.</p>`;
  return `<div class="lista">${l.map((d) => `<button class="linha" data-act="abrir" data-id="${d.id}"><i class="i i-${TIPO[d.tipo].icone}"></i><div class="num2"><b>${TIPO[d.tipo].nome}</b><span class="num" data-noi18n>${esc(d.numero)}</span></div>
    <div class="quem">${d.cliente.nome ? `<b class="trunc" data-noi18n>${esc(d.cliente.nome)}</b>` : `<b class="faint">Sem cliente</b>`}<span class="trunc" data-noi18n>${esc(Doc.assunto(d))}</span></div>
    <span class="faint num data" data-noi18n>${Doc.dataCurta(d.data)}</span><span class="valor num" data-noi18n>${Doc.moeda(Doc.conta(d).total)}</span><span class="selo">${selo(d)}</span></button>`).join("")}</div>`;
}
function documentos() {
  const botoes = ["contrato", "recibo", "orcamento"].map((t) => `<button class="btn ${t === "orcamento" ? "primary" : ""}" data-act="novo" data-tipo="${t}"><i class="i i-plus"></i>${TIPO[t].nome}</button>`).join("");
  const aviso = S.e.eu.nome ? "" : `<div class="p-banner info"><i class="i i-building-2"></i><div class="grow">Preencha seus dados uma vez. Eles vão em todos os documentos.</div><button class="btn sm" data-act="ir-eu">Preencher</button></div>`;
  if (!S.e.docs.length) return `<div class="wrap">${aviso}<div class="p-empty"><i class="i i-file-text"></i><h3>Seu primeiro orçamento</h3><p>Escolha o cliente, liste os itens e salve o PDF. Depois ele vira contrato e recibo sem digitar de novo.</p><div class="row">${botoes}</div></div></div>`;
  const abertos = S.e.docs.filter((d) => d.tipo === "orcamento" && Doc.estado(d) === "enviado"), soma = Doc.moeda(abertos.reduce((n, d) => n + Doc.conta(d).total, 0));
  return `<div class="wrap">${aviso}<div class="p-head"><div><h1>Documentos</h1>${abertos.length ? `<p>${abertos.length === 1 ? `1 orçamento esperando resposta: ${soma}` : `${abertos.length} orçamentos esperando resposta: ${soma}`}</p>` : ""}</div><div class="actions">${botoes}</div></div>
    <div class="barra"><div class="chips"><button class="chip ${S.filtro ? "" : "active"}" data-act="filtro" data-f="">Todos</button>${Object.entries(TIPO).map(([k, t]) => `<button class="chip ${S.filtro === k ? "active" : ""}" data-act="filtro" data-f="${k}">${t.varios}</button>`).join("")}</div>
    <span class="grow"></span><label class="search"><i class="i i-search"></i><input type="search" id="busca" placeholder="Cliente, título ou número" value="${esc(S.busca)}"></label></div><div id="docs">${linhasDeDocs()}</div></div>`;
}

// ---------------------------------------------------------------- clientes e meus dados
function clientes() {
  const trazer = S.e.doFinancas ? `<button class="btn" data-act="trazer"><i class="i i-coins"></i>${S.e.doFinancas === 1 ? "Trazer 1 do Finanças" : `Trazer ${S.e.doFinancas} do Finanças`}</button>` : "";
  const novo = `<button class="btn primary" data-act="cliente"><i class="i i-plus"></i>Cliente</button>`;
  if (!S.e.clientes.length) return `<div class="wrap"><div class="p-empty"><i class="i i-users"></i><h3>Nenhum cliente ainda</h3><p>Cadastre aqui ou direto no documento.</p><div class="row">${trazer}${novo}</div></div></div>`;
  const l = [...S.e.clientes].sort((a, b) => a.nome.localeCompare(b.nome));
  return `<div class="wrap"><div class="p-head"><h1>Clientes</h1><div class="actions">${trazer}${novo}</div></div><div class="lista">${l.map((c) => {
    const n = S.e.docs.filter((d) => d.clienteId === c.id).length;
    return `<button class="linha cli" data-act="cliente" data-id="${c.id}"><i class="i i-user"></i><div class="quem"><b class="trunc" data-noi18n>${esc(c.nome)}</b><span data-noi18n>${esc(Doc.documento(c.doc).texto)}</span></div><span class="muted trunc" data-noi18n>${esc([c.telefone, c.email].filter(Boolean).join(" · "))}</span><span class="faint">${n === 1 ? "1 documento" : `${n} documentos`}</span></button>`;
  }).join("")}</div></div>`;
}
const campo = (nome, k, v, c = "", extra = "") => `<label class="field ${c}"><span>${nome}</span><input type="text" data-k="${k}" value="${esc(v ?? "")}" ${extra}></label>`;
const pessoaCampos = (p, nome) => `${campo(nome, "nome", p.nome, "c8")}<label class="field c4"><span>CPF ou CNPJ <em id="docRuim"></em></span><input type="text" data-k="doc" value="${esc(Doc.documento(p.doc).texto)}"></label>
  ${campo("Telefone", "telefone", p.telefone)}${campo("E-mail", "email", p.email)}${campo("Endereço", "endereco", p.endereco, "c8")}${campo("Cidade e estado", "cidade", p.cidade, "c4")}`;
const ler = (el) => Object.fromEntries($$("[data-k]", el).map((x) => [x.dataset.k, x.value]));
function conferirDoc(el) { const i = $("[data-k=doc]", el), d = Doc.documento(i.value); $("#docRuim", el).textContent = d.ok ? "" : "confira os números"; if (d.tipo && d.ok) i.value = d.texto; }

function janelaCliente(c, depois) {
  const existe = !!c.id;
  abrirModal(`<h3>${existe ? "Editar cliente" : "Novo cliente"}</h3><div class="campos" style="margin-top:14px">${pessoaCampos(c, "Nome ou empresa")}</div>
    <div class="modal-actions">${existe && !depois ? `<button class="btn danger" data-x>Excluir</button><span class="grow"></span>` : ""}<button class="btn" data-n>Cancelar</button><button class="btn primary" data-y>Salvar</button></div>`);
  $("[data-k=nome]", caixa).focus();
  $("[data-k=doc]", caixa).onchange = () => conferirDoc(caixa);
  conferirDoc(caixa);
  $("[data-n]", caixa).onclick = fecharModal;
  $("[data-y]", caixa).onclick = guard(async () => { const x = await call("salvar-cliente", { id: c.id, ...ler(caixa) }); fecharModal(); await carregar(); if (depois) depois(x); else render(); });
  const ex = $("[data-x]", caixa);
  if (ex) ex.onclick = guard(async () => { S.e = await call("excluir-cliente", c.id); fecharModal(); render(); toast("Cliente excluído. Os documentos dele continuam."); });
}

function eu() {
  const e = S.e.eu, cor = e.cor || Doc.CORES[0];
  return `<div class="wrap estreita"><div class="p-head"><div><h1>Meus dados</h1><p>Aparecem no topo de todos os documentos.</p></div></div><div class="stack" id="eu"><div class="campos">${pessoaCampos(e, "Seu nome ou empresa")}${campo("Chave Pix, para o orçamento", "pix", e.pix, "c12")}</div>
    <div class="set"><div><h4>Logo</h4><p>PNG ou JPG, de preferência com fundo branco ou transparente.</p></div><div class="logo"><div class="quadro">${e.logo ? `<img src="${esc(e.logo)}" alt="">` : "Sem logo"}</div><div class="stack" style="gap:6px"><button class="btn sm" data-act="logo">Escolher</button>${e.logo ? `<button class="btn sm ghost" data-act="sem-logo">Tirar</button>` : ""}</div><input type="file" id="arqLogo" accept="image/png,image/jpeg,image/webp" hidden></div></div>
    <div class="set"><div><h4>Cor dos documentos</h4><p>Usada no título, na tabela e no total.</p></div><div class="cores">${Doc.CORES.map((c) => `<button data-act="cor" data-c="${c}" class="${c === cor ? "on" : ""}" style="--c:${c}" aria-label="${c}"></button>`).join("")}</div></div>
    <div class="set"><div style="min-width:0"><h4>Pasta dos PDFs</h4><p class="trunc" data-noi18n title="${esc(S.e.pasta)}">${esc(S.e.pasta)}</p></div><div class="row"><button class="btn sm ghost" data-act="abrir-pasta">Abrir</button><button class="btn sm" data-act="pasta">Trocar</button></div></div></div></div>`;
}
let relogioEu = null, esperaEu = null;
const salvarEu = guard(async (mais = {}) => { clearTimeout(relogioEu); esperaEu = null; const v = ler($("#eu")); S.e.eu = { ...S.e.eu, ...v, ...mais }; S.e.eu = await call("salvar-eu", S.e.eu); });
async function lerLogo(arq) {
  const b = await createImageBitmap(arq), k = Math.min(1, 700 / Math.max(b.width, b.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

// ---------------------------------------------------------------- editor
const area = (nome, k, v, dica = "") => `<label class="field c12"><span>${nome}</span><textarea data-d="${k}" placeholder="${dica}">${esc(v ?? "")}</textarea></label>`;
const texto = (nome, k, v, c = "", dica = "") => `<label class="field ${c}"><span>${nome}</span><input type="text" data-d="${k}" value="${esc(v ?? "")}" placeholder="${dica}"></label>`;
const dinheiro = (k, v) => `<label class="field"><span>Valor (R$)</span><input type="text" inputmode="decimal" data-dinheiro="${k}" value="${v ? Doc.moeda(v).slice(3) : ""}" placeholder="0,00"></label>`;
const marca = (nome, k, v) => `<label class="marca"><input type="checkbox" data-d="${k}" ${v ? "checked" : ""}>${nome}</label>`;
const itemHtml = (i, n) => `<div class="item" data-i="${n}"><input type="text" data-i-k="desc" list="jaUsados" value="${esc(i.desc)}" aria-label="Descrição"><input type="text" class="n" inputmode="decimal" data-i-k="qtd" value="${Doc.qtdTexto(i.qtd)}" aria-label="Quantidade"><input type="text" class="n" inputmode="decimal" data-i-k="valor" value="${i.valor ? Doc.moeda(i.valor).slice(3) : ""}" placeholder="0,00" aria-label="Valor de cada um"><span class="n" data-t data-noi18n>${Doc.moeda(Doc.doItem(i))}</span><button class="btn ghost icon sm" data-act="tirar-item" title="Tirar o item"><i class="i i-x"></i></button></div>`;
const FORMAS = ["Pix", "Transferência bancária", "Dinheiro", "Cartão de crédito", "Cartão de débito", "Boleto"];

const FORM = {
  orcamento: (d) => `<div class="campos">${texto("Título", "titulo", d.titulo, "c12", "Ex.: Site da loja")}${texto("Prazo de entrega", "prazo", d.prazo, "c8", "Ex.: 20 dias depois da aprovação")}<label class="field c4"><span>Vale por quantos dias</span><input type="number" min="0" max="3650" data-d="validade" value="${d.validade}"></label></div>
    <h3>Itens</h3><div class="itens"><div class="item cab"><span>Descrição</span><span>Qtd.</span><span>Valor</span><span>Total</span><span></span></div>${d.itens.map(itemHtml).join("")}</div>
    <div class="row"><button class="btn sm" data-act="mais-item"><i class="i i-plus"></i>Item</button></div>
    <div class="somas"><label>Desconto<input type="text" data-d="desconto" value="${esc(d.desconto)}" placeholder="10% ou 50,00"></label><span class="total" id="total" data-noi18n></span></div>
    <div class="campos">${area("Pagamento", "pagamento", d.pagamento, "Ex.: 50% na aprovação e 50% na entrega")}${area("Observações", "obs", d.obs)}</div>${marca("Espaço para o cliente assinar a aprovação", "aceite", d.aceite)}
    <datalist id="jaUsados">${[...usados().keys()].map((x) => `<option value="${esc(x)}">`).join("")}</datalist>`,
  contrato: (d) => `<div class="campos">${texto("Título", "titulo", d.titulo, "c12", "Contrato de prestação de serviços")}${area("Serviços contratados", "objeto", d.objeto, "O que será feito")}${dinheiro("valor", d.valor)}${texto("Prazo", "prazo", d.prazo, "", "Ex.: 20 dias depois da assinatura")}${area("Pagamento", "pagamento", d.pagamento, "Ex.: 50% na assinatura e 50% na entrega")}${texto("Cidade do foro", "foro", d.foro)}${texto("Aviso para encerrar (dias)", "aviso", d.aviso)}</div>
    ${marca("Espaço para duas testemunhas", "testemunhas", d.testemunhas)}
    <h3>Cláusulas</h3><p class="muted" style="margin:-8px 0 0">O texto é um modelo simples. Para valores altos ou situações delicadas, peça a revisão de um advogado. As palavras entre chaves são trocadas pelos campos acima.</p>
    <div class="itens">${d.clausulas.map((c, i) => `<div class="clausula" data-c="${i}"><div class="row"><span class="faint num">${i + 1}.</span><input type="text" data-c-k="titulo" value="${esc(c.titulo)}" aria-label="Título da cláusula"><button class="btn ghost icon sm" data-act="sobe" title="Subir" ${i ? "" : "disabled"}><i class="i i-arrow-up"></i></button><button class="btn ghost icon sm" data-act="tirar-clausula" title="Tirar a cláusula"><i class="i i-x"></i></button></div><textarea data-c-k="texto" aria-label="Texto da cláusula">${esc(c.texto)}</textarea></div>`).join("")}</div>
    <div class="depois"><button class="btn sm" data-act="mais-clausula"><i class="i i-plus"></i>Cláusula</button><button class="btn sm ghost" data-act="guardar-clausulas">Usar estas nos próximos contratos</button><button class="btn sm ghost" data-act="clausulas-originais">Voltar ao modelo original</button></div>`,
  recibo: (d) => `<div class="campos">${dinheiro("valor", d.valor)}<label class="field"><span>Forma de pagamento</span><select data-d="forma">${FORMAS.map((f) => { const v = f === "Pix" ? f : f.toLowerCase(); return `<option value="${v}" ${v === d.forma ? "selected" : ""}>${f}</option>`; }).join("")}</select></label>${area("Referente a", "referente", d.referente, "Ex.: criação do site da loja")}${area("Observações", "obs", d.obs)}</div>
    <p class="faint" style="margin:0">O recibo prova o pagamento, mas não substitui a nota fiscal.</p>`,
};
// itens já usados em outros orçamentos, com o último preço
function usados() { const m = new Map(); for (const d of S.e.docs) for (const i of d.itens || []) if (i.desc.trim() && !m.has(i.desc.trim()) && d.id !== S.doc.id) m.set(i.desc.trim(), i.valor); return m; }

function editor() {
  const d = S.doc, t = TIPO[d.tipo], solto = !d.clienteId && d.cliente.nome;
  const lista = [...S.e.clientes].sort((a, b) => a.nome.localeCompare(b.nome));
  return `<div class="editor"><section class="lado"><div class="cabeca"><button class="btn ghost icon" data-act="voltar" title="Voltar"><i class="i i-arrow-left"></i></button><h2>${t.nome}</h2><span class="grow"></span>
      <select data-d="estado" aria-label="Situação">${Doc.TIPOS[d.tipo].estados.map((x) => `<option value="${x}" ${x === d.estado ? "selected" : ""}>${ESTADO[x][0]}</option>`).join("")}</select></div>
    <div class="form2"><div class="campos"><div class="field c12"><span>Cliente</span><div class="escolha"><select id="cliente" aria-label="Cliente"><option value="">Escolher...</option>${solto ? `<option value="-" selected data-noi18n>${esc(d.cliente.nome)}</option>` : ""}${lista.map((c) => `<option value="${c.id}" ${c.id === d.clienteId ? "selected" : ""} data-noi18n>${esc(c.nome)}</option>`).join("")}</select>
        ${d.cliente.nome ? `<button class="btn icon" data-act="editar-cliente" title="Editar cliente"><i class="i i-pencil"></i></button>` : ""}<button class="btn" data-act="novo-cliente"><i class="i i-plus"></i>Novo</button></div></div>
        ${texto("Número", "numero", d.numero)}<label class="field"><span>Data</span><input type="date" data-d="data" value="${d.data}"></label></div>
      ${FORM[d.tipo](d)}
      <h3>Próximos passos</h3><div class="depois">${d.tipo === "orcamento" ? `<button class="btn" data-act="gerar" data-tipo="contrato"><i class="i i-file-pen-line"></i>Gerar contrato</button>` : ""}${d.tipo !== "recibo" ? `<button class="btn" data-act="gerar" data-tipo="recibo"><i class="i i-receipt-text"></i>Gerar recibo</button>` : ""}<button class="btn" data-act="financas" title="Copia uma frase pronta para o lançamento rápido do Finanças"><i class="i i-coins"></i>Copiar para o Finanças</button><button class="btn" data-act="duplicar"><i class="i i-copy"></i>Duplicar</button><button class="btn danger" data-act="excluir"><i class="i i-trash-2"></i>Excluir</button></div></div></section>
    <section class="lado vista"><div class="cabeca"><span class="falta grow" id="falta"></span><button class="btn" data-act="enviar"><i class="i i-send"></i>Enviar</button><button class="btn primary" data-act="pdf"><i class="i i-download"></i>Salvar PDF</button></div><div class="mesa" id="mesa"><div class="papel" id="papel"><iframe id="folha" sandbox="allow-same-origin" title="Prévia do documento" tabindex="-1"></iframe></div></div></section></div>`;
}

// a folha: o iframe carrega uma vez e depois só troca o conteúdo, sem piscar
function montarFolha() {
  const f = $("#folha");
  f.onload = () => { pintar(); f.contentDocument.fonts.ready.then(medir); };
  f.srcdoc = Doc.html(S.doc, S.e.eu).replace("</head>", "<style>body{padding:18mm 17mm 20mm}</style></head>");
  new ResizeObserver(() => requestAnimationFrame(medir)).observe($("#mesa"));
}
function medir() {
  const f = $("#folha"), p = $("#papel"), m = $("#mesa");
  if (!f || !f.contentDocument || !f.contentDocument.body) return;
  const larg = Math.min(794, m.clientWidth - 48), k = larg / 794, alt = Math.max(1123, Math.ceil(f.contentDocument.body.getBoundingClientRect().height));
  f.style.height = alt + "px"; f.style.transform = `scale(${k})`;
  p.style.width = larg + "px"; p.style.height = alt * k + "px";
}
function pintar() {
  const d = S.doc, f = $("#folha");
  if (!d || !f) return;
  if (f.contentDocument && f.contentDocument.body) { f.contentDocument.body.innerHTML = Doc.corpo(d, S.e.eu); medir(); for (const i of f.contentDocument.images) i.onload = medir; }
  const falta = Doc.faltas(d, S.e.eu);
  $("#falta").innerHTML = falta.length ? `<span>Falta preencher:</span> ${falta.map((x) => `<span>${FALTA[x]}</span>`).join(", ")}` : "";
  for (const a of ["pdf", "enviar"]) $(`[data-act=${a}]`).disabled = !!falta.length;
  if (d.tipo === "orcamento") {
    $("#total").textContent = Doc.moeda(Doc.conta(d).total);
    $$(".item[data-i]").forEach((el) => { $("[data-t]", el).textContent = Doc.moeda(Doc.doItem(d.itens[el.dataset.i])); });
  }
}

let relogio = null, gravando = Promise.resolve();
function mudou() { S.intocado = false; pintar(); clearTimeout(relogio); relogio = setTimeout(() => guard(gravar)(), 500); }
// grava o que está na tela; quem precisa do documento salvo (PDF, gerar, sair) espera por isto
function gravar() {
  clearTimeout(relogio); relogio = null;
  const d = S.doc;
  if (!d) return gravando;
  gravando = gravando.catch(() => {}).then(() => call("salvar-doc", d)).then((r) => { const i = S.e.docs.findIndex((x) => x.id === r.id); if (i >= 0) S.e.docs[i] = r; if (S.doc === d) d.pdf = r.pdf; });
  return gravando;
}
const abrir = (d) => { S.doc = JSON.parse(JSON.stringify(d)); render(); };
// sai do editor; um documento novo em que a pessoa não escreveu nada não fica na lista
async function fechar() {
  if (S.intocado) { S.intocado = false; await call("excluir-doc", S.doc.id); } else await gravar();
  S.doc = null;
}
async function abrirNovo(d) { await carregar(); abrir(d); }
async function pdf() { await gravar(); const r = await call("pdf", S.doc.id); S.doc.pdf = r.pdf; if (S.doc.estado !== r.estado) { S.doc.estado = r.estado; $("[data-d=estado]").value = r.estado; } const i = S.e.docs.findIndex((x) => x.id === r.id); S.e.docs[i] = r; return r; }
function usarCliente(c) { S.doc.clienteId = c ? c.id : null; const { id, ...p } = c || { nome: "", doc: "", email: "", telefone: "", endereco: "", cidade: "" }; S.doc.cliente = p; render(); mudou(); }

function enviar() {
  const d = S.doc, fone = Doc.limpo(d.cliente.telefone).replace(/\D/g, "").replace(/^0+/, "");
  abrirModal(`<h3>Enviar para o cliente</h3><p>O PDF está pronto. Mande a mensagem e anexe o arquivo na conversa ou no e-mail.</p><label class="field" style="margin-top:14px"><span>Mensagem</span><textarea id="msg" style="min-height:120px" data-noi18n>${esc(Doc.mensagem(d, S.e.eu))}</textarea></label>
    <div class="modal-actions"><button class="btn" data-m><i class="i i-folder-open"></i>Mostrar o PDF</button><span class="grow"></span><button class="btn" data-c><i class="i i-copy"></i>Copiar mensagem</button>${fone.length >= 10 ? `<button class="btn primary" data-w><i class="i i-message-circle"></i>Abrir no WhatsApp</button>` : ""}</div>`);
  const foi = guard(async () => { if (d.estado !== "rascunho" || d.tipo === "recibo") return; d.estado = "enviado"; $("[data-d=estado]").value = "enviado"; await gravar(); });
  $("[data-m]", caixa).onclick = guard(() => call("mostrar-pdf", d.id));
  $("[data-c]", caixa).onclick = guard(async () => { await copiar($("#msg").value); toast("Mensagem copiada", "ok"); await foi(); });
  const w = $("[data-w]", caixa);
  if (w) w.onclick = guard(async () => { window.open(`https://wa.me/${fone.length <= 11 ? "55" + fone : fone}?text=${encodeURIComponent($("#msg").value)}`); await foi(); });
}

// ---------------------------------------------------------------- ações
const ACOES = {
  "ir-eu": () => irPara("eu"),
  filtro: (b) => { S.filtro = b.dataset.f; render(); },
  novo: async (b) => { await abrirNovo(await call("novo", b.dataset.tipo)); S.intocado = true; },
  abrir: (b) => abrir(S.e.docs.find((d) => d.id === b.dataset.id)),
  voltar: async () => { await fechar(); await carregar(); render(); },
  cliente: (b) => janelaCliente(S.e.clientes.find((c) => c.id === b.dataset.id) || {}),
  trazer: async () => { S.e = await call("trazer-financas"); render(); },
  "novo-cliente": () => janelaCliente({}, usarCliente),
  "editar-cliente": () => janelaCliente({ ...S.doc.cliente, id: S.doc.clienteId || undefined }, usarCliente),
  "mais-item": () => { S.doc.itens.push({ desc: "", qtd: 1, valor: 0 }); redesenhar(); $$("[data-i-k=desc]").at(-1).focus(); },
  "tirar-item": (b) => { S.doc.itens.splice(+b.closest("[data-i]").dataset.i, 1); if (!S.doc.itens.length) S.doc.itens.push({ desc: "", qtd: 1, valor: 0 }); redesenhar(); },
  "mais-clausula": () => { S.doc.clausulas.push({ titulo: "", texto: "" }); redesenhar(); $$("[data-c-k=titulo]").at(-1).focus(); },
  "tirar-clausula": (b) => { const i = +b.closest("[data-c]").dataset.c, [c] = S.doc.clausulas.splice(i, 1), d = S.doc; redesenhar(); toast("Cláusula tirada", "", "Desfazer", () => { if (S.doc !== d) return; d.clausulas.splice(i, 0, c); redesenhar(); }); },
  sobe: (b) => { const i = +b.closest("[data-c]").dataset.c, l = S.doc.clausulas; [l[i - 1], l[i]] = [l[i], l[i - 1]]; redesenhar(); },
  "guardar-clausulas": async () => { await call("clausulas-padrao", S.doc.clausulas); toast("Os próximos contratos começam com estas cláusulas", "ok"); },
  "clausulas-originais": async () => { const antes = S.doc.clausulas, d = S.doc; await call("clausulas-padrao", null); d.clausulas = Doc.CLAUSULAS.map((c) => ({ ...c })); redesenhar(); toast("Cláusulas originais de volta", "", "Desfazer", () => { if (S.doc !== d) return; d.clausulas = antes; redesenhar(); }); },
  gerar: async (b) => { S.intocado = false; await gravar(); const de = S.doc.id; await abrirNovo(await call("gerar", b.dataset.tipo, de)); },
  duplicar: async () => { S.intocado = false; await gravar(); await abrirNovo(await call("duplicar", S.doc.id)); toast("Cópia criada com um número novo", "ok"); },
  excluir: async () => { S.intocado = false; await gravar().catch(() => {}); const r = await call("excluir-doc", S.doc.id); S.doc = null; await carregar(); render(); toast("Documento excluído. O PDF continua na pasta.", "", "Desfazer", guard(async () => { S.e = await call("voltar-doc", r); if (!S.doc) render(); })); },
  financas: async () => { await copiar(Doc.paraFinancas(S.doc)); toast("Copiado. Cole no lançamento rápido do Finanças.", "ok"); },
  pdf: async (b) => { b.disabled = true; try { const r = await pdf(); toast("PDF salvo", "ok", "Mostrar na pasta", guard(() => call("mostrar-pdf", r.id))); } finally { b.disabled = false; } },
  enviar: async (b) => { b.disabled = true; try { await pdf(); enviar(); } finally { b.disabled = false; } },
  logo: () => $("#arqLogo").click(),
  "sem-logo": async () => { await salvarEu({ logo: "" }); render(); },
  cor: async (b) => { await salvarEu({ cor: b.dataset.c }); render(); },
  pasta: async () => { await salvarEu(); S.e.pasta = await call("escolher-pasta"); render(); },
  "abrir-pasta": () => call("abrir-pasta"),
};
tela.addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b) guard(ACOES[b.dataset.act])(b); });
const irPara = guard(async (aba) => { if (esperaEu) await salvarEu(); if (S.doc) await fechar(); S.aba = aba; await carregar(); render(); });
$$(".p-subnav .nav").forEach((b) => (b.onclick = () => irPara(b.dataset.tab)));

tela.addEventListener("input", (e) => {
  const el = e.target, d = S.doc;
  if (el.id === "busca") { S.busca = el.value; $("#docs").innerHTML = linhasDeDocs(); return; }
  if (el.closest("#eu") && el.dataset.k) { esperaEu = true; clearTimeout(relogioEu); relogioEu = setTimeout(salvarEu, 500); return; }
  if (!d) return;
  if (el.dataset.d) d[el.dataset.d] = el.type === "checkbox" ? el.checked : el.type === "date" ? el.value || d.data : el.value;
  else if (el.dataset.dinheiro) d[el.dataset.dinheiro] = Doc.centavos(el.value);
  else if (el.dataset.iK) {
    const i = d.itens[el.closest("[data-i]").dataset.i], k = el.dataset.iK;
    i[k] = k === "desc" ? el.value : k === "qtd" ? Doc.numero(el.value) || 0 : Doc.centavos(el.value);
    const preco = k === "desc" && !i.valor && usados().get(el.value.trim());
    if (preco) { i.valor = preco; $("[data-i-k=valor]", el.closest("[data-i]")).value = Doc.moeda(preco).slice(3); }
  } else if (el.dataset.cK) d.clausulas[el.closest("[data-c]").dataset.c][el.dataset.cK] = el.value;
  else return;
  mudou();
});
tela.addEventListener("change", (e) => {
  const el = e.target;
  if (el.id === "arqLogo" && el.files[0]) return guard(async () => { let logo; try { logo = await lerLogo(el.files[0]); } catch { throw new Error("Não deu para abrir essa imagem"); } await salvarEu({ logo }); render(); })();
  if (el.id === "cliente") { if (el.value !== "-") usarCliente(S.e.clientes.find((c) => c.id === el.value)); return; }
  if (el.dataset.k === "doc") conferirDoc($("#eu"));
  if (el.dataset.dinheiro || el.dataset.iK === "valor") { const v = Doc.centavos(el.value); el.value = v ? Doc.moeda(v).slice(3) : ""; }
  if (el.dataset.iK === "qtd") el.value = Doc.qtdTexto(Doc.numero(el.value) || 0);
});
tela.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset.iK) { e.preventDefault(); if (e.target.closest("[data-i]").dataset.i == S.doc.itens.length - 1) ACOES["mais-item"](); else $$("[data-i-k=desc]")[+e.target.closest("[data-i]").dataset.i + 1].focus(); } });
addEventListener("beforeunload", () => { if (relogio) gravar(); });

// ---------------------------------------------------------------- desenhar
function render() {
  $$(".p-subnav .nav").forEach((b) => b.classList.toggle("active", b.dataset.tab === S.aba));
  tela.innerHTML = S.doc ? editor() : { documentos, clientes, eu }[S.aba]();
  if (S.doc) montarFolha(); else if (S.aba === "eu") conferirDoc($("#eu"));
}
function redesenhar() { const y = $(".form2").scrollTop; render(); $(".form2").scrollTop = y; mudou(); }
piphin.on("mudou", guard(async () => { await carregar(); if (!S.doc && S.aba === "documentos") render(); }));
guard(async () => { await carregar(); render(); })();
