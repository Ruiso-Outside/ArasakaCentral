// Gera web/icons.css só com os ícones (Lucide, ISC) que a tela usa: <i class="i i-folder"></i>.
// Uso: node scripts/make-icons.js (precisa do npm install da Central)
const fs = require("fs");
const path = require("path");
const web = path.join(__dirname, "..", "web"), LUCIDE = path.join(__dirname, "..", "..", "..", "node_modules", "lucide-static");
const usados = new Set(["index.html", "js/app.js"].flatMap((f) => [...fs.readFileSync(path.join(web, f), "utf8").matchAll(/["\s]i-([a-z0-9-]+)/g)].map((m) => m[1])));
const css = [`/* Lucide ${require(path.join(LUCIDE, "package.json")).version}, ISC · gerado por scripts/make-icons.js */`,
  `.i { display: inline-block; width: 1.15em; height: 1.15em; flex: none; vertical-align: -0.2em; background: currentColor;`,
  `  -webkit-mask: var(--i) center / contain no-repeat; mask: var(--i) center / contain no-repeat; }`];
for (const n of [...usados].sort()) {
  const svg = fs.readFileSync(path.join(LUCIDE, "icons", n + ".svg"), "utf8").replace(/<!--[\s\S]*?-->/g, "").replace(/\s*class="[^"]*"/, "").replace('stroke="currentColor"', 'stroke="#000"').replace(/\s+/g, " ").trim();
  css.push(`.i-${n} { --i: url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27")}"); }`);
}
fs.writeFileSync(path.join(web, "icons.css"), css.join("\n") + "\n");
console.log("ícones:", usados.size);
