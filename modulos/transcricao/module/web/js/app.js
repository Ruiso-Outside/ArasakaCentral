// Transcrição · tela: lista, texto com o som, correção, legendas e ajustes.
"use strict";
(() => {
  const L = Legendas, { chamar } = Som, $ = (s) => document.querySelector(s);
  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, "");
      else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v);
    }
    el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return el;
  };
  const icone = (n) => h("i", { class: "i i-" + n });
  const LOCALE = (piphin.info && piphin.info.locale) || "pt-BR";
  const aviso = (texto, tipo = "") => { const t = h("div", { class: "toast " + tipo }, h("span", {}, texto)); $("#toasts").append(t); setTimeout(() => t.remove(), tipo === "err" ? 7000 : 4000); };
  const com = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { aviso(e.message, "err"); } };
  const IDIOMAS = ["pt", "en", "es", "fr", "de", "it", "ja", "ko", "zh", "ru", "nl", "pl", "tr", "ar", "hi", "id", "vi", "th", "uk"];
  const nomeIdioma = (c) => { try { const n = new Intl.DisplayNames([LOCALE], { type: "language" }).of(c); return n[0].toUpperCase() + n.slice(1); } catch { return c; } };
  const MODELOS = { maxima: ["Máxima", "A que menos erra. Pede placa NVIDIA ou um processador forte."], equilibrada: ["Equilibrada", "Boa para quase tudo, em qualquer PC atual."], rapida: ["Rápida", "Termina antes, com mais erros para corrigir."] };

  const S = { itens: [], prefs: {}, motor: null, video: false, sel: null, aberto: null, avanco: new Map(), vivo: new Map() };
  const item = (id) => S.itens.find((x) => x.id === id);

  // ---------------------------------------------------------------- lista
  const OCUPADO = ["fila", "lendo", "transcrevendo"];
  function estado(x) {
    if (x.estado === "fila") return h("span", {}, "Na fila");
    if (x.estado === "lendo") return h("span", {}, "Lendo o som");
    if (x.estado === "transcrevendo") return h("span", { class: "num" }, Math.round(100 * (S.avanco.get(x.id) || 0)) + "%");
    if (x.estado === "erro") return h("span", { class: "err" }, "Não deu certo");
    if (x.estado === "parado") return h("span", {}, "Parado");
    return h("span", { class: "num" }, L.curto(x.duracao || 0));
  }
  function desenharLista() {
    $("#lista").replaceChildren(...S.itens.map((x) => h("button", { class: "item" + (x.id === S.sel ? " sel" : ""), onclick: () => escolher(x.id) },
      h("b", { class: "notranslate", title: x.arquivo }, x.titulo),
      h("span", { class: "sub" }, estado(x), h("span", {}, new Date(x.criado).toLocaleDateString(LOCALE, { day: "2-digit", month: "short" }))),
      ["lendo", "transcrevendo"].includes(x.estado) && h("div", { class: "progress" + (x.estado === "lendo" ? " indet" : "") }, h("i", { style: `width:${100 * (S.avanco.get(x.id) || 0)}%` })))));
  }

  // ---------------------------------------------------------------- folha
  const escolher = com(async (id) => {
    await gravarJa();
    S.sel = id; S.aberto = null;
    desenharLista();
    const x = item(id), papel = $("#papel");
    if (!x) return ola();
    if (x.estado !== "pronto") return andamento(x);
    const r = await chamar("abrir", id);
    if (S.sel !== id) return;
    S.aberto = { ...r, id, desfazer: [], legendas: null };
    papel.replaceChildren(...folha());
    desenharTrechos();
  });

  function ola() {
    $("#papel").replaceChildren(h("div", { class: "ola" }, h("div", {}, h("i", { class: "i i-file-text g" }), h("h2", {}, "Da fala ao texto"),
      h("p", {}, "Solte aqui uma reunião, aula, entrevista ou vídeo. Nada sai do seu PC."),
      h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => $("#adicionar").click() }, icone("plus"), "Adicionar arquivos"), h("button", { class: "btn", onclick: () => $("#gravar").click() }, icone("mic"), "Gravar reunião")))));
  }

  const meta = (x) => [x.duracao ? h("span", { class: "num" }, L.curto(x.duracao)) : null, x.falado ? h("span", { class: "notranslate" }, nomeIdioma(x.falado)) : null,
    x.qualidade && h("span", {}, MODELOS[x.qualidade][0]), h("span", {}, new Date(x.criado).toLocaleString(LOCALE, { dateStyle: "medium", timeStyle: "short" }))];
  const apagar = com(async (id) => {
    if (!(await chamar("apagar", id))) return;
    S.itens = S.itens.filter((x) => x.id !== id); S.aberto = null;
    if (S.sel === id) escolher(S.itens[0] && S.itens[0].id); else desenharLista();
  });
  const refazer = com(async (id, o) => { await gravarJa(); await chamar("refazer", id, o); });

  function andamento(x) {
    const b = [h("button", { class: "btn sm", onclick: com(() => chamar("parar", x.id)) }, icone("square"), "Parar")];
    const parado = !OCUPADO.includes(x.estado);
    const acoes = parado ? [h("button", { class: "btn sm primary", onclick: () => refazer(x.id) }, icone("play"), "Transcrever"), h("button", { class: "btn sm ghost", onclick: () => apagar(x.id) }, icone("trash-2"), "Apagar")] : b;
    const v = 100 * (S.avanco.get(x.id) || 0);
    $("#papel").replaceChildren(h("div", { class: "cab" }, h("div", { class: "quem" }, h("h2", { class: "notranslate" }, x.titulo), h("div", { class: "meta" }, meta(x))), h("div", { class: "botoes" }, acoes)),
      h("div", { class: "vivo" },
        x.estado === "erro" && h("div", { class: "p-banner err" }, icone("triangle-alert"), h("span", {}, x.erro)),
        x.estado === "parado" && h("p", {}, "Parou antes do fim. Transcrever começa de novo."),
        !parado && h("div", { class: "and" }, h("div", { class: "row" }, h("span", {}, x.estado === "fila" ? "Na fila" : x.estado === "lendo" ? "Lendo o som" : "Transcrevendo"), h("span", { class: "num muted", id: "restam" })),
          h("div", { class: "progress" + (x.estado === "lendo" ? " indet" : "") }, h("i", { id: "barra", style: `width:${v}%` }))),
        h("div", { id: "vivo", class: "notranslate" }, !parado && (S.vivo.get(x.id) || []).map((t) => h("p", {}, t)))));
  }

  function folha() {
    const { item: x, url } = S.aberto;
    const titulo = h("input", { class: "titulo notranslate", value: x.titulo, "aria-label": "Título", onchange: com(async (e) => trocar(await chamar("salvar", x.id, { titulo: e.target.value }))) });
    const salvarComo = h("select", { class: "sm", title: "Salvar em arquivo", onchange: com(async (e) => { const f = e.target.value; e.target.value = ""; await gravarJa(); if (await chamar("exportar", x.id, f)) aviso("Arquivo salvo", "ok"); }) },
      h("option", { value: "" }, "Salvar como..."), h("option", { value: "txt" }, "Texto (.txt)"), h("option", { value: "srt" }, "Legenda (.srt)"), h("option", { value: "vtt" }, "Legenda da web (.vtt)"));
    const cab = h("div", { class: "cab" }, h("div", { class: "quem" }, titulo, h("div", { class: "meta" }, meta(x))), h("div", { class: "botoes" },
      h("button", { class: "btn primary", onclick: com(async () => { await gravarJa(); await navigator.clipboard.writeText(await chamar("copiar", x.id)); aviso("Texto copiado", "ok"); }) }, icone("copy"), "Copiar texto"), salvarComo,
      x.video && S.video && h("button", { class: "btn", title: "Abre o vídeo no editor já com a legenda", onclick: com(async () => { await gravarJa(); await chamar("levar-ao-video", x.id); }) }, icone("film"), "Legendar no Vídeo"),
      h("button", { class: "btn icon ghost", title: "Mostrar o original na pasta", onclick: com(() => chamar("mostrar", x.id)) }, icone("folder-open")),
      h("button", { class: "btn icon ghost", title: "Transcrever de novo", onclick: () => janelaRefazer(x) }, icone("rotate-ccw")),
      h("button", { class: "btn icon ghost", title: "Apagar", onclick: () => apagar(x.id) }, icone("trash-2"))));
    if (!S.aberto.trechos.length) return [cab, h("div", { class: "p-empty" }, icone("volume-2"), h("h3", {}, "Nenhuma fala encontrada"), h("p", {}, "O detector pula silêncio e música. Se há voz baixa ou cantada, tente sem ele."),
      h("button", { class: "btn", onclick: () => refazer(x.id, { semDetector: true }) }, "Tentar sem o detector"))];
    const leg = h("div", { class: "leg notranslate" }, h("span", { hidden: true }));
    const semTocar = () => toca.replaceChildren(h("p", { class: "muted" }, x.existe ? "A prévia não toca este formato, mas o texto e a legenda estão prontos." : "O arquivo original não está mais no lugar. O texto continua aqui."));
    const m = (S.midia = h(x.video ? "video" : "audio", { src: url, controls: true, preload: "metadata", onerror: semTocar, ontimeupdate: () => acompanhar(leg.firstChild) }));
    const toca = h("div", { class: "toca" }, x.video ? h("div", { class: "cena" }, m, leg) : m);
    const busca = h("input", { type: "search", id: "busca", placeholder: "Procurar", oninput: () => procurar() });
    const por = h("input", { type: "text", id: "por", placeholder: "Trocar por" });
    const barra = h("div", { class: "ferramentas" }, h("div", { class: "search" }, icone("search"), busca), h("span", { class: "faint num", id: "achados" }), por,
      h("button", { class: "btn sm", onclick: trocarTudo }, "Trocar tudo"), h("button", { class: "btn sm ghost", id: "desfazer", disabled: true, onclick: desfazer }, icone("rotate-ccw"), "Desfazer"), h("div", { class: "grow" }),
      x.nomes && h("div", { class: "nomes", title: "Quem fala em cada canal da gravação" }, icone("users"), x.nomes.map((n, i) => h("input", { type: "text", class: "notranslate", value: n, "aria-label": i ? "Nome de quem fala pelo PC" : "Nome de quem fala no microfone",
        onchange: com(async (e) => { x.nomes[i] = e.target.value.trim() || (i ? "2" : "1"); await chamar("salvar", x.id, { nomes: x.nomes }); desenharTrechos(); }) }))));
    return [cab, toca, barra, h("div", { class: "trechos", id: "trechos" })];
  }
  const trocar = (novo) => { const i = S.itens.findIndex((x) => x.id === novo.id); if (i >= 0) S.itens[i] = novo; else S.itens.unshift(novo); desenharLista(); };

  // ---------------------------------------------------------------- trechos: Enter divide, Backspace no começo junta
  function linha(g) {
    const x = S.aberto.item;
    const p = h("p", { class: "notranslate", contenteditable: "plaintext-only", spellcheck: "false" }, g.t);
    p.addEventListener("input", () => { g.t = p.textContent.replace(/\s+/g, " ").trim(); delete g.p; sujar(); });
    p.addEventListener("keydown", (e) => {
      const lista = S.aberto.trechos, i = lista.indexOf(g), pos = cursor(p);
      if (e.key === "Enter") {
        e.preventDefault();
        const a = p.textContent.slice(0, pos).trim(), b = p.textContent.slice(pos).trim();
        if (!a || !b) return;
        lembrar();
        const t = g.s + (g.e - g.s) * a.length / (a.length + b.length), ws = L.palavras(g);
        let n = 0, k = 0; // o corte cai no horário da palavra, quando ele é conhecido
        while (k < ws.length && n + ws[k][2].trim().length <= a.replace(/\s/g, "").length) n += ws[k++][2].trim().length;
        const meio = k > 0 && k < ws.length ? ws[k][0] : t, novo = { ...g, s: meio, t: b, p: g.p && ws.slice(k) };
        Object.assign(g, { e: meio, t: a, p: g.p && ws.slice(0, k) });
        for (const y of [g, novo]) if (!y.p) delete y.p; else y.p = y.p.map((w, j) => (j ? w : [w[0], w[1], w[2].trimStart()]));
        lista.splice(i + 1, 0, novo);
        sujar(); desenharTrechos(); focar(i + 1, 0);
      } else if (e.key === "Backspace" && pos === 0 && i > 0 && getSelection().isCollapsed) {
        e.preventDefault(); lembrar();
        const ant = lista[i - 1], n = ant.t.length, p2 = ant.p && g.p ? [...ant.p, ...g.p.map((w, j) => (j ? w : [w[0], w[1], " " + w[2]]))] : null;
        Object.assign(ant, { e: g.e, t: (ant.t + " " + g.t).trim() }); if (p2) ant.p = p2; else delete ant.p;
        lista.splice(i, 1); sujar(); desenharTrechos(); focar(i - 1, n);
      }
    });
    p.addEventListener("blur", () => { if (!g.t && S.aberto && S.aberto.trechos.includes(g)) { lembrar(); S.aberto.trechos.splice(S.aberto.trechos.indexOf(g), 1); sujar(); el.remove(); } });
    const el = h("div", { class: "trecho" }, h("button", { class: "hora", title: "Ouvir daqui", onclick: () => { if (S.midia) { S.midia.currentTime = g.s; S.midia.play().catch(() => {}); } } }, L.curto(g.s)),
      x.nomes && g.v !== undefined ? h("button", { class: "voz notranslate v" + g.v, onclick: () => { lembrar(); g.v = g.v ? 0 : 1; sujar(); el.replaceWith(linha(g)); } }, x.nomes[g.v]) : null, p);
    g.el = el;
    return el;
  }
  function desenharTrechos() { const c = $("#trechos"); if (!c) return; c.replaceChildren(...S.aberto.trechos.map(linha)); S.aberto.agora = null; procurar(); }
  function cursor(p) { const s = getSelection(); if (!s.rangeCount) return 0; const r = s.getRangeAt(0).cloneRange(); r.selectNodeContents(p); r.setEnd(s.getRangeAt(0).startContainer, s.getRangeAt(0).startOffset); return r.toString().length; }
  function focar(i, pos) {
    const g = S.aberto.trechos[i], p = g && g.el.querySelector("p");
    if (!p) return;
    p.focus();
    if (p.firstChild) getSelection().collapse(p.firstChild, Math.min(pos, p.firstChild.length));
  }
  const limpo = () => S.aberto.trechos.map(({ el, ...g }) => g);
  function lembrar() { const d = S.aberto.desfazer; d.push(JSON.stringify(limpo())); if (d.length > 30) d.shift(); $("#desfazer").disabled = false; }
  function desfazer() { const d = S.aberto.desfazer; if (!d.length) return; S.aberto.trechos = JSON.parse(d.pop()); $("#desfazer").disabled = !d.length; sujar(); desenharTrechos(); }

  let relogio = 0;
  function sujar() { S.aberto.legendas = null; S.aberto.sujo = true; clearTimeout(relogio); relogio = setTimeout(gravarJa, 700); }
  const gravarJa = com(async () => { clearTimeout(relogio); const a = S.aberto; if (!a || !a.sujo) return; a.sujo = false; trocar(await chamar("salvar", a.id, { trechos: limpo() })); });

  // ---------------------------------------------------------------- procurar e trocar
  const semAcento = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  function procurar() {
    const q = semAcento(($("#busca") || {}).value || "");
    CSS.highlights.delete("achado");
    if (!$("#achados")) return;
    if (!q) { $("#achados").textContent = ""; return; }
    const faixas = [];
    for (const g of S.aberto.trechos) {
      const no = g.el.querySelector("p").firstChild;
      if (!no) continue;
      const t = semAcento(no.data);
      if (t.length !== no.data.length) continue; // letras que mudam de tamanho sem o acento
      for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) { const r = new Range(); r.setStart(no, i); r.setEnd(no, i + q.length); faixas.push(r); }
    }
    if (faixas.length) { CSS.highlights.set("achado", new Highlight(...faixas)); if (document.activeElement.id === "busca") faixas[0].startContainer.parentElement.scrollIntoView({ block: "center" }); }
    $("#achados").textContent = String(faixas.length);
  }
  function trocarTudo() {
    const de = $("#busca").value, por = $("#por").value.trim();
    if (!de.trim()) return $("#busca").focus();
    const re = new RegExp(de.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    const n = S.aberto.trechos.reduce((s, g) => s + (g.t.match(re) || []).length, 0);
    if (!n) return aviso("Nada encontrado para trocar");
    lembrar();
    for (const g of S.aberto.trechos) {
      const novo = g.t.replace(re, () => por).replace(/\s+/g, " ").trim();
      if (novo === g.t) continue;
      // mantém o horário das palavras quando a troca cabe dentro delas
      const p = g.p && g.p.map((w) => [w[0], w[1], w[2].replace(re, () => por)]);
      g.t = novo;
      if (p && p.map((w) => w[2]).join("").trim() === novo) g.p = p; else delete g.p;
    }
    S.aberto.trechos = S.aberto.trechos.filter((g) => g.t);
    sujar(); desenharTrechos();
    aviso(n === 1 ? "1 troca feita" : `${n} trocas feitas`, "ok");
  }

  // ---------------------------------------------------------------- acompanhar o som
  function acompanhar(leg) {
    const a = S.aberto, t = S.midia.currentTime;
    if (!a) return;
    const g = a.trechos.find((x) => t >= x.s && t < x.e);
    if (g !== a.agora) {
      if (a.agora && a.agora.el) a.agora.el.classList.remove("agora");
      a.agora = g;
      if (g && g.el) { g.el.classList.add("agora"); if (!S.midia.paused && !$("#trechos").contains(document.activeElement)) g.el.scrollIntoView({ block: "nearest" }); }
    }
    if (!a.item.video) return;
    a.legendas = a.legendas || L.legendas(limpo(), { colunas: S.prefs.colunas });
    const c = a.legendas.find((x) => t >= x.s && t < x.e);
    leg.hidden = !c; leg.textContent = c ? c.l.join("\n") : "";
  }

  // ---------------------------------------------------------------- janelas
  function janela(...kids) {
    const fechar = () => { $("#janela").replaceChildren(); document.removeEventListener("keydown", esc); };
    const esc = (e) => { if (e.key === "Escape" && !baixando) fechar(); };
    document.addEventListener("keydown", esc);
    $("#janela").replaceChildren(h("div", { class: "modal" }, h("div", { class: "modal-box", role: "dialog" }, kids)));
    return fechar;
  }
  const opcoesIdioma = (atual) => [h("option", { value: "auto", selected: atual === "auto" }, "Automático"), ...IDIOMAS.map((c) => h("option", { value: c, class: "notranslate", selected: c === atual }, nomeIdioma(c)))];
  function janelaRefazer(x) {
    const sel = h("select", {}, opcoesIdioma(x.idioma));
    const fechar = janela(h("h3", {}, "Transcrever de novo"), h("p", {}, "Usa a qualidade e os termos escolhidos nos Ajustes."), h("div", { class: "form" }, h("label", {}, "Idioma da fala", sel)),
      h("div", { class: "modal-actions" }, h("button", { class: "btn ghost", onclick: () => fechar() }, "Cancelar"), h("button", { class: "btn primary", onclick: () => { fechar(); refazer(x.id, { idioma: sel.value }); } }, "Transcrever")));
  }

  // motor: a primeira vez pede a qualidade e baixa; depois, só o que faltar
  let baixando = false;
  const cartoes = (atual, escolher) => ["rapida", "equilibrada", "maxima"].map((id) => {
    const m = S.motor.modelos.find((x) => x.id === id);
    return h("button", { class: "modelo" + (id === atual ? " on" : ""), "data-id": id, onclick: () => escolher(id) }, h("b", {}, MODELOS[id][0]), h("span", {}, MODELOS[id][1]), h("small", {}, m.pronto ? "Pronta para usar" : `Baixa ${m.mb} MB`));
  });
  function janelaMotor() {
    if (baixando) return;
    let q = S.prefs.qualidade || (S.motor.modelos.find((m) => m.pronto) || {}).id || S.motor.sugerido;
    const grade = h("div", { class: "modelos" });
    const pintar = () => grade.replaceChildren(...cartoes(q, (id) => { q = id; pintar(); }));
    pintar();
    const placa = h("input", { type: "checkbox", checked: !!S.motor.gpu });
    const fechar = janela(h("h3", {}, "Escolha a qualidade"), h("p", {}, "O motor é baixado uma vez e fica no seu PC. Dá para mudar depois nos Ajustes."), grade,
      S.motor.gpu && !S.motor.programa && h("div", { class: "toggle" }, h("div", {}, h("b", {}, "Usar a placa NVIDIA"), h("p", {}, "Bem mais rápido. O download do motor é maior.")), h("label", { class: "switch" }, placa, h("span", {}))),
      h("div", { class: "modal-actions" }, h("button", { class: "btn ghost", onclick: () => fechar() }, "Agora não"), h("button", { class: "btn primary", onclick: () => { fechar(); baixar({ modelo: q, placa: placa.checked }); } }, "Baixar e continuar")));
  }
  const baixar = com(async (o) => {
    baixando = true;
    const texto = h("p", { id: "bxTexto" }, "Preparando..."), barra = h("div", { class: "progress indet" }, h("i"));
    const fechar = janela(h("h3", {}, "Baixando o motor"), texto, barra, h("div", { class: "modal-actions" }, h("button", { class: "btn", onclick: com(() => chamar("instalar-parar")) }, "Cancelar")));
    S.aoBaixar = (a) => {
      if (!a || !a.total) return;
      const mb = (n) => Math.round(n / 1e6).toLocaleString(LOCALE);
      texto.textContent = a.etapa === "motor" ? `Motor: ${mb(a.feito)} de ${mb(a.total)} MB` : `Qualidade: ${mb(a.feito)} de ${mb(a.total)} MB`;
      barra.classList.remove("indet"); barra.firstChild.style.width = 100 * a.feito / a.total + "%";
    };
    try { const m = await chamar("instalar", o); if (m) { S.motor = m; S.prefs = await chamar("prefs"); aviso("Tudo pronto para transcrever", "ok"); } }
    finally { baixando = false; S.aoBaixar = null; fechar(); ajustes(); }
  });

  // ---------------------------------------------------------------- gravar reunião
  const janelaGravar = com(async () => {
    const mics = await Som.microfones(), P = S.prefs;
    const mic = h("input", { type: "checkbox", checked: P.mic && mics.length > 0, disabled: !mics.length }), som = h("input", { type: "checkbox", checked: P.som });
    const qual = h("select", { class: "notranslate", hidden: !mics.length }, mics.map((d) => h("option", { value: d.deviceId, selected: d.deviceId === P.micId }, d.label || "Microfone")));
    const liga = (titulo, sub, c) => h("div", { class: "toggle" }, h("div", {}, h("b", {}, titulo), h("p", {}, sub)), h("label", { class: "switch" }, c, h("span", {})));
    const fechar = janela(h("h3", {}, "Gravar reunião"), h("p", {}, "Com os dois ligados, o texto separa o que você disse do que os outros disseram."),
      liga("Microfone", mics.length ? "A sua voz" : "Nenhum microfone encontrado", mic), qual, liga("Som do PC", "A voz dos outros na chamada", som),
      h("p", { class: "nota" }, "Avise os participantes de que a conversa está sendo gravada."),
      h("div", { class: "modal-actions" }, h("button", { class: "btn ghost", onclick: () => fechar() }, "Cancelar"), h("button", { class: "btn primary", onclick: com(async () => {
        const o = { mic: mic.checked, som: som.checked, micId: qual.value || "" };
        fechar();
        await Som.gravar(o);
        S.prefs = await chamar("prefs", o);
        $("#grav").hidden = false; $("#gravar").disabled = true;
        medir();
      }) }, icone("mic"), "Começar a gravar")));
  });
  function medir() {
    const m = Som.medir();
    if (!m) return;
    $("#gravTempo").textContent = L.curto(m.s);
    for (const [id, v] of [["nivelMic", m.mic], ["nivelSom", m.som]]) { $("#" + id).closest(".nivel").hidden = v === undefined; $("#" + id).style.width = 100 * (v || 0) + "%"; }
    setTimeout(medir, 150);
  }
  const pararGravacao = com(async () => {
    $("#grav").hidden = true; $("#gravar").disabled = false;
    const id = await Som.parar();
    if (id) escolher(id);
  });
  Som.aoFalhar = (e) => { aviso(`A gravação parou: ${e.message}`, "err"); pararGravacao(); };

  // ---------------------------------------------------------------- ajustes
  const pref = com(async (m) => { S.prefs = await chamar("prefs", m); if (S.aberto) S.aberto.legendas = null; });
  function ajustes() {
    const P = S.prefs, M = S.motor;
    const usada = P.qualidade || (M.modelos.find((m) => m.pronto) || {}).id;
    $("#modelos").replaceChildren(...cartoes(usada, (id) => { const m = M.modelos.find((x) => x.id === id); if (m.pronto && M.programa) pref({ qualidade: id }).then(ajustes); else baixar({ modelo: id, placa: !!M.gpu }); }));
    $("#motorInfo").textContent = !M.programa ? "Ainda não baixado" : M.programa.placa ? "Usando a placa NVIDIA" : M.programa.de === "ia" ? "Usando o motor que a IA local já tinha" : "Usando o processador";
    const t = $("#motorTrocar");
    t.hidden = !M.programa || !(M.gpu || M.programa.placa);
    t.textContent = M.programa && M.programa.placa ? "Usar o processador" : "Usar a placa NVIDIA";
    t.onclick = () => baixar({ trocar: true, placa: !M.programa.placa });
    $("#idioma").replaceChildren(...opcoesIdioma(P.idioma));
    $("#termos").value = P.termos; $("#gravacoes").textContent = P.gravacoes;
    $("#horarios").checked = P.horarios; $("#notificar").checked = P.notificar;
    for (const b of $("#colunas").children) b.classList.toggle("on", Number(b.dataset.v) === P.colunas);
  }
  $("#idioma").onchange = (e) => pref({ idioma: e.target.value });
  $("#termos").onchange = (e) => pref({ termos: e.target.value });
  $("#horarios").onchange = (e) => pref({ horarios: e.target.checked });
  $("#notificar").onchange = (e) => pref({ notificar: e.target.checked });
  $("#colunas").onclick = (e) => { const v = Number(e.target.dataset.v); if (v) pref({ colunas: v }).then(ajustes); };
  $("#pasta").onclick = com(async () => { S.prefs = await chamar("pasta-gravacoes"); ajustes(); });
  for (const t of document.querySelectorAll("[data-tab]")) t.onclick = () => {
    for (const o of document.querySelectorAll("[data-tab]")) { o.classList.toggle("active", o === t); $("#tab-" + o.dataset.tab).hidden = o !== t; }
    if (t.dataset.tab === "ajustes") { if (S.midia) S.midia.pause(); com(async () => { S.motor = await chamar("motor"); ajustes(); })(); }
  };

  // ---------------------------------------------------------------- entrada de arquivos
  const receber = (r) => {
    if (!r) return;
    if (r.fora) aviso(r.fora === 1 ? "1 arquivo ficou de fora: não é áudio nem vídeo conhecido" : `${r.fora} arquivos ficaram de fora: não são áudio nem vídeo conhecidos`, "err");
    if (r.novos.length) escolher(r.novos[0]);
  };
  $("#adicionar").onclick = com(async () => receber(await chamar("pick")));
  $("#daMidia").onclick = com(async () => receber(await chamar("pick-library")));
  $("#gravar").onclick = () => janelaGravar();
  $("#gravParar").onclick = pararGravacao;
  let dentro = 0;
  const temArquivo = (e) => [...e.dataTransfer.types].includes("Files");
  addEventListener("dragenter", (e) => { if (temArquivo(e)) { dentro++; $("#solte").hidden = false; } });
  addEventListener("dragleave", (e) => { if (temArquivo(e) && --dentro <= 0) { dentro = 0; $("#solte").hidden = true; } });
  addEventListener("dragover", (e) => { if (temArquivo(e)) e.preventDefault(); });
  addEventListener("drop", com(async (e) => {
    if (!temArquivo(e)) return;
    e.preventDefault(); dentro = 0; $("#solte").hidden = true;
    const arquivos = [...e.dataTransfer.files];
    if (!piphin.pathForFile) return aviso("Para soltar arquivos aqui, atualize a Central. Por enquanto, use Adicionar arquivos.", "err");
    receber(await chamar("add-paths", arquivos.map((f) => piphin.pathForFile(f)).filter(Boolean)));
  }));
  addEventListener("keydown", (e) => {
    if (!e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.key === "o") { e.preventDefault(); $("#adicionar").click(); }
    if (e.key === "f" && $("#busca")) { e.preventDefault(); $("#busca").focus(); }
  });

  // ---------------------------------------------------------------- avisos do motor
  piphin.on("item", (x) => {
    const antes = item(x.id);
    if (OCUPADO.includes(x.estado) && x.estado !== "transcrevendo") S.avanco.delete(x.id);
    if (!antes) S.itens.unshift(x); else S.itens[S.itens.indexOf(antes)] = x;
    if (x.estado === "transcrevendo") S.inicio = Date.now();
    if (!S.sel) S.sel = x.id;
    if (S.sel === x.id && !(S.aberto && S.aberto.id === x.id && x.estado === "pronto")) escolher(x.id); else desenharLista();
  });
  piphin.on("avanco", ({ id, v }) => {
    S.avanco.set(id, v); desenharLista();
    if (S.sel !== id || !$("#barra")) return;
    $("#barra").style.width = 100 * v + "%";
    const s = (Date.now() - S.inicio) / 1000, falta = v > 0.03 && s > 8 ? s * (1 - v) / v : 0;
    $("#restam").textContent = !falta ? "" : falta < 60 ? "Menos de 1 minuto" : `Cerca de ${Math.ceil(falta / 60)} min`;
  });
  piphin.on("ao-vivo", ({ id, trecho, limpar }) => {
    if (limpar) return S.vivo.set(id, []);
    const l = S.vivo.get(id) || S.vivo.set(id, []).get(id);
    l.push(trecho.t); if (l.length > 200) l.shift();
    if (S.sel === id && $("#vivo")) { const c = $("#vivo").parentElement, fim = c.scrollHeight - c.scrollTop - c.clientHeight < 80; $("#vivo").append(h("p", {}, trecho.t)); if (fim) c.scrollTop = c.scrollHeight; }
  });
  piphin.on("baixando", (a) => { if (S.aoBaixar) S.aoBaixar(a); });
  piphin.on("precisa-motor", (m) => { S.motor = m; janelaMotor(); });
  piphin.on("mostrar", (id) => escolher(id));

  com(async () => {
    const r = await chamar("ui-ready");
    Object.assign(S, { prefs: r.prefs, itens: r.itens, motor: r.motor, video: r.video });
    $("#daMidia").hidden = !r.midia;
    ajustes();
    await escolher(S.sel || (S.itens[0] && S.itens[0].id));
    window.PRONTA = true;
  })();
})();
