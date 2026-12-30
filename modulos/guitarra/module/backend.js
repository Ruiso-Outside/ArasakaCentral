// Guitarra: músicas, ajustes e resultados. Módulo da Central.
// O som da guitarra é ouvido e avaliado na tela (web/js); nada é gravado nem sai do PC.
const fs = require("fs");
const path = require("path");
const { readJson, writeJson } = require("./safe-file");
const M = require("./musicas");

exports.activate = async (ctx) => {
  const CONFIG = path.join(ctx.dataDir, "config.json"), TREINO = path.join(ctx.dataDir, "treino.json");
  const cfg = { afinacao: [64, 59, 55, 50, 45, 40], entrada: null, entradaNome: null, saida: null, ouvir: true, volumes: {}, atraso: null, metronomo: true, graveEmCima: false, ...readJson(CONFIG, {}) };
  const treino = readJson(TREINO, {}); // id da música ou "aula:<id>" -> { melhor: { pct, vel }, ultimo, vezes }
  const musicas = M.criarMusicas(ctx.dataDir);
  let parar = null;
  ctx.onStop(() => parar && parar());

  const estado = () => ({ cfg, treino, musicas: musicas.lista() });
  ctx.handle("estado", estado);
  ctx.handle("ajustar", (novo) => {
    for (const k of Object.keys(novo || {})) if (k in cfg) cfg[k] = novo[k];
    if (!Array.isArray(cfg.afinacao) || cfg.afinacao.length < 6 || cfg.afinacao.length > 8 || cfg.afinacao.some((n) => !(n >= 24 && n <= 80))) cfg.afinacao = [64, 59, 55, 50, 45, 40];
    writeJson(CONFIG, cfg, 1);
    return cfg;
  });
  ctx.handle("adicionar", (caminhos) => (Array.isArray(caminhos) ? caminhos : []).slice(0, 200).map((p) => musicas.adicionar(String(p))));
  ctx.handle("escolher", async () => {
    const r = await ctx.host.openDialog({ title: "Escolher tablatura", properties: ["openFile", "multiSelections"], filters: [{ name: "Tablaturas", extensions: M.TIPOS }] });
    const l = Array.isArray(r) ? r : (r && r.filePaths) || [];
    return l.map((p) => musicas.adicionar(p));
  });
  ctx.handle("ler", (id) => musicas.ler(id));
  ctx.handle("completar", (id, dados) => musicas.completar(id, dados || {}));
  ctx.handle("remover", (id) => { musicas.remover(id); delete treino[id]; writeJson(TREINO, treino); return estado(); });
  ctx.handle("sons-da-banda", () => new Uint8Array(fs.readFileSync(path.join(ctx.dir, "banda.sf3"))));
  ctx.handle("esperar-download", async () => {
    const pasta = await M.downloads();
    if (!pasta) return false;
    if (parar) parar();
    parar = M.vigiar(pasta, (p) => {
      try { const m = musicas.adicionar(p); ctx.emit("chegou", m); ctx.host.focus(); } catch (e) { ctx.log("download", e); }
    });
    return true;
  });
  ctx.handle("resultado", (id, r) => {
    const t = treino[id] || { vezes: 0, melhor: null };
    const pct = Math.max(0, Math.min(100, Math.round(r.pct))), vel = Math.round(r.vel);
    t.vezes++; t.ultimo = Date.now();
    // melhor: a mais rápida entre as que passaram de 80%; antes disso, a de maior acerto
    const nota = (x) => (x.pct >= 80 ? 1000 + x.vel * 2 : 0) + x.pct;
    let recorde = false;
    if (r.inteira && (!t.melhor || nota({ pct, vel }) > nota(t.melhor))) { recorde = !!t.melhor; t.melhor = { pct, vel }; }
    treino[id] = t; writeJson(TREINO, treino);
    return { treino: t, recorde };
  });

  ctx.handle("tool:guitar_progress", () => ({
    tuning_low_to_high_midi: [...cfg.afinacao].reverse(),
    songs: musicas.lista().map((m) => ({ title: m.titulo, artist: m.artista, best: (treino[m.id] || {}).melhor || null, last: treino[m.id] ? new Date(treino[m.id].ultimo).toISOString() : null })),
    lessons: Object.entries(treino).filter(([k]) => k.startsWith("aula:")).map(([k, t]) => ({ id: k.slice(5), best: t.melhor, last: new Date(t.ultimo).toISOString() })),
  }));
};
