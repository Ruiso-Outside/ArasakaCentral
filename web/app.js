// Interface da Central: Início, Loja, Configurações, módulos e paleta de comandos (Ctrl+K). A tela Mídia fica em media.js.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dec1 = (v) => v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); // vírgula ou ponto, conforme o idioma
const mb = (n) => (n >= 1073741824 ? dec1(n / 1073741824) + " GB" : dec1(n / 1048576) + " MB");
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }) : "");
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const ls = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } } };

let snap = { apps: [], settings: {}, modules: [] };
// Hub no Linux: textos e opções do sistema (a versão Linux fica em português)
let LINUX = /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);
let view = "home";
let storeFilter = "all";
let storeQuery = "";
let drawerId = null;
// quem prefere tudo parado (também vale para quem tinha desligado os efeitos do visual antigo)
let calm = ls.get("calm", localStorage.getItem("cy-fx") === "off");
let spots = ls.get("spots", {}); // lanternas que a pessoa mudou de lugar no lago: id -> { x, y } em frações
const lit = new Set(); // recém-instalados: acendem com brilho na primeira vez que aparecem
const jobs = {}; // id -> { phase, pct, text }

// ------------------------------------------------------------------ dados
async function load() {
  const r = await hub.snapshot();
  if (!r.ok) return toast(r.error, "err");
  snap = r.data;
  if (modOf() && !(snap.modules || []).some((m) => m.id === modOf())) { view = "home"; hub.closeModule(); }
  for (const a of snap.apps) { if (a.job) jobs[a.id] = a.job; else if (jobs[a.id] && !jobs[a.id].local) delete jobs[a.id]; }
  render();
}
hub.onChanged(load);
hub.onOpenModule((id) => openModule(id));
hub.onProgress((p) => { jobs[p.id] = p; updateJobUi(p.id); });
hub.onSelfProgress((p) => { const el = $("#hubUpdate .progress > i"); if (el) el.style.width = Math.round((p || 0) * 100) + "%"; });
hub.onShortcut((k) => shortcut(k));

const app = (id) => snap.apps.find((a) => a.id === id);
const st = (a) => a.status || {};
const installedModules = () => (snap.modules || []).map((m) => ({ ...m, cat: app(m.id), name: (app(m.id) && app(m.id).name) || m.name })).filter((m) => m.cat || m.name);
const iconOf = (a, m) => { const inst = m || (a && (snap.modules || []).find((x) => x.id === a.id)); return (inst && inst.icon) || (a && a.iconUrl) || null; };
const metaOf = (a, m) => Lanterns.meta((a || m).id, (a || m).accent);
// lanterna de um app ou módulo: figura do catálogo da Central ou, nos que a pessoa adicionou, o ícone próprio (ou a inicial)
function lantern(a, m, on = true) {
  const t = metaOf(a, m), img = t.glyph ? null : iconOf(a, m), name = (a || m).name || "?";
  return `<span class="lan ${on ? "on" : "off"}" style="--c:${t.color};--cy:${Lanterns.BODY[t.shape].cy}">${Lanterns.svg(t, { lit: on })}${t.glyph ? `<i class="i i-${t.glyph}"></i>` : img ? `<img src="${esc(img)}" alt="">` : `<b data-noi18n>${esc(name[0])}</b>`}</span>`;
}

const STORE_KIND = { module: ["puzzle", "Módulo"], app: ["app-window", "App"], theme: ["palette", "Tema"] };
const kindBadge = (a) => { const [ic, n] = STORE_KIND[a.kind] || STORE_KIND.app; return `<i class="i i-${ic}"></i>${n}`; };
const canOpen = (a) => a.kind === "module" || (a.kind === "app" && !(a.install.type === "script" && !a.install.launch));
// Temas: "supports": [{ "id": "zorin", "name": "Zorin OS", "versions": ["17", "18"] }]; compara com o os-release
const supportsText = (a) => (a.supports || []).map((x) => x.name + (x.versions && x.versions.length ? " " + x.versions.join(" / ") : "")).join(" · ");
function compat(a) {
  const sys = snap.system || {};
  if (!a.supports || !a.supports.length || !sys.id) return null;
  const ids = [sys.id, ...(sys.like || [])];
  const hit = a.supports.find((x) => ids.includes(x.id));
  if (!hit) return false;
  return !hit.versions || !hit.versions.length || hit.versions.includes(String(sys.versionId).split(".")[0]) || hit.versions.includes(String(sys.versionId));
}
const compatBadge = (a) => { const c = compat(a); return c == null ? "" : c ? `<span class="badge ok"><i class="i i-check"></i>seu sistema</span>` : `<span class="badge warn">não testado no seu sistema</span>`; };

function stateOf(a) {
  const s = st(a);
  if (jobs[a.id]) return "busy";
  if (!a.status) return "loading";
  if (s.installed && s.updateAvailable) return "update";
  if (s.installed) return "installed";
  return "available";
}

// ------------------------------------------------------------------ ações
async function act(kind, id, opts = {}) {
  const a = app(id);
  if (kind === "install" || kind === "update") {
    jobs[id] = { phase: "start", pct: null, text: "Preparando...", local: true };
    render();
    const r = await hub.install(id, opts);
    delete jobs[id];
    if (!r.ok && r.code === "RUNNING") {
      if (await confirmBox(`${a.name} está aberto`, `Para ${kind === "update" ? "atualizar" : "reinstalar"}, o ${esc(a.name)} precisa ser fechado. Fechar agora e continuar?`, "Fechar e continuar"))
        return act(kind, id, { closeIfRunning: true });
      return load();
    }
    if (r.ok && a.kind === "module" && kind === "install") lit.add(id);
    if (r.ok) toast(`${a.name} ${kind === "update" ? "atualizado" : "instalado"} · v${r.data.version}`, "ok");
    else if (r.error !== "Cancelado") toast(r.error, "err");
    return load();
  }
  if (kind === "rollback") {
    const prev = a.previous && a.previous.version;
    if (!(await confirmBox(`Voltar o ${esc(a.name)} para a v${esc(prev)}?`, `A versão instalada agora (v${esc(st(a).version || "?")}) fica guardada, para dar para desfazer. A Central não oferece de novo esta atualização até sair uma mais nova.${a.install.type === "script" && a.install.terminal ? "<br>O instalador abre num terminal e pode pedir a sua senha." : ""}`, "Voltar")))
      return;
    jobs[id] = { phase: "apply", pct: null, text: "Voltando...", local: true };
    render();
    let r = await hub.rollback(id, opts);
    if (!r.ok && r.code === "RUNNING") {
      delete jobs[id];
      if (!(await confirmBox(`${a.name} está aberto`, `Fechar o ${esc(a.name)} e continuar?`, "Fechar e continuar"))) return load();
      return act("rollback", id, { closeIfRunning: true });
    }
    delete jobs[id];
    if (r.ok) toast(`${a.name} voltou para a v${r.data.version}`, "ok"); else if (r.error !== "Cancelado") toast(r.error, "err");
    return load();
  }
  if (kind === "report") return reportBox(id);
  if (kind === "launch" && a.kind === "module") return openModule(id);
  if (kind === "launch") {
    const r = await hub.launch(id);
    if (!r.ok) toast(r.error, "err"); else toast(`Abrindo ${a.name}...`);
    return;
  }
  if (kind === "uninstall") {
    const portable = a.install.type === "portable";
    const ok = await confirmBox(`Desinstalar ${a.name}?`,
      a.kind === "module" ? "O módulo vai para a Lixeira. Os dados dele (configurações e arquivos salvos) continuam no PC."
      : portable ? `A pasta <code>${esc(st(a).dir)}</code> vai para a Lixeira (dá para recuperar).${a.install.selfUpdating ? " Seus dados (modelos, conversas...) ficam na pasta de dados do app e não são apagados." : ""}`
        : `O desinstalador do ${esc(a.name)} será executado.${a.install.type === "script" && (a.install.uninstallTerminal ?? a.install.terminal) ? "<br>Ele abre num terminal e pode pedir a sua senha." : ""}`, "Desinstalar", true);
    if (!ok) return;
    jobs[id] = { phase: "uninstall", pct: null, text: "Desinstalando...", local: true };
    render();
    let r = await hub.uninstall(id, opts);
    if (!r.ok && r.code === "RUNNING") {
      delete jobs[id];
      if (!(await confirmBox(`${a.name} está aberto`, `Fechar o ${esc(a.name)} e continuar?`, "Fechar e continuar"))) return load();
      jobs[id] = { phase: "uninstall", pct: null, text: "Desinstalando...", local: true };
      render();
      r = await hub.uninstall(id, { closeIfRunning: true });
    }
    delete jobs[id];
    if (r.ok) toast(`${a.name} desinstalado`, "ok"); else toast(r.error, "err");
    return load();
  }
  const simple = { cancel: hub.cancel, folder: hub.openFolder, locate: hub.locate, forget: hub.forget, removeCustom: hub.removeCustom, restartModule: hub.restartModule };
  if (kind === "removeCustom" && !(await confirmBox(`Remover ${a.name} da Loja?`, "O app sai da lista da Central. Se estiver instalado, os arquivos continuam no PC.", "Remover", true))) return;
  const r = await simple[kind](id);
  if (!r.ok) toast(r.error, "err");
  if (kind === "removeCustom") closeDrawer();
  if (kind === "locate" && r.ok && r.data) toast(`${a.name} encontrado`, "ok");
  if (kind === "restartModule" && r.ok) toast(`${a.name} reiniciado`, "ok");
  load();
}

async function updateAll() {
  for (const a of snap.apps.filter((x) => st(x).updateAvailable && !jobs[x.id])) await act("update", a.id);
}
async function checkUpdates() {
  toast("Verificando atualizações...");
  const r = await hub.refresh(true);
  if (!r.ok) return toast(r.error, "err");
  await load();
  const n = snap.apps.filter((a) => st(a).updateAvailable).length;
  toast(n === 1 ? "1 atualização disponível" : n ? `${n} atualizações disponíveis` : "Tudo atualizado", n ? "" : "ok");
}

// ------------------------------------------------------------------ navegação
const modOf = () => (view.startsWith("module:") ? view.slice(7) : null);

function go(v) {
  if (modOf() && !String(v).startsWith("module:")) hub.closeModule();
  view = v;
  closeDrawer();
  render(true);
}

async function openModule(id, from) {
  stopMediaPlayer();
  if (from) bloom(from, id);
  view = "module:" + id;
  closeDrawer();
  render(true);
  const r = await hub.openModule(id);
  if (!r.ok) { toast(r.error, "err"); view = "home"; render(true); }
}
// a luz da lanterna se abre enquanto o módulo entra
function bloom(el, id) {
  if (calm) return;
  const b = document.createElement("div"), q = (el.querySelector(".lan") || el).getBoundingClientRect();
  b.className = "bloom";
  b.style.cssText = `left:${q.x + q.width / 2}px;top:${q.y + q.height / 2}px;--c:${metaOf(app(id), { id }).color}`;
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 520);
}

function setCalm(on) {
  calm = on;
  ls.set("calm", on);
  document.body.classList.toggle("calm", on);
  Lake.play();
}

function shortcut(k) {
  if (k === "k") return openPalette();
  if (k === ",") return go("settings");
  const mods = installedModules();
  const m = mods[Number(k) - 1];
  if (m) openModule(m.id);
}

// ------------------------------------------------------------------ render
function render(fresh) {
  renderSide();
  const main = $("#main");
  const mid = modOf();
  if (mid) {
    const m = (snap.modules || []).find((x) => x.id === mid);
    const a = app(mid);
    main.innerHTML = `<div class="mod-loading"><div class="box">${a || m ? lantern(a, m) : `<div class="spin"></div>`}
      <span>Abrindo ${esc((a && a.name) || (m && m.name) || "módulo")}...</span></div></div>`;
    return;
  }
  if (view !== "home") Lake.stop();
  const scroll = fresh ? 0 : main.scrollTop;
  if (view === "home") renderHome(main);
  else if (view === "store") renderStore(main);
  else if (view === "media") renderMedia(main);
  else if (view === "settings") renderSettings(main);
  else if (view === "dev") renderDev(main);
  if (fresh) main.firstElementChild?.classList.add("p-enter");
  main.scrollTop = scroll;
  if (drawerId) renderDrawer();
}

function renderSide() {
  $("#navDev").hidden = !(snap.settings && snap.settings.devMode);
  $$(".bar [data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  const updates = snap.apps.filter((a) => st(a).updateAvailable).length;
  $("#updCount").hidden = !updates;
  $("#updCount").textContent = updates;
  const mods = installedModules();
  const cur = modOf();
  const STATE = { running: "Funcionando", starting: "Iniciando", crashed: "Parou", stopped: "Parado" };
  $("#modNav").innerHTML = mods.map((m, i) => {
    // o fio pende: mais baixo no meio
    const u = (i + 1) / (mods.length + 1), y = 4 + 32 * u * (1 - u);
    return `<button class="hang ${m.id === cur ? "active" : ""}" data-mod="${esc(m.id)}" style="--y:${y.toFixed(1)};--c:${metaOf(m.cat, m).color}" title="${esc(m.name)}${i < 9 ? ` (Ctrl+${i + 1})` : ""}" ${m.id === cur ? `aria-current="page"` : ""}>
      <span class="swing">${lantern(m.cat, m, m.state === "running" || m.state === "starting")}<span class="nm" data-noi18n>${esc(shortName(m.name))}</span></span>${m.state === "crashed" ? `<i class="warn" title="${esc(m.error || STATE.crashed)}"></i>` : ""}</button>`;
  }).join("");
  drawCord();
  $("#modNav .hang.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  renderHubUpdate();
}

const shortName = (n) => String(n).replace(/^(Arasaka|Piphin) /, "");
function drawCord() {
  const box = $(".string"), n = $$("#modNav .hang").length;
  box.style.setProperty("--gap", Math.max(31, Math.min(46, (box.clientWidth - 40) / (n || 1))).toFixed(1) + "px"); // aperta as lanternas antes de precisar rolar
  box.classList.toggle("over", box.scrollWidth > box.clientWidth + 2);
  const w = $(".string-in").clientWidth;
  $("#cord path").setAttribute("d", `M0 4Q${w / 2} 20 ${w} 4`);
}

function renderHubUpdate() {
  const box = $("#hubUpdate");
  const u = snap.hubUpdate;
  if (!u) { box.innerHTML = ""; box.dataset.k = ""; return; }
  const key = `${u.version}|${u.ready}|${u.error || ""}`;
  if (box.dataset.k === key) return;
  box.dataset.k = key;
  if (u.ready) {
    box.innerHTML = `<div class="hub-update"><i class="i i-sparkles"></i><span class="hu-text"><b>Central v${esc(u.version)}</b> pronto</span>
      <button class="btn primary sm" id="btnSelf" title="Reiniciar e atualizar"><i class="i i-refresh-cw"></i><span>Reiniciar agora</span></button></div>`;
    $("#btnSelf").onclick = async () => { const r = await hub.selfRestart(); if (!r.ok) toast(r.error, "err"); };
  } else if (u.error) {
    box.innerHTML = `<div class="hub-update"><i class="i i-triangle-alert"></i><span class="hu-text">Falha ao baixar a Central v${esc(u.version)}</span>
      <button class="btn sm" id="btnSelf"><i class="i i-rotate-ccw"></i><span>Tentar de novo</span></button></div>`;
    $("#btnSelf").onclick = () => { box.dataset.k = ""; hub.selfCheck().then(load); };
  } else {
    box.innerHTML = `<div class="hub-update"><i class="i i-download"></i><span class="hu-text">Baixando a Central v${esc(u.version)}...</span>
      <div class="progress"><i style="width:${Math.round((u.pct || 0) * 100)}%"></i></div></div>`;
  }
}

// ------------------------------------------------------------------ Início
let pulseData = null;
let pulseTimer = null;

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

const lakeCanvas = document.createElement("canvas"); // um só para a vida toda: redesenhar a tela não pisca o lago

// onde cada lanterna boia: fileiras da linha do horizonte até perto da gente (as de longe são menores)
function floatSpots(mods, W, H) {
  const hy = H * Lake.HORIZON, near = H - 86, far = hy + 58, n = mods.length;
  const per = Math.max(3, Math.floor((W - 70) / 136));
  const rows = lakeRows(n, W);
  const scale = (y) => .74 + .36 * Math.max(0, Math.min(1, (y - far) / Math.max(1, near - far)));
  const out = new Map();
  let i = 0;
  for (let r = 0; r < rows; r++) {
    const left = n - i, count = Math.floor(left / (rows - r)); // as de trás levam menos
    const y = rows === 1 ? (far + near) / 2 + 24 : far + (near - far) * (r / (rows - 1));
    const gap = Math.min((W - 70) / count, Math.max(215, W * .175)), shift = rows > 1 ? (r % 2 ? 1 : -1) * Math.min(gap * .2, (W - 70 - gap * (count - 1) - 132) / 2) : 0;
    for (let k = 0; k < count; k++, i++) {
      const wob = Math.sin(i * 12.9898) * 43758.5453, j = wob - Math.floor(wob) - .5; // irregular, mas sempre igual
      out.set(mods[i].id, { x: W / 2 + (k - (count - 1) / 2) * gap + Math.max(0, shift ? shift : 0) + (shift < 0 ? shift : 0), y: y + j * 14 });
    }
  }
  for (const [id, p] of Object.entries(spots)) if (out.has(id)) out.set(id, { x: p.x * W, y: Math.max(far - 10, p.y * H) });
  for (const p of out.values()) { p.x = Math.max(66, Math.min(W - 66, p.x)); p.y = Math.min(near + 6, p.y); p.s = scale(p.y); }
  return { spots: out, scale, far: far - 10, near: near + 6, size: Math.min((n > 12 ? 82 : n > 6 ? 94 : 110) * Math.max(.9, Math.min(1.35, W / 1280)), rows > 1 ? ((near - far) / (rows - 1) - 44) / 1.08 : 200) };
}
const lakeRows = (n, W) => Math.max(Math.ceil(n / Math.max(3, Math.floor((W - 70) / 136))), n > 11 ? 3 : n > 4 ? 2 : 1);
// altura em que as fileiras não encostam uma na outra
const lakeHeight = (n, W, room) => Math.max(500, room, Math.round(((lakeRows(n, W) - 1) * 128 + 144) / (1 - Lake.HORIZON)));

function renderHome(main) {
  const mods = installedModules();
  const notInstalled = snap.apps.filter((a) => a.kind === "module" && !st(a).installed && !jobs[a.id]);
  const busy = snap.apps.filter((a) => jobs[a.id]);
  const apps = snap.apps.filter((a) => a.kind === "app" && st(a).installed);
  const updates = snap.apps.filter((a) => st(a).updateAvailable);
  const date = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const p = pulseData;
  const W = main.clientWidth, H = lakeHeight(mods.length, W, main.clientHeight - 34);
  const banner = blockedBanner();
  main.innerHTML = `<div class="home">
    <section class="lake" id="lake" style="height:${H}px">
      <div class="sky"><div><h1><em><span>${greeting()}</span>${p ? `, <span data-noi18n>${esc(p.user)}</span>` : ""}</em></h1><p>${esc(date.charAt(0).toUpperCase() + date.slice(1))}</p></div>
        <dl class="pulse"><div><dt>CPU</dt><dd id="pCpu"></dd></div><div><dt>Memória</dt><dd id="pRam"></dd></div><div><dt>Ligado há</dt><dd id="pUp"></dd></div></dl></div>
      ${mods.length ? "" : `<div class="first">${Lanterns.svg({ shape: "globo", color: "#ffb454" }, { lit: false }).replace("<svg ", '<svg width="110" height="132" ')}
        <h2>Acenda a sua primeira lanterna</h2><p>Cada ferramenta é um módulo que roda aqui dentro. Instale só o que você usa.</p>
        <button class="btn primary lg" data-goto="store"><i class="i i-store"></i>Abrir a Loja</button></div>`}
      ${mods.some((m) => spots[m.id]) ? `<button class="btn sm ghost tidy" data-tidy="1"><i class="i i-rotate-ccw"></i>Arrumar as lanternas</button>` : ""}
    </section>
    ${banner ? `<div class="zone">${banner}</div>` : ""}
    <div class="shore">
      ${busy.length ? `<div class="p-section">Em andamento</div><div class="goods">${busy.map(good).join("")}</div>` : ""}
      ${homeRecent()}
      <div class="home-cols">
        <section><div class="card-title"><span>Atualizações</span>
          ${updates.length ? `<button class="btn sm primary" data-act-all="1"><i class="i i-download"></i>Atualizar tudo</button>` : `<button class="btn sm ghost" data-check="1"><i class="i i-refresh-cw"></i>Verificar</button>`}</div>
          ${updates.length ? updates.map((a) => `<div class="list-item">${lantern(a)}<div class="t"><b data-noi18n>${esc(a.name)}</b>
            <span>v${esc(st(a).version)} → v${esc(st(a).latest.version)}</span></div>${primaryButton(a, true)}</div>`).join("")
            : `<div class="row muted"><i class="i i-circle-check" style="color:var(--p-ok)"></i>Tudo em dia.</div>`}
          ${apps.length ? `<div class="p-section">Apps separados</div>${apps.map((a) => `<div class="list-item">${lantern(a)}
            <div class="t"><b data-noi18n>${esc(a.name)}</b><span>v${esc(st(a).version || "?")} · fora da Central</span></div><button class="btn sm" data-act="launch" data-id="${esc(a.id)}"><i class="i i-external-link"></i>Abrir</button></div>`).join("")}` : ""}
        </section>
        <section><div class="card-title"><span>Atalhos</span></div>
          <div class="tips">
            <div><span>Pesquisar e executar</span><span><kbd>Ctrl</kbd><kbd>K</kbd></span></div>
            <div><span>Ir para um módulo</span><span><kbd>Ctrl</kbd><kbd>1</kbd>…<kbd>9</kbd></span></div>
            <div><span>Configurações</span><span><kbd>Ctrl</kbd><kbd>,</kbd></span></div>
            ${mods.length ? `<div><span>Mudar uma lanterna de lugar</span><span>arraste</span></div>` : ""}
            ${mods.some((m) => m.id === "llm-local") ? `<div><span>Pergunta rápida da IA</span><span><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>Espaço</kbd></span></div>` : ""}
            ${mods.some((m) => m.id === "infohardware") ? `<div><span>Overlay de jogo</span><span><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>O</kbd></span></div>` : ""}
            ${mods.some((m) => m.id === "macro") ? `<div><span>Parar todas as macros</span><span><kbd>F12</kbd></span></div>` : ""}
          </div></section>
      </div>
      ${notInstalled.length ? `<div class="p-section">Esperando para acender</div><div class="goods">${notInstalled.map(good).join("")}</div>` : ""}
    </div>
  </div>`;
  const lake = $("#lake");
  lake.prepend(lakeCanvas);
  placeFloats(lake, mods, W, H);
  Lake.mount(lakeCanvas);
  showPulse();
  startPulse();
  watchThumbs(main);
}

function placeFloats(lake, mods, W, H) {
  const lay = floatSpots(mods, W, H), t = performance.now() / 1000;
  $$(".float", lake).forEach((x) => x.remove());
  const TXT = { starting: "iniciando", crashed: "parou", stopped: "parado" };
  mods.forEach((m, i) => {
    const p = lay.spots.get(m.id), meta = metaOf(m.cat, m), on = m.state === "running" || m.state === "starting";
    const el = document.createElement("button"), upd = m.cat && st(m.cat).updateAvailable;
    el.className = `float ${m.state === "starting" ? "starting" : ""} ${lit.has(m.id) ? "lit" : ""}`;
    el.dataset.mod = m.id;
    el.style.cssText = `left:${p.x}px;top:${p.y}px;--s:${p.s.toFixed(3)};--sz:${(lay.size * p.s).toFixed(1)}px;--c:${meta.color}`;
    if (m.error) el.title = m.error; else if (m.keepAlive) el.title = "Continua funcionando com a janela fechada";
    el.innerHTML = `<span class="bob" style="animation-delay:-${((t + i * 1.37) % 6).toFixed(2)}s">${lantern(m.cat, m, on)}</span>
      <span class="lb"><span data-noi18n>${esc(shortName(m.name))}</span>${TXT[m.state] ? `<small class="${m.state === "crashed" ? "err" : ""}">${TXT[m.state]}</small>` : upd ? `<small class="new">versão nova</small>` : meta.what ? `<small>${esc(meta.what)}</small>` : ""}</span>`;
    lake.appendChild(el);
    dragFloat(el, m.id, lay, W, H, mods);
    lit.delete(m.id);
  });
  reflectFloats(lake);
}
const reflectFloats = (lake) => Lake.reflect($$(".float", lake).map((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) + 4, s: parseFloat(el.style.getPropertyValue("--s")),
  color: el.style.getPropertyValue("--c").trim(), lit: !!$(".lan.on", el) })));

// arrastar uma lanterna: ela cresce ao chegar perto e diminui ao ir para longe, e fica onde for solta
let dragging = false;
function dragFloat(el, id, lay, W, H) {
  let from = null;
  el.addEventListener("pointerdown", (e) => { if (e.button) return; from = { x: e.clientX, y: e.clientY, l: parseFloat(el.style.left), t: parseFloat(el.style.top) }; el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", (e) => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (!dragging && Math.hypot(dx, dy) < 6) return;
    dragging = true;
    el.classList.add("drag");
    const x = Math.max(66, Math.min(W - 66, from.l + dx)), y = Math.max(lay.far, Math.min(lay.near, from.t + dy)), s = lay.scale(y);
    el.style.left = x + "px"; el.style.top = y + "px";
    el.style.setProperty("--s", s.toFixed(3)); el.style.setProperty("--sz", (lay.size * s).toFixed(1) + "px");
    reflectFloats(el.parentElement);
  });
  const end = () => {
    if (dragging && from) {
      spots[id] = { x: parseFloat(el.style.left) / W, y: parseFloat(el.style.top) / H };
      ls.set("spots", spots);
      setTimeout(() => { dragging = false; if (view === "home") render(); }, 0); // depois do clique que o navegador ainda manda
    }
    from = null;
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}

// Hub extraído de um .zip baixado: com o Controle Inteligente de Aplicativos, o Windows bloqueia os atalhos
function blockedBanner() {
  if (snap.platform === "linux" && snap.session === "wayland") return waylandBanner();
  if (!snap.hubBlocked) return "";
  return `<div class="p-banner zone-banner"><i class="i i-triangle-alert"></i>
    <div class="grow"><b>Os atalhos da Central podem não abrir</b><div class="muted">Os arquivos da Central vieram de um .zip baixado da internet, e por isso o Windows pode bloquear os atalhos da Área de Trabalho e do Menu Iniciar.
      Desbloquear tira essa marca só dos arquivos da pasta da Central (é o mesmo que Propriedades → Desbloquear).</div></div>
    <button class="btn primary sm" data-unblock="1"><i class="i i-shield-check"></i>Desbloquear arquivos da Central</button></div>`;
}
// Linux com Wayland: o sistema não deixa programas escutarem o teclado inteiro, clicarem em outros apps
// nem tirarem print sem perguntar. Macro, atalhos globais, overlay e Captura funcionam por completo na sessão Xorg.
function waylandBanner() {
  let hidden = false;
  try { hidden = localStorage.getItem("wayland-banner") === "hide"; } catch { /* ok */ }
  if (hidden) return "";
  return `<div class="p-banner zone-banner"><i class="i i-triangle-alert"></i>
    <div class="grow"><b>Você está na sessão Wayland: alguns módulos ficam limitados</b><div class="muted">No Wayland o sistema não deixa programas usarem atalhos globais, enviar teclas e cliques
      nem tirar print sem perguntar. Por isso o Autômato, os atalhos do Instante e do Oráculo e o overlay do Pulso só funcionam por completo na sessão <b>Xorg</b>.
      Para trocar: saia da sessão, clique no seu nome, use a engrenagem no canto da tela e escolha <b>Zorin Desktop on Xorg</b>.</div></div>
    <button class="btn sm" data-hidewayland="1"><i class="i i-x"></i>Entendi</button></div>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-hidewayland]");
  if (!b) return;
  try { localStorage.setItem("wayland-banner", "hide"); } catch { /* ok */ }
  b.closest(".zone-banner").remove();
});
async function unblockHub(btn) {
  btn.disabled = true;
  const r = await hub.unblock();
  if (!r.ok) { btn.disabled = false; return toast(r.error, "err"); }
  toast("Arquivos da Central desbloqueados. Os atalhos já devem abrir.", "ok");
  load();
}

const shortDesc = (d) => String(d || "").replace(/\s*Roda dentro (do Hub|da Central).*$/, "");
const uptime = (s) => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}min` : `${m} min`; };

async function pulseTick() {
  if (view !== "home") return stopPulse();
  const r = await hub.pulse();
  if (!r.ok) return;
  const first = !pulseData;
  pulseData = r.data;

  if (pulseData.cpu != null) Lake.wind(pulseData.cpu);
  if ($("#pCpu") && first) render(); // chegou o nome da pessoa
  else showPulse();
}
function showPulse() {
  const p = pulseData;
  if (!$("#pCpu")) return;
  $("#pCpu").innerHTML = `${p && p.cpu != null ? Math.round(p.cpu) : "--"}<small>%</small>`;
  $("#pRam").innerHTML = p ? `${mb(p.ramUsed).replace(" GB", "")}<small>de ${mb(p.ramTotal)}</small>` : "--";
  $("#pUp").textContent = p ? uptime(p.uptime) : "--";
}
function startPulse() { if (!pulseTimer) { pulseTick(); pulseTimer = setInterval(pulseTick, 1500); } }
function stopPulse() { clearInterval(pulseTimer); pulseTimer = null; }
// ------------------------------------------------------------------ Loja
const FILTERS = [["all", "Tudo"], ["modules", "Módulos"], ["apps", "Apps"], ["themes", "Temas"], ["installed", "Instalados"], ["updates", "Atualizações"]];
const KIND_ORDER = { module: 0, app: 1, theme: 2 };
function storeList(f = storeFilter) {
  const q = norm(storeQuery);
  return snap.apps.filter((a) => {
    const s = st(a);
    if (f === "modules" && a.kind !== "module") return false;
    if (f === "apps" && a.kind !== "app") return false;
    if (f === "themes" && a.kind !== "theme") return false;
    if (f === "installed" && !s.installed) return false;
    if (f === "updates" && !s.updateAvailable) return false;
    return !q || norm(a.name + " " + a.description + " " + a.category).includes(q);
  }).sort((x, y) => (x.kind === y.kind ? x.name.localeCompare(y.name, "pt-BR") : (KIND_ORDER[x.kind] ?? 1) - (KIND_ORDER[y.kind] ?? 1)));
}

function renderStore(main) {
  const focused = document.activeElement && document.activeElement.id === "storeSearch";
  const list = storeList();
  main.innerHTML = `<div class="page">
    <div class="p-head"><div><h1>Loja</h1><p>Módulos rodam dentro da Central; apps abrem separados; temas mudam o visual do sistema. Tudo vem dos Releases do GitHub.</p></div>
      <div class="actions"><label class="search"><i class="i i-search"></i><input id="storeSearch" type="search" placeholder="Buscar" value="${esc(storeQuery)}" style="width:220px"></label>
        <button class="btn" data-check="1"><i class="i i-refresh-cw"></i>Verificar</button>
        ${snap.apps.some((a) => st(a).updateAvailable) ? `<button class="btn primary" data-act-all="1"><i class="i i-download"></i>Atualizar tudo</button>` : ""}</div></div>
    <div class="chips" style="margin-bottom:18px">${FILTERS.filter(([k]) => k !== "themes" || snap.apps.some((a) => a.kind === "theme")).map(([k, n]) => { const c = storeList(k).length;
      return `<button class="chip ${storeFilter === k ? "active" : ""}" data-filter="${k}">${n}<span class="count">${c}</span></button>`; }).join("")}</div>
    ${list.length ? `${shelves(list)}`
      : `<div class="p-empty"><i class="i i-${storeFilter === "updates" ? "circle-check" : "search"}"></i><h3>${storeFilter === "updates" ? "Tudo em dia" : "Nada encontrado"}</h3>
         <span>${storeFilter === "updates" ? "Nenhuma atualização pendente." : "Tente outro termo ou filtro."}</span></div>`}
  </div>`;
  const inp = $("#storeSearch");
  inp.oninput = (e) => { storeQuery = e.target.value; render(); };
  if (focused) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
}

function statusBadge(a) {
  const s = st(a);
  if (!a.status) return `<span class="badge off">verificando</span>`;
  if (a.kind === "module" && s.installed && s.moduleState === "crashed") return `<span class="badge err" title="${esc(s.moduleError || "")}">parou</span>`;
  if (s.updateAvailable) return `<span class="badge warn">v${esc(s.latest.version)} nova</span>`;
  if (s.installed) return `<span class="badge ok"><i class="i i-check"></i>instalado</span>`;
  if (s.latestError) return `<span class="badge err" title="${esc(s.latestError)}">indisponível</span>`;
  return "";
}

function primaryButton(a, sm) {
  const s = st(a), cls = sm ? " sm" : "";
  switch (stateOf(a)) {
    case "busy": return jobs[a.id].phase === "download" || jobs[a.id].phase === "terminal" ? `<button class="btn${cls}" data-act="cancel" data-id="${a.id}"><i class="i i-x"></i>Cancelar</button>` : `<button class="btn${cls}" disabled><span class="spin" style="width:14px;height:14px"></span>Aguarde</button>`;
    case "update": return `<button class="btn primary${cls}" data-act="update" data-id="${a.id}"><i class="i i-download"></i>Atualizar</button>`;
    case "installed": return canOpen(a) ? `<button class="btn primary${cls}" data-act="launch" data-id="${a.id}"><i class="i i-${a.kind === "module" ? "arrow-right" : "external-link"}"></i>Abrir</button>`
      : `<button class="btn${cls}" data-act="install" data-id="${a.id}" title="Roda o instalador de novo"><i class="i i-refresh-cw"></i>Reaplicar</button>`;
    case "loading": return `<button class="btn${cls}" disabled>...</button>`;
    default: return `<button class="btn primary${cls}" data-act="install" data-id="${a.id}" ${s.latest ? "" : "disabled"}><i class="i i-download"></i>Instalar</button>`;
  }
}

function jobHtml(a) {
  const j = jobs[a.id];
  if (!j) return "";
  const pct = j.pct == null ? null : Math.round(j.pct * 100);
  return `<div class="job" data-job="${a.id}"><div class="progress ${pct == null ? "indet" : ""}"><i style="width:${pct ?? 0}%"></i></div>
    <div class="job-text"><span class="jt">${esc(j.text || "")}</span><span class="jp">${pct == null ? "" : pct + "%"}</span></div></div>`;
}

// a Loja mostra tudo separado por assunto; com busca ou filtro, uma lista só
function shelves(list) {
  const add = storeFilter === "all" || storeFilter === "apps" ? addTile() : "";
  if (storeQuery || storeFilter !== "all") return `<div class="goods">${list.map(good).join("")}${add}</div>`;
  const by = new Map();
  for (const a of list) { const c = a.category || "Outros"; if (!by.has(c)) by.set(c, []); by.get(c).push(a); }
  return [...by].map(([c, l]) => `<div class="p-section">${esc(c)}</div><div class="goods">${l.map(good).join("")}</div>`).join("") + `<div class="p-section">Seus</div><div class="goods">${add}</div>`;
}

function good(a) {
  const s = st(a), t = metaOf(a);
  const ver = s.installed ? `v${esc(s.version || "?")}${s.updateAvailable ? ` → ${esc(s.latest.version)}` : ""}`
    : s.latest ? `v${esc(s.latest.version)}${s.latest.size ? " · " + mb(s.latest.size) : ""}` : "";
  return `<div class="good" data-open="${a.id}" style="--c:${t.color}">${lantern(a, null, !!s.installed)}
    <div><h3><span data-noi18n>${esc(a.name)}</span>${a.kind === "module" ? "" : `<span class="badge">${kindBadge(a)}</span>`}${a.origin === "custom" ? `<span class="badge info">seu</span>` : ""}${s.installed && !s.updateAvailable && s.moduleState !== "crashed" ? "" : statusBadge(a)}</h3>
      ${t.what ? `<div class="what">${esc(t.what)}</div>` : ""}
      <p class="desc">${esc(shortDesc(a.description))}</p>
      ${a.supports ? `<div class="sys"><span class="faint"><span>Para</span> <span data-noi18n>${esc(supportsText(a))}</span></span>${compatBadge(a)}</div>` : ""}
      ${jobHtml(a)}
      <div class="foot">${primaryButton(a, true)}<span class="ver">${ver}</span></div></div></div>`;
}
const addTile = () => `<div class="good add" data-add="1"><div class="hole"><i class="i i-plus"></i></div><div><h3>Adicionar app</h3><p class="desc">De um repositório do GitHub ou de uma pasta</p></div></div>`;

// atualiza só a barra de progresso (sem redesenhar a tela inteira)
function updateJobUi(id) {
  const els = $$(`[data-job="${id}"]`);
  if (!els.length) return render();
  const j = jobs[id];
  const pct = j.pct == null ? null : Math.round(j.pct * 100);
  els.forEach((el) => {
    const bar = $(".progress", el);
    bar.classList.toggle("indet", pct == null);
    $("i", bar).style.width = (pct ?? 0) + "%";
    $(".jt", el).textContent = j.text || "";
    $(".jp", el).textContent = pct == null ? "" : pct + "%";
  });
  $$(`[data-open="${id}"] .foot .btn, .drawer .actions .btn[data-main]`).forEach((b) => {
    const want = j.phase === "download" || j.phase === "terminal" ? "cancel" : "";
    if ((b.dataset.act || "") !== want) b.outerHTML = primaryButton(app(id), b.classList.contains("sm"));
  });
}

// ------------------------------------------------------------------ detalhes
function openDrawer(id) { drawerId = id; renderDrawer(); }
function closeDrawer() { drawerId = null; $("#drawer").hidden = true; }

async function renderDrawer() {
  const a = app(drawerId);
  if (!a) return closeDrawer();
  const s = st(a), d = $("#drawer");
  d.hidden = false;
  d.style.setProperty("--c", metaOf(a).color);
  const src = a.source.type === "github" ? `<a href="https://github.com/${esc(a.source.repo)}" target="_blank">${esc(a.source.repo)}</a>` : esc(a.source.path);
  const more = [];
  if (s.installed) {
    if (a.kind !== "module") more.push(`<button class="btn" data-act="folder" data-id="${a.id}"><i class="i i-folder-open"></i>Pasta</button>`);
    if (a.kind === "module") more.push(`<button class="btn" data-act="restartModule" data-id="${a.id}"><i class="i i-rotate-ccw"></i>Reiniciar módulo</button>`);
    if (!s.updateAvailable && s.latest && canOpen(a)) more.push(`<button class="btn" data-act="install" data-id="${a.id}"><i class="i i-refresh-cw"></i>Reinstalar</button>`);
    if (a.previous && a.install.type !== "installer") more.push(`<button class="btn" data-act="rollback" data-id="${a.id}" title="Instala de novo a versão de antes da última atualização"><i class="i i-history"></i>Voltar para a v${esc(a.previous.version)}</button>`);
    more.push(`<button class="btn danger" data-act="uninstall" data-id="${a.id}"><i class="i i-trash-2"></i>Desinstalar</button>`);
  } else if (a.install.type === "portable") {
    more.push(`<button class="btn" data-act="locate" data-id="${a.id}" title="Já tem este app numa pasta? Aponte para ela"><i class="i i-folder-open"></i>Já tenho instalado</button>`);
  }
  if (s.latest && s.latest.page) more.push(`<a class="btn ghost" href="${esc(s.latest.page)}" target="_blank"><i class="i i-external-link"></i>GitHub</a>`);
  if (a.source.type === "github" && (s.installed || s.latestError)) more.push(`<button class="btn ghost" data-act="report" data-id="${a.id}" title="Monta um relatório para abrir uma issue no GitHub"><i class="i i-triangle-alert"></i>Relatar problema</button>`);
  if (a.origin === "custom") more.push(`<button class="btn danger" data-act="removeCustom" data-id="${a.id}"><i class="i i-x"></i>Remover da Loja</button>`);

  d.innerHTML = `<button class="btn icon sm ghost close" data-close="1" title="Fechar"><i class="i i-x"></i></button>
    <div class="head">${lantern(a, null, !!s.installed)}
      <div><h2 data-noi18n>${esc(a.name)}</h2>${metaOf(a).what ? `<div class="what">${esc(metaOf(a).what)}</div>` : ""}<div class="row" style="margin-top:10px;flex-wrap:wrap"><span class="badge">${kindBadge(a)}</span>${a.private ? `<span class="badge info"><i class="i i-lock"></i>acesso restrito</span>` : ""}
      ${a.kind === "theme" && a.category === "Tema" ? "" : `<span class="badge">${esc(a.category || "Outros")}</span>`}${statusBadge(a)}</div></div></div>
    <div class="inner">
      <p class="desc">${esc(a.description || "")}</p>
      ${jobHtml(a)}
      <div class="actions" style="margin-top:12px"><span data-main>${primaryButton(a)}</span>${more.join("")}</div>
      ${s.skippedVersion ? `<div class="info-box" style="margin-bottom:16px">Você voltou de versão, então a v${esc(s.skippedVersion)} não é oferecida. <a href="#" data-act="install" data-id="${a.id}">Atualizar mesmo assim</a></div>` : ""}
      ${s.latestError ? `<div class="error-box" style="margin-bottom:16px">Não foi possível consultar a versão mais recente: ${esc(s.latestError)}</div>` : ""}
      <dl class="kv">
        <dt>Instalada</dt><dd>${s.installed ? "v" + esc(s.version || "?") : "—"}</dd>
        <dt>Mais recente</dt><dd>${s.latest ? "v" + esc(s.latest.version) + (s.latest.publishedAt ? ` <span class="faint">· ${fmtDate(s.latest.publishedAt)}</span>` : "") : "—"}</dd>
        ${s.latest && s.latest.size ? `<dt>Download</dt><dd>${mb(s.latest.size)}</dd>` : ""}
        ${s.installed ? `<dt>Pasta</dt><dd class="mono" style="font-size:12px">${esc(s.dir)}</dd><dt>Espaço em disco</dt><dd id="dsize">calculando...</dd>` : ""}
        ${a.supports ? `<dt>Sistemas</dt><dd><span data-noi18n>${esc(supportsText(a))}</span> ${compatBadge(a)}</dd>` : ""}
        <dt>Origem</dt><dd>${src}</dd>
        <dt>Tipo</dt><dd>${a.kind === "module" ? "Módulo (roda dentro da Central)" : a.kind === "theme" ? "Tema do sistema (roda o instalador do tema)" : a.install.type === "portable" ? "App portátil (pasta)" : a.install.type === "script" ? (a.install.terminal ? "Instalador próprio (abre um terminal, pode pedir a sua senha)" : "Instalador próprio") : "App com instalador"}${a.install.selfUpdating ? " · também se atualiza sozinho" : ""}</dd>
      </dl>
      ${s.latest && s.latest.notes ? `<div class="p-section">Novidades da v${esc(s.latest.version)}</div><div class="notes">${esc(s.latest.notes)}</div>` : ""}
    </div>`;
  $$("[data-main] .btn", d).forEach((b) => (b.dataset.main = "1"));
  if (s.installed) { const r = await hub.folderSize(a.id); const el = $("#dsize"); if (el && r.ok) el.textContent = mb(r.data); }
}

// ------------------------------------------------------------------ configurações
function renderSettings(main) {
  const s = snap.settings;
  const sw = (id, on) => `<label class="switch"><input type="checkbox" id="${id}" ${on ? "checked" : ""}><span></span></label>`;
  const row = (icon, title, text, ctrl) => `<div class="set"><div class="ico-left"><i class="i i-${icon}"></i><div><h4>${title}</h4><p>${text}</p></div></div><div class="ctrl">${ctrl}</div></div>`;
  main.innerHTML = `<div class="page prefs"><div class="p-head"><div><h1>Configurações</h1></div></div>
    <div>
      <div class="p-section">Geral</div>
      ${row("globe", "Idioma", "A Central e os módulos aparecem neste idioma.", `<select id="sLang"><option value="auto">${LINUX ? "Automático (idioma do sistema)" : "Automático (idioma do Windows)"}</option>${(snap.langs || []).map((l) => `<option value="${esc(l.code)}" data-noi18n>${esc(l.name)}</option>`).join("")}</select>`)}
      ${row("waves", "Movimento", "A água, as lanternas e a luz ao abrir um módulo. Desligado, o lago fica parado.", sw("sMove", !calm))}
      ${LINUX ? row("power", "Iniciar ao entrar no Linux", "Abre a Central escondida no ícone da barra quando você entra na sessão, para os atalhos dos módulos funcionarem desde o início.", sw("sBoot", s.startWithWindows))
        : row("power", "Iniciar com o Windows", "Abre a Central escondida perto do relógio quando o PC liga, para os atalhos dos módulos funcionarem desde o início.", sw("sBoot", s.startWithWindows))}
      ${LINUX ? row("app-window", "Atalhos da Central", "Cria ou recria a Central no menu de aplicativos e na Área de Trabalho.", `<button class="btn" id="sHubLnk">Criar atalhos</button>`)
        : row("app-window", "Atalhos da Central", "Cria ou recria os atalhos da Central na Área de Trabalho e no Menu Iniciar.", `<button class="btn" id="sHubLnk">Criar atalhos</button>`)}
      ${row("monitor", "Atalho dos apps na Área de Trabalho", "Ao instalar um app portátil, cria também um atalho na Área de Trabalho.", sw("sDesk", s.desktopShortcuts))}

      <div class="p-section">Atualizações</div>
      ${row("sparkles", `Central v${esc(snap.hubVersion)}`, "A Central se atualiza sozinha: consulta o GitHub ao abrir e a cada hora e pergunta se pode reiniciar.", `<button class="btn" id="sSelf"><i class="i i-refresh-cw"></i>Verificar agora</button>`)}
      ${row("bell", "Verificar módulos e apps ao abrir", "Consulta o GitHub ao abrir a Central e a cada 6 horas.", sw("sCheck", s.checkOnStart))}
      ${row("download", "Atualizar automaticamente", "Instala as versões novas sozinho. Apps abertos ficam para a próxima verificação.", sw("sAuto", s.autoUpdate))}

      <div class="p-section">Apps</div>
      <div class="set"><div class="ico-left"><i class="i i-folder-open"></i><div><h4>Pasta dos apps portáteis</h4><p>Onde a Central instala apps que vêm em .zip. Módulos ficam na pasta da Central.</p></div></div>
        <div class="wide"><input type="text" id="sLib" value="${esc(s.libraryDir)}"><button class="btn" id="sLibPick">Escolher</button></div></div>

      <div class="p-section">Conta do GitHub</div>
      ${s.githubLogin ? row("user", `Conectado como <span data-noi18n>@${esc(s.githubLogin)}</span>`, "Os apps de acesso restrito para os quais você foi convidado aparecem na Loja.", `<button class="btn" id="sGhOut"><i class="i i-log-out"></i>Sair</button>`)
        : s.githubLoginAvailable ? row("user", "Entrar com GitHub", "Libera os apps de acesso restrito (como a Arasaka Construct) para quem foi convidado no repositório. Você só digita um código no site do GitHub; a Central não vê a sua senha.", `<button class="btn primary" id="sGhIn"><i class="i i-log-out"></i>Entrar</button>`)
        : row("user", "Entrar com GitHub", "Ainda não disponível nesta Central. Por enquanto, use um token do GitHub em Avançado.", "")}

      <div class="p-section">Avançado</div>
      ${row("code", "Modo desenvolvedor", "Mostra a aba Desenvolvedor, para publicar versões dos seus apps a partir dos repositórios clonados no PC (usa o git e o GitHub CLI).", sw("sDev", s.devMode))}
      ${s.devMode ? `<div class="set"><div class="ico-left"><i class="i i-folder-open"></i><div><h4>Pasta dos repositórios</h4><p>Onde ficam os clones dos seus apps (a pasta pessoal também é olhada).</p></div></div>
        <div class="wide"><input type="text" id="sDevWs" value="${esc(s.devWorkspace || "")}" placeholder="~/piphin"><button class="btn" id="sDevPick">Escolher</button></div></div>` : ""}
      <div class="set"><div class="ico-left"><i class="i i-database"></i><div><h4>Catálogo online</h4><p>Lista de módulos e apps. Publicar um item novo nele faz ele aparecer na Loja de todos os PCs.</p></div></div>
        <div class="wide"><input type="text" id="sCat" value="${esc(s.catalogUrl)}"></div></div>
      <div class="set"><div class="ico-left"><i class="i i-lock"></i><div><h4>Token do GitHub (opcional)</h4><p>Libera os apps de acesso restrito (como a Arasaka Construct) para quem foi convidado no GitHub. Também resolve o limite de 60 consultas por hora.</p></div></div>
        <div class="wide"><input type="password" id="sTok" value="${esc(s.githubToken)}" placeholder="ghp_..." autocomplete="off"></div></div>
    </div></div>`;
  const save = async (patch, msg = "Configuração salva") => { const r = await hub.setSettings(patch); if (!r.ok) toast(r.error, "err"); else { toast(msg, "ok"); load(); } };
  $("#sMove").onchange = (e) => setCalm(!e.target.checked);
  $("#sBoot").onchange = (e) => save({ startWithWindows: e.target.checked });
  $("#sLang").value = s.language || "auto";
  $("#sLang").onchange = (e) => save({ language: e.target.value }, "Idioma alterado");
  $("#sHubLnk").onclick = async () => { const r = await hub.hubShortcuts(); toast(r.ok ? "Atalhos da Central criados" : r.error, r.ok ? "ok" : "err"); };
  $("#sDesk").onchange = (e) => save({ desktopShortcuts: e.target.checked });
  $("#sSelf").onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    const r = await hub.selfCheck(); b.disabled = false;
    if (!r.ok) toast(r.error, "err"); else if (!r.data) toast("A Central já está na versão mais recente", "ok");
    load();
  };
  $("#sCheck").onchange = (e) => save({ checkOnStart: e.target.checked });
  $("#sAuto").onchange = (e) => save({ autoUpdate: e.target.checked });
  $("#sLib").onchange = (e) => save({ libraryDir: e.target.value.trim() });
  $("#sLibPick").onclick = async () => { const r = await hub.pickFolder("Pasta dos apps"); if (r.ok && r.data) save({ libraryDir: r.data }); };
  $("#sCat").onchange = (e) => save({ catalogUrl: e.target.value.trim() });
  $("#sTok").onchange = (e) => save({ githubToken: e.target.value.trim() });
  if ($("#sGhIn")) $("#sGhIn").onclick = () => githubLoginBox();
  $("#sDev").onchange = (e) => save({ devMode: e.target.checked });
  if ($("#sDevWs")) {
    $("#sDevWs").onchange = (e) => save({ devWorkspace: e.target.value.trim() });
    $("#sDevPick").onclick = async () => { const r = await hub.pickFolder("Pasta dos repositórios"); if (r.ok && r.data) save({ devWorkspace: r.data }); };
  }
  if ($("#sGhOut")) $("#sGhOut").onclick = async () => {
    if (!(await confirmBox("Sair da conta do GitHub?", "Os apps de acesso restrito somem da Loja (os que já estão instalados continuam no PC).", "Sair"))) return;
    const r = await hub.ghLogout(); toast(r.ok ? "Você saiu da conta do GitHub" : r.error, r.ok ? "ok" : "err"); load();
  };
}

// Login pelo código de dispositivo: mostra o código, abre o GitHub e espera a autorização
async function githubLoginBox() {
  const r = await hub.ghLoginStart();
  if (!r.ok) return toast(r.error, "err");
  const { userCode, url } = r.data;
  $("#modalBox").innerHTML = `<h3>Entrar com GitHub</h3>
    <p>1. Abra <b data-noi18n>${esc(url.replace(/^https:\/\//, ""))}</b> e entre na sua conta.<br>2. Digite este código:</p>
    <div data-noi18n style="font:700 34px var(--p-mono, monospace);letter-spacing:.18em;text-align:center;padding:14px;border:1px solid var(--p-line-2);margin:10px 0;user-select:all">${esc(userCode)}</div>
    <p class="faint" id="ghWait"><span class="spin" style="width:12px;height:12px;display:inline-block;vertical-align:middle"></span> Esperando você autorizar no GitHub...</p>
    <div class="modal-actions"><button class="btn ghost" id="mNo">Cancelar</button><button class="btn" id="ghCopy"><i class="i i-copy"></i>Copiar código</button><button class="btn primary" id="ghOpen"><i class="i i-external-link"></i>Abrir o GitHub</button></div>`;
  showModal();
  $("#mNo").onclick = () => { hub.ghLoginCancel(); closeModal(false); };
  $("#ghCopy").onclick = async () => { try { await navigator.clipboard.writeText(userCode); toast("Código copiado", "ok"); } catch { /* sem área de transferência */ } };
  $("#ghOpen").onclick = () => hub.openUrl(url);
  try { await navigator.clipboard.writeText(userCode); } catch { /* segue */ }
  hub.openUrl(url);
}
hub.onGhLogin((r) => {
  if ($("#ghWait")) closeModal(true);
  if (r.ok) toast(r.login ? `Conectado ao GitHub como @${r.login}` : "Conectado ao GitHub", "ok"); else toast(r.error, "err");
  load();
});

// ------------------------------------------------------------------ desenvolvedor
let devList = null, devLoading = false;
const devLog = [];
async function loadDev(force) {
  if (devLoading || (devList && !force)) return;
  devLoading = true; render();
  const r = await hub.devScan();
  devLoading = false;
  if (r.ok) devList = r.data; else toast(r.error, "err");
  render();
}
function bump(v, part) {
  const [a, b, c] = String(v || "0.0.0").split(".").map((x) => parseInt(x, 10) || 0);
  return part === "major" ? `${a + 1}.0.0` : part === "minor" ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;
}
function renderDev(main) {
  if (!devList && !devLoading) loadDev();
  const rows = (devList || []).map((r, i) => {
    const pending = r.commits.length, behind = r.code && r.published && r.code !== r.published;
    const state = r.dirty ? `<span class="badge warn">${r.dirty} alteração(ões) sem commit</span>`
      : r.ahead ? `<span class="badge warn">${r.ahead} commit(s) não enviado(s)</span>`
      : pending ? `<span class="badge info">${pending} commit(s) desde a v${esc(r.tag || "?")}</span>` : `<span class="badge ok"><i class="i i-check"></i>publicado</span>`;
    return `<div class="dev-row">
      <div class="dev-name"><b>${esc(r.name)}</b><span class="faint" data-noi18n>${esc(r.repo)}</span></div>
      <div class="dev-ver"><span>código <b data-noi18n>v${esc(r.code || "?")}</b></span><span class="faint">publicado <b data-noi18n>v${esc(r.published || "—")}</b></span>${behind ? `<span class="badge warn">versão diferente</span>` : ""}</div>
      <div class="dev-state">${state}</div>
      <div class="dev-act">
        ${r.canPublish ? `<button class="btn primary sm" data-dev-pub="${i}"><i class="i i-rocket"></i>Publicar</button>` : `<span class="faint" style="font-size:12px" title="${esc(r.why)}">${esc(r.why)}</span>`}
        <button class="btn icon sm" data-dev-open="${i}" title="Abrir a pasta"><i class="i i-folder-open"></i></button>
        <a class="btn icon sm" href="https://github.com/${esc(r.repo)}/actions" target="_blank" title="GitHub Actions"><i class="i i-external-link"></i></a>
      </div></div>`;
  }).join("");
  main.innerHTML = `<div class="page"><div class="p-head"><div><h1>Desenvolvedor</h1><p>Os seus repositórios clonados no PC: a versão no código, a publicada e o que mudou. Publicar troca a versão, faz o commit, envia e publica o Release.</p></div>
      <div class="actions"><button class="btn" data-dev-scan="1"><i class="i i-refresh-cw"></i>Atualizar</button></div></div>
    ${devLoading && !devList ? `<div class="p-empty"><div class="spin"></div><span>Lendo os repositórios...</span></div>`
      : devList && !devList.length ? `<div class="p-empty"><i class="i i-code"></i><h3>Nenhum repositório encontrado</h3><span>Clone os repositórios dos seus apps na pasta escolhida em Configurações (padrão: ~/piphin).</span></div>`
      : `<div class="dev-list">${rows}</div>`}
    ${devLog.length ? `<div class="p-section">Saída</div><pre class="notes dev-log" data-noi18n>${esc(devLog.slice(-200).join("\n"))}</pre>` : ""}
  </div>`;
  const log = $(".dev-log"); if (log) log.scrollTop = log.scrollHeight;
}
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-dev-scan],[data-dev-open],[data-dev-pub]");
  if (!t) return;
  if (t.dataset.devScan) return loadDev(true);
  const r = devList[Number(t.dataset.devOpen ?? t.dataset.devPub)];
  if (t.dataset.devOpen != null) return hub.devOpen(r.dir);
  publishBox(r);
});
hub.onDevLog(({ line }) => { devLog.push(line); const el = $(".dev-log"); if (el) { el.textContent = devLog.slice(-200).join("\n"); el.scrollTop = el.scrollHeight; } });
function publishBox(r) {
  const base = r.published && r.code && r.published !== r.code ? r.code : bump(r.code || r.published, "patch");
  const notes = r.commits.filter((c) => !/^Versão \d/.test(c)).map((c) => "- " + c).join("\n");
  const how = { tag: "O GitHub roda os testes e publica o Release com os pacotes.", module: "O módulo é montado aqui e o Release é criado com o GitHub CLI.", ghrelease: "O Release é criado e os workflows do GitHub montam os pacotes.", kit: "Só a tag da versão." }[r.release] || "";
  $("#modalBox").innerHTML = `<h3>Publicar ${esc(r.name)}</h3>
    <p style="font-size:13px">Versão atual no código: <b data-noi18n>v${esc(r.code || "?")}</b> · publicada: <b data-noi18n>v${esc(r.published || "—")}</b>. ${how}</p>
    <div class="row" style="gap:8px;margin:10px 0"><input id="pVer" type="text" value="${esc(base)}" style="width:120px" data-noi18n>
      <button class="btn sm" data-b="patch">Correção</button><button class="btn sm" data-b="minor">Novidade</button><button class="btn sm" data-b="major">Grande mudança</button></div>
    <p class="faint" style="font-size:12px;margin:0 0 4px">Novidades (aparecem na Central e no GitHub):</p>
    <textarea id="pNotes" style="width:100%;height:160px" data-noi18n>${esc(notes)}</textarea>
    <div class="modal-actions"><button class="btn ghost" id="mNo">Cancelar</button><button class="btn primary" id="pGo"><i class="i i-rocket"></i>Publicar</button></div>`;
  showModal();
  $$("[data-b]", $("#modalBox")).forEach((b) => (b.onclick = () => ($("#pVer").value = bump(r.code || r.published, b.dataset.b))));
  $("#mNo").onclick = () => closeModal(false);
  $("#pGo").onclick = async () => {
    const version = $("#pVer").value.trim(), text = $("#pNotes").value.trim();
    closeModal(true);
    devLog.push("", `===== ${r.name} v${version} =====`);
    toast(`Publicando ${r.name} v${version}...`);
    render();
    const res = await hub.devPublish(r.dir, { version, notes: text });
    if (res.ok) { toast(`${r.name} v${version} publicado`, "ok"); devLog.push(`■ ${res.data.url}`); hub.openUrl(res.data.url); }
    else { toast(res.error, "err"); devLog.push(`!! ${res.error}`); }
    loadDev(true);
  };
}

// ------------------------------------------------------------------ adicionar app
function openAddForm() {
  const f = { sourceType: "github", installType: "portable" };
  const box = $("#modalBox");
  box.innerHTML = `<h3>Adicionar app</h3><p style="font-size:13px">A Central baixa a versão mais recente do Release do GitHub (ou da pasta) e cuida das atualizações.</p>
    <div class="form">
      <div class="two"><label>Nome<input type="text" id="fName" placeholder="AutoClick"></label><label>Categoria<input type="text" id="fCat" placeholder="Produtividade"></label></div>
      <label>Descrição<input type="text" id="fDesc" placeholder="O que o app faz"></label>
      <label>Origem<div class="seg" id="fSrc"><button data-v="github" class="on">Release do GitHub</button><button data-v="local">Pasta local</button></div></label>
      <label id="lRepo">Repositório<input type="text" id="fRepo" placeholder="Ruiso-Outside/AutoClick"></label>
      <label id="lLocal" hidden>${LINUX ? "Pasta com os arquivos (.zip/.tar.gz)" : "Pasta com os arquivos (.zip/.exe)"}<div class="row"><input type="text" id="fLocal" style="flex:1"><button class="btn" id="fLocalPick">...</button></div></label>
      <label>Tipo de pacote<div class="seg" id="fType"><button data-v="portable" class="on">${LINUX ? "Pacote portátil" : ".zip portátil"}</button>${LINUX ? "" : `<button data-v="installer">Instalador .exe</button>`}</div></label>
      <div class="two"><label>Arquivo do Release (regex)<input type="text" id="fAsset" placeholder="${LINUX ? "linux-x64\\.tar\\.gz$" : "win-x64\\.zip$"}"></label><label>Executável do app<input type="text" id="fExe" placeholder="${LINUX ? "autoclick" : "AutoClick.exe"}"></label></div>
      <div class="two" id="lInst" hidden><label>Argumentos silenciosos<input type="text" id="fSilent" placeholder="/S"></label><label>Chave de desinstalação<input type="text" id="fKey" placeholder="(opcional)"></label></div>
    </div>
    <div class="modal-actions"><button class="btn ghost" id="fCancel">Cancelar</button><button class="btn primary" id="fSave"><i class="i i-plus"></i>Adicionar</button></div>`;
  const seg = (sel, key, after) => $$(sel + " button", box).forEach((b) => (b.onclick = (e) => {
    e.preventDefault(); f[key] = b.dataset.v;
    $$(sel + " button", box).forEach((x) => x.classList.toggle("on", x === b)); after();
  }));
  seg("#fSrc", "sourceType", () => { $("#lRepo").hidden = f.sourceType !== "github"; $("#lLocal").hidden = f.sourceType !== "local"; });
  seg("#fType", "installType", () => { $("#lInst").hidden = f.installType !== "installer"; });
  $("#fLocalPick").onclick = async (e) => { e.preventDefault(); const r = await hub.pickFolder(); if (r.ok && r.data) $("#fLocal").value = r.data; };
  $("#fCancel").onclick = () => closeModal();
  $("#fSave").onclick = async () => {
    const r = await hub.addCustom({ ...f, name: $("#fName").value, category: $("#fCat").value, description: $("#fDesc").value,
      repo: $("#fRepo").value, localPath: $("#fLocal").value, asset: $("#fAsset").value, exe: $("#fExe").value,
      silentArgs: $("#fSilent").value, uninstallKey: $("#fKey").value.trim() });
    if (!r.ok) return toast(r.error, "err");
    closeModal(); toast("App adicionado à Loja", "ok"); load();
  };
  showModal();
  $("#fName").focus();
}

// ------------------------------------------------------------------ modal e avisos
// a área do módulo fica por cima da janela: some enquanto um modal ou a paleta estiver aberto
let overlays = 0;
const cover = (on) => { overlays = Math.max(0, overlays + (on ? 1 : -1)); hub.layout({ covered: overlays > 0 }); };
let modalResolve = null;
function showModal() { if ($("#modal").hidden) cover(true); $("#modal").hidden = false; }
function confirmBox(title, html, okText = "Confirmar", danger = false) {
  return new Promise((resolve) => {
    modalResolve = resolve;
    $("#modalBox").innerHTML = `<h3>${esc(title)}</h3><p>${html}</p><div class="modal-actions">
      <button class="btn ghost" id="mNo">Cancelar</button><button class="btn ${danger ? "danger solid" : "primary"}" id="mYes">${esc(okText)}</button></div>`;
    showModal();
    $("#mNo").onclick = () => closeModal(false);
    $("#mYes").onclick = () => closeModal(true);
    $("#mYes").focus();
  });
}
// Relatório de erro: a pessoa vê e edita tudo antes; o GitHub abre com o texto (ou ele vai para a área de transferência)
async function reportBox(id) {
  const a = app(id);
  const r = await hub.report(id);
  if (!r.ok) return toast(r.error, "err");
  const { title, body, repo } = r.data;
  $("#modalBox").innerHTML = `<h3>Relatar problema · ${esc(a.name)}</h3>
    <p class="faint" style="font-size:12.5px">Confira o texto: caminhos da sua pasta, nome de usuário, tokens, e-mails e endereços MAC já foram tirados. Nada é enviado sozinho; o GitHub abre e você publica se quiser.</p>
    <input id="rTitle" type="text" value="${esc(title)}" placeholder="Título" style="width:100%;margin:8px 0">
    <textarea id="rBody" spellcheck="false" style="width:100%;height:300px;font:12px var(--p-mono, monospace)" data-noi18n>${esc(body)}</textarea>
    <div class="modal-actions"><button class="btn ghost" id="mNo">Cancelar</button><button class="btn" id="rCopy"><i class="i i-copy"></i>Copiar</button>
      ${repo ? `<button class="btn primary" id="rOpen"><i class="i i-external-link"></i>Abrir no GitHub</button>` : ""}</div>`;
  showModal();
  $("#mNo").onclick = () => closeModal(false);
  const text = () => $("#rBody").value;
  $("#rCopy").onclick = async () => { try { await navigator.clipboard.writeText(text()); toast("Relatório copiado", "ok"); } catch { toast("Não consegui copiar", "err"); } };
  if (repo) $("#rOpen").onclick = async () => {
    const t = $("#rTitle").value.trim() || `[${a.name}] Problema`;
    let b = text(), copied = false;
    if (encodeURIComponent(b).length > 6000) { // link longo demais: o texto vai pela área de transferência
      try { await navigator.clipboard.writeText(b); copied = true; } catch { /* segue com o texto cortado */ }
      b = copied ? "<!-- O relatório completo foi copiado pela Central: cole aqui (Ctrl+V) -->\n\n" : b.slice(0, 4000);
    }
    await hub.openUrl(`https://github.com/${repo}/issues/new?title=${encodeURIComponent(t)}&body=${encodeURIComponent(b)}`);
    closeModal(true);
    toast(copied ? "Relatório copiado: cole na issue que abriu" : "Abrindo o GitHub...", "ok");
  };
  $("#rTitle").focus();
}
function closeModal(v = false) {
  if (!$("#modal").hidden) cover(false);
  $("#modal").hidden = true;
  if (modalResolve) { modalResolve(v); modalResolve = null; }
}
function toast(msg, kind = "") {
  const t = document.createElement("div");
  t.className = "toast " + kind;
  t.textContent = msg;
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), kind === "err" ? 7000 : 3500);
}

// ------------------------------------------------------------------ paleta de comandos (Ctrl+K)
let palItems = [], palSel = 0;
function paletteCommands() {
  const cmds = [];
  installedModules().forEach((m, i) => cmds.push({ group: "Módulos", label: m.name, sub: metaOf(m.cat, m).what, icon: lantern(m.cat, m, m.state === "running"), hint: i < 9 ? `Ctrl ${i + 1}` : "", run: () => openModule(m.id), keys: "abrir modulo " + m.id }));
  cmds.push({ group: "Ir para", label: "Início", ico: "house", run: () => go("home") });
  cmds.push({ group: "Ir para", label: "Loja", ico: "store", run: () => go("store"), keys: "explorar instalar baixar" });
  cmds.push({ group: "Ir para", label: "Mídia", ico: "images", run: () => go("media"), keys: "musicas sons prints gravacoes imagens videos arquivos biblioteca" });
  if (snap.settings && snap.settings.devMode) cmds.push({ group: "Ir para", label: "Desenvolvedor", ico: "code", run: () => go("dev"), keys: "publicar versao release git" });
  cmds.push({ group: "Ir para", label: "Configurações", ico: "settings", hint: "Ctrl ,", run: () => go("settings"), keys: "preferencias opcoes" });
  const upd = snap.apps.filter((a) => st(a).updateAvailable);
  if (upd.length) cmds.push({ group: "Ações", label: `Atualizar tudo (${upd.length})`, ico: "download", run: updateAll });
  cmds.push({ group: "Ações", label: "Verificar atualizações", ico: "refresh-cw", run: checkUpdates, keys: "update" });
  cmds.push({ group: "Ações", label: calm ? "Ligar o movimento" : "Desligar o movimento", ico: "waves", run: () => { setCalm(!calm); render(); }, keys: "animacao efeitos lago" });
  cmds.push({ group: "Ações", label: "Adicionar app à Loja", ico: "plus", run: () => { go("store"); openAddForm(); } });
  if (snap.hubUpdate && snap.hubUpdate.ready) cmds.push({ group: "Ações", label: `Reiniciar e atualizar a Central (v${snap.hubUpdate.version})`, ico: "sparkles", run: () => hub.selfRestart() });
  for (const a of snap.apps) {
    const s = st(a);
    if (a.kind === "app" && canOpen(a) && s.installed) cmds.push({ group: "Apps", label: a.name, sub: "abrir", icon: lantern(a), run: () => act("launch", a.id) });
    if (!s.installed && s.latest && !jobs[a.id]) cmds.push({ group: "Instalar", label: a.name, sub: a.kind === "module" ? "módulo" : a.kind === "theme" ? "tema" : "app", icon: lantern(a, null, false), run: () => act("install", a.id) });
    if (s.updateAvailable) cmds.push({ group: "Atualizar", label: a.name, sub: `v${s.version} → v${s.latest.version}`, icon: lantern(a), run: () => act("update", a.id) });
  }
  return cmds;
}
function openPalette() {
  if (!$("#palette").hidden) return;
  cover(true);
  $("#palette").hidden = false;
  $("#paletteInput").value = "";
  filterPalette();
  setTimeout(() => $("#paletteInput").focus(), 0);
}
function closePalette() { if ($("#palette").hidden) return; $("#palette").hidden = true; cover(false); }
function filterPalette() {
  const q = norm($("#paletteInput").value.trim());
  const words = q.split(/\s+/).filter(Boolean);
  palItems = paletteCommands().map((c) => {
    const hay = norm(`${c.label} ${c.sub || ""} ${c.group} ${c.keys || ""}`);
    if (words.some((w) => !hay.includes(w))) return null;
    const l = norm(c.label);
    return { ...c, score: !q ? 0 : l.startsWith(q) ? 3 : l.includes(q) ? 2 : 1 };
  }).filter(Boolean);
  if (q) palItems.sort((a, b) => b.score - a.score);
  palSel = 0;
  renderPalette();
}
function renderPalette() {
  const list = $("#paletteList");
  if (!palItems.length) { list.innerHTML = `<div class="palette-empty">Nada encontrado</div>`; return; }
  let html = "", group = null;
  palItems.forEach((c, i) => {
    if (c.group !== group) { group = c.group; html += `<div class="palette-group">${esc(group)}</div>`; }
    html += `<div class="palette-item ${i === palSel ? "sel" : ""}" data-pi="${i}"><span class="pi-ico">${c.icon ? c.icon : `<i class="i i-${c.ico || "arrow-right"}"></i>`}</span>
      <span class="label">${esc(c.label)}${c.sub ? `<small>${esc(c.sub)}</small>` : ""}</span>${c.hint ? `<span class="hint">${c.hint.split(" ").map((k) => `<kbd>${esc(k)}</kbd>`).join("")}</span>` : ""}</div>`;
  });
  list.innerHTML = html;
  $(".palette-item.sel", list)?.scrollIntoView({ block: "nearest" });
}
function runPalette(i) {
  const c = palItems[i];
  if (!c) return;
  closePalette();
  setTimeout(() => c.run(), 0);
}
$("#paletteInput").addEventListener("input", filterPalette);
$("#paletteInput").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); renderPalette(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); palSel = Math.max(0, palSel - 1); renderPalette(); }
  else if (e.key === "Enter") { e.preventDefault(); runPalette(palSel); }
  else if (e.key === "Escape") { e.preventDefault(); closePalette(); }
});
$("#paletteList").addEventListener("mousemove", (e) => { const it = e.target.closest("[data-pi]"); if (it && +it.dataset.pi !== palSel) { palSel = +it.dataset.pi; renderPalette(); } });
$("#paletteList").addEventListener("click", (e) => { const it = e.target.closest("[data-pi]"); if (it) runPalette(+it.dataset.pi); });
$("#palette").addEventListener("mousedown", (e) => { if (e.target.id === "palette") closePalette(); });
$("#cmdOpen").onclick = openPalette;

// ------------------------------------------------------------------ eventos
document.addEventListener("click", (e) => {
  const link = e.target.closest("a[href^='https://']");
  if (link) { e.preventDefault(); hub.openUrl(link.href); return; }
  const btn = e.target.closest("[data-act]");
  if (btn) { e.stopPropagation(); act(btn.dataset.act, btn.dataset.id); return; }
  if (e.target.closest("[data-act-all]")) return updateAll();
  if (e.target.closest("[data-check]")) return checkUpdates();
  const unb = e.target.closest("[data-unblock]");
  if (unb) return unblockHub(unb);
  const nav = e.target.closest("[data-view]");
  if (nav) return go(nav.dataset.view);
  const goto = e.target.closest("[data-goto]");
  if (goto) return go(goto.dataset.goto);
  const mod = e.target.closest("[data-mod]");
  if (mod) return dragging ? undefined : openModule(mod.dataset.mod, mod);
  if (e.target.closest("[data-tidy]")) { spots = {}; ls.set("spots", spots); return render(); }
  const filt = e.target.closest("[data-filter]");
  if (filt) { storeFilter = filt.dataset.filter; return render(); }
  if (e.target.closest("[data-add]")) return openAddForm();
  const card = e.target.closest("[data-open]");
  if (card) return openDrawer(card.dataset.open);
  if (e.target.closest("[data-close]")) return closeDrawer();
  if (e.target.id === "modal") closeModal(false);
});
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === "k" || k === "," || (/^[1-9]$/.test(k) && !e.shiftKey)) { e.preventDefault(); return shortcut(k); }
  }
  if (e.key === "Escape") { if (!$("#modal").hidden) closeModal(false); else closeDrawer(); }
});
// roda do mouse no varal: anda para os lados quando não cabem todos
$("#string").addEventListener("wheel", (e) => { if (e.deltaY) $("#string").scrollLeft += e.deltaY; }, { passive: true });
let resizing = null;
window.addEventListener("resize", () => { drawCord(); clearTimeout(resizing); resizing = setTimeout(() => { if (view === "home") render(); }, 120); });
document.addEventListener("keydown", (e) => { if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "f") { e.preventDefault(); setCalm(!calm); } });

$("#brandLan").innerHTML = `<span class="lan on">${Lanterns.svg({ shape: "globo", color: "#ffb454" })}</span>`;
setCalm(calm);
load();
