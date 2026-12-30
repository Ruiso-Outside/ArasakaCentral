// Lê a tablatura escrita com letras (|--3--5--|) e a cifra com acordes, como as do Cifra Club, e escreve em alphaTex,
// o mesmo formato das aulas. Esse tipo de tablatura não diz o ritmo: ele é estimado pela distância entre os números.
const E6 = [64, 59, 55, 50, 45, 40];
const NOMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const CLASSE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const classe = (n) => { const m = /^([A-Ga-g])([#b]?)/.exec(n || ""); return m ? (CLASSE[m[1].toUpperCase()] + (m[2] === "#" ? 1 : m[2] ? -1 : 0) + 12) % 12 : null; };
const nomeMidi = (m) => NOMES[m % 12] + (Math.floor(m / 12) - 1);

// ---------------------------------------------------------------- afinação
const PADRAO = [...E6, 35, 30];
// nomes das cordas, da mais aguda para a mais grave: cada uma na altura mais perto da afinação comum (empate: a de baixo)
const porNomes = (l) => l.map((n, c) => { const k = classe(n); let d = (((k - PADRAO[c]) % 12) + 12) % 12; if (d > 5) d -= 12; return PADRAO[c] + d; });
function afinacaoDoTexto(texto) {
  const t = String(texto || "").replace(/♯/g, "#").replace(/♭/g, "b").trim();
  const seq = /(?:^|[^A-Za-z#])([A-G][#b]?(?:[\s,\-–]+[A-Ga-g][#b]?){5,7})(?![A-Za-z#])/.exec(t); // E A D G B E, da grave para a aguda
  if (seq) return porNomes(seq[1].split(/[\s,\-–]+/).reverse());
  const cordas = /\b7\s*(?:cordas|strings?)/i.test(t) ? 7 : 6;
  const drop = /\bdrop(?:ped)?\s*([A-G])([#b]?)(?![a-z])/i.exec(t);
  if (drop) { // Drop D: só a grave desce; dali para baixo, todas juntas
    const k = classe(drop[1].toUpperCase() + drop[2]);
    if (cordas === 7) return [...E6, 35 - ((11 - k + 12) % 12)];
    const n = (2 - k + 12) % 12, desce = n > 6 ? n - 12 : n;
    return [...E6.slice(0, 5).map((x) => x - desce), 38 - desce];
  }
  const baixo = /(meio|half|1\/2|½|um|one|1\s*(?:e|and)\s*(?:meio|1\/2)|1|dois|two|2)\s*(?:tom|tons|step|steps|tone|tones)?\s*(?:e\s*meio\s*)?(?:abaixo|down|lower)/i.exec(t);
  if (baixo) { const p = baixo[1].toLowerCase(), n = /^(meio|half|1\/2|½)$/.test(p) ? 1 : /^(dois|two|2)$/.test(p) ? 4 : /meio/i.test(baixo[0]) || /1\/2/.test(p) ? 3 : 2; return E6.map((x) => x - n); }
  const tom = /^\W*([A-G][#b]?)(?:\s+(?:standard|padr[ãa]o))?\W*$/i.exec(t);
  if (tom) { const n = (4 - classe(tom[1]) + 12) % 12; if (n <= 5) return E6.map((x) => x - n); }
  if (/\b(standard|padr[ãa]o|normal)\b/i.test(t)) return E6;
  return null;
}

// ---------------------------------------------------------------- linhas de tablatura
const CORPO = /[-–—|0-9]/;
function linhaDeTab(bruta) {
  const s = bruta.replace(/[–—_]/g, "-").replace(/[¦│]/g, "|").replace(/\t/g, "    ");
  const m = /^(\s*(?:([A-Ga-g][#b]?)\d?)?\s*[:)]?\s*)(?=[|\-\]])/.exec(s);
  if (!m) return null;
  const de = m[1].length, fim = Math.max(s.lastIndexOf("-"), s.lastIndexOf("|"));
  const corpo = s.slice(de, fim + 1), tracos = (corpo.match(/-/g) || []).length;
  if (corpo.length < 6 || tracos < 4 || tracos < corpo.length * 0.25 || !CORPO.test(corpo[0])) return null;
  if (/[^-|0-9xXhHpPbBrRsStTvVmM/\\~<>()[\]{}*.=^:+ ]/.test(corpo)) return null;
  return { corda: m[2] || null, de, corpo, resto: s.slice(fim + 1) };
}

// junta as linhas em blocos de 6 a 8 cordas; 4 e 5 (baixo) ficam de fora
function blocos(linhas) {
  const r = []; let atual = [], ini = 0;
  const fechar = (ate) => {
    const n = atual.length, tam = n >= 6 && n <= 8 ? n : n && n % 6 === 0 ? 6 : n && n % 7 === 0 ? 7 : 0;
    for (let i = 0; tam && i < n; i += tam) r.push({ cordas: atual.slice(i, i + tam), ini: ini + i, fim: i + tam >= n ? ate : ini + i + tam });
    atual = [];
  };
  linhas.forEach((l, i) => { const t = linhaDeTab(l); if (t) { if (!atual.length) ini = i; atual.push(t); } else fechar(i); });
  fechar(linhas.length);
  return r;
}

const PARTE = /^\s*[[(]?\s*((?:intro|verso|verse|refr[ãa]o|chorus|pr[ée][- ]?(?:refr[ãa]o|chorus)|ponte|bridge|solo|riff|final|outro|interl[úu]dio|interlude|breakdown|parte|part|dedilhado|base|(?:1st|2nd|both|primeira|segunda)?\s*guitarr?a?s?)[^|\]]{0,40}?)\s*[\])]?\s*:?\s*[\])]?\s*$/i;
const limpar = (s) => String(s).replace(/["\\\r\n]/g, " ").replace(/\s+/g, " ").trim();

function eventosDoBloco(b, linhas) {
  const n = b.cordas.length;
  // alguém escreve 444444445 para notas coladas: aí 22 são duas notas, e não a casa 22
  const colada = b.cordas.some((l) => /\d{3,}/.test(l.corpo));
  const achados = [], barras = new Map();
  b.cordas.forEach((l, c) => {
    const s = l.corpo;
    for (let i = 0; i < s.length; ) {
      if (s[i] === "|") { barras.set(i, (barras.get(i) || 0) + 1); i++; continue; }
      const d = /^\d+/.exec(s.slice(i));
      if (d) {
        const antes = s.slice(0, i), alvo = /\d\)?[bB]\(?$/.test(antes) || /\d[)]?[rR]\(?$/.test(antes); // 7b9: o 9 é até onde a corda sobe
        const partes = !colada && d[0].length === 2 && +d[0] <= 24 && d[0][0] !== "0" ? [d[0]] : [...d[0]];
        let x = i;
        for (const p of partes) {
          const z = x + p.length, dep = s.slice(z), ant = s.slice(0, x);
          if (!alvo) achados.push({ c, x, z, casa: +p, sobe: /^\)?[bB]/.test(dep), liga: /^\)?[hHpP]/.test(dep), desliza: /^\)?[/\\sS]\(?\d/.test(dep), harm: /<$/.test(ant) || /^>/.test(dep), treme: /^\)?[~vV]/.test(dep) });
          x = z;
        }
        i += d[0].length; continue;
      }
      if (/[xX]/.test(s[i])) achados.push({ c, x: i, z: i + 1, morta: true });
      i++;
    }
  });
  achados.sort((p, q) => p.x - q.x || p.c - q.c);
  const ev = [];
  for (const a of achados) {
    const u = ev.at(-1);
    if (u && a.x < u.z && !u.notas.some((y) => y.c === a.c)) { u.notas.push(a); u.z = Math.max(u.z, a.z); } else ev.push({ x: a.x, z: a.z, notas: [a], pm: false });
  }
  // palm mute: "PM-----" na linha de cima ou de baixo do bloco
  for (const k of [b.ini - 1, b.fim]) {
    const l = linhas[k]; if (!l || linhaDeTab(l)) continue;
    for (const m of l.matchAll(/P\.?\s?M\.?[-–. ]*[|>]?/g)) { const ini = m.index - b.cordas[0].de, fim = ini + Math.max(2, m[0].trimEnd().length); for (const e of ev) if (e.x >= ini - 1 && e.x < fim) e.pm = true; }
  }
  const largura = Math.max(...b.cordas.map((l) => l.corpo.length));
  const cortes = [...barras].filter(([, q]) => q >= n / 2).map(([x]) => x).sort((p, q) => p - q);
  return { ev, cortes, largura };
}

const DUR = [16, 12, 8, 6, 4, 3, 2, 1], TEX = { 16: ["1"], 12: ["2", "d"], 8: ["2"], 6: ["4", "d"], 4: ["4"], 3: ["8", "d"], 2: ["8"], 1: ["16"] };
const maior = (n) => DUR.find((d) => d <= n);
function pausas(n) { const r = []; while (n > 0) { const d = maior(n); r.push(`r.${TEX[d][0]}${TEX[d][1] ? "{d}" : ""}`); n -= d; } return r; }

// um compasso: eventos com a posição entre 0 e 1 viram semicolcheias
function compasso(ev, tamanho, escreve) {
  const pos = [];
  ev.forEach((e, i) => { const alvo = Math.round(e.p * 16); pos.push(Math.min(16 - (ev.length - i), Math.max(alvo, i ? pos[i - 1] + 1 : 0))); });
  const r = pausas(pos[0] || 0);
  ev.forEach((e, i) => { const d = (i + 1 < ev.length ? pos[i + 1] : 16) - pos[i], m = maior(d); r.push(escreve(e, TEX[m])); r.push(...pausas(d - m)); });
  return r.join(" ") || "r.1";
}

function escreverNota(e, [dur, ponto]) {
  const notas = e.notas.map((a) => {
    const f = [];
    if (e.pm) f.push("pm"); if (a.harm) f.push("nh"); if (a.liga) f.push("h"); if (a.desliza) f.push("sl"); if (a.sobe) f.push("b (0 4)"); if (a.treme) f.push("v");
    return `${a.morta ? "x" : a.casa}.${a.c + 1}${f.length ? `{${f.join(" ")}}` : ""}`;
  });
  const b = [ponto, e.nome && `ch "${limpar(e.nome)}"`, e.letra && `txt "${limpar(e.letra)}"`].filter(Boolean);
  return `${notas.length > 1 ? `(${notas.join(" ")})` : notas[0]}.${dur}${b.length ? `{${b.join(" ")}}` : ""}`;
}

function lerTab(linhas) {
  const bs = blocos(linhas); if (!bs.length) return null;
  const conta = {}; for (const b of bs) conta[b.cordas.length] = (conta[b.cordas.length] || 0) + 1;
  const n = +Object.keys(conta).sort((a, b) => conta[b] - conta[a] || b - a)[0];
  const compassos = []; let total = 0, nomes = null, antes = 0;
  for (const b of bs.filter((x) => x.cordas.length === n)) {
    if (!nomes && b.cordas.every((l) => l.corda)) nomes = b.cordas.map((l) => l.corda);
    let parte = ""; for (let k = b.ini - 1; k >= antes && k >= b.ini - 5; k--) { const m = PARTE.exec(linhas[k]); if (m) { parte = limpar(m[1]); break; } }
    antes = b.fim;
    const { ev, cortes, largura } = eventosDoBloco(b, linhas);
    if (!ev.length) continue;
    const lim = [0, ...cortes, largura].filter((x, i, l) => !i || x > l[i - 1]), novos = [];
    // a unidade é a menor distância comum entre as notas do bloco
    const dist = {}; for (let i = 1; i < ev.length; i++) { if (cortes.some((x) => x >= ev[i - 1].x && x < ev[i].x)) continue; const d = ev[i].x - ev[i - 1].x; dist[d] = (dist[d] || 0) + 1; }
    const comuns = Object.keys(dist).map(Number).sort((a, b2) => a - b2), menor = comuns.find((d) => dist[d] >= Math.max(1, ev.length * 0.1)) || comuns[0] || 4;
    for (let i = 0; i + 1 < lim.length; i++) {
      const [a, z] = [lim[i], lim[i + 1]], dentro = ev.filter((e) => e.x >= a && e.x < z);
      if (z - a < 3 && !dentro.length) continue;
      const zero = dentro.length ? Math.min(dentro[0].x, a + 1 + menor) : a, larg = Math.max(menor, z - zero), unid = larg / menor;
      const partes = Math.max(1, Math.ceil(dentro.length / 16), Math.round(unid / 16));
      for (let k = 0; k < partes; k++) {
        const p0 = zero + (larg * k) / partes, p1 = zero + (larg * (k + 1)) / partes, meus = dentro.filter((e) => e.x >= p0 - 1e-6 && e.x < p1 - 1e-6);
        for (const e of meus) e.p = (e.x - p0) / (p1 - p0);
        novos.push(meus);
      }
    }
    // mais de 16 notas num pedaço só: divide de novo
    const certos = novos.flatMap((l) => { const r = []; for (let i = 0; i < Math.max(1, l.length); i += 16) { const q = l.slice(i, i + 16); if (l.length > 16) q.forEach((e, k) => (e.p = k / 16)); r.push(q); } return r; });
    const vz = /(?:^|[^\w])(\d{1,2})\s*(?:x|vezes|times)\b|\bx\s*(\d{1,2})\b/i.exec(b.cordas.map((l) => l.resto).join(" ")), rep = vz ? Math.max(1, Math.min(8, +(vz[1] || vz[2]))) : 1;
    for (let r = 0; r < rep; r++) certos.forEach((l, i) => { compassos.push({ parte: !r && !i ? parte : "", ev: l }); total += l.length; });
  }
  if (!total) return null;
  return { n, nomes, compassos, total };
}

// ---------------------------------------------------------------- acordes
const ABERTOS = { C: "x32010", D: "xx0232", E: "022100", F: "133211", G: "320003", A: "x02220", B: "x24442", Am: "x02210", Dm: "xx0231", Em: "022000", Bm: "x24432", C7: "x32310", D7: "xx0212", E7: "020100", G7: "320001", A7: "x02020", B7: "x21202",
  Am7: "x02010", Dm7: "xx0211", Em7: "020000", C7M: "x32000", D7M: "xx0222", G7M: "320002", A7M: "x02120", F7M: "xx3210", Asus2: "x02200", Dsus2: "xx0230", Asus4: "x02230", Dsus4: "xx0233", Esus4: "022200", E5: "022xxx", A5: "x022xx", D5: "xx023x" };
// formas com pestana: [tônica na corda 6, tônica na corda 5]
const FORMAS = { "": ["022100", "x02220"], m: ["022000", "x02210"], 7: ["020100", "x02020"], m7: ["020000", "x02010"], "7M": ["021100", "x02120"], sus4: ["022200", "x02230"], sus2: ["024400", "x02200"], 5: ["022xxx", "x022xx"], dim: ["0120xx", "x0121x"] };
const ACORDE = /^([A-G][#b]?)((?:m|M|maj|min|dim|aug|sus|add|º|°|\+|-|[0-9]|[()#b,]|\/(?=[0-9#b(+-]))*)(?:\/([A-G][#b]?))?$/;
function formaDoAcorde(nome) { // casas da corda mais grave para a mais aguda; -1 não toca
  const m = ACORDE.exec(String(nome).trim()); if (!m) return null;
  const s = m[2].replace(/maj|M(?=\d)/g, "M").replace(/min|^-/g, "m");
  const menor = /^m/.test(s), tipo = /dim|º|°/.test(s) ? "dim" : /^5$/.test(s) ? "5" : /sus2|^2$|^9$|add9/.test(s) ? "sus2" : /sus|^4$/.test(s) ? "sus4" : /7M|M7/.test(s) ? "7M" : /7/.test(s) ? (menor ? "m7" : "7") : menor ? "m" : "";
  const casas = (t, d) => [...t].map((x) => (x === "x" ? -1 : +x + d));
  const aberto = ABERTOS[NOMES[classe(m[1])] + tipo]; if (aberto) return casas(aberto, 0);
  const k = classe(m[1]), r6 = (k - 4 + 12) % 12, r5 = (k - 9 + 12) % 12, na5 = r5 <= r6 && !(tipo === "dim" && !r5);
  return casas(FORMAS[tipo][na5 ? 1 : 0], na5 ? r5 : r6);
}
const SO_ACORDES = (l) => { const p = l.replace(/[|[\]]|(?:^|\s)\(|\)(?=\s*$)(?<!\([^)\s]*\))|\b\d+x\b/g, " ").trim().split(/\s+/); return p[0] !== "" && p.every((x) => ACORDE.test(x) || /^(intro|refr[ãa]o|solo|final|ponte|verso|x\d|-|:)\S*$/i.test(x)) && p.some((x) => ACORDE.test(x)); };
function lerAcordes(linhas) {
  const lista = [];
  linhas.forEach((l, i) => {
    if (linhaDeTab(l) || !SO_ACORDES(l.replace(/^\s*\[[^\]]*\]/, (t) => " ".repeat(t.length)))) return;
    const depois = linhas[i + 1] && !linhaDeTab(linhas[i + 1]) && !SO_ACORDES(linhas[i + 1]) ? linhas[i + 1] : "", ach = [...l.matchAll(/[^\s|()[\]]+(?:\([^)]*\))?/g)].filter((m) => ACORDE.test(m[0]));
    const palavra = (x) => { while (x > 0 && x < depois.length && depois[x - 1] !== " ") x--; return x; }; // não corta a palavra no meio
    ach.forEach((m, k) => {
      const f = formaDoAcorde(m[0]); if (!f) return;
      lista.push({ nome: m[0], casas: f, letra: depois.slice(k ? palavra(m.index) : 0, ach[k + 1] ? palavra(ach[k + 1].index) : undefined).trim() });
    });
  });
  return lista;
}

// ---------------------------------------------------------------- tudo junto
// { texto, titulo, artista, afinacao (texto do site), capo } -> { tex, titulo, artista, cordas, faixas: [nomes], notas } ou null
function converter({ texto, titulo = "", artista = "", afinacao = "", capo = 0 }) {
  const linhas = String(texto || "").replace(/\r/g, "").split("\n");
  const tab = lerTab(linhas), acordes = lerAcordes(linhas);
  if (!tab && acordes.length < 2) return null;
  const n = tab ? tab.n : 6, dita = linhas.find((l) => !linhaDeTab(l) && /(afina[çc][ãa]o|tuning|tuned|afinad[ao]|\bdrop\s?[A-G])/i.test(l));
  const certa = (a) => (a && (a.length === n || (a.length === 6 && n === 6)) ? a : null);
  const daTab = tab && tab.nomes ? certa(porNomes(tab.nomes)) : null, padrao = (a) => a && a.every((x, i) => x === PADRAO[i]);
  // o que está escrito nas cordas vale mais, menos quando é o E A D G B E de sempre e o texto diz outra coisa
  const escrita = certa(afinacaoDoTexto(afinacao)), falada = dita ? certa(afinacaoDoTexto(dita.replace(/^.*?(?:afina[çc][ãa]o|tuning|tuned(?:\s+to)?|afinad[ao](?:\s+em)?)\s*(?:da cifra)?\s*[:=\-]?\s*/i, ""))) : null;
  const cordas = daTab && !padrao(daTab) ? daTab : [escrita, falada].find((a) => a && !padrao(a)) || daTab || escrita || falada || PADRAO.slice(0, n);
  capo = Math.max(0, Math.min(12, Math.round(capo) || 0));
  const faixas = [], cabeca = (nome, a) => `\\track "${nome}" \\staff{tabs} \\tuning (${a.map(nomeMidi).join(" ")})${capo ? ` \\capo ${capo}` : ""} \\instrument ${nome === "Acordes" ? 25 : 29}\n.\n`;
  if (tab) faixas.push({ nome: "Tablatura", total: tab.total, tex: tab.compassos.map((c) => (c.parte ? `\\section "${c.parte}" ` : "") + compasso(c.ev, 16, escreverNota)).join(" |\n") });
  if (acordes.length > 1) {
    const extra = cordas.length === 6 ? cordas.map((x, i) => E6[i] - x) : null, base = extra ? extra[0] : 0; // na afinação da música, a forma muda só nas cordas que fogem
    faixas.push({ nome: "Acordes", total: acordes.length, cordas: cordas.length === 6 ? cordas : E6, tex: acordes.map((a) => {
      const notas = []; for (let c = 0; c < 6; c++) { const casa = a.casas[5 - c]; if (casa < 0) continue; const f = casa + (extra ? extra[c] - base : 0); if (f >= 0) notas.push({ c, casa: f }); }
      return escreverNota({ notas, nome: a.nome, letra: a.letra.slice(0, 80) }, TEX[16]);
    }).join(" |\n") });
  }
  const tex = `\\title "${limpar(titulo)}" \\artist "${limpar(artista)}" \\tempo 90\n` + faixas.map((f) => cabeca(f.nome, f.cordas || cordas) + f.tex).join("\n");
  return { tex, titulo: limpar(titulo), artista: limpar(artista), cordas, faixas: faixas.map((f) => f.nome), notas: tab ? tab.total : 0, acordes: acordes.length };
}

// O texto de uma página inteira copiada (Ctrl+A, Ctrl+C) no Cifra Club, ou só a tablatura.
// No começo vêm o título, o artista e "Cifra: Principal (violão e guitarra)"; depois da música, os botões da página.
const FIM_DA_PAGINA = /^\s*(outros v[íi]deos desta m[úu]sica|[\d.,]+ (mil |mi )?exibi[çc][õo]es|½ tom|adicionar [àa] lista|afina[çc][ãa]o da cifra|d[êe] sua opini[ãa]o|\d+ coment[áa]rios?|conseguiu tocar\?|toque tamb[ée]m)\s*$/i;
function lerPagina(texto, procurada = "") {
  const linhas = String(texto || "").replace(/\r/g, "").replace(/\u00a0/g, " ").split("\n");
  const eTom = (l) => /^\s*tom\s*:/i.test(l), marca = linhas.findIndex((l) => /^\s*(cifra|tablatura|tab|vers[ãa]o)\b.{0,40}\(.*(viol[ãa]o|guitarra|baixo)/i.test(l) || /^\s*selo cifra club/i.test(l)), tom = linhas.findIndex(eTom);
  let titulo = "", artista = "";
  const topo = marca >= 0 ? marca : tom;
  if (topo > 0) { const a = linhas.slice(0, topo).map((l) => l.trim()).filter(Boolean); if (a.length >= 2) [titulo, artista] = a.slice(-2); }
  if (!titulo || titulo.length > 120 || artista.length > 120) { titulo = procurada; artista = ""; }
  let ini = tom >= 0 ? tom + 1 : marca >= 0 ? marca + 1 : 0; if (ini && /^\s*[A-G][#b]?m?\s*$/.test(linhas[ini] || "")) ini++; // o tom numa linha só dele
  const ate = linhas.findIndex((l, i) => i > ini && FIM_DA_PAGINA.test(l));
  const tudo = linhas.join("\n"), af = /afina[çc][ãa]o(?: da cifra)?\s*:?\s*\n?\s*([^\n]{1,40})/i.exec(tudo), cp = /capo(?:traste)?\s*(?:na|:)?\s*(\d{1,2})\s*[ªaº]?/i.exec(tudo);
  return { titulo, artista, texto: linhas.slice(ini, ate < 0 ? undefined : ate).join("\n"), afinacao: af ? af[1] : "", capo: cp ? +cp[1] : 0 };
}
const daPagina = (texto, procurada) => converter(lerPagina(texto, procurada));

module.exports = { daPagina, lerPagina, converter, afinacaoDoTexto, formaDoAcorde, lerTab, lerAcordes };
