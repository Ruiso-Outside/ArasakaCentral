// Tempo de trabalho: horas por projeto e por programa. Módulo da Central.
// Tudo fica neste PC. Só conta depois que a pessoa aperta "Começar a contar".
const fs = require("fs");
const path = require("path");
const { readJson, writeJson } = require("./safe-file");
const { criarContagem, chaveDia, DIA } = require("./contagem");
const { vigiarJanela } = require("./janela");
const R = require("./relatorio");

const MIN = 60000;
// jogos já têm o tempo contado no app Jogos; motores e ferramentas que moram nas mesmas pastas são trabalho
const JOGO = /\\(steamapps\\common|xboxgames|riot games|gog galaxy\\games|gog games|ubisoft game launcher\\games|ea games|rockstar games)\\|\\epic games\\(?!launcher\\|ue_)/i;
const FERRAMENTA = /\\(blender|aseprite|godot[^\\]*|krita|gamemaker[^\\]*|rpg maker[^\\]*|substance[^\\]*|obs[ -]studio|spriter?[^\\]*|pyxel edit|unity[^\\]*|unreal[^\\]*)\\/i;
const ANONIMA = /\b(inprivate|incognito|private browsing)\b|an[oôó]nima|navega[cç][aã]o privativa|navega[cç][aã]o privada/i;
const FORA = new Set(["lockapp.exe", "logonui.exe", "screenclippinghost.exe"]); // tela bloqueada
const CORES = 8;

const ehJogo = (exe) => JOGO.test(exe) && !FERRAMENTA.test(exe);
// "(3) Caixa de entrada", "● main.js" e "45% concluído" são a mesma janela o tempo todo
const limpar = (t) => String(t || "").replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, "").replace(/^\s*(?:\(\d+\+?\)|[●•*○◌⠀-⣿✳-✽])\s*/u, "").replace(/\d+(?:[.,]\d+)?\s?%/g, "").replace(/\s+/g, " ").trim().slice(0, 200);
const lista = (v, n = 40) => [...new Set((Array.isArray(v) ? v : String(v || "").split(",")).map((x) => String(x).trim()).filter(Boolean))].slice(0, n);

exports.activate = async (ctx) => {
  const t = ctx.t || ((s, ...v) => s.replace(/\{(\d+)\}/g, (_, i) => v[i]));
  const CONFIG = path.join(ctx.dataDir, "config.json"), APPS = path.join(ctx.dataDir, "programas.json"), MANUAL = path.join(ctx.dataDir, "manual.json");
  const cfg = { ligado: false, limite: 5, titulos: true, fundo: true, projetos: [], modos: {}, fixo: null, pausa: null, ...readJson(CONFIG, {}) };
  const apps = readJson(APPS, {});
  let manuais = readJson(MANUAL, []);
  const contagem = criarContagem({ dir: ctx.dataDir });
  const salvarCfg = () => writeJson(CONFIG, cfg, 1);

  const modo = (app) => cfg.modos[app] || (apps[app] && apps[app].jogo ? "fora" : "normal");
  const conta = (app) => !app || modo(app) !== "fora";
  const projeto = (id) => { const p = cfg.projetos.find((x) => x.id === id); if (!p) throw new Error("Esse projeto não existe mais"); return p; };
  const nomeApp = (a) => (a ? (apps[a] && apps[a].nome) || a.replace(/\.exe$/, "") : t("Adicionado à mão"));

  // ------------------------------------------------------------ contar
  let agora = { estado: "parado" }, classificar = R.criarClassificador(cfg.projetos), ultimoUso = Date.now();
  function anunciar(novo) {
    if (JSON.stringify(novo) === JSON.stringify(agora)) return;
    agora = novo; ctx.emit("agora", agora);
  }
  const leitor = vigiarJanela({
    log: ctx.log,
    aoParar: () => { contagem.parar(); anunciar({ estado: "erro" }); }, // tenta de novo sozinho; a tela avisa enquanto isso
    aoConhecer: (m) => {
      const id = path.win32.basename(m.novo).toLowerCase();
      apps[id] = { nome: String(m.nome || "").slice(0, 80) || (apps[id] || {}).nome || path.win32.basename(m.novo).replace(/\.exe$/i, ""), icone: m.icone || (apps[id] || {}).icone || "", jogo: ehJogo(m.novo) };
      writeJson(APPS, apps);
      ctx.emit("programas", estado().programas);
    },
    aoVer: (m) => ver(m, Date.now()),
  });
  function ver(m, hora) {
    const hoje = chaveDia(hora);
    if (cfg.pausa && cfg.pausa !== hoje) { cfg.pausa = null; salvarCfg(); ctx.emit("estado", estado()); } // pausa esquecida acaba no dia seguinte
    const id = path.win32.basename(m.exe || "").toLowerCase();
    const limite = cfg.limite * MIN;
    if (cfg.pausa) { contagem.ver({ app: "", parado: 0 }, hora, limite); return anunciar({ estado: "pausado" }); }
    if (!id || FORA.has(id)) { contagem.ver({ app: "", parado: m.parado }, hora, limite); return anunciar({ estado: "ausente" }); }
    if (!conta(id)) { contagem.ver({ app: "", parado: 0 }, hora, limite); return anunciar({ estado: "fora", app: id }); }
    if (cfg.fixo && hora - ultimoUso > 3 * 60 * MIN) { cfg.fixo = null; salvarCfg(); ctx.emit("estado", estado()); } // fixou e foi embora
    const x = { app: id, tit: cfg.titulos && !ANONIMA.test(m.titulo) ? limpar(m.titulo) : "", p: cfg.fixo || "", sempre: modo(id) === "sempre", parado: m.parado };
    if (!contagem.ver(x, hora, limite)) return anunciar({ estado: "ausente" });
    ultimoUso = hora;
    anunciar({ estado: "contando", app: id, p: classificar(x) });
  }
  const relogio = setInterval(() => { try { contagem.salvar(); } catch (e) { ctx.log("salvar", e); } }, MIN);
  function aplicar() {
    if (cfg.ligado) leitor.ligar(); else { leitor.desligar(); contagem.parar(); contagem.salvar(); anunciar({ estado: "parado" }); }
    ctx.host.keepAlive(cfg.ligado && cfg.fundo, "Contando o tempo de trabalho");
  }
  ctx.onStop(() => { clearInterval(relogio); leitor.desligar(); contagem.salvar(); });

  // ------------------------------------------------------------ tela
  function estado() {
    return { ligado: cfg.ligado, limite: cfg.limite, titulos: cfg.titulos, fundo: cfg.fundo, fixo: cfg.fixo, pausado: !!cfg.pausa, projetos: cfg.projetos, hoje: chaveDia(Date.now()), agora,
      programas: Object.fromEntries(Object.entries(apps).map(([id, a]) => [id, { ...a, modo: modo(id) }])) };
  }
  const mudou = () => { salvarCfg(); classificar = R.criarClassificador(cfg.projetos); const e = estado(); ctx.emit("estado", e); return e; };
  function relatorio(de, ate) {
    if (!DIA.test(de) || !DIA.test(ate) || ate < de) throw new Error("Período inválido");
    return R.montar({ de, ate, dia: contagem.dia, manuais, projetos: cfg.projetos, conta });
  }
  ctx.handle("estado", async () => ({ ...estado(), comWindows: await Promise.resolve(ctx.host.getStartWithWindows()).catch(() => null) }));
  ctx.handle("relatorio", relatorio);
  ctx.handle("ligar", (sim) => { cfg.ligado = !!sim; cfg.pausa = null; ultimoUso = Date.now(); aplicar(); return mudou(); });
  ctx.handle("pausar", (sim) => { cfg.pausa = sim ? chaveDia(Date.now()) : null; if (sim) { contagem.parar(); contagem.salvar(); anunciar({ estado: "pausado" }); } return mudou(); });
  ctx.handle("fixar", (id) => { cfg.fixo = id ? projeto(id).id : null; ultimoUso = Date.now(); return mudou(); });
  ctx.handle("ajustar", async (m = {}) => {
    if ("limite" in m) cfg.limite = Math.max(1, Math.min(120, Math.round(Number(m.limite)) || 5));
    for (const k of ["titulos", "fundo"]) if (k in m) cfg[k] = !!m[k];
    if ("comWindows" in m) await ctx.host.setStartWithWindows(!!m.comWindows);
    aplicar();
    return { ...mudou(), ...("comWindows" in m ? { comWindows: !!m.comWindows } : {}) };
  });
  ctx.handle("modo", (app, m) => { if (!apps[app] || !["normal", "sempre", "fora"].includes(m)) throw new Error("Programa desconhecido"); cfg.modos[app] = m; return mudou(); });

  const corLivre = () => { for (let c = 1; c <= CORES; c++) if (!cfg.projetos.some((p) => p.cor === c)) return c; return 0; };
  function salvarProjeto(p) {
    const nome = String(p.nome || "").trim().slice(0, 60);
    if (!nome) throw new Error("Dê um nome ao projeto");
    if (cfg.projetos.some((x) => x.id !== p.id && R.simples(x.nome) === R.simples(nome))) throw new Error("Já existe um projeto com esse nome");
    const i = cfg.projetos.findIndex((x) => x.id === p.id);
    const cor = Number.isInteger(p.cor) && p.cor >= 0 && p.cor <= CORES ? p.cor : i >= 0 ? cfg.projetos[i].cor : corLivre();
    const v = { id: i >= 0 ? p.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nome, cor, palavras: lista(p.palavras), programas: lista(p.programas, 200).filter((a) => apps[a]) };
    // cada programa e cada palavra levam a um projeto só: vale o último pedido
    const w = new Set(v.palavras.map(R.simples)), a = new Set(v.programas);
    for (const o of cfg.projetos) if (o.id !== v.id) { o.palavras = o.palavras.filter((x) => !w.has(R.simples(x))); o.programas = o.programas.filter((x) => !a.has(x)); }
    if (i >= 0) cfg.projetos[i] = v; else cfg.projetos.push(v);
    return v;
  }
  ctx.handle("salvar-projeto", (p) => { salvarProjeto(p || {}); return mudou(); });
  ctx.handle("excluir-projeto", (id) => { cfg.projetos = cfg.projetos.filter((p) => p.id !== id); if (cfg.fixo === id) cfg.fixo = null; return mudou(); });
  // "Pôr num projeto": acrescenta uma regra ao projeto escolhido, ou cria o projeto com ela
  ctx.handle("regra", ({ id, nome, palavra, programa } = {}) => {
    const p = id ? structuredClone(projeto(id)) : { nome, palavras: [], programas: [] };
    if (palavra) p.palavras.push(String(palavra).replace(/,/g, " ").replace(/\s+/g, " ").trim()); else if (programa) p.programas.push(programa); else throw new Error("Escreva um texto que aparece no título");
    salvarProjeto(p); return mudou();
  });
  ctx.handle("adicionar", ({ p, dia, minutos, nota } = {}) => {
    const ms = Math.round(Number(minutos)) * MIN;
    if (!DIA.test(dia) || dia > chaveDia(Date.now())) throw new Error("Escolha um dia até hoje");
    if (!(ms > 0 && ms <= 24 * 60 * MIN)) throw new Error("Diga quanto tempo foi, até 24 horas");
    if (p) projeto(p);
    manuais.push({ id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), dia, ms, p: p || "", nota: String(nota || "").trim().slice(0, 120) });
    writeJson(MANUAL, manuais); return true;
  });
  ctx.handle("tirar-manual", (id) => { manuais = manuais.filter((m) => m.id !== id); writeJson(MANUAL, manuais); return true; });
  ctx.handle("exportar", async (de, ate) => {
    const r = relatorio(de, ate);
    const f = await ctx.host.saveDialog({ title: "Salvar as horas", defaultPath: `${t("horas")}-${de === ate ? de : de + "_" + ate}.csv`, filters: [{ name: "Planilha CSV", extensions: ["csv"] }] });
    if (!f) return null;
    fs.writeFileSync(f, R.csv(r, { nomeProjeto: (p) => (p ? projeto(p).nome : t("Sem projeto")), nomePrograma: nomeApp, titulos: [t("Dia"), t("Projeto"), t("Programa"), t("Horas")] }));
    return f;
  });
  ctx.handle("mostrar", (f) => ctx.host.showItem(String(f)));
  ctx.handle("apagar-tudo", () => {
    contagem.apagarTudo(); manuais = [];
    for (const f of [MANUAL, MANUAL + ".bak"]) fs.rmSync(f, { force: true });
    return true;
  });

  // ------------------------------------------------------------ ferramentas para a IA (só leitura, sem títulos de janelas)
  const horas = (ms) => Math.round(ms / 36000) / 100;
  ctx.handle("tool:work_time_report", (a = {}) => {
    const de = a.from || chaveDia(Date.now()), r = relatorio(de, a.to || de);
    return { from: r.de, to: r.ate, counting: cfg.ligado, total_hours: horas(r.total), projects: r.projetos.map((g) => ({ project: g.id ? projeto(g.id).nome : "Sem projeto", hours: horas(g.ms) })),
      programs: r.programas.slice(0, 30).map((g) => ({ program: nomeApp(g.id), hours: horas(g.ms) })), days: r.dias.filter((d) => d.ms).map((d) => ({ day: d.dia, hours: horas(d.ms) })) };
  });
  ctx.handle("tool:work_time_now", () => {
    const hoje = chaveDia(Date.now());
    return { counting: agora.estado === "contando", state: agora.estado, project: agora.p ? projeto(agora.p).nome : null, program: agora.app ? nomeApp(agora.app) : null, today_hours: horas(relatorio(hoje, hoje).total) };
  });

  aplicar();
};
exports.partes = { ehJogo, limpar, ANONIMA };
