// Motor do Organizador: vê os arquivos soltos de uma pasta, monta a prévia, move e desfaz.
//   - nada é apagado e nada é sobrescrito: nome repetido vira "nome (2)"
//   - cada movimento é anotado no disco ANTES de acontecer; se o PC desligar no meio, ainda dá para desfazer
//   - só os arquivos soltos da pasta entram; as subpastas ficam como estão
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const R = require("./regras");
const P = require("./pastas");

const PARCIAL = /\.(crdownload|part|partial|download|opdownload|tmp|temp|aria2|!ut|!qb|bc!)$/i;
const DO_SISTEMA = /^(desktop\.ini|thumbs\.db|ehthumbs\.db|\..*|~\$.*)$/i;
const ATALHO = /\.(lnk|url|desktop)$/i;
const DUPLICADOS = "Duplicados";

const existe = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
// "nome (2).ext" que ainda não existe, nem no disco nem entre os reservados desta vez
function nomeLivre(pasta, nome, reservados = new Set()) {
  const ext = (/\.tar\.\w+$/i.exec(nome) || [path.extname(nome)])[0], base = nome.slice(0, nome.length - ext.length);
  for (let i = 1; ; i++) {
    const p = path.join(pasta, i === 1 ? nome : `${base} (${i})${ext}`);
    if (!reservados.has(P.chave(p)) && !existe(p)) return p;
  }
}
const motivoDoErro = (e) => (["EBUSY", "EPERM", "EACCES"].includes(e.code) ? "aberto em outro programa ou sem permissão" : e.code === "ENOSPC" ? "o disco de destino está cheio" : e.code === "ENOENT" ? "o arquivo não está mais lá" : ["EEXIST", "ENOTDIR"].includes(e.code) ? "já existe um arquivo com esse nome no destino" : e.message);

// Move sem sobrescrever. Entre discos: copia, confere o tamanho e só então tira o original
async function mover(de, para) {
  if (existe(para)) throw Object.assign(new Error("já existe um arquivo com esse nome"), { code: "EEXIST" });
  try { fs.renameSync(de, para); return; }
  catch (e) { if (e.code !== "EXDEV") throw e; }
  const st = fs.statSync(de);
  let criou = false;
  try {
    const h = await fs.promises.open(para, "wx"); criou = true; await h.close();
    await fs.promises.copyFile(de, para);
    const f = await fs.promises.open(para, "r+"); try { await f.sync(); } finally { await f.close(); }
    const agora = fs.statSync(de);
    if (fs.statSync(para).size !== st.size || agora.size !== st.size || agora.mtimeMs !== st.mtimeMs) throw new Error("o arquivo mudou durante a cópia");
    fs.utimesSync(para, st.atime, st.mtime);
    fs.unlinkSync(de);
  } catch (e) { if (criou && existe(de)) fs.rmSync(para, { force: true }); throw e; }
}

function criarMotor({ dataDir, proibida = P.proibida, agora = () => Date.now() }) {
  const RUNS = path.join(dataDir, "movimentos");
  let ultimo = 0;

  // ------------------------------------------------------------ prévia
  // Devolve { mover: [{ nome, size, mtimeMs, para, regra }], ficam: [{ nome, size, motivo }] }
  function previa(pasta, regras, { espera = 0, ignorar = () => false } = {}) {
    const res = { mover: [], ficam: [] }, t = agora(), reservados = new Set();
    let itens;
    try { itens = fs.readdirSync(pasta, { withFileTypes: true }); } catch { throw new Error("Não consegui abrir a pasta. Ela existe e você tem acesso?"); }
    const nomes = new Set(itens.map((d) => d.name.toLowerCase()));
    for (const d of itens.filter((x) => x.isFile()).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      if (DO_SISTEMA.test(d.name)) continue;
      let st;
      try { st = fs.lstatSync(path.join(pasta, d.name)); } catch { continue; }
      const arq = { nome: d.name, size: st.size, mtimeMs: st.mtimeMs };
      const fica = (motivo) => res.ficam.push({ ...arq, motivo });
      const minusculo = d.name.toLowerCase();
      if (PARCIAL.test(d.name) || [".part", ".crdownload"].some((x) => nomes.has(minusculo + x))) { fica("ainda está baixando"); continue; }
      const regra = R.primeira(regras, arq, t);
      if (!regra || (ATALHO.test(d.name) && !regra.exts.includes(R.extensao(d.name)))) { fica(ATALHO.test(d.name) ? "é um atalho" : "nenhuma regra serve"); continue; }
      if (regra.acao === "deixar") { fica("a regra manda deixar aqui"); continue; }
      if (espera && t - Math.max(st.mtimeMs, st.ctimeMs, st.birthtimeMs || 0) < espera) { fica("acabou de chegar"); continue; }
      if (ignorar(path.join(pasta, d.name), arq)) { fica("você desfez este"); continue; }
      const dir = R.pastaDeDestino(regra, pasta, arq);
      if (P.mesma(dir, pasta)) { fica("já está no lugar"); continue; }
      const para = nomeLivre(dir, d.name, reservados);
      reservados.add(P.chave(para));
      res.mover.push({ ...arq, para, regra: regra.id });
    }
    return res;
  }

  // ------------------------------------------------------------ diário dos movimentos (um .jsonl por vez)
  const arquivoDe = (id) => { if (!/^[\w-]+$/.test(String(id))) throw new Error("Registro inválido"); return path.join(RUNS, id + ".jsonl"); };
  function ler(id) {
    let linhas;
    try { linhas = fs.readFileSync(arquivoDe(id), "utf8").split("\n"); } catch { throw new Error("Esse registro não existe mais"); }
    const run = { id, itens: [], pastas: [] };
    for (const l of linhas) {
      let o; try { o = JSON.parse(l); } catch { continue; } // última linha cortada por uma queda de energia
      if (o.t === "inicio") Object.assign(run, { em: o.em, tipo: o.tipo, pasta: o.pasta });
      else if (o.t === "pasta") run.pastas.push(o.p);
      else if (o.t === "vai") run.itens[o.i] = { i: o.i, de: o.de, para: o.para, size: o.size, regra: o.regra, estado: "?" };
      else if (o.t === "foi" && run.itens[o.i]) run.itens[o.i].estado = "movido";
      else if (o.t === "nao" && run.itens[o.i]) run.itens[o.i].estado = "nao";
      else if (o.t === "voltou" && run.itens[o.i]) { run.itens[o.i].estado = "desfeito"; run.itens[o.i].voltou = o.para; }
    }
    // caiu entre anotar e confirmar: o disco diz se o arquivo chegou a ir
    run.itens = run.itens.filter(Boolean);
    for (const x of run.itens) if (x.estado === "?") x.estado = existe(x.para) && !existe(x.de) ? "movido" : "nao";
    return run;
  }
  const abrir = (id) => { fs.mkdirSync(RUNS, { recursive: true }); return fs.openSync(arquivoDe(id), "a"); };
  const anotar = (fd, o) => fs.writeSync(fd, JSON.stringify(o) + "\n");

  function criarPastas(dir, fd) {
    const novas = [];
    for (let d = dir; !existe(d); d = path.dirname(d)) { novas.unshift(d); if (path.dirname(d) === d) break; }
    for (const d of novas) anotar(fd, { t: "pasta", p: d });
    fs.mkdirSync(dir, { recursive: true });
  }

  // movimentos: [{ de, para, size, mtimeMs, regra }]
  async function executar(tipo, pasta, movimentos, aoAndar = () => {}) {
    if (!movimentos.length) return { id: null, movidos: 0, falhas: [] };
    ultimo = Math.max(agora(), ultimo + 1); // duas organizações no mesmo milissegundo: a última continua sendo a última
    const id = new Date(ultimo).toISOString().replace(/[:.]/g, "-") + "-" + crypto.randomBytes(2).toString("hex");
    const fd = abrir(id), falhas = [], feitos = [];
    let movidos = 0, bytes = 0;
    try {
      anotar(fd, { t: "inicio", em: agora(), tipo, pasta });
      for (const [i, m] of movimentos.entries()) {
        let comecou = false;
        try {
          const st = fs.lstatSync(m.de);
          if (!st.isFile() || st.size !== m.size || st.mtimeMs !== m.mtimeMs) throw new Error("o arquivo mudou depois da prévia");
          const dir = path.dirname(m.para), motivo = proibida(dir);
          if (motivo) throw new Error("a pasta de destino é do sistema ou de programas");
          criarPastas(dir, fd);
          const para = nomeLivre(dir, path.basename(m.para)); // confere de novo: alguém pode ter criado o arquivo
          anotar(fd, { t: "vai", i, de: m.de, para, size: m.size, regra: m.regra });
          comecou = true;
          fs.fsyncSync(fd);
          await mover(m.de, para);
          anotar(fd, { t: "foi", i });
          movidos++; bytes += m.size; feitos.push(para);
        } catch (e) {
          if (comecou) anotar(fd, { t: "nao", i });
          falhas.push({ nome: path.basename(m.de), motivo: motivoDoErro(e) });
        }
        if (i % 10 === 9 || i === movimentos.length - 1) { aoAndar(i + 1, movimentos.length); await new Promise(setImmediate); }
      }
    } finally { fs.closeSync(fd); }
    if (!movidos) { limparPastas(ler(id)); fs.rmSync(arquivoDe(id), { force: true }); return { id: null, movidos: 0, bytes: 0, falhas, feitos }; }
    return { id, movidos, bytes, falhas, feitos };
  }

  // tira só as pastas que o Organizador criou e que voltaram a ficar vazias
  function limparPastas(run) {
    for (const d of [...new Set(run.pastas)].sort((a, b) => b.length - a.length)) try { fs.rmdirSync(d); } catch { /* tem coisa dentro, ou já saiu */ }
  }

  // so: índices dos arquivos a devolver (sem isso, todos)
  async function desfazer(id, so = null) {
    const run = ler(id), falhas = [], voltaram = [];
    const fd = abrir(id);
    try {
      for (const x of run.itens.filter((y) => y.estado === "movido" && (!so || so.includes(y.i))).reverse()) {
        try {
          if (!existe(x.para)) throw new Error("o arquivo não está mais lá");
          fs.mkdirSync(path.dirname(x.de), { recursive: true });
          const volta = nomeLivre(path.dirname(x.de), path.basename(x.de));
          await mover(x.para, volta);
          anotar(fd, { t: "voltou", i: x.i, para: volta });
          const st = fs.lstatSync(volta);
          voltaram.push({ path: volta, size: st.size, mtimeMs: st.mtimeMs });
        } catch (e) { falhas.push({ nome: path.basename(x.para), motivo: motivoDoErro(e) }); }
      }
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    limparPastas(run);
    return { voltaram, falhas };
  }

  function historico(max = 100) {
    let ids = [];
    try { ids = fs.readdirSync(RUNS).filter((f) => f.endsWith(".jsonl")).sort().reverse(); } catch { /* ainda não organizou nada */ }
    for (const f of ids.slice(500)) fs.rmSync(path.join(RUNS, f), { force: true });
    return ids.slice(0, max).map((f) => { try { return ler(f.slice(0, -6)); } catch { return null; } }).filter((r) => r && r.em)
      .map((r) => ({ id: r.id, em: r.em, tipo: r.tipo, pasta: r.pasta, total: r.itens.filter((x) => x.estado !== "nao").length, podeDesfazer: r.itens.filter((x) => x.estado === "movido").length }));
  }

  // ------------------------------------------------------------ duplicados
  // Olha os arquivos soltos e as pastas para onde as regras levam. O resto das subpastas fica de fora:
  // um programa ou projeto guardado ali pode precisar de duas cópias do mesmo arquivo.
  async function duplicados(pasta, regras, aoAndar = () => {}) {
    const dirs = new Map([[P.chave(pasta), { dir: pasta, fundo: 0 }]]);
    for (const r of regras) if (r.acao === "mover") { const d = path.isAbsolute(r.destino) ? r.destino : path.join(pasta, r.destino); if (P.dentro(d, pasta) && !dirs.has(P.chave(d))) dirs.set(P.chave(d), { dir: d, fundo: r.datas === "mes" ? 2 : r.datas ? 1 : 0 }); }
    const porTamanho = new Map(), vistos = new Set();
    const olhar = (dir, fundo) => {
      let itens = []; try { itens = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const d of itens) {
        const p = path.join(dir, d.name);
        if (d.isDirectory() && fundo && /^\d{2,4}$/.test(d.name)) { olhar(p, fundo - 1); continue; }
        if (!d.isFile() || DO_SISTEMA.test(d.name) || PARCIAL.test(d.name) || ATALHO.test(d.name) || vistos.has(P.chave(p))) continue;
        vistos.add(P.chave(p));
        let st; try { st = fs.lstatSync(p); } catch { continue; }
        if (st.size) porTamanho.set(st.size, [...(porTamanho.get(st.size) || []), { path: p, size: st.size, mtimeMs: st.mtimeMs, ino: st.nlink > 1 ? st.dev + ":" + st.ino : "" }]);
      }
    };
    for (const { dir, fundo } of dirs.values()) olhar(dir, fundo);
    const grupos = [], suspeitos = [...porTamanho.values()].filter((l) => l.length > 1);
    let n = 0; const total = suspeitos.reduce((s, l) => s + l.length, 0);
    for (const lista of suspeitos) {
      const porInicio = await agrupar(lista, (f) => resumo(f.path, 65536));
      for (const l of porInicio) for (const iguais of l[0].size <= 65536 ? [l] : await agrupar(l, (f) => resumo(f.path))) {
        const um = iguais.filter((f, i) => !f.ino || iguais.findIndex((g) => g.ino === f.ino) === i); // o mesmo arquivo com dois nomes não ocupa em dobro
        if (um.length < 2) continue;
        // fica o de nome mais simples ("foto.jpg", não "foto (1).jpg") e, no empate, o mais antigo
        const copia = (f) => (/(\(\d+\)|\bcopy\b|\bc[oó]pia\b)/i.test(path.basename(f.path)) ? 1 : 0);
        um.sort((a, b) => copia(a) - copia(b) || a.mtimeMs - b.mtimeMs || a.path.length - b.path.length);
        grupos.push({ size: um[0].size, arquivos: um.map(({ path: p, size, mtimeMs }) => ({ path: p, size, mtimeMs })) });
      }
      n += lista.length; aoAndar(n, total);
    }
    return grupos.sort((a, b) => b.size * (b.arquivos.length - 1) - a.size * (a.arquivos.length - 1));
  }
  async function agrupar(l, fn) {
    const m = new Map();
    for (const f of l) { let k; try { k = await fn(f); } catch { continue; } m.set(k, [...(m.get(k) || []), f]); }
    return [...m.values()].filter((x) => x.length > 1);
  }
  const resumo = (p, ate) => new Promise((ok, no) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(p, ate ? { end: ate - 1 } : {}).on("data", (b) => h.update(b)).on("end", () => ok(h.digest("hex"))).on("error", no);
  });

  return { previa, executar, desfazer, historico, ler, duplicados };
}

module.exports = { criarMotor, nomeLivre, DUPLICADOS };
