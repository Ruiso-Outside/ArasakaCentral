// As lanternas da Central: cada módulo e app é uma lanterna de papel. A figura dentro dela é a sombra do que ele faz,
// a cor do papel é só dele e a luz diz o estado (acesa: rodando; apagada: parado ou ainda não instalado).
// Também usado pelo scripts/make-icons.js para desenhar os ícones em PNG (por isso funciona no Node).
(function (root) {
  // id do catálogo -> figura (Lucide), formato do papel, cor e, em uma expressão, para que serve
  const META = {
    "llm-local": { glyph: "brain", shape: "gota", color: "#7fd3c0", what: "IA no seu PC" },
    macro: { glyph: "keyboard", shape: "caixa", color: "#e8a0d0", what: "macros e atalhos" },
    infohardware: { glyph: "heart-pulse", shape: "globo", color: "#ff8f7a", what: "saúde do hardware" },
    foto: { glyph: "palette", shape: "tulipa", color: "#ffa86b", what: "editor de imagens" },
    video: { glyph: "film", shape: "caixa", color: "#ff9c9c", what: "editor de vídeo" },
    som: { glyph: "keyboard-music", shape: "sino", color: "#c6a6ff", what: "estúdio de música" },
    turbo: { glyph: "wind", shape: "gota", color: "#9ad7ff", what: "PC mais rápido" },
    rede: { glyph: "waypoints", shape: "globo", color: "#86c8f0", what: "rede e Wi-Fi" },
    server: { glyph: "anchor", shape: "sino", color: "#8fb8f5", what: "servidores em casa" },
    musica: { glyph: "music", shape: "tulipa", color: "#f7b3d2", what: "músicas livres" },
    jogos: { glyph: "gamepad-2", shape: "globo", color: "#b8e07a", what: "seus jogos" },
    captura: { glyph: "camera", shape: "caixa", color: "#ffd166", what: "prints e gravações" },
    escudo: { glyph: "shield", shape: "sino", color: "#8fdc9f", what: "proteção deste PC" },
    financas: { glyph: "coins", shape: "gota", color: "#ffc94d", what: "suas finanças" },
    conversor: { glyph: "flask-conical", shape: "gota", color: "#a5e3a0", what: "conversor de arquivos" },
    netwatch: { glyph: "scan-eye", shape: "caixa", color: "#7fd8d8", what: "central de segurança" },
    holo: { glyph: "flame", shape: "tulipa", color: "#ff9a5c", what: "salas de conversa" },
    audio: { glyph: "waves", shape: "globo", color: "#9cc4ff", what: "volume sob controle" },
    "arasaka-daemon": { glyph: "book-open", shape: "caixa", color: "#d9b8ff", what: "editor de código" },
    "arasaka-bridge": { glyph: "wine", shape: "tulipa", color: "#f08fa8", what: "programas do Windows no Linux" },
    "arasaka-blackwall": { glyph: "layers", shape: "sino", color: "#a8c6ff", what: "máquinas virtuais" },
    "arasaka-relic": { glyph: "archive", shape: "gota", color: "#ffb347", what: "backups diários" },
    "arasaka-cyberdeck": { glyph: "zap", shape: "globo", color: "#ffe07a", what: "lançador rápido" },
    "arasaka-ripperdoc": { glyph: "wrench", shape: "caixa", color: "#e6b08a", what: "manutenção do Linux" },
    "arasaka-shard": { glyph: "key-round", shape: "gota", color: "#c9b6ff", what: "cofre de senhas" },
    "arasaka-uplink": { glyph: "send", shape: "tulipa", color: "#8fe0e8", what: "arquivos entre PC e celular" },
    "arasaka-gigs": { glyph: "list-checks", shape: "sino", color: "#c5dd84", what: "quadro de tarefas" },
    "arasaka-techie": { glyph: "circuit-board", shape: "globo", color: "#8fd9b0", what: "simulador de montagem de PC" },
  };
  const SHAPES = ["globo", "caixa", "gota", "tulipa", "sino"];
  const COLORS = ["#ffb454", "#f7a8b8", "#9ad7ff", "#b8e07a", "#c6a6ff", "#8fdcc8", "#ffd166", "#ff9c7a"];

  // papel (corpo), nervuras de bambu e onde a figura fica (centro), num quadro de 100 x 120
  const BODY = {
    globo: { d: "M34 18C10 28 6 50 8 62C10 84 24 98 36 102H64C76 98 90 84 92 62C94 50 90 28 66 18Z",
      ribs: "M19 32Q50 40 81 32M10 48Q50 58 90 48M8 65Q50 76 92 65M15 82Q50 92 85 82", cy: 60 },
    caixa: { d: "M20 18H80L88 102H12Z", ribs: "M20 18L12 102M80 18L88 102M18 40H82M15 80H85M36 18L32 102M64 18L68 102", cy: 60 },
    gota: { d: "M50 12C42 30 12 46 12 72C12 91 28 102 40 102H60C72 102 88 91 88 72C88 46 58 30 50 12Z",
      ribs: "M50 12C36 40 32 74 40 102M50 12C64 40 68 74 60 102M27 44Q50 50 73 44M14 64Q50 73 86 64M16 84Q50 93 84 84", cy: 66 },
    tulipa: { d: "M8 26C18 24 24 18 30 14C36 22 44 24 50 16C56 24 64 22 70 14C76 18 82 24 92 26C90 56 82 86 66 102H34C18 86 10 56 8 26Z",
      ribs: "M30 14C26 46 30 80 42 102M70 14C74 46 70 80 58 102M10 46Q50 56 90 46M16 70Q50 80 84 70", cy: 58 },
    sino: { d: "M36 14H64C76 34 74 62 94 88C84 98 70 102 62 102H38C30 102 16 98 6 88C26 62 24 34 36 14Z",
      ribs: "M36 14C38 46 32 78 24 98M64 14C62 46 68 78 76 98M29 34Q50 40 71 34M25 56Q50 63 75 56M14 78Q50 90 86 78", cy: 62 },
  };

  const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  function meta(id, accent) {
    if (META[id]) return META[id];
    const h = hash(id);
    // app que a pessoa adicionou: papel escolhido pelo nome, sem figura (mostra o ícone próprio ou a inicial)
    return { glyph: null, shape: SHAPES[h % SHAPES.length], color: /^#[0-9a-f]{6}$/i.test(accent || "") && !/^#(ff0000|e3121f)$/i.test(accent) ? accent : COLORS[h % COLORS.length], what: "" };
  }
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, k) => "#" + rgb(a).map((v, i) => Math.round(v * (1 - k) + rgb(b)[i] * k).toString(16).padStart(2, "0")).join("");

  let seq = 0;
  // desenho da lanterna (SVG); inner: figura já em coordenadas do quadro (usado nos PNGs)
  function svg({ shape, color }, { lit = true, inner = "" } = {}) {
    const b = BODY[shape] || BODY.globo, id = "ln" + ++seq;
    const stops = lit ? [[0, mix(color, "#fffaf0", .86)], [.34, mix(color, "#fff1cf", .42)], [.74, color], [1, mix(color, "#5a2a1a", .42)]]
      : [[0, mix(color, "#3f6a72", .62)], [1, mix(color, "#1f4854", .84)]];
    return `<svg viewBox="0 0 100 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="${id}" cx=".5" cy="${lit ? .66 : .4}" r=".68">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</radialGradient></defs>
      <path d="${b.d}" fill="url(#${id})"/><path d="${b.ribs}" fill="none" stroke="${mix(color, "#4a2212", lit ? .6 : .7)}" stroke-opacity="${lit ? .34 : .5}" stroke-width="1.3"/>
      ${inner}<path d="M24 102H76L71 113Q50 118 29 113Z" fill="${lit ? "#5b3420" : "#33474a"}"/><path d="M22 100H78V104.5H22Z" fill="${lit ? "#8a5533" : "#46605f"}"/></svg>`;
  }
  root.Lanterns = { META, BODY, SHAPES, meta, svg, mix };
  if (typeof module !== "undefined" && module.exports) module.exports = root.Lanterns;
})(typeof window !== "undefined" ? window : globalThis);
