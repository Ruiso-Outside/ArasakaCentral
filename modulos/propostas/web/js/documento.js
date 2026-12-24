// Propostas · documentos: contas, valor por extenso, cláusulas e o HTML da folha.
// Usado pelo motor (PDF) e pela tela (prévia), para os dois saírem iguais. Nada aqui depende do idioma da Central:
// os documentos são sempre em português e em reais. Dinheiro em centavos, datas em AAAA-MM-DD.
(function (root) {
  "use strict";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TIPOS = {
    orcamento: { nome: "Orçamento", estados: ["rascunho", "enviado", "aceito", "recusado"] },
    contrato: { nome: "Contrato", estados: ["rascunho", "enviado", "assinado", "encerrado"] },
    recibo: { nome: "Recibo", estados: ["rascunho", "emitido"] },
  };
  const CORES = ["#2a2fff", "#0f766e", "#b4540a", "#a61b3c", "#5b2a86", "#1b1b24"];

  // ---------------------------------------------------------------- dinheiro
  function moeda(c) {
    const n = Math.abs(Math.round(c || 0)), i = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
    return `${c < 0 ? "-" : ""}R$ ${i},${String(n % 100).padStart(2, "0")}`;
  }
  // "1.234,56", "1234.56", "R$ 90" -> número; vazio ou estranho -> NaN
  function numero(s) {
    if (typeof s === "number") return s;
    let t = String(s ?? "").replace(/[R$\s]/gi, "");
    if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
    return /^\d+(\.\d+)?$|^\.\d+$/.test(t) ? Number(t) : NaN;
  }
  const centavos = (s) => { const n = numero(s); return Number.isFinite(n) ? Math.min(Math.round(n * 100 + 1e-6), 99999999999999) : 0; };
  const qtdTexto = (q) => String(Math.round((q || 0) * 1000) / 1000).replace(".", ",");
  const doItem = (i) => Math.round((Number(i.qtd) || 0) * (i.valor || 0) + 1e-6);
  // desconto é o texto digitado: "10%" ou "150,00"
  function conta(d) {
    if (d.tipo !== "orcamento") return { sub: d.valor || 0, desconto: 0, total: d.valor || 0 };
    const sub = (d.itens || []).reduce((n, i) => n + doItem(i), 0), t = String(d.desconto || "").trim();
    const bruto = /%$/.test(t) ? Math.round((sub * (numero(t.slice(0, -1)) || 0)) / 100) : centavos(t);
    const desconto = Math.min(sub, Math.max(0, bruto));
    return { sub, desconto, total: sub - desconto };
  }

  const U = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
  const D = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const C = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
  function ate999(n) {
    if (n === 100) return "cem";
    const r = n % 100, p = [];
    if (n >= 100) p.push(C[Math.floor(n / 100)]);
    if (r) p.push(r < 20 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? " e " + U[r % 10] : ""));
    return p.join(" e ");
  }
  function inteiro(n) {
    const grupos = [];
    for (const [v, um, varios] of [[1e9, "um bilhão", "bilhões"], [1e6, "um milhão", "milhões"], [1e3, "mil", "mil"], [1, "", ""]]) {
      const g = Math.floor(n / v); n %= v;
      if (g) grupos.push([g, v === 1 ? ate999(g) : g === 1 ? um : `${ate999(g)} ${varios}`]);
    }
    // "e" antes do último grupo quando ele é menor que cem ou uma centena redonda: mil e cem, dois mil trezentos e dez
    return grupos.map(([g, t], i) => (i ? (i === grupos.length - 1 && (g < 100 || g % 100 === 0) ? " e " : grupos.length > 2 ? ", " : " ") : "") + t).join("");
  }
  function extenso(c) {
    c = Math.round(c || 0);
    if (c >= 1e14) return "";
    const r = Math.floor(c / 100), k = c % 100, p = [];
    if (r) p.push(`${inteiro(r)}${r >= 1e6 && r % 1e6 === 0 ? " de" : ""} ${r === 1 ? "real" : "reais"}`);
    if (k) p.push(`${ate999(k)} ${k === 1 ? "centavo" : "centavos"}`);
    return p.join(" e ") || "zero real";
  }

  // ---------------------------------------------------------------- datas
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const hoje = () => iso(new Date());
  const partes = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "") ? s.split("-").map(Number) : null;
  const maisDias = (s, n) => { const [a, m, d] = partes(s) || partes(hoje()); return iso(new Date(a, m - 1, d + n)); };
  const dataCurta = (s) => { const p = partes(s); return p ? `${String(p[2]).padStart(2, "0")}/${String(p[1]).padStart(2, "0")}/${p[0]}` : ""; };
  const dataLonga = (s) => { const p = partes(s); return p ? `${p[2] === 1 ? "1º" : p[2]} de ${MESES[p[1] - 1]} de ${p[0]}` : ""; };
  const validoAte = (d) => maisDias(d.data, Math.max(0, Number(d.validade) || 0));
  // o que a lista mostra: orçamento enviado que passou da validade aparece como vencido
  const estado = (d, dia = hoje()) => (d.tipo === "orcamento" && d.estado === "enviado" && Number(d.validade) > 0 && validoAte(d) < dia ? "vencido" : d.estado);

  // ---------------------------------------------------------------- CPF e CNPJ (o CNPJ novo, de julho de 2026, pode ter letras)
  const limpo = (s) => String(s || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  function digitos(base, max) {
    let r = base;
    for (let k = 0; k < 2; k++) {
      let soma = 0, peso = 2;
      for (let i = r.length - 1; i >= 0; i--) { soma += (r.charCodeAt(i) - 48) * peso; peso = peso === max ? 2 : peso + 1; }
      r += soma % 11 < 2 ? 0 : 11 - (soma % 11);
    }
    return r;
  }
  function documento(s) { // { tipo, texto, ok }
    const n = limpo(s);
    if (/^\d{11}$/.test(n)) return { tipo: "CPF", texto: n.replace(/(...)(...)(...)(..)/, "$1.$2.$3-$4"), ok: !/^(.)\1+$/.test(n) && digitos(n.slice(0, 9), 11) === n };
    if (/^[0-9A-Z]{12}\d{2}$/.test(n)) return { tipo: "CNPJ", texto: n.replace(/(..)(...)(...)(....)(..)/, "$1.$2.$3/$4-$5"), ok: !/^(.)\1+$/.test(n) && digitos(n.slice(0, 12), 9) === n };
    return { tipo: "", texto: String(s || "").trim(), ok: !n };
  }
  const comDocumento = (p) => { const d = documento(p.doc); return d.texto ? `${d.tipo ? d.tipo + " " : ""}${d.texto}` : ""; };

  // ---------------------------------------------------------------- contrato
  const CLAUSULAS = [
    ["Objeto", "O presente contrato tem por objeto a prestação dos seguintes serviços pelo(a) CONTRATADO(A) ao(à) CONTRATANTE:\n{objeto}"],
    ["Preço e pagamento", "Pelos serviços, o(a) CONTRATANTE pagará ao(à) CONTRATADO(A) o valor total de {valor} ({valor por extenso}), da seguinte forma: {pagamento}.\nO atraso no pagamento gera multa de 2% sobre a parcela vencida, além de juros de 1% ao mês, proporcionais aos dias de atraso."],
    ["Prazo", "Os serviços serão executados no seguinte prazo: {prazo}. O prazo fica prorrogado pelo mesmo tempo em que o(a) CONTRATANTE atrasar o envio de informações, materiais ou aprovações necessárias."],
    ["Obrigações do(a) CONTRATADO(A)", "Executar os serviços com zelo e qualidade, dentro do combinado, e informar o(a) CONTRATANTE sobre o andamento e sobre qualquer fato que possa afetar a entrega."],
    ["Obrigações do(a) CONTRATANTE", "Fornecer as informações e os materiais necessários, aprovar as etapas em tempo razoável e fazer os pagamentos nas datas combinadas."],
    ["Mudanças no combinado", "Serviços que não constam deste contrato serão orçados à parte e só começam depois da aprovação do(a) CONTRATANTE por escrito, inclusive por e-mail ou mensagem."],
    ["Confidencialidade e dados pessoais", "As partes manterão em sigilo as informações a que tiverem acesso por causa deste contrato e usarão os dados pessoais apenas para cumpri-lo, conforme a Lei nº 13.709/2018 (LGPD)."],
    ["Rescisão", "Qualquer das partes pode encerrar este contrato com aviso por escrito de {aviso} dias. Os serviços já executados até a data do encerramento serão pagos, e o que tiver sido pago além deles será devolvido."],
    ["Foro", "Fica eleito o foro da comarca de {foro} para resolver qualquer questão deste contrato, ressalvado o direito do consumidor de escolher o foro do seu domicílio."],
  ].map(([titulo, texto]) => ({ titulo, texto }));
  const LINHA = "____________";
  function campos(d) {
    const total = conta(d).total;
    return { objeto: d.objeto, valor: total ? moeda(total) : "", "valor por extenso": total ? extenso(total) : "", pagamento: d.pagamento, prazo: d.prazo, aviso: d.aviso, foro: d.foro, cliente: (d.cliente || {}).nome, data: dataCurta(d.data) };
  }
  // troca {campo} pelo valor; o que falta vira uma linha para completar à mão. O texto não ganha dois pontos finais.
  function preencher(texto, c) {
    return String(texto || "").replace(/\{([a-zà-ÿ ]+)\}(\.?)/gi, (tudo, k, ponto) => {
      k = k.toLowerCase();
      if (!(k in c)) return tudo;
      const v = String(c[k] ?? "").trim();
      return (v || LINHA) + (ponto && /[.!?]$/.test(v) ? "" : ponto);
    });
  }

  // do que trata o documento, numa linha
  const assunto = (d) => String(d.titulo || d.referente || d.objeto || "").trim().split("\n")[0];

  // o que falta para o documento valer: a tela mostra e o PDF não sai sem isso
  function faltas(d, eu) {
    const f = [];
    if (!String(eu.nome || "").trim()) f.push("eu");
    if (!String((d.cliente || {}).nome || "").trim()) f.push("cliente");
    if (d.tipo === "orcamento" && !(d.itens || []).some((i) => String(i.desc || "").trim())) f.push("itens");
    if (d.tipo === "contrato" && !String(d.objeto || "").trim()) f.push("objeto");
    if (d.tipo === "recibo" && !(d.valor > 0)) f.push("valor");
    if (d.tipo === "recibo" && !String(d.referente || "").trim()) f.push("referente");
    return f;
  }

  // ---------------------------------------------------------------- a folha
  const CSS = `
@page { size: A4; margin: 18mm 17mm 20mm; @bottom-left { content: "RODAPE"; font: 450 8pt "Mona Sans", "Segoe UI", sans-serif; color: #6d6e7e; } @bottom-right { content: counter(page) " / " counter(pages); font: 450 8pt "Mona Sans", "Segoe UI", sans-serif; color: #6d6e7e; } }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { background: #fff; color-scheme: light; }
body { font: 450 10pt/1.55 "Mona Sans", "Segoe UI", "Ubuntu", system-ui, sans-serif; color: #1b1b24; overflow-wrap: anywhere; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.topo { display: flex; justify-content: space-between; align-items: flex-start; gap: 10mm; padding-bottom: 7mm; border-bottom: .3mm solid #d9dae3; }
.eu { display: flex; gap: 5mm; align-items: flex-start; min-width: 0; }
.eu img { max-width: 34mm; max-height: 20mm; object-fit: contain; object-position: left top; flex: none; }
.eu b { display: block; font-size: 11.5pt; font-weight: 650; line-height: 1.3; }
.p2 { color: #565766; font-size: 8.8pt; line-height: 1.5; }
.num { text-align: right; flex: none; }
.num h1 { font: 300 25pt/1 "Oswald", "Mona Sans", sans-serif; letter-spacing: -.01em; color: var(--cor); }
.num .p2 { margin-top: 2mm; }
.titulo { font-size: 14pt; font-weight: 600; line-height: 1.3; margin: 8mm 0 0; }
.duas { display: grid; grid-template-columns: 1.4fr 1fr; gap: 10mm; margin-top: 7mm; }
h2 { font-size: 8.8pt; font-weight: 600; color: var(--cor); margin-bottom: 1mm; break-after: avoid; }
.duas b { font-weight: 600; }
table { width: 100%; border-collapse: collapse; margin-top: 8mm; font-variant-numeric: tabular-nums; }
thead { display: table-header-group; }
th { text-align: left; font-size: 8.8pt; font-weight: 600; color: var(--cor); padding: 0 0 2mm; border-bottom: .5mm solid var(--cor); }
td { padding: 2.6mm 0; border-bottom: .2mm solid #d9dae3; vertical-align: top; }
tr { break-inside: avoid; }
th + th, td + td { text-align: right; padding-left: 6mm; white-space: nowrap; }
td:first-child { width: 100%; white-space: pre-line; }
.contas { margin: 4mm 0 0 auto; width: 78mm; break-inside: avoid; font-variant-numeric: tabular-nums; }
.contas div { display: flex; justify-content: space-between; padding: 1mm 0; color: #565766; }
.contas .total { align-items: baseline; margin-top: 1.5mm; color: #1b1b24; font-weight: 600; }
.contas .total span + span { font: 400 20pt/1.2 "Oswald", "Mona Sans", sans-serif; color: var(--cor); white-space: nowrap; }
.bloco { margin-top: 6mm; } .bloco p { white-space: pre-line; }
.aceite { margin-top: 16mm; break-inside: avoid; }
.contrato .texto { margin-top: 7mm; }
.contrato section { margin-top: 5mm; }
.contrato section h2 { font-size: 10pt; font-weight: 650; }
.contrato p { white-space: pre-line; text-align: left; orphans: 3; widows: 3; }
.contrato p + p { margin-top: 2mm; }
.fim { break-inside: avoid; margin-top: 9mm; }
.assina { display: grid; grid-template-columns: 1fr 1fr; gap: 17mm 12mm; margin-top: 19mm; }
.assina div { border-top: .3mm solid #1b1b24; padding-top: 1.5mm; font-size: 9pt; line-height: 1.45; }
.assina.um { grid-template-columns: 88mm; justify-content: center; text-align: center; }
.assina b { font-weight: 600; }
.recibo .quanto { margin: 10mm 0 8mm; font: 300 38pt/1.1 "Oswald", "Mona Sans", sans-serif; color: var(--cor); }
.recibo .corpo { font-size: 11.5pt; line-height: 1.75; } .recibo .corpo b { font-weight: 600; }
.recibo .local { margin-top: 10mm; }`;

  const linhas = (l) => l.filter(Boolean).map(esc).join("<br>");
  const contato = (p) => [p.endereco, p.cidade, [p.telefone, p.email].filter(Boolean).join(" · ")];
  const bloco = (t, x) => (String(x || "").trim() ? `<div class="bloco"><h2>${t}</h2><p>${esc(String(x).trim())}</p></div>` : "");
  const cor = (eu) => (/^#[0-9a-f]{6}$/i.test(eu.cor || "") ? eu.cor : CORES[0]);
  const logo = (eu) => (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(eu.logo || "") ? `<img src="${eu.logo}" alt="">` : "");
  const topo = (d, eu, extra) => `<header class="topo"><div class="eu">${logo(eu)}<div><b>${esc(eu.nome || "")}</b><div class="p2">${linhas([comDocumento(eu), ...contato(eu)])}</div></div></div>
    <div class="num"><h1>${TIPOS[d.tipo].nome}</h1><div class="p2">${linhas(["nº " + d.numero, ...extra])}</div></div></header>`;
  const pessoa = (p, papel) => {
    const doc = documento(p.doc), onde = [p.endereco, p.cidade].filter(Boolean).join(", ");
    return `<p><b>${papel}:</b> ${esc(p.nome || LINHA)}${doc.texto ? `, ${doc.tipo ? doc.tipo + " nº " : ""}${esc(doc.texto)}` : ""}${onde ? `, com endereço em ${esc(onde)}` : ""}.</p>`;
  };
  const assinatura = (p, papel) => `<div><b>${esc(p.nome || "")}</b><br>${linhas([comDocumento(p), papel])}</div>`;

  const FOLHAS = {
    orcamento(d, eu) {
      const c = conta(d), cli = d.cliente || {}, itens = (d.itens || []).filter((i) => String(i.desc || "").trim() || i.valor);
      return `${topo(d, eu, [dataCurta(d.data), Number(d.validade) > 0 && `válido até ${dataCurta(validoAte(d))}`])}
      ${d.titulo ? `<p class="titulo">${esc(d.titulo)}</p>` : ""}
      <div class="duas"><div><h2>Cliente</h2><b>${esc(cli.nome || "")}</b><div class="p2">${linhas([comDocumento(cli), ...contato(cli)])}</div></div>${d.prazo ? `<div><h2>Prazo</h2>${esc(d.prazo)}</div>` : ""}</div>
      <table><thead><tr><th>Descrição</th><th>Qtd.</th><th>Valor</th><th>Total</th></tr></thead><tbody>${itens.map((i) => `<tr><td>${esc(i.desc)}</td><td>${qtdTexto(i.qtd)}</td><td>${moeda(i.valor)}</td><td>${moeda(doItem(i))}</td></tr>`).join("")}</tbody></table>
      <div class="contas">${c.desconto ? `<div><span>Subtotal</span><span>${moeda(c.sub)}</span></div><div><span>Desconto${/%$/.test(String(d.desconto).trim()) ? ` (${esc(String(d.desconto).trim())})` : ""}</span><span>-${moeda(c.desconto)}</span></div>` : ""}<div class="total"><span>Total</span><span>${moeda(c.total)}</span></div></div>
      ${bloco("Pagamento", [d.pagamento, eu.pix && `Chave Pix: ${eu.pix}`].filter(Boolean).join("\n"))}${bloco("Observações", d.obs)}
      ${d.aceite ? `<div class="aceite">Aprovo este orçamento.<div class="assina">${assinatura(cli, "Data: ____/____/________")}</div></div>` : ""}`;
    },
    contrato(d, eu) {
      const c = campos(d), cli = d.cliente || {};
      return `${topo(d, eu, [dataCurta(d.data)])}<p class="titulo">${esc(d.titulo || "Contrato de prestação de serviços")}</p>
      <div class="texto">${pessoa(cli, "CONTRATANTE")}${pessoa(eu, "CONTRATADO(A)")}<p>As partes acima combinam o seguinte:</p></div>
      ${(d.clausulas || []).filter((x) => x.titulo || x.texto).map((x, i) => `<section><h2>${i + 1}. ${esc(preencher(x.titulo, c))}</h2>${preencher(x.texto, c).split(/\n{2,}/).map((p) => `<p>${esc(p.trim())}</p>`).join("")}</section>`).join("")}
      <div class="fim"><p>E, por estarem de acordo, as partes assinam este contrato.</p><p>${esc([eu.cidade, dataLonga(d.data)].filter(Boolean).join(", "))}.</p>
      <div class="assina">${assinatura(cli, "CONTRATANTE")}${assinatura(eu, "CONTRATADO(A)")}${d.testemunhas ? "<div>Testemunha 1<br>Nome:<br>CPF:</div><div>Testemunha 2<br>Nome:<br>CPF:</div>" : ""}</div></div>`;
    },
    recibo(d, eu) {
      const cli = d.cliente || {}, doc = comDocumento(cli), ref = String(d.referente || "").trim();
      return `${topo(d, eu, [dataCurta(d.data)])}<div class="quanto">${moeda(d.valor)}</div>
      <p class="corpo">Recebi de <b>${esc(cli.nome || LINHA)}</b>${doc ? `, ${esc(doc)},` : ""} a quantia de <b>${esc(d.valor ? extenso(d.valor) : LINHA)}</b>${d.forma ? `, por ${esc(d.forma)}` : ""}, referente a ${esc(ref || LINHA)}${/[.!?]$/.test(ref) ? "" : "."}</p>
      <p class="corpo">Para maior clareza, firmo o presente recibo, dando quitação do valor acima.</p>
      ${bloco("Observações", d.obs)}<div class="fim"><p class="local">${esc([eu.cidade, dataLonga(d.data)].filter(Boolean).join(", "))}.</p><div class="assina um">${assinatura(eu, "")}</div></div>`;
    },
  };
  const corpo = (d, eu) => FOLHAS[d.tipo](d, eu);
  const estilo = (eu) => `--cor:${cor(eu)}`;
  // o rodapé é texto dentro do CSS, então só entram letras, números e pontuação simples
  const rodape = (d, eu) => `${TIPOS[d.tipo].nome} nº ${d.numero}${eu.nome ? " · " + eu.nome : ""}`.replace(/[^\p{L}\p{N} .,·ºª/&()-]/gu, " ");
  function html(d, eu) {
    return `<!doctype html><html lang="pt-BR" style="${estilo(eu)}"><head><meta charset="utf-8"><title>${esc(nomeArquivo(d))}</title><link rel="stylesheet" href="piphin://ui/fonts/fonts.css"><style>${CSS.replace("RODAPE", () => rodape(d, eu))}</style></head><body class="${d.tipo}">${corpo(d, eu)}</body></html>`;
  }
  const nomeArquivo = (d) => `${TIPOS[d.tipo].nome} ${d.numero} - ${(d.cliente || {}).nome || "sem cliente"}`.replace(/[\\/:*?"<>|\x00-\x1f]/g, "-").replace(/\s+/g, " ").slice(0, 110).replace(/[. ]+$/, "");

  // frase para o lançamento rápido do Finanças (o valor vem primeiro; números do nome confundiriam a leitura)
  const paraFinancas = (d) => `+ ${moeda(conta(d).total).slice(3).replace(/\./g, "")} ${String((d.cliente || {}).nome || "").replace(/[^\p{L} ]/gu, " ").replace(/\s+/g, " ").trim()} ${d.tipo === "recibo" ? "dia " + dataCurta(d.data) : "pendente"}`;

  function mensagem(d, eu) {
    const c = String((d.cliente || {}).nome || "").trim().split(/\s+/)[0], ola = c ? `Olá, ${c}!` : "Olá!";
    const t = {
      orcamento: `${ola} Segue o orçamento nº ${d.numero}${d.titulo ? ` (${d.titulo})` : ""}, no valor de ${moeda(conta(d).total)}.${Number(d.validade) > 0 ? ` Ele vale até ${dataCurta(validoAte(d))}.` : ""} Qualquer dúvida, é só me chamar.`,
      contrato: `${ola} Segue o contrato nº ${d.numero} para você ler e assinar. Qualquer dúvida, é só me chamar.`,
      recibo: `${ola} Segue o recibo nº ${d.numero}, no valor de ${moeda(d.valor)}. Obrigado!`,
    }[d.tipo];
    return eu.nome ? `${t}\n${eu.nome}` : t;
  }

  const api = { esc, TIPOS, CORES, CLAUSULAS, moeda, numero, centavos, qtdTexto, doItem, conta, extenso, hoje, maisDias, dataCurta, dataLonga, validoAte, estado, limpo, documento, preencher, campos, assunto, faltas, corpo, estilo, html, nomeArquivo, paraFinancas, mensagem };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Doc = api;
})(typeof window !== "undefined" ? window : globalThis);
