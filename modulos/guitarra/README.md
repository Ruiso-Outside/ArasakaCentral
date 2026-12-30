# Guitarra

Módulo da Central que ensina a tocar guitarra: mostra a corda e a casa de cada nota, ouve a guitarra pela placa de som e diz na hora se saiu certo.

- **Entrada**: qualquer placa de som. O Cube Baby aparece como uma quando ligado pelo USB. O som sai no fone ou na caixa junto com a banda (com alguns milissegundos de atraso, que a tela mostra).
- **Avaliação** pela afinação que a pessoa escolheu: nota certa, nota errada (com quantas casas acima ou abaixo) ou não tocada. Vale para notas soltas e power chords, com som limpo ou distorcido.
- **Músicas**: do Cifra Club. "Procurar no Cifra Club" abre a busca no navegador; a pessoa abre a música, copia a página (Ctrl A, Ctrl C) e, ao voltar, ela entra sozinha. Também abre arquivos do Guitar Pro 3 a 8 e MusicXML, com a banda toda. Nenhuma música com direitos autorais vem no módulo.
- **Com a banda** (velocidade de 25% a 150% sem mudar o tom, trecho repetido) ou **Nota por nota** (a música espera).
- **Aulas**: 11 exercícios em `web/js/aulas.js`, escritos em alphaTex; usam a afinação da pessoa.
- **Afinador** e escolha da afinação (6, 7 e 8 cordas, ou corda por corda).

## O que ela não sabe
- A tablatura em texto do Cifra Club não diz o ritmo: ele é estimado pela distância entre os números, e não há banda. Por isso ela abre em Nota por nota. Cifras viram um acorde por compasso, com a letra embaixo.
- O site recusa programas, então o módulo não baixa páginas de lá: só lê o que a pessoa copiou.
- Num acorde, confere o conjunto do som, não corda por corda: uma corda a menos num power chord passa.
- Harmônicos, alavanca e notas mortas contam só pela palhetada.
- As notas de enfeite (grace notes) aparecem só no som, não na pista.

## Privacidade
O som da guitarra é analisado na hora e descartado: nada é gravado nem enviado. Músicas e resultados ficam na pasta de dados do módulo.

## Código
| Arquivo | Conteúdo |
|---|---|
| `web/js/captura.worklet.js` | entrada de som: junta os canais, devolve para o fone e copia para a análise |
| `web/js/ouvido.js` | ataques (crescimento do espectro), força de cada nota (harmônicos) e afinador |
| `web/js/avaliador.js` | compara com a tablatura, nota por nota |
| `web/js/partitura.js` | lê o arquivo com o alphaTab e gera o som da banda |
| `web/js/som.js`, `pista.js`, `app.js` | relógio de áudio, desenho e tela |
| `module/` | músicas, ajustes, resultados e a leitura da tablatura em texto (`tablatura.js`) |

De terceiros: [alphaTab](https://alphatab.net) 1.10.0 (MPL-2.0, `web/vendor/`, sem alterações) e o banco de sons GeneralUser GS de S. Christian Collins, na versão reduzida do alphaTab (`module/banda.sf3`, licença ao lado).

`npm test` toca uma guitarra sintética para o avaliador. Ao mudar textos: `node ../../scripts/i18n.js extract .` (veja docs/DEVELOPERS.md). Ícones novos na tela: `node scripts/make-icons.js`.
