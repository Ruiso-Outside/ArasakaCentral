// As músicas da pessoa: cópias dos arquivos de tablatura e o que foi treinado em cada uma.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { readJson, writeJson } = require("./safe-file");

const TIPOS = ["gp", "gp3", "gp4", "gp5", "gpx", "musicxml", "mxl"];
const tipoDe = (p) => { const e = path.extname(p).slice(1).toLowerCase(); return TIPOS.includes(e) ? e : null; };
const LIMITE = 30 * 1024 * 1024;

function criarMusicas(dir) {
  const pasta = path.join(dir, "musicas"), INDICE = path.join(dir, "musicas.json");
  let lista = readJson(INDICE, []);
  if (!Array.isArray(lista)) lista = [];
  const salvar = () => writeJson(INDICE, lista, 1);
  const achar = (id) => { const m = lista.find((x) => x.id === id); if (!m) throw new Error("Essa música não está mais na lista"); return m; };
  const arquivo = (m) => path.join(pasta, `${m.id}.${m.tipo}`);
  return {
    lista: () => lista,
    adicionar(origem) {
      const tipo = tipoDe(origem);
      if (!tipo) throw new Error("Este arquivo não é de tablatura. Use Guitar Pro (.gp, .gpx, .gp5, .gp4, .gp3) ou MusicXML");
      if (fs.statSync(origem).size > LIMITE) throw new Error("O arquivo é grande demais para ser uma tablatura");
      const dados = fs.readFileSync(origem);
      const marca = crypto.createHash("sha256").update(dados).digest("hex");
      const igual = lista.find((x) => x.marca === marca);
      if (igual) return { ...igual, repetida: true };
      const m = { id: crypto.randomBytes(6).toString("hex"), tipo, marca, titulo: path.basename(origem, path.extname(origem)).replace(/[_]+/g, " ").trim(), artista: "", nova: true, quando: Date.now() };
      fs.mkdirSync(pasta, { recursive: true });
      fs.writeFileSync(arquivo(m), dados);
      lista = [m, ...lista]; salvar();
      return m;
    },
    // tablatura copiada do Cifra Club, já convertida
    adicionarCifra({ tex, titulo, artista, cordas, faixa }) {
      const marca = crypto.createHash("sha256").update(tex).digest("hex"), igual = lista.find((x) => x.marca === marca);
      if (igual) return igual;
      const m = { id: crypto.randomBytes(6).toString("hex"), tipo: "cifra", marca, titulo, artista, cordas, faixa, quando: Date.now() };
      fs.mkdirSync(pasta, { recursive: true });
      fs.writeFileSync(arquivo(m), tex);
      lista = [m, ...lista]; salvar();
      return m;
    },
    ler: (id) => new Uint8Array(fs.readFileSync(arquivo(achar(id)))),
    // o que a leitura do arquivo descobriu, ou a escolha da faixa
    completar(id, { titulo, artista, cordas, faixa, duracao }) {
      const m = achar(id);
      if (titulo) m.titulo = String(titulo).slice(0, 200);
      if (artista != null) m.artista = String(artista).slice(0, 200);
      if (Array.isArray(cordas)) m.cordas = cordas.slice(0, 8).map(Number);
      if (faixa != null) m.faixa = Number(faixa);
      if (duracao) m.duracao = Number(duracao);
      delete m.nova; salvar();
      return m;
    },
    remover(id) { const m = achar(id); lista = lista.filter((x) => x !== m); salvar(); fs.rmSync(arquivo(m), { force: true }); },
  };
}

module.exports = { criarMusicas, tipoDe, TIPOS };
