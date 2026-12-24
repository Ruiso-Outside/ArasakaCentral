// O relevo do Início: uma malha de pontos em perspectiva que se move devagar. A altura das ondas acompanha o uso da CPU.
// Para sozinho com a janela escondida ou fora do Início; com "reduzir movimento" ligado no sistema, fica parado.
const Relief = (() => {
  const COLS = 80, ROWS = 38, FRAME = 1000 / 24;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let canvas = null, raf = 0, last = 0, t = 40, load = .2, want = .2;

  const height = (x, z) => Math.sin(x * 2.1 + t * .32 + z * 1.3) * .5 + Math.sin(x * 4.7 - t * .21 + z * 2.9) * .24 + Math.sin(z * 5.3 + t * .27 - x * 1.4) * .3;
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const amp = h * (.13 + load * .3);
    for (let r = 0; r < ROWS; r++) {
      const d = r / (ROWS - 1), near = d * d * .72 + d * .28; // 0: horizonte, 1: perto
      const y0 = h * (.36 + near * .6), spread = w * (.62 + near * .95), size = 1.1 + near * 1.8;
      for (let c = 0; c < COLS; c++) {
        const u = c / (COLS - 1) - .5, x = w * .56 + u * spread;
        if (x < -4 || x > w + 4) continue;
        const e = height(u * 3, d * 2.2), y = y0 - e * amp * (.35 + near * .65);
        const crest = Math.max(0, Math.min(1, (e + .35) / 1.15)), edge = Math.min(1, d * 5) * Math.min(1, (1 - d) * 6);
        g.globalAlpha = edge * (.34 + crest * .66);
        g.fillStyle = `rgb(${Math.round(42 + crest * crest * 190)},${Math.round(47 + crest * crest * 186)},255)`;
        g.fillRect(x, y, size, size);
      }
    }
    g.globalAlpha = 1;
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < FRAME) return;
    const dt = Math.min(.1, (now - last) / 1000);
    last = now; t += dt; load += (want - load) * Math.min(1, dt * 1.2);
    draw();
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; canvas = null; }
  function mount(el) { stop(); canvas = el; draw(); if (!still.matches) raf = requestAnimationFrame(loop); }
  addEventListener("resize", () => canvas && draw());
  return { mount, stop, load: (pct) => { want = Math.max(0, Math.min(1, pct / 100)); if (still.matches && canvas) { load = want; draw(); } } };
})();
