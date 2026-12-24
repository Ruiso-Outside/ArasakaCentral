// Abre a Central de verdade, com uma pasta de dados temporária, e confere que a tela aparece sem erros.
// Uso: npx electron test/abre.js
const { app } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "central-abre-"));
app.setPath("userData", TMP);
const erros = [];
const fim = (ok, msg) => { console.log(ok ? "ok" : "FALHA", msg); app.exit(ok ? 0 : 1); };
process.on("uncaughtException", (e) => fim(false, e.stack));
process.on("unhandledRejection", (e) => fim(false, (e && e.stack) || e));
setTimeout(() => fim(false, "a tela não abriu em 60 s"), 60000);
let visto = false;
app.on("browser-window-created", (_e, w) => {
  if (visto) return;
  visto = true;
  w.webContents.on("console-message", (e) => { if (e.level === "error" && !/net::ERR_|Failed to load resource/.test(e.message)) erros.push(e.message); });
  w.webContents.once("did-finish-load", () => setTimeout(async () => {
    const texto = await w.webContents.executeJavaScript("document.body.innerText");
    fim(!erros.length && texto.length > 100, erros.join("\n") || `${texto.length} letras na tela`);
  }, 5000));
});
require("../main.js");
