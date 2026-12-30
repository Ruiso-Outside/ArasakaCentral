// Desenho: a pista onde as notas vêm vindo, o braço da guitarra e o mapa da música.
"use strict";
const Pista = (() => {
  // uma cor por corda, da mais aguda para a mais grave (paleta de dados da Central, conferida para daltonismo)
  const CORES = ["#5b8de6", "#46a067", "#c98420", "#9a7fe0", "#dc6a8c", "#d26a45", "#2a97bd", "#a8931c"];
  const FONTE = '"Mona Sans", "Segoe UI", sans-serif', OK = "#45c48a", ERRO = "#ff7a7a", TXT = "#f1f1f6", TXT2 = "#a9aabd", TXT3 = "#818298", LINHA = "rgba(226,228,255,.12)", FUNDO = "#07070f", BASE = "#19192d";
  function preparar(cv) {
    const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1, w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, r.width, r.height);
    g.textAlign = "center"; g.textBaseline = "middle";
    return [g, r.width, r.height];
  }
  const caixa = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const linhaDe = (c, n, inv) => (inv ? n - 1 - c : c);

  // px por segundo: a música cheia de notas anda mais aberta, para os números não se amontoarem
  function escala(notas) {
    const v = []; for (let i = 1; i < notas.length; i++) v.push(notas[i].t - notas[i - 1].t);
    v.sort((a, b) => a - b);
    return Math.max(150, Math.min(460, 38 / (v[Math.floor(v.length * 0.1)] || 0.25)));
  }

  function pista(cv, { p, pos, px, nomes, julgadas, inv, de, ate, espera }) {
    const [g, W, H] = preparar(cv), n = p.cordas.length, X = Math.max(150, W * 0.2), topo = 34, base = 30, esp = (H - topo - base) / n, y = (c) => topo + esp * (linhaDe(c, n, inv) + 0.5), alt = Math.min(40, esp * 0.74);
    const x = (t) => X + (t - pos) * px, t0 = pos - X / px - 0.5, t1 = pos + (W - X) / px + 0.5;
    // compassos e tempos
    g.lineWidth = 1;
    for (const b of p.pulsos) if (b.t > t0 && b.t < t1) { g.strokeStyle = b.forte ? "rgba(226,228,255,.2)" : "rgba(226,228,255,.06)"; g.beginPath(); g.moveTo(Math.round(x(b.t)) + 0.5, topo); g.lineTo(Math.round(x(b.t)) + 0.5, H - base); g.stroke(); }
    g.font = `500 12px ${FONTE}`; g.textAlign = "left";
    for (const c of p.compassos) if (c.t > t0 && c.t < t1) { g.fillStyle = TXT3; g.fillText(c.numero, x(c.t) + 6, topo - 14); if (c.parte) { g.fillStyle = TXT2; g.fillText(c.parte, x(c.t) + 34, topo - 14); } }
    g.textAlign = "center";
    for (let c = 0; c < n; c++) { g.strokeStyle = CORES[c]; g.globalAlpha = 0.45; g.lineWidth = 1 + c * 0.35; g.beginPath(); g.moveTo(0, y(c)); g.lineTo(W, y(c)); g.stroke(); g.globalAlpha = 1; }
    // fora do trecho escolhido fica apagado
    g.fillStyle = "rgba(7,7,15,.72)";
    if (x(de) > 0) g.fillRect(0, topo - 24, x(de), H - topo); if (x(ate) < W) g.fillRect(x(ate), topo - 24, W, H - topo);
    // linha do agora
    g.fillStyle = "rgba(163,166,255,.1)"; g.fillRect(X - 20, topo - 6, 40, H - topo - base + 12);
    g.fillStyle = "#a3a6ff"; g.fillRect(X - 1, topo - 6, 2, H - topo - base + 12);
    // notas
    for (let k = p.notas.length - 1; k >= 0; k--) {
      const e = p.notas[k]; if (e.t > t1 || e.fim < t0) continue;
      const j = julgadas.get(e.i), dentro = e.t >= de - 0.001 && e.t < ate - 0.001, X0 = x(e.t);
      g.globalAlpha = !dentro ? 0.25 : j && j.r === "perdida" ? 0.32 : 1;
      let alto = 1e9;
      for (const o of e.notas) {
        const Y = y(o.c), larg = Math.max(28, g.measureText(o.casa).width + 18), rabo = x(e.fim) - X0 - 5; alto = Math.min(alto, Y - alt / 2);
        if (rabo > larg && !e.pm) { g.fillStyle = CORES[o.c]; const a = g.globalAlpha; g.globalAlpha = a * 0.38; caixa(g, X0, Y - 4, rabo, 8, 4); g.fill(); g.globalAlpha = a; }
        const errada = j && j.r === "errada", certa = j && j.r === "certa";
        caixa(g, X0 - larg / 2, Y - alt / 2, larg, alt, 6);
        g.fillStyle = errada ? "#2a1420" : certa ? OK : e.pm ? BASE : CORES[o.c]; g.fill();
        if (errada || (e.pm && !certa)) { g.strokeStyle = errada ? ERRO : CORES[o.c]; g.lineWidth = 2; g.stroke(); }
        g.fillStyle = certa || (!errada && !e.pm) ? "#07070f" : errada ? ERRO : TXT;
        g.font = `650 ${Math.min(18, alt * 0.52)}px ${FONTE}`;
        g.fillText(o.morta ? "×" : o.harm ? `<${o.casa}>` : o.casa, X0, Y + 1);
      }
      g.font = `600 11px ${FONTE}`;
      if (j && j.r === "certa" && x(e.t) > X - 160) { g.fillStyle = OK; g.fillText("✓", X0, alto - 8); }
      else if (j && j.r === "errada" && j.texto) { // erros iguais em sequência: escreve uma vez só, para os textos não se atropelarem
        const ant = p.notas[k - 1], ja = ant && julgadas.get(ant.i); g.font = `650 12px ${FONTE}`;
        if (!(ja && ja.r === "errada" && ja.texto === j.texto && X0 - x(ant.t) < g.measureText(j.texto).width + 8)) { g.fillStyle = ERRO; g.fillText(j.texto, X0, alto - 9); }
      }
      else if (e.ligada && dentro) { g.strokeStyle = TXT2; g.lineWidth = 1.5; const ant = p.notas[k - 1]; if (ant) { const xa = x(ant.t); g.beginPath(); g.moveTo(xa + 6, alto - 3); g.quadraticCurveTo((xa + X0) / 2, alto - 16, X0 - 6, alto - 3); g.stroke(); } }
      else if (e.pm) { g.fillStyle = TXT3; g.fillText("PM", X0, alto - 8); }
      if (e.nome || e.letra) { // acorde e o pedaço da letra que se canta nele
        const Y = H - base / 2; g.save(); g.beginPath(); g.rect(X0 - 14, H - base, Math.max(40, x(e.fim) - X0 - 6), base); g.clip(); g.textAlign = "left";
        g.font = `650 14px ${FONTE}`; g.fillStyle = TXT; g.fillText(e.nome, X0 - 14, Y); const w = e.nome ? g.measureText(e.nome).width + 10 : 0;
        g.font = `500 13px ${FONTE}`; g.fillStyle = TXT2; g.fillText(e.letra || "", X0 - 14 + w, Y); g.restore();
      }
      g.globalAlpha = 1;
    }
    // nome das cordas
    const f = g.createLinearGradient(0, 0, 64, 0); f.addColorStop(0, FUNDO); f.addColorStop(0.7, FUNDO); f.addColorStop(1, "rgba(7,7,15,0)");
    g.fillStyle = f; g.fillRect(0, topo - 24, 64, H - topo + 24);
    g.font = `650 14px ${FONTE}`; for (let c = 0; c < n; c++) { g.fillStyle = CORES[c]; g.fillText(nomes[c], 26, y(c)); }
    if (espera) { g.strokeStyle = "#a3a6ff"; g.lineWidth = 2; const r = 22 + 4 * Math.sin(performance.now() / 220); for (const o of espera.notas) { g.beginPath(); g.arc(x(espera.t), y(o.c), r, 0, 7); g.stroke(); } }
  }

  // braço visto como a tablatura: corda aguda em cima (ou invertido), pestana à esquerda
  function braco(cv, { p, agora, depois, nomes, inv, casas }) {
    const [g, W, H] = preparar(cv), n = p.cordas.length, E = 64, topo = 12, base = 24, esp = (H - topo - base) / n, y = (c) => topo + esp * (linhaDe(c, n, inv) + 0.5);
    const larg = W - E - 18, passo = larg / casas, x = (f) => (f === 0 ? E - 16 : E + passo * (f - 0.5));
    g.fillStyle = "#121223"; g.fillRect(E, topo, larg, H - topo - base);
    g.fillStyle = "rgba(226,228,255,.1)";
    for (const f of [3, 5, 7, 9, 12, 15, 17, 19, 21, 24]) if (f <= casas) for (const d of f % 12 ? [0.5] : [0.3, 0.7]) { g.beginPath(); g.arc(x(f), topo + (H - topo - base) * d, 5, 0, 7); g.fill(); }
    for (let f = 0; f <= casas; f++) { g.fillStyle = f ? "rgba(226,228,255,.2)" : TXT2; g.fillRect(E + passo * f - (f ? 0.5 : 2), topo, f ? 1.5 : 4, H - topo - base); }
    g.font = `500 11.5px ${FONTE}`; g.fillStyle = TXT3; for (let f = 1; f <= casas; f++) if (casas <= 15 || [1, 3, 5, 7, 9, 12, 15, 17, 19, 21, 24].includes(f)) g.fillText(f, x(f), H - 11);
    for (let c = 0; c < n; c++) { g.fillStyle = CORES[c]; g.globalAlpha = 0.55; const h = 1 + c * 0.4; g.fillRect(E, y(c) - h / 2, larg, h); g.globalAlpha = 1; g.font = `650 13px ${FONTE}`; g.fillText(nomes[c], 18, y(c)); }
    const r = Math.min(15, esp * 0.46, passo * 0.45);
    const por = (e, forte) => { if (e) for (const o of e.notas) { g.globalAlpha = forte ? 1 : 0.4; g.beginPath(); g.arc(x(o.casa), y(o.c), forte ? r : r * 0.8, 0, 7); if (forte) { g.fillStyle = CORES[o.c]; g.fill(); g.fillStyle = "#07070f"; } else { g.strokeStyle = CORES[o.c]; g.lineWidth = 2; g.stroke(); g.fillStyle = TXT2; } g.font = `650 ${Math.max(10, r * 0.85)}px ${FONTE}`; g.fillText(o.morta ? "×" : o.casa, x(o.casa), y(o.c) + 1); g.globalAlpha = 1; } };
    if (depois && !(agora && depois.notas.every((o) => agora.notas.some((q) => q.c === o.c && q.casa === o.casa)))) por(depois, false);
    por(agora, true);
  }

  // mapa: um bloco por compasso, com a cor do acerto; arrastar escolhe o trecho
  function mapa(cv, { p, acertos, pos, de, ate }) {
    const [g, W, H] = preparar(cv), D = p.duracao, x = (t) => (t / D) * W;
    p.compassos.forEach((c, i) => {
      const a = acertos[i], dentro = i >= de && i <= ate, X = x(c.t), w = Math.max(1, x(c.fim) - X - 1);
      g.globalAlpha = dentro ? 1 : 0.3;
      g.fillStyle = "#24243b"; g.fillRect(X, 4, w, H - 8);
      if (a != null) { g.fillStyle = a >= 0.8 ? OK : a >= 0.5 ? "#e6b455" : ERRO; const h = Math.max(3, (H - 8) * a); g.fillRect(X, H - 4 - h, w, h); }
      g.globalAlpha = 1;
    });
    g.strokeStyle = "#a3a6ff"; g.lineWidth = 2; if (de > 0 || ate < p.compassos.length - 1) g.strokeRect(x(p.compassos[de].t) + 1, 1, x(p.compassos[ate].fim) - x(p.compassos[de].t) - 2, H - 2);
    g.fillStyle = TXT; g.fillRect(x(Math.max(0, pos)) - 1, 0, 2, H);
  }
  return { pista, braco, mapa, escala, CORES };
})();
