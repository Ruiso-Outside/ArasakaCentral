// O lago do Início: céu na hora de verdade (nascer, dia, entardecer, noite, com a fase real da lua), água e reflexos.
// As lanternas são botões de verdade por cima (app.js); aqui só entram os reflexos delas.
// O que não se mexe é desenhado uma vez e guardado; o resto roda a 24 quadros por segundo e para quando ninguém olha.
(function () {
  const FPS = 24, HORIZON = 0.42;
  // hora -> cores do céu (alto, meio, linha do horizonte), da água (longe, perto) e dos morros
  const SKY = [
    [0, "#071a26", "#0f3140", "#25545d", "#1f4d58", "#0c2630", "#0d2a35"],
    [4.5, "#0b2230", "#1b4350", "#4a6f70", "#355f66", "#0c2630", "#12323d"],
    [6, "#24485c", "#8a7480", "#f0a878", "#a8786f", "#12323d", "#33505a"],
    [8, "#2b6478", "#5f9c9f", "#c9d3b0", "#5e9795", "#14414e", "#3a6f74"],
    [13, "#235f75", "#4d97a0", "#a9cdb9", "#4f9199", "#14414e", "#2f6a72"],
    [16.5, "#255a70", "#6a8f92", "#e6c08c", "#7d9489", "#143d4a", "#36636b"],
    [18.2, "#23405a", "#8d5f73", "#f39a63", "#a46a60", "#11303b", "#33434f"],
    [19.5, "#10293a", "#34475d", "#8a6a6e", "#4a5b65", "#0d2934", "#182f3b"],
    [21, "#071a26", "#0f3140", "#25545d", "#1f4d58", "#0c2630", "#0d2a35"],
    [24, "#071a26", "#0f3140", "#25545d", "#1f4d58", "#0c2630", "#0d2a35"],
  ];
  const mix = (a, b, k) => window.Lanterns.mix(a, b, k);
  function skyAt(h) {
    let i = 0;
    while (i < SKY.length - 2 && SKY[i + 1][0] <= h) i++;
    const a = SKY[i], b = SKY[i + 1], k = (h - a[0]) / (b[0] - a[0]);
    return a.slice(1).map((c, n) => mix(c, b[n + 1], k));
  }
  const nightness = (h) => (h < 5 || h > 20 ? 1 : h < 7 ? (7 - h) / 2 : h > 18 ? (h - 18) / 2 : 0);
  // fase da lua: 0 nova, .5 cheia
  const moonPhase = (d) => { const p = ((d.getTime() / 86400000 - 10962.76) / 29.530588) % 1; return p < 0 ? p + 1 : p; };
  const rnd = (s) => { let x = s; return () => ((x = (x * 16807) % 2147483647) / 2147483647); };

  let cv = null, g = null, W = 0, H = 0, dpr = 1, timer = null, bg = null, bgKey = "", t = 0, wind = 0.2, lanterns = [], stars = [], flies = [], streaks = [];
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.body.classList.contains("calm");
  const now = () => { const f = window.__lakeHour; const d = new Date(); return { h: typeof f === "number" ? f : d.getHours() + d.getMinutes() / 60, d }; };

  function hills(c, y, amp, seed, color) {
    const r = rnd(seed), a = [r() * 6, r() * 6, r() * 6];
    c.beginPath(); c.moveTo(0, y);
    for (let x = 0; x <= W; x += 8) {
      const u = x / 420;
      c.lineTo(x, y - amp * (0.5 + 0.28 * Math.sin(u * 1.1 + a[0]) + 0.16 * Math.sin(u * 2.7 + a[1]) + 0.06 * Math.sin(u * 7.3 + a[2])));
    }
    c.lineTo(W, y); c.closePath(); c.fillStyle = color; c.fill();
  }

  // céu, astro, morros e a água parada
  function drawStill() {
    const { h, d } = now(), key = [W, H, dpr, Math.round(h * 12)].join();
    if (bgKey === key) return;
    bgKey = key;
    bg = bg || document.createElement("canvas");
    bg.width = cv.width; bg.height = cv.height;
    const c = bg.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [s0, s1, s2, w0, w1, hill] = skyAt(h), hy = H * HORIZON, night = nightness(h);
    let gr = c.createLinearGradient(0, 0, 0, hy);
    gr.addColorStop(0, s0); gr.addColorStop(.58, s1); gr.addColorStop(1, s2);
    c.fillStyle = gr; c.fillRect(0, 0, W, hy + 1);
    // sol das 6 às 18, lua das 18 às 6: atravessam o céu da esquerda para a direita
    const day = h >= 6 && h < 18.2, k = day ? (h - 6) / 12.2 : ((h + (h < 6 ? 24 : 0)) - 18.2) / 11.8;
    const ax = W * (.12 + .76 * k), ay = hy - Math.sin(Math.PI * k) * hy * .74 - 6, R = day ? 24 : 21;
    const halo = c.createRadialGradient(ax, ay, 0, ax, ay, day ? 260 : 190);
    halo.addColorStop(0, day ? "rgba(255,232,184,.6)" : "rgba(226,240,232,.26)"); halo.addColorStop(.4, day ? "rgba(255,232,184,.2)" : "rgba(226,240,232,.08)"); halo.addColorStop(1, day ? "rgba(255,232,184,0)" : "rgba(226,240,232,0)");
    c.fillStyle = halo; c.fillRect(0, 0, W, hy);
    if (day) { c.fillStyle = "#fff0cc"; c.beginPath(); c.arc(ax, ay, R, 0, 7); c.fill(); }
    else {
      const p = moonPhase(d), wax = p < .5, lit = (1 - Math.cos(2 * Math.PI * p)) / 2;
      c.save(); c.translate(ax, ay); if (!wax) c.scale(-1, 1);
      c.fillStyle = "rgba(226,240,232,.1)"; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill();
      c.fillStyle = "#f3eeda"; c.beginPath(); c.arc(0, 0, R, -Math.PI / 2, Math.PI / 2);
      c.ellipse(0, 0, Math.abs(1 - 2 * lit) * R, R, 0, Math.PI / 2, -Math.PI / 2, lit < .5); c.fill(); c.restore();
    }
    hills(c, hy, hy * .34, 11, mix(hill, s2, .55)); hills(c, hy, hy * .22, 29, mix(hill, s2, .26)); hills(c, hy, hy * .11, 71, hill);
    // névoa na linha da água
    gr = c.createLinearGradient(0, hy - 46, 0, hy + 34);
    gr.addColorStop(0, "rgba(220,238,228,0)"); gr.addColorStop(.55, `rgba(220,238,228,${.2 - night * .08})`); gr.addColorStop(1, "rgba(220,238,228,0)");
    gr = [gr, c.createLinearGradient(0, hy, 0, H)];
    gr[1].addColorStop(0, w0); gr[1].addColorStop(.5, mix(w0, w1, .72)); gr[1].addColorStop(1, "#0c2630");
    c.fillStyle = gr[1]; c.fillRect(0, hy, W, H - hy);
    c.fillStyle = gr[0]; c.fillRect(0, hy - 46, W, 80);
    // caminho de luz do sol ou da lua na água
    const r = rnd(5);
    for (let y = hy + 3; y < H * .9; y += 4) {
      const u = (y - hy) / (H - hy), w = 14 + u * 90;
      c.fillStyle = `rgba(255,240,206,${(day ? .3 : .17) * (1 - u) * (.4 + r() * .6)})`;
      c.fillRect(ax - w / 2 + (r() - .5) * w * .7, y, w * (.3 + r() * .6), 1.5);
    }
    cv.dataset.night = night.toFixed(2);
    bg.night = night;
  }

  function frame() {
    if (!cv || !cv.isConnected) return stop();
    drawStill();
    const night = bg.night, hy = H * HORIZON;
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bg, 0, 0); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (night > .15) for (const s of stars) { g.globalAlpha = night * s.a * (.65 + .35 * Math.sin(t * s.v + s.p)); g.fillStyle = "#fbf1df"; g.fillRect(s.x * W, s.y * hy, s.r, s.r); }
    g.globalAlpha = 1;
    // ondulações: quanto mais o processador trabalha, mais vento na água
    g.lineWidth = 1; g.strokeStyle = "#d9efe6";
    for (const s of streaks) {
      const y = hy + 6 + (H - hy) * s.y, x = ((s.x * W + t * (4 + wind * 34) * (.3 + s.y)) % (W + 160)) - 80, w = (18 + s.w * 90) * (.35 + s.y);
      g.globalAlpha = (.05 + .1 * wind) * (.5 + .5 * Math.sin(t * .8 + s.p)); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y + 1.6 + wind * 2.4, x + w, y); g.stroke();
    }
    // reflexo de cada lanterna acesa
    g.globalCompositeOperation = "screen";
    for (const l of lanterns) {
      if (!l.lit) continue;
      const len = 104 * l.s, amp = 2 + wind * 5;
      const pool = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, 92 * l.s);
      pool.addColorStop(0, l.color + "55"); pool.addColorStop(1, l.color + "00");
      g.globalAlpha = .75 + .25 * night; g.fillStyle = pool; g.save(); g.translate(0, l.y * .62); g.scale(1, .38); g.fillRect(l.x - 100, l.y - 100, 200, 200); g.restore();
      g.fillStyle = l.color;
      for (let y = 0; y < len; y += 5) {
        const u = y / len, w = 40 * l.s * (1 - u * .55), dx = Math.sin(t * 2.1 + y * .16 + l.p) * amp * (.4 + u);
        g.globalAlpha = .27 * (1 - u) * (.7 + .3 * night); g.fillRect(l.x - w / 2 + dx, l.y + y, w, 2.4);
      }
    }
    g.globalCompositeOperation = "source-over";
    if (night > .4) for (const f of flies) {
      const x = (f.x + .03 * Math.sin(t * .23 * f.v + f.p)) * W, y = hy * .92 + (f.y + .05 * Math.sin(t * .31 * f.v + f.p * 2)) * (H - hy) * .8;
      g.globalAlpha = Math.max(0, Math.sin(t * .9 * f.v + f.p)) * .8 * night; g.fillStyle = "#e8f29a"; g.beginPath(); g.arc(x, y, 1.5, 0, 7); g.fill();
      g.globalAlpha *= .16; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }

  function size() {
    if (!cv) return;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    dpr = Math.min(1.5, devicePixelRatio || 1); W = w; H = h;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    frame();
  }
  function stop() { clearInterval(timer); timer = null; }
  function play() {
    stop();
    if (!cv || document.hidden) return;
    frame();
    if (still()) return;
    timer = setInterval(() => { t += 1 / FPS; frame(); }, 1000 / FPS);
  }
  const ro = new ResizeObserver(size);
  document.addEventListener("visibilitychange", play);

  window.Lake = {
    HORIZON,
    mount(canvas) {
      if (cv !== canvas) { ro.disconnect(); cv = canvas; g = cv.getContext("2d", { alpha: false }); ro.observe(cv); bgKey = ""; }
      if (!stars.length) {
        const r = rnd(97);
        stars = Array.from({ length: 110 }, () => ({ x: r(), y: Math.pow(r(), 1.4) * .82, r: r() < .12 ? 2 : 1.2, a: .3 + r() * .7, v: .4 + r() * 1.6, p: r() * 6 }));
        flies = Array.from({ length: 14 }, () => ({ x: r(), y: r(), v: .5 + r(), p: r() * 6 }));
        streaks = Array.from({ length: 70 }, () => ({ x: r(), y: r() * r(), w: r(), p: r() * 6 }));
      }
      size(); play();
    },
    // lanternas acesas, para os reflexos: [{ x, y (linha da água), s (escala), color, lit }]
    reflect(list) { lanterns = list.map((l, i) => ({ ...l, p: i * 1.7 })); if (!timer && cv) frame(); },
    wind(cpu) { wind += (Math.min(1, Math.max(.08, cpu / 70)) - wind) * .3; },
    play, stop,
  };
})();
