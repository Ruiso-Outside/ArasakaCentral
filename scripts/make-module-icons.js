// Desenha os ícones dos módulos e apps (figuras de web/modules-meta.js) e grava em icons/ e em cada repositório clonado ao lado.
// Uso: npm run module-icons [-- pasta-dos-repositórios] [-- --previa=pasta]   (padrão: a pasta de cima)
// O Construct e o tema do sistema têm ícone próprio e não entram aqui.
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const L = require("../web/modules-meta.js");

const HUB = path.join(__dirname, "..");
const args = process.argv.slice(2).filter((a) => !a.startsWith("-") && !a.endsWith(".js"));
const BASE = path.resolve(args[0] || path.join(HUB, ".."));
const PREVIEW = (process.argv.find((a) => a.startsWith("--previa=")) || "").slice(9);
const GLYPHS = path.join(HUB, "node_modules", "lucide-static", "icons");

const qt = (n) => [`Arasaka${n[0].toUpperCase()}${n.slice(1)}/arasaka_${n}/assets/arasaka-${n}.svg`];
// id -> arquivos nos repositórios (além dos de icons/ da Central)
const OUT = {
  "llm-local": ["app/web/logo.png", "desktop/icon-tray.png", "desktop/icon.ico", "desktop/icon.png", "desktop/module/icon.png"].map((f) => "ArasakaMikoshi/" + f),
  macro: ["ArasakaSandevistan/icons/macro.png", "ArasakaSandevistan/icons/macro.ico"],
  infohardware: ["module/icon.png", "src/InfoHardware/Assets/app.ico", "src/InfoHardware/Assets/logo.png"].map((f) => "ArasakaBiomonitor/" + f),
  foto: ["ArasakaOptics/icons/foto.png"], video: ["ArasakaBraindance/icons/video.png"], som: ["ArasakaSynth/icons/som.png"],
  turbo: ["ArasakaOverclock/icons/turbo.png"], rede: ["ArasakaNetrunner/icons/rede.png"], server: ["ArasakaDatafort/icons/server.png"],
  musica: ["ArasakaRadioport/icons/musica.png"], jogos: ["ArasakaArcade/icons/jogos.png"], captura: ["ArasakaScanner/icons/captura.png"],
  escudo: ["ArasakaICE/icons/escudo.png"], financas: ["ArasakaEurodolar/icons/financas.png"], conversor: ["ArasakaFaceplate/module/icons/conversor.png"],
  netwatch: ["ArasakaNetwatch/icons/netwatch.png"], audio: ["ArasakaAudio/icons/audio.png"],
  holo: ["icons/holo.png", "web/assets/salas.svg", "web/assets/holo-192.png", "web/assets/holo-512.png", "web/assets/holo-maskable-512.png"].map((f) => "ArasakaHolo/" + f),
};
for (const n of ["daemon", "bridge", "blackwall", "relic", "cyberdeck", "ripperdoc", "shard", "uplink", "gigs", "techie"]) OUT["arasaka-" + n] = qt(n);
const HUB_FILES = { "llm-local": ["llm-local.png"], macro: ["macro.png"], infohardware: ["infohardware.png"], organizador: ["../modulos/organizador/icons/organizador.png"], transcricao: ["../modulos/transcricao/module/icons/transcricao.png"], tempo: ["../modulos/tempo/icons/tempo.png"], propostas: ["../modulos/propostas/icons/propostas.png"] };

// quadrado escuro com a figura em linha clara; maskable: sem cantos (o celular recorta)
function icon(id, maskable) {
  const body = fs.readFileSync(path.join(GLYPHS, L.META[id].glyph + ".svg"), "utf8").replace(/<!--[\s\S]*?-->/g, "").replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "").replace(/\s+/g, " ").trim();
  const k = maskable ? 4.6 : 5.6, o = 128 - 12 * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  ${maskable ? `<rect width="256" height="256" fill="#121223"/>` : `<rect x="9" y="9" width="238" height="238" rx="54" fill="#121223" stroke="#34344f" stroke-width="2"/>`}
  <g transform="translate(${o} ${o}) scale(${k})" fill="none" stroke="#f1f1f6" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</g>
</svg>\n`;
}
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let off = head.length;
  pngs.forEach(({ size, buf }, i) => {
    const e = 6 + i * 16;
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(buf.length, e + 8); head.writeUInt32LE(off, e + 12);
    off += buf.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.buf)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL("about:blank");
  const png = async (svg, s) => Buffer.from((await win.webContents.executeJavaScript(`(async () => { const i = new Image(); i.src = ${JSON.stringify("data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"))}; await i.decode();
    const c = document.createElement("canvas"); c.width = c.height = ${s}; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(i, 0, 0, ${s}, ${s}); return c.toDataURL("image/png"); })()`)).split(",")[1], "base64");
  let n = 0;
  for (const id of Object.keys(L.META)) {
    const files = [...(OUT[id] || []).map((f) => path.join(BASE, f)).filter((f) => fs.existsSync(path.join(BASE, path.relative(BASE, f).split(path.sep)[0]))),
      ...(HUB_FILES[id] || []).map((f) => path.join(HUB, "icons", f)), ...(id.startsWith("arasaka-") ? [path.join(HUB, "icons", id + ".svg")] : []), ...(PREVIEW ? [path.resolve(PREVIEW, id + ".png")] : [])];
    for (const f of files) {
      const svg = icon(id, /maskable/.test(f)), size = Number((/-(\d{3})\.png$/.exec(f) || [])[1]) || (/tray/.test(f) ? 32 : 256);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      if (f.endsWith(".svg")) fs.writeFileSync(f, svg);
      else if (f.endsWith(".ico")) { const l = []; for (const s of [16, 24, 32, 48, 64, 128, 256]) l.push({ size: s, buf: await png(svg, s) }); fs.writeFileSync(f, ico(l)); }
      else fs.writeFileSync(f, await png(svg, size));
      n++;
    }
  }
  console.log("ícones gerados:", n);
  app.exit(0);
});
