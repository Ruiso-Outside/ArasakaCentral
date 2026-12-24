// node --test: contas, textos e o motor inteiro com uma pasta temporária e a Central de mentira
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const D = require("../web/js/documento");

test("dinheiro: lê o que a pessoa digita e soma sem perder centavos", () => {
  for (const [s, c] of [["1.234,56", 123456], ["1234.56", 123456], ["1.234", 123400], ["R$ 90", 9000], ["12,5", 1250], ["", 0], ["abc", 0], ["-5", 0]]) assert.equal(D.centavos(s), c, s);
  assert.equal(D.moeda(123456789), "R$ 1.234.567,89");
  const d = { tipo: "orcamento", itens: [{ qtd: 3, valor: 3333 }, { qtd: 1.5, valor: 101 }], desconto: "10%" };
  assert.deepEqual(D.conta(d), { sub: 10151, desconto: 1015, total: 9136 });
  assert.equal(D.conta({ ...d, desconto: "50,00" }).total, 5151);
  assert.equal(D.conta({ ...d, desconto: "999" }).total, 0);
});

test("valor por extenso", () => {
  for (const [c, t] of [[1, "um centavo"], [100, "um real"], [210, "dois reais e dez centavos"], [10000, "cem reais"], [110000, "mil e cem reais"], [123000, "mil duzentos e trinta reais"], [100100, "mil e um reais"], [100000000, "um milhão de reais"], [150000000, "um milhão e quinhentos mil reais"], [100110000, "um milhão, mil e cem reais"]]) assert.equal(D.extenso(c), t);
});

test("CPF, CNPJ e o CNPJ novo com letras", () => {
  assert.deepEqual(D.documento("52998224725"), { tipo: "CPF", texto: "529.982.247-25", ok: true });
  assert.deepEqual(D.documento("12abc34501de35"), { tipo: "CNPJ", texto: "12.ABC.345/01DE-35", ok: true });
  for (const x of ["52998224724", "11111111111", "11222333000180", "123"]) assert.equal(D.documento(x).ok, false, x);
  assert.equal(D.documento("").ok, true);
});

test("datas, validade e orçamento vencido", () => {
  const d = { tipo: "orcamento", estado: "enviado", data: "2026-12-24", validade: 15 };
  assert.equal(D.validoAte(d), "2027-01-08");
  assert.equal(D.estado(d, "2027-01-08"), "enviado"); assert.equal(D.estado(d, "2027-01-09"), "vencido");
  assert.equal(D.estado({ ...d, estado: "aceito" }, "2028-01-01"), "aceito"); assert.equal(D.estado({ ...d, validade: 0 }, "2028-01-01"), "enviado");
  assert.equal(D.dataLonga("2026-03-01"), "1º de março de 2026");
});

test("a folha: texto da pessoa não vira código, e as cláusulas recebem os campos", () => {
  const eu = { nome: `A"} body{display:none} </style><script>`, cor: "red;}", logo: `x" onerror="alert(1)` };
  const h = D.html({ tipo: "contrato", numero: "1", data: "2026-01-02", cliente: { nome: "<b>Zé</b>" }, objeto: "Pintura {valor}", valor: 5000, clausulas: [{ titulo: "Um", texto: "{objeto}. Preço: {valor} ({valor por extenso}). Prazo: {prazo}. {outro}" }] }, eu);
  assert.ok(!/<script|onerror|<b>Zé|display:none\} <\/style/.test(h));
  assert.ok(h.includes("&lt;b&gt;Zé") && h.includes("Pintura {valor}. Preço: R$ 50,00 (cinquenta reais). Prazo: ____________. {outro}"));
  assert.equal(D.nomeArquivo({ tipo: "recibo", numero: "1/2", cliente: { nome: "A: B?" } }), "Recibo 1-2 - A- B-");
});

function ligar(tt) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "propostas-")), dataDir = path.join(raiz, "dados", "propostas"), pdfs = path.join(raiz, "pdfs");
  fs.mkdirSync(dataDir, { recursive: true });
  tt.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  const c = { h: new Map(), raiz, dataDir, pdfs, resposta: 0, n: 0 };
  c.abre = () => require("../module/backend").activate({ dir: path.join(__dirname, ".."), dataDir, handle: (n, f) => c.h.set(n, f), emit() {}, log() {},
    host: { openDialog: async () => [pdfs], messageBox: async () => c.resposta, htmlToPdf: async () => Buffer.from("%PDF-" + ++c.n).toString("base64") } });
  c.abre();
  c.chama = async (n, ...a) => JSON.parse(JSON.stringify((await c.h.get(n)(...a)) ?? null));
  return c;
}

test("do orçamento ao recibo, com número que não se repete e PDF que não apaga o de ninguém", async (tt) => {
  const c = ligar(tt), ano = D.hoje().slice(0, 4);
  await c.chama("salvar-eu", { nome: "Eu", cidade: "Recife", cor: "nada", logo: "javascript:1" });
  await c.chama("escolher-pasta");
  const cli = await c.chama("salvar-cliente", { nome: "Ana", doc: "52998224725" });
  let o = await c.chama("novo", "orcamento", cli.id);
  assert.equal(o.numero, `${ano}-001`);
  await assert.rejects(c.chama("pdf", o.id), /falta preencher/);
  o = await c.chama("salvar-doc", { ...o, titulo: "Site", itens: [{ desc: "Página", qtd: 2, valor: 15000 }], pagamento: "à vista", invasor: 1 });
  assert.ok(!("invasor" in o));
  const a = await c.chama("pdf", o.id), arq = a.pdf.path;
  assert.equal(path.basename(arq), `Orçamento ${ano}-001 - Ana.pdf`);
  await c.chama("pdf", o.id); assert.deepEqual(fs.readdirSync(c.pdfs), [path.basename(arq)]); // refeito no mesmo lugar
  fs.writeFileSync(arq, "cópia assinada");
  await c.chama("pdf", o.id);
  assert.equal(fs.readFileSync(arq, "utf8"), "cópia assinada"); assert.equal(fs.readdirSync(c.pdfs).length, 2);

  const k = await c.chama("gerar", "contrato", o.id);
  assert.equal(k.valor, 30000); assert.equal(k.objeto, "Site\n- Página (2)"); assert.equal(k.foro, "Recife"); assert.equal(k.pagamento, "à vista");
  const r = await c.chama("gerar", "recibo", k.id);
  assert.equal(r.referente, `Site, conforme contrato nº ${ano}-001`);
  assert.equal((await c.chama("pdf", r.id)).estado, "emitido");
  assert.equal((await c.chama("estado")).docs.find((d) => d.id === o.id).estado, "aceito");

  await assert.rejects(c.chama("salvar-doc", { ...(await c.chama("novo", "orcamento")), numero: o.numero }), /mesmo|esse número/);
  const ex = await c.chama("excluir-doc", o.id); // já saiu em PDF: o número 001 não volta
  c.abre(); // a Central reiniciou
  for (const d of (await c.chama("estado")).docs.filter((x) => x.tipo === "orcamento")) await c.chama("excluir-doc", d.id);
  assert.equal((await c.chama("novo", "orcamento")).numero, `${ano}-002`);
  assert.ok((await c.chama("voltar-doc", ex)).docs.some((d) => d.id === o.id));
  assert.equal((await c.chama("estado")).eu.logo, "");
});

test("clientes: editar muda só os rascunhos; nomes vêm do Finanças sem repetir", async (tt) => {
  const c = ligar(tt), fin = path.join(c.dataDir, "..", "financas");
  fs.mkdirSync(fin); fs.writeFileSync(path.join(fin, "financas.json"), JSON.stringify({ wallets: [{ contacts: [{ name: "Ana", kind: "client" }, { name: "Bia", kind: "client" }, { name: "Loja", kind: "supplier" }] }] }));
  const ana = await c.chama("salvar-cliente", { nome: "ana" });
  assert.equal((await c.chama("estado")).doFinancas, 1);
  assert.deepEqual((await c.chama("trazer-financas")).clientes.map((x) => x.nome), ["ana", "Bia"]);
  const a = await c.chama("novo", "orcamento", ana.id), b = await c.chama("novo", "orcamento", ana.id);
  await c.chama("salvar-doc", { ...a, estado: "enviado" });
  await c.chama("salvar-cliente", { id: ana.id, nome: "Ana Lima" });
  const docs = (await c.chama("estado")).docs;
  assert.equal(docs.find((d) => d.id === a.id).cliente.nome, "ana"); assert.equal(docs.find((d) => d.id === b.id).cliente.nome, "Ana Lima");
});

test("IA: só cria rascunho, com a confirmação da pessoa e com preços informados", async (tt) => {
  const c = ligar(tt), pedido = { client: "Ana", items: [{ description: "Logo", unit_price: 900.1 }] };
  c.resposta = 1; await assert.rejects(c.chama("tool:create_quote", pedido), /não autorizou/);
  c.resposta = 0; await assert.rejects(c.chama("tool:create_quote", { client: "Ana", items: [{ description: "Logo" }] }), /preço/);
  const r = await c.chama("tool:create_quote", pedido);
  assert.equal(r.created.total, 900.1); assert.equal(r.created.status, "rascunho");
  assert.equal((await c.chama("tool:list_proposals", { query: "ana" })).count, 1);
});
