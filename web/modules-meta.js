// Figura (Lucide) e resumo de uma linha de cada módulo e app do catálogo.
// Também usado pelo scripts/make-module-icons.js para desenhar os ícones em PNG (por isso funciona no Node).
(function (root) {
  const META = {
    "llm-local": { glyph: "sparkles", what: "Conversa, código e imagens" },
    macro: { glyph: "keyboard", what: "Macros e atalhos" },
    infohardware: { glyph: "cpu", what: "Saúde do hardware" },
    foto: { glyph: "image", what: "Editor de imagens" },
    video: { glyph: "film", what: "Editor de vídeo" },
    som: { glyph: "audio-lines", what: "Estúdio de música" },
    turbo: { glyph: "gauge", what: "PC mais rápido" },
    rede: { glyph: "network", what: "Rede e Wi-Fi" },
    server: { glyph: "server", what: "Servidores em casa" },
    musica: { glyph: "music", what: "Músicas livres" },
    jogos: { glyph: "gamepad-2", what: "Seus jogos" },
    captura: { glyph: "camera", what: "Prints e gravações" },
    escudo: { glyph: "shield", what: "Proteção deste PC" },
    financas: { glyph: "coins", what: "Suas finanças" },
    conversor: { glyph: "refresh-cw", what: "Conversor de arquivos" },
    organizador: { glyph: "folder-tree", what: "Pastas arrumadas" },
    propostas: { glyph: "file-pen-line", what: "Orçamentos, contratos e recibos" },
    transcricao: { glyph: "mic", what: "Fala vira texto e legenda" },
    tempo: { glyph: "timer", what: "Horas por projeto" },
    netwatch: { glyph: "radio", what: "Central de segurança" },
    holo: { glyph: "message-square", what: "Salas de conversa" },
    audio: { glyph: "volume-2", what: "Volume sob controle" },
    "arasaka-daemon": { glyph: "code", what: "Editor de código" },
    "arasaka-bridge": { glyph: "app-window", what: "Programas do Windows no Linux" },
    "arasaka-blackwall": { glyph: "layers", what: "Máquinas virtuais" },
    "arasaka-relic": { glyph: "archive", what: "Backups diários" },
    "arasaka-cyberdeck": { glyph: "command", what: "Lançador rápido" },
    "arasaka-ripperdoc": { glyph: "wrench", what: "Manutenção do Linux" },
    "arasaka-shard": { glyph: "key-round", what: "Cofre de senhas" },
    "arasaka-uplink": { glyph: "send", what: "Arquivos entre PC e celular" },
    "arasaka-gigs": { glyph: "list-checks", what: "Quadro de tarefas" },
    "arasaka-techie": { glyph: "circuit-board", what: "Simulador de montagem de PC" },
  };
  root.ModuleMeta = { META, meta: (id) => META[id] || { glyph: null, what: "" } };
  if (typeof module !== "undefined" && module.exports) module.exports = root.ModuleMeta;
})(typeof window !== "undefined" ? window : globalThis);
