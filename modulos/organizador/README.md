# Organizador

Módulo da Central que arruma Downloads e outras pastas pelas regras da pessoa.

- **Prévia primeiro**: mostra para onde cada arquivo vai; dá para desmarcar destinos ou arquivos.
- **Regras**: por tipo, extensão, palavra no nome, idade e tamanho; movem para uma subpasta (ou qualquer pasta), separando por ano ou mês, ou mandam deixar. Vale a primeira que servir.
- **Desfazer**: tudo, uma vez só ou um arquivo só, pelo Histórico.
- **Organizar sozinho** (desligado de início): a cada minuto, com a Central aberta, leva o que está parado há 10 minutos. O que a pessoa desfez fica onde está.
- **Duplicados**: compara o conteúdo e leva as cópias para a pasta `Duplicados`.

## Garantias
Nada é apagado nem sobrescrito (nome repetido vira `nome (2)`). Só os arquivos soltos entram; subpastas, downloads pela metade, atalhos e arquivos do sistema ficam. Pastas do Windows e de programas são recusadas. Cada movimento é anotado em `movimentos/*.jsonl` antes de acontecer, então uma queda de energia não impede o desfazer.

## Código
`module/regras.js` decide, `module/motor.js` move e desfaz, `module/backend.js` liga tudo à Central, `web/` é a tela. `npm test` usa arquivos de verdade numa pasta temporária.
Ao mudar textos: `node ../../scripts/i18n.js extract .` (veja docs/DEVELOPERS.md). Ícones novos na tela: `node scripts/make-icons.js`.
