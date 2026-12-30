// Aulas: exercícios escritos em alphaTex (a mesma leitura dos arquivos Guitar Pro). Usam a afinação da pessoa,
// então valem para qualquer guitarra. As melodias são de domínio público; os riffs foram escritos para este módulo.
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Aulas = fabrica();
})(typeof self !== "undefined" ? self : this, () => {
  "use strict";
  const NOMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const nota = (m) => NOMES[m % 12] + (Math.floor(m / 12) - 1);
  const rep = (s, n) => Array(n).fill(s).join(" | ");
  const B = { // batidas
    clique: "HiHatClosed.4 HiHatClosed.4 HiHatClosed.4 HiHatClosed.4",
    leve: "(KickHit HiHatClosed).4 (SnareHit HiHatClosed).4 (KickHit HiHatClosed).4 (SnareHit HiHatClosed).4",
    rock: "(KickHit HiHatClosed).8 HiHatClosed.8 (SnareHit HiHatClosed).8 HiHatClosed.8 (KickHit HiHatClosed).8 (KickHit HiHatClosed).8 (SnareHit HiHatClosed).8 HiHatClosed.8",
    pesada: "(KickHit HiHatOpen).8 KickHit.8 (SnareHit HiHatOpen).8 KickHit.8 (KickHit HiHatOpen).8 KickHit.8 (SnareHit HiHatOpen).8 KickHit.8",
    galope: "(KickHit HiHatClosed).8 KickHit.16 KickHit.16 (SnareHit HiHatClosed).8 KickHit.16 KickHit.16 (KickHit HiHatClosed).8 KickHit.16 KickHit.16 (SnareHit HiHatClosed).8 KickHit.16 KickHit.16",
  };
  // power chord com a tônica na corda grave: em drop é uma casa só (um dedo); nas outras afinações, tônica + 2 casas acima
  const forte = (drop) => (c, d, pm) => `(${c}.L ${drop ? c : c + 2}.M)${pm ? "{pm}" : ""}.${d}`;
  const LISTA = [
    { id: "soltas", nivel: "Primeiros passos", nome: "Cordas soltas", dica: "Sem apertar nada: toque uma corda por vez, da mais grave para a mais aguda. O número 0 quer dizer corda solta.", bpm: 60, batida: "clique",
      tab: (f, n) => ["L", ...(n > 6 ? [6] : []), "K", 4, 3, 2, 1].map((c) => `0.${c}.4 0.${c}.4 0.${c}.4 0.${c}.4`).join(" | ") + " | 0.L.4 0.K.4 0.4.4 0.3.4 | 0.2.4 0.1.4 0.2.4 0.3.4" },
    { id: "dedos", nivel: "Primeiros passos", nome: "Um dedo por casa", dica: "Indicador na casa 1, médio na 2, anelar na 3 e mínimo na 4. Aperte perto do traste de metal, sem força demais.", bpm: 60, batida: "clique",
      tab: () => ["L", "K", 4, 3, 2, 1, 2, 3].map((c, i) => (i % 2 ? [4, 3, 2, 1] : [1, 2, 3, 4]).map((f) => `${f}.${c}.4`).join(" ")).join(" | ") },
    { id: "alegria", nivel: "Primeiros passos", nome: "Ode à Alegria", autor: "Beethoven", dica: "A sua primeira melodia, só nas duas cordas mais agudas. Cante junto antes de tocar.", bpm: 84, batida: "leve",
      tab: () => { const a = "0.1.4 0.1.4 1.1.4 3.1.4 | 3.1.4 1.1.4 0.1.4 3.2.4 | 1.2.4 1.2.4 3.2.4 0.1.4"; return `${a} | 0.1.4{d} 3.2.8 3.2.2 | ${a} | 3.2.4{d} 1.2.8 1.2.2`; } },
    { id: "quintas", nivel: "Som pesado", nome: "Power chords", dica: "Dois sons juntos, a base do rock e do metal. Toque só as duas cordas mais graves e deixe soar.", bpm: 70, batida: "leve",
      tab: (f) => [0, 3, 5, 3, 0, 5, 7, 5].map((c) => `${f(c, 2)} ${f(c, 2)}`).join(" | ") },
    { id: "abafado", nivel: "Som pesado", nome: "Palm mute", dica: "Encoste de leve a lateral da mão da palheta nas cordas, bem perto da ponte. O som fica curto e seco.", bpm: 90, batida: "rock",
      tab: (f) => rep(`${Array(8).fill("0.L{pm}.8").join(" ")} | ${f(0, 4)} ${f(3, 4)} ${f(5, 4)} ${f(3, 4)}`, 3) },
    { id: "galope", nivel: "Som pesado", nome: "Galope", dica: "Uma nota longa e duas curtas, sempre alternando a palheta para baixo e para cima. Comece devagar.", bpm: 90, batida: "galope",
      tab: (f) => { const g = (c) => `${c}.L{pm}.8 ${c}.L{pm}.16 ${c}.L{pm}.16`; return rep(`${Array(4).fill(g(0)).join(" ")} | ${g(0)} ${g(0)} ${g(3)} ${g(5)}`, 3) + ` | ${f(0, 1)}`; } },
    { id: "riff", nivel: "Som pesado", nome: "Riff arrastado", dica: "Notas abafadas entre acordes abertos. O peso vem da diferença entre os dois: abafe bem e solte de uma vez.", bpm: 95, batida: "pesada",
      tab: (f) => rep(`${f(0, 8)} 0.L{pm}.16 0.L{pm}.16 0.L{pm}.8 ${f(3, 8)} 0.L{pm}.8 0.L{pm}.8 ${f(1, 4)} | ${f(0, 8)} 0.L{pm}.16 0.L{pm}.16 0.L{pm}.8 ${f(5, 8)} 0.L{pm}.8 ${f(6, 8)} ${f(5, 4)}`, 3) + ` | ${f(0, 1)}` },
    { id: "alternada", nivel: "Velocidade", nome: "Palhetada alternada", dica: "Baixo, cima, baixo, cima, com o pulso solto. Só aumente a velocidade quando sair limpo.", bpm: 70, batida: "rock",
      tab: () => ["K", 4, 3, "K"].map((c) => `${Array(8).fill(`0.${c}.16`).join(" ")} ${[1, 2, 3, 4, 4, 3, 2, 1].map((x) => `${x}.${c}.16`).join(" ")}`).join(" | ") },
    { id: "penta", nivel: "Velocidade", nome: "Escala pentatônica", dica: "Cinco notas que servem para quase todo solo de rock. Indicador na casa 5 e a mão parada.", bpm: 80, batida: "rock",
      tab: () => "5.K.8 7.K.8 5.4.8 7.4.8 5.3.8 7.3.8 5.2.8 8.2.8 | 5.1.8 8.1.8 5.1.8 8.2.8 5.2.8 7.3.8 5.3.8 7.4.8 | 5.4.8 7.K.8 5.K.8 7.K.8 5.4.8 7.4.8 5.3.8 7.3.8 | 5.K.1" },
    { id: "ligados", nivel: "Velocidade", nome: "Hammer-on e pull-off", dica: "Palhete só a primeira nota. A segunda sai batendo o dedo na corda, ou puxando ele para fora.", bpm: 70, batida: "leve",
      tab: () => ["K", 4, 3, 2].map((c) => `5.${c}{h}.8 7.${c}.8 5.${c}{h}.8 7.${c}.8 7.${c}{h}.8 5.${c}.8 7.${c}{h}.8 5.${c}.8`).join(" | ") },
    { id: "gruta", nivel: "Velocidade", nome: "Na Gruta do Rei da Montanha", autor: "Grieg", dica: "Começa calma e pede pressa. Suba a velocidade aos poucos, como na música original.", bpm: 90, batida: "rock",
      tab: () => { const a = "0.K.8 2.K.8 3.K.8 0.4.8 2.4.8 3.K.8 2.4.4 | 1.4.8 2.K.8 1.4.4 0.4.8 1.K.8 0.4.4"; return `${a} | 0.K.8 2.K.8 3.K.8 0.4.8 2.4.8 3.K.8 2.4.8 2.3.8 | 0.3.8 2.4.8 3.K.8 2.4.8 0.3.2 | ${a} | 0.K.8 2.K.8 3.K.8 0.4.8 2.4.8 3.K.8 2.4.8 0.4.8 | 0.K.1`; } },
  ];
  // afinacao: notas MIDI da corda mais aguda para a mais grave
  function tex(a, afinacao) {
    const n = afinacao.length, drop = afinacao[n - 2] - afinacao[n - 1] === 7;
    const tab = a.tab(forte(drop), n).replace(/\.L\b/g, `.${n}`).replace(/\.M\b/g, `.${n - 1}`).replace(/\.K\b/g, ".5");
    const compassos = tab.split("|").length;
    return `\\title "${a.nome}" \\tempo ${a.bpm}
\\track "Guitarra" \\staff{tabs} \\tuning (${afinacao.map(nota).join(" ")}) \\instrument 30
.
${tab}
\\track "Bateria" \\staff{score} \\instrument percussion \\articulation defaults
.
${rep(B[a.batida], compassos)}`;
  }
  return { LISTA, tex, nota, NOMES };
});
