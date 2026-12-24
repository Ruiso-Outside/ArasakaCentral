// Propostas: orçamentos, contratos e recibos em PDF. Módulo da Central.
// Guarda tudo em propostas.json; o PDF sai do mesmo HTML que a tela mostra (web/js/documento.js).
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");
const { readJson, writeJson } = require("./safe-file");

// pasta Documentos de verdade: no Windows ela pode estar no OneDrive; no Linux segue o idioma do sistema
function documentos() {
  const casa = path.join(os.homedir(), "Documents");
  const existe = (d) => (d && path.isAbsolute(d) && fs.existsSync(d) ? d : casa);
  if (process.platform === "win32") return new Promise((ok) => execFile(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe"), ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Folders", "/v", "Personal"], { windowsHide: true, timeout: 5000, encoding: "buffer" }, (e, out) => {
    const m = !e && /REG_SZ\s+(.+)/.exec(out.toString("latin1"));
    ok(existe(m && m[1].trim())); // nome com letra fora do padrão não bate com o disco e cai na pasta normal
  }));
  try {
    const m = /^XDG_DOCUMENTS_DIR="(.+)"/m.exec(fs.readFileSync(path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "user-dirs.dirs"), "utf8"));
    return existe(m && m[1].replace(/^\$HOME/, os.homedir()));
  } catch { return casa; }
}

const texto = (s, max = 5000) => String(s ?? "").slice(0, max);
const uid = () => crypto.randomBytes(6).toString("hex");

exports.activate = (ctx) => {
  const D = require(path.join(ctx.dir, "web", "js", "documento.js"));
  const ARQ = path.join(ctx.dataDir, "propostas.json");
  const t = ctx.t || ((s, ...v) => s.replace(/\{(\d+)\}/g, (_, i) => v[i]));
  const db = { versao: 1, eu: {}, clientes: [], docs: [], usados: {}, clausulas: null, pasta: null, ...readJson(ARQ, {}) };
  const salvar = () => writeJson(ARQ, db);

  const docDe = (id) => { const d = db.docs.find((x) => x.id === id); if (!d) throw new Error("Esse documento não existe mais"); return d; };
  const pessoa = (p = {}) => ({ nome: texto(p.nome, 200).trim(), doc: texto(p.doc, 40).trim(), email: texto(p.email, 200).trim(), telefone: texto(p.telefone, 60).trim(), endereco: texto(p.endereco, 300).trim(), cidade: texto(p.cidade, 120).trim() });

  // ------------------------------------------------------------ números: 2026-001, uma sequência por tipo e por ano
  // Um número que já saiu em PDF nunca é usado de novo, mesmo que o documento seja apagado.
  function proximo(tipo, ano) {
    const n = db.docs.filter((d) => d.tipo === tipo).map((d) => new RegExp(`^${ano}-(\\d+)$`).exec(d.numero)).reduce((a, m) => (m ? Math.max(a, +m[1]) : a), db.usados[`${tipo}-${ano}`] || 0);
    return `${ano}-${String(n + 1).padStart(3, "0")}`;
  }

  function criar(tipo, dados = {}) {
    if (!D.TIPOS[tipo]) throw new Error("Tipo de documento desconhecido");
    const data = D.hoje(), ultimo = db.docs.find((d) => d.tipo === tipo) || {}; // o jeito de trabalhar costuma se repetir
    const d = { id: uid(), tipo, numero: proximo(tipo, data.slice(0, 4)), data, estado: "rascunho", clienteId: null, cliente: pessoa(), titulo: "",
      ...(tipo === "orcamento" && { itens: [{ desc: "", qtd: 1, valor: 0 }], desconto: "", validade: ultimo.validade ?? 15, prazo: "", pagamento: ultimo.pagamento || "", obs: "", aceite: ultimo.aceite ?? false }),
      ...(tipo === "contrato" && { objeto: "", valor: 0, pagamento: ultimo.pagamento || "", prazo: "", aviso: ultimo.aviso ?? "30", foro: ultimo.foro || db.eu.cidade || "", testemunhas: ultimo.testemunhas ?? false, clausulas: (db.clausulas || D.CLAUSULAS).map((c) => ({ ...c })) }),
      ...(tipo === "recibo" && { valor: 0, referente: "", forma: ultimo.forma || "Pix", obs: "" }),
      ...dados, criado: Date.now(), mudado: Date.now() };
    db.docs.unshift(d); salvar();
    return d;
  }

  // só entra o que o documento usa, no formato certo
  function ajustar(novo, d) {
    const r = { ...d, numero: texto(novo.numero, 30).trim(), data: D.dataCurta(novo.data) ? novo.data : d.data, estado: D.TIPOS[d.tipo].estados.includes(novo.estado) ? novo.estado : d.estado,
      clienteId: novo.clienteId || null, cliente: pessoa(novo.cliente), titulo: texto(novo.titulo, 200) };
    if (!r.numero) throw new Error("O documento precisa de um número");
    if (db.docs.some((x) => x.id !== d.id && x.tipo === d.tipo && x.numero === r.numero)) throw new Error("Já existe outro documento com esse número");
    const dinheiro = (v) => Math.max(0, Math.min(99999999999999, Math.round(Number(v) || 0)));
    for (const k of ["prazo", "pagamento", "obs", "objeto", "referente", "forma", "foro", "desconto", "aviso"]) if (k in d) r[k] = texto(novo[k]);
    for (const k of ["aceite", "testemunhas"]) if (k in d) r[k] = !!novo[k];
    if ("valor" in d) r.valor = dinheiro(novo.valor);
    if ("validade" in d) r.validade = Math.max(0, Math.min(3650, Math.round(Number(novo.validade) || 0)));
    if ("itens" in d) r.itens = (novo.itens || []).slice(0, 500).map((i) => ({ desc: texto(i.desc, 2000), qtd: Math.max(0, Math.min(1e6, Number(i.qtd) || 0)), valor: dinheiro(i.valor) }));
    if ("clausulas" in d) r.clausulas = (novo.clausulas || []).slice(0, 100).map((c) => ({ titulo: texto(c.titulo, 200), texto: texto(c.texto, 10000) }));
    return r;
  }

  // orçamento -> contrato -> recibo, sem digitar de novo
  function gerar(tipo, de) {
    if (de.tipo === "orcamento" && ["rascunho", "enviado"].includes(de.estado)) de.estado = "aceito"; // virou contrato ou recibo: o cliente aceitou
    const c = D.conta(de), base = { clienteId: de.clienteId, cliente: { ...de.cliente }, origem: de.id };
    if (tipo === "contrato") return criar(tipo, { ...base, valor: c.total, pagamento: de.pagamento || "", prazo: de.prazo || "",
      objeto: [de.titulo, ...(de.itens || []).filter((i) => i.desc.trim()).map((i) => `- ${i.desc.trim()}${i.qtd !== 1 ? ` (${D.qtdTexto(i.qtd)})` : ""}`)].filter(Boolean).join("\n") });
    if (tipo === "recibo") return criar(tipo, { ...base, valor: c.total, referente: `${D.assunto(de) || "serviços prestados"}, conforme ${D.TIPOS[de.tipo].nome.toLowerCase()} nº ${de.numero}` });
    throw new Error("Tipo de documento desconhecido");
  }

  // ------------------------------------------------------------ PDF
  const pasta = async () => db.pasta || path.join(await documentos(), "Propostas");
  const igual = (p) => { try { const s = fs.statSync(p.path); return s.size === p.size && s.mtimeMs === p.mtimeMs; } catch { return false; } };
  async function pdf(id) {
    const d = docDe(id), falta = D.faltas(d, db.eu);
    if (falta.length) throw new Error("Ainda falta preencher uma parte do documento");
    const bytes = Buffer.from(await ctx.host.htmlToPdf(D.html(d, db.eu)), "base64");
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("Não deu para gerar o PDF");
    const dir = await pasta(), nome = D.nomeArquivo(d);
    fs.mkdirSync(dir, { recursive: true });
    // refazer troca o PDF anterior do mesmo documento, mas só se ninguém mexeu nele (pode ser a cópia assinada)
    let arq = null;
    for (let i = 1; !arq; i++) {
      const p = path.join(dir, `${nome}${i > 1 ? ` (${i})` : ""}.pdf`);
      const meu = d.pdf && d.pdf.path === p && igual(d.pdf);
      try { fs.writeFileSync(p, bytes, { flag: meu ? "w" : "wx" }); arq = p; }
      catch (e) { if (i > 200 || !["EEXIST", "EBUSY", "EPERM"].includes(e.code) || (e.code !== "EEXIST" && !fs.existsSync(p))) throw e; } // já existe ou está aberto em outro programa: vai para o próximo nome
    }
    const velho = d.pdf;
    const s = fs.statSync(arq);
    d.pdf = { path: arq, size: s.size, mtimeMs: s.mtimeMs };
    if (velho && velho.path !== arq && path.dirname(velho.path) === dir && igual(velho)) { try { fs.rmSync(velho.path); } catch { /* aberto em outro programa: fica */ } } // o cliente ou o número mudou
    if (d.tipo === "recibo" && d.estado === "rascunho") d.estado = "emitido";
    const m = /^(\d{4})-(\d+)$/.exec(d.numero);
    if (m) { const k = `${d.tipo}-${m[1]}`; db.usados[k] = Math.max(db.usados[k] || 0, +m[2]); }
    salvar();
    return d;
  }

  // ------------------------------------------------------------ clientes do Finanças (só os nomes; com senha lá, não dá para ler)
  function doFinancas() {
    const f = readFinancas();
    const ja = new Set(db.clientes.map((c) => c.nome.toLowerCase()));
    return [...new Set(f.flatMap((w) => (w.contacts || []).filter((c) => c.kind === "client").map((c) => texto(c.name, 200).trim())))].filter((n) => n && !ja.has(n.toLowerCase()));
  }
  function readFinancas() {
    try { return JSON.parse(fs.readFileSync(path.join(ctx.dataDir, "..", "financas", "financas.json"), "utf8")).wallets || []; } catch { return []; }
  }

  // ------------------------------------------------------------ chamadas da tela
  const estado = async () => ({ eu: db.eu, clientes: db.clientes, docs: db.docs, pasta: await pasta(), clausulasMinhas: !!db.clausulas, doFinancas: doFinancas().length });
  ctx.handle("estado", estado);
  ctx.handle("novo", (tipo, cliente) => criar(tipo, cliente ? { clienteId: cliente, cliente: pessoa(db.clientes.find((c) => c.id === cliente)) } : {}));
  ctx.handle("gerar", (tipo, id) => gerar(tipo, docDe(id)));
  ctx.handle("duplicar", (id) => {
    const { id: _i, numero: _n, data: _d, estado: _e, pdf: _p, origem: _o, criado: _c, mudado: _m, ...resto } = JSON.parse(JSON.stringify(docDe(id)));
    return criar(resto.tipo, resto);
  });
  ctx.handle("salvar-doc", (novo) => { const d = docDe(novo.id); Object.assign(d, ajustar(novo, d), { mudado: Date.now() }); salvar(); return d; });
  ctx.handle("excluir-doc", (id) => { const i = db.docs.indexOf(docDe(id)), [d] = db.docs.splice(i, 1); salvar(); return { d, i }; });
  ctx.handle("voltar-doc", ({ d, i }) => { if (!db.docs.some((x) => x.id === d.id)) { db.docs.splice(i, 0, d); salvar(); } return estado(); });
  ctx.handle("salvar-cliente", (c) => {
    const p = pessoa(c);
    if (!p.nome) throw new Error("Falta o nome do cliente");
    let x = db.clientes.find((y) => y.id === c.id);
    if (x) Object.assign(x, p); else db.clientes.push(x = { id: uid(), ...p });
    for (const d of db.docs) if (d.clienteId === x.id && d.estado === "rascunho") d.cliente = { ...p }; // o que já foi enviado fica como estava
    salvar();
    return x;
  });
  ctx.handle("excluir-cliente", (id) => { db.clientes = db.clientes.filter((c) => c.id !== id); for (const d of db.docs) if (d.clienteId === id) d.clienteId = null; salvar(); return estado(); });
  ctx.handle("trazer-financas", () => { for (const nome of doFinancas()) db.clientes.push({ id: uid(), ...pessoa({ nome }) }); salvar(); return estado(); });
  ctx.handle("salvar-eu", (eu) => {
    const logo = texto(eu.logo, 3e6);
    db.eu = { ...pessoa(eu), pix: texto(eu.pix, 200).trim(), cor: /^#[0-9a-f]{6}$/i.test(eu.cor || "") ? eu.cor : D.CORES[0], logo: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo) ? logo : "" };
    salvar(); return db.eu;
  });
  ctx.handle("clausulas-padrao", (lista) => { db.clausulas = lista ? lista.map((c) => ({ titulo: texto(c.titulo, 200), texto: texto(c.texto, 10000) })) : null; salvar(); return !!db.clausulas; });
  ctx.handle("escolher-pasta", async () => {
    const r = await ctx.host.openDialog({ title: "Escolher a pasta dos PDFs", properties: ["openDirectory", "createDirectory"] });
    if (r && r[0]) { db.pasta = r[0]; salvar(); }
    return pasta();
  });
  ctx.handle("pdf", pdf);
  ctx.handle("mostrar-pdf", (id) => { const d = docDe(id); if (!d.pdf || !fs.existsSync(d.pdf.path)) throw new Error("O PDF não está mais na pasta. Salve de novo."); return ctx.host.showItem(d.pdf.path); });
  ctx.handle("abrir-pasta", async () => { const p = await pasta(); fs.mkdirSync(p, { recursive: true }); return ctx.host.openPath(p); });

  // ------------------------------------------------------------ ferramentas para a IA
  const resumo = (d) => ({ type: d.tipo, number: d.numero, client: d.cliente.nome, title: D.assunto(d), total: D.conta(d).total / 100, date: d.data, status: D.estado(d), ...(d.tipo === "orcamento" && d.validade ? { valid_until: D.validoAte(d) } : {}) });
  ctx.handle("tool:list_proposals", (a = {}) => {
    const q = String(a.query || "").toLowerCase();
    const l = db.docs.filter((d) => (!a.type || d.tipo === a.type) && (!q || `${d.cliente.nome} ${D.assunto(d)}`.toLowerCase().includes(q)));
    return { currency: "BRL", count: l.length, documents: l.slice(0, Math.min(100, a.limit || 30)).map(resumo) };
  });
  ctx.handle("tool:create_quote", async (a = {}) => {
    const nome = texto(a.client, 200).trim(), itens = (Array.isArray(a.items) ? a.items : []).map((i) => ({ desc: texto(i.description, 2000).trim(), qtd: Number(i.quantity ?? 1), valor: Math.round(Number(i.unit_price) * 100) }));
    if (!nome || !itens.length || itens.some((i) => !i.desc || !(i.qtd > 0) || !(i.valor >= 0))) throw new Error("Preciso do cliente e de pelo menos um item com descrição, quantidade e preço");
    const total = D.moeda(D.conta({ tipo: "orcamento", itens }).total);
    const r = await ctx.host.messageBox({ type: "question", title: "Propostas", message: t("A IA quer criar um orçamento de {0} para {1}", total, nome), detail: itens.map((i) => `${D.qtdTexto(i.qtd)} x ${i.desc}: ${D.moeda(D.doItem(i))}`).join("\n"), buttons: ["Criar rascunho", "Cancelar"], defaultId: 0, cancelId: 1 });
    if (r !== 0) throw new Error("A pessoa não autorizou");
    const c = db.clientes.find((x) => x.nome.toLowerCase() === nome.toLowerCase());
    const novo = criar("orcamento", { clienteId: c ? c.id : null, cliente: pessoa(c || { nome }), titulo: texto(a.title, 200), itens, ...(a.payment && { pagamento: texto(a.payment) }), ...(a.deadline && { prazo: texto(a.deadline) }) });
    const d = Object.assign(novo, ajustar(novo, novo)); salvar();
    ctx.emit("mudou", d.id);
    return { created: resumo(d), note: "Rascunho criado. A pessoa revisa e salva o PDF no Propostas." };
  });
};
