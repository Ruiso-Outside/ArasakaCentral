# Propostas

Módulo da Central que faz orçamentos, contratos e recibos em PDF.

- **Folha ao vivo**: o formulário fica ao lado da folha, que muda enquanto a pessoa digita. É o mesmo HTML do PDF.
- **Sem digitar de novo**: o orçamento vira contrato, e os dois viram recibo. Itens já usados voltam com o último preço.
- **Contrato** de prestação de serviços com cláusulas editáveis; as palavras entre chaves (`{valor}`, `{prazo}`...) recebem os campos. É um modelo simples, não uma orientação jurídica.
- **Números** como `2026-001`, uma sequência por tipo e por ano. Um número que já saiu em PDF não se repete.
- **Enviar**: mensagem pronta para copiar ou abrir no WhatsApp. O PDF é anexado pela pessoa.
- **Finanças**: traz os nomes dos clientes de lá (se estiver sem senha) e copia a frase para o lançamento rápido.
- **IA**: lista os documentos e cria rascunho de orçamento, com a confirmação da pessoa.

Os documentos são sempre em português e em reais, mesmo com a Central em outro idioma. O recibo não substitui a nota fiscal.

## Código
`web/js/documento.js` faz as contas, o valor por extenso, as cláusulas e a folha (usado pela tela e pelo motor). `module/backend.js` guarda em `propostas.json`, numera e grava o PDF em `Documentos/Propostas`. Um PDF que a pessoa mudou (por exemplo, a cópia assinada) nunca é trocado: o novo vira `(2)`.

O PDF sai de `ctx.host.htmlToPdf`, da Central 2.1.0. `npm test` roda os testes. Textos novos: `node ../../scripts/i18n.js extract .`; ícones: `node scripts/make-icons.js`.
