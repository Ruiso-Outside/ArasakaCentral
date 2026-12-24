// Organizador: arruma Downloads e outras pastas pelas regras da pessoa. Módulo da Central.
// Nada é apagado; tudo o que muda de lugar fica no Histórico e pode voltar.
const fs = require("fs");
const path = require("path");
const { readJson, writeJson } = require("./safe-file");
const { criarMotor, DUPLICADOS } = require("./motor");
const R = require("./regras");
const P = require("./pastas");

const MINUTO = 60000;

exports.activate = async (ctx) => {
  const CONFIG = path.join(ctx.dataDir, "config.json");
  const t = ctx.t || ((s, ...v) => s.replace(/\{(\d+)\}/g, (_, i) => v[i]));
  const motor = criarMotor({ dataDir: ctx.dataDir });
  let cfg = readJson(CONFIG, null);
  const salvar = () => writeJson(CONFIG, cfg, 1);
  if (!cfg || !Array.isArray(cfg.pastas) || !Array.isArray(cfg.regras)) {
    const d = await P.downloads();
    cfg = { pastas: d && !P.proibida(d) ? [{ id: "downloads", path: d, auto: false }] : [], regras: R.padrao(t), espera: 10, deixar: [] };
    salvar();
  }
  cfg.deixar = cfg.deixar || [];

  // uma coisa de cada vez: a pessoa, a IA e o modo automático nunca mexem ao mesmo tempo
  let fila = Promise.resolve();
  const emFila = (fn) => { const p = fila.then(fn); fila = p.catch(() => {}); return p; };

  const pastaDe = (id) => { const p = cfg.pastas.find((x) => x.id === id); if (!p) throw new Error("Essa pasta não está mais na lista"); return p; };
  const contar = (n, um, varios, ...v) => t(n === 1 ? um : varios, n, ...v);
  const estado = () => ({
    pastas: cfg.pastas.map((p) => ({ ...p, nome: path.basename(p.path) || p.path, existe: fs.existsSync(p.path) })),
    regras: cfg.regras, espera: cfg.espera, tipos: Object.fromEntries(Object.entries(R.TIPOS).map(([id, x]) => [id, x])), sep: path.sep,
  });
  const mudou = () => { salvar(); vigiar(); ctx.emit("estado", estado()); return estado(); };

  // ------------------------------------------------------------ organizar e desfazer
  const chaveDe = (p, a) => `${P.chave(p)}|${a.size}|${Math.round(a.mtimeMs)}`;
  async function organizar(p, escolhidos, tipo = "manual", opts = {}) {
    let { mover } = motor.previa(p.path, cfg.regras, opts);
    if (escolhidos) { // só o que a pessoa viu e deixou marcado, indo para onde a prévia mostrou
      const ok = new Map(escolhidos.map((x) => [x.nome, x]));
      mover = mover.filter((m) => { const x = ok.get(m.nome); return x && x.size === m.size && x.mtimeMs === m.mtimeMs && path.dirname(x.para) === path.dirname(m.para); });
      const vai = new Set(mover.map((m) => m.nome));
      opts.sumiram = escolhidos.filter((x) => !vai.has(x.nome)).map((x) => ({ nome: x.nome, motivo: "o arquivo mudou depois da prévia" }));
    }
    const r = await motor.executar(tipo, p.path, mover.map((m) => ({ ...m, de: path.join(p.path, m.nome) })), (n, total) => ctx.emit("andamento", { n, total }));
    r.falhas.push(...(opts.sumiram || []));
    if (r.movidos) ctx.emit("historico", motor.historico());
    return r;
  }
  async function desfazer(id, so) {
    const r = await motor.desfazer(id, so);
    // o modo automático não leva embora de novo o que a pessoa acabou de trazer de volta
    cfg.deixar = [...r.voltaram.map((x) => chaveDe(x.path, x)), ...cfg.deixar].slice(0, 5000);
    salvar();
    ctx.emit("historico", motor.historico());
    return { voltaram: r.voltaram.length, falhas: r.falhas };
  }

  // ------------------------------------------------------------ modo automático
  const tentarDepois = new Map(); // arquivo aberto em outro programa: espera um pouco antes de tentar outra vez
  let relogio = null, rodando = false;
  async function ronda() {
    if (rodando) return;
    rodando = true;
    try {
      const deixar = new Set(cfg.deixar);
      for (const p of cfg.pastas.filter((x) => x.auto && fs.existsSync(x.path))) await emFila(async () => {
        if (!p.auto || !cfg.pastas.includes(p)) return; // desligou enquanto esperava a vez
        const r = await organizar(p, null, "automatico", { espera: cfg.espera * MINUTO, ignorar: (f, a) => deixar.has(chaveDe(f, a)) || tentarDepois.get(f) > Date.now() });
        for (const f of r.falhas) tentarDepois.set(path.join(p.path, f.nome), Date.now() + 15 * MINUTO);
        if (r.movidos) {
          ctx.host.notify("Organizador", contar(r.movidos, "{0} arquivo organizado em {1}", "{0} arquivos organizados em {1}", path.basename(p.path)));
          ctx.emit("arquivos", p.id);
        }
      }).catch((e) => ctx.log("automático", p.path, e));
    } finally { rodando = false; }
  }
  function vigiar() {
    const liga = cfg.pastas.some((p) => p.auto);
    ctx.host.keepAlive(liga, "Organizando pastas sozinho");
    if (liga && !relogio) { relogio = setInterval(ronda, MINUTO); setTimeout(ronda, 3000); }
    if (!liga && relogio) { clearInterval(relogio); relogio = null; }
  }
  ctx.onStop(() => clearInterval(relogio));

  // ------------------------------------------------------------ chamadas da tela
  ctx.handle("estado", estado);
  ctx.handle("previa", (id) => motor.previa(pastaDe(id).path, cfg.regras));
  ctx.handle("organizar", (id, itens) => emFila(() => organizar(pastaDe(id), itens)));
  ctx.handle("historico", () => motor.historico());
  ctx.handle("detalhe", (id) => motor.ler(id).itens.filter((x) => x.estado !== "nao"));
  ctx.handle("desfazer", (id, so) => emFila(() => desfazer(id, so)));
  ctx.handle("adicionar-pasta", async () => {
    const r = await ctx.host.openDialog({ title: "Escolher uma pasta para organizar", properties: ["openDirectory"] });
    if (!r || !r[0]) return null;
    const motivo = P.proibida(r[0]);
    if (motivo) throw new Error(motivo);
    const ja = cfg.pastas.find((p) => P.mesma(p.path, r[0]));
    if (ja) return ja.id;
    const nova = { id: Date.now().toString(36), path: path.resolve(r[0]), auto: false };
    cfg.pastas.push(nova); mudou();
    return nova.id;
  });
  ctx.handle("remover-pasta", (id) => { cfg.pastas = cfg.pastas.filter((p) => p.id !== id); return mudou(); });
  ctx.handle("automatico", (id, liga) => { pastaDe(id).auto = !!liga; return mudou(); });
  ctx.handle("espera", (min) => { cfg.espera = Math.max(1, Math.min(1440, Math.round(Number(min)) || 10)); return mudou(); });
  ctx.handle("salvar-regra", (r) => {
    const v = R.validar(r);
    if (v.acao === "mover" && path.isAbsolute(v.destino)) { const m = P.proibida(v.destino); if (m) throw new Error(m); }
    const i = cfg.regras.findIndex((x) => x.id === v.id);
    if (i >= 0) cfg.regras[i] = v; else cfg.regras.unshift(v); // a mais nova costuma ser a mais específica: vale antes das outras
    return mudou();
  });
  ctx.handle("excluir-regra", (id) => { cfg.regras = cfg.regras.filter((r) => r.id !== id); return mudou(); });
  ctx.handle("mover-regra", (id, passo) => {
    const i = cfg.regras.findIndex((r) => r.id === id), j = i + (passo < 0 ? -1 : 1);
    if (i >= 0 && j >= 0 && j < cfg.regras.length) [cfg.regras[i], cfg.regras[j]] = [cfg.regras[j], cfg.regras[i]];
    return mudou();
  });
  ctx.handle("escolher-destino", async () => { const r = await ctx.host.openDialog({ title: "Escolher a pasta de destino", properties: ["openDirectory", "createDirectory"] }); return r && r[0] ? r[0] : null; });
  ctx.handle("abrir-pasta", (id) => ctx.host.openPath(pastaDe(id).path));
  ctx.handle("mostrar", (p) => ctx.host.showItem(String(p)));
  ctx.handle("duplicados", (id) => motor.duplicados(pastaDe(id).path, cfg.regras, (n, total) => ctx.emit("andamento", { n, total })));
  ctx.handle("separar-duplicados", (id, arquivos) => emFila(async () => {
    const p = pastaDe(id), destino = path.join(p.path, t(DUPLICADOS));
    // confere outra vez, agora: só sai o que ainda tem uma cópia igual que fica
    const pedidos = new Set(arquivos.map((a) => P.chave(a.path))), saem = [];
    for (const g of await motor.duplicados(p.path, cfg.regras)) {
      const vao = g.arquivos.filter((a) => pedidos.has(P.chave(a.path)));
      saem.push(...(vao.length === g.arquivos.length ? vao.slice(1) : vao));
    }
    const r = await motor.executar("duplicados", p.path, saem.map((a) => ({ ...a, de: a.path, para: path.join(destino, path.basename(a.path)) })), (n, total) => ctx.emit("andamento", { n, total }));
    if (r.movidos) ctx.emit("historico", motor.historico());
    return r;
  }));

  // ------------------------------------------------------------ ferramentas para a IA (mudar algo sempre pede confirmação na tela)
  const perguntar = async (message, detail, sim) => (await ctx.host.messageBox({ type: "question", title: "Organizador", message, detail, buttons: [sim, "Cancelar"], defaultId: 0, cancelId: 1 })) === 0;
  const achar = (nome) => {
    const n = String(nome || "").toLowerCase();
    const p = n ? cfg.pastas.find((x) => x.path.toLowerCase() === n || path.basename(x.path).toLowerCase() === n) : cfg.pastas[0];
    if (!p) throw new Error("Essa pasta não está no Organizador. Pastas: " + (cfg.pastas.map((x) => x.path).join(", ") || "nenhuma"));
    return p;
  };
  ctx.handle("tool:organizer_preview", (a = {}) => {
    if (!cfg.pastas.length) return { folders: [], note: "Nenhuma pasta foi adicionada ao Organizador ainda" };
    const p = achar(a.folder), v = motor.previa(p.path, cfg.regras), grupos = {};
    for (const m of v.mover) (grupos[path.dirname(m.para)] = grupos[path.dirname(m.para)] || []).push(m.nome);
    return { folder: p.path, folders: cfg.pastas.map((x) => ({ path: x.path, automatic: x.auto })), will_move: v.mover.length,
      destinations: Object.entries(grupos).map(([para, l]) => ({ to: para, count: l.length, files: l.slice(0, 20) })), stay: v.ficam.slice(0, 30).map((f) => ({ file: f.nome, why: f.motivo })) };
  });
  ctx.handle("tool:organize_folder", async (a = {}) => {
    const p = achar(a.folder), v = motor.previa(p.path, cfg.regras);
    if (!v.mover.length) return { moved: 0, note: "Já está tudo no lugar" };
    if (!(await perguntar(contar(v.mover.length, "A IA quer organizar {0} arquivo de {1}", "A IA quer organizar {0} arquivos de {1}", path.basename(p.path)), "Os arquivos mudam de pasta pelas suas regras. Nada é apagado e dá para desfazer no Histórico.", "Organizar"))) throw new Error("A pessoa não autorizou");
    const r = await emFila(() => organizar(p, v.mover));
    ctx.emit("arquivos", p.id);
    return { moved: r.movidos, failed: r.falhas, undo_id: r.id };
  });
  ctx.handle("tool:undo_organize", async () => {
    const u = motor.historico().find((x) => x.podeDesfazer);
    if (!u) return { restored: 0, note: "Nada para desfazer" };
    if (!(await perguntar(contar(u.podeDesfazer, "A IA quer devolver {0} arquivo para onde estava", "A IA quer devolver {0} arquivos para onde estavam"), u.pasta, "Desfazer"))) throw new Error("A pessoa não autorizou");
    const r = await emFila(() => desfazer(u.id));
    ctx.emit("arquivos", null);
    return { restored: r.voltaram, failed: r.falhas };
  });

  vigiar();
};
