# Tempo de trabalho

Módulo da Central (Windows) que mostra quantas horas foram para cada projeto e cada programa.

- **Conta sozinho** depois de "Começar a contar": a cada 5 segundos vê qual janela está na frente. Quando a pessoa sai, o tempo termina na última vez que ela mexeu no PC (limite de 5 minutos, ajustável).
- **Projetos** por texto do título ou por programa. As regras valem na leitura: um projeto criado hoje também organiza as horas de antes. Também dá para escolher o projeto de agora na barra de cima.
- **Dia, semana e mês**, por projeto ou por programa, com as janelas de cada um.
- **Adicionar tempo** para o que foi feito longe do PC, e **Exportar** em CSV para o Excel.
- **Por programa**: contar mesmo parado (chamadas de vídeo) ou não contar. Jogos já vêm como "não contar", porque o app Jogos mede o tempo deles.

## Privacidade
Tudo fica em `dias/*.json`, na pasta de dados do módulo. Guarda só o nome do programa e o título da janela; os títulos podem ser desligados, e os de janelas anônimas do navegador nunca são guardados. As ferramentas da IA recebem só projetos, programas e horas, sem títulos.

## Código
`module/win/janela.cs` lê a janela da frente (compilado pelo PowerShell, sem `.exe`), `module/contagem.js` transforma as leituras em trechos, `module/relatorio.js` aplica as regras e soma, `module/backend.js` liga tudo à Central e `web/` é a tela. `npm test` roda tudo com um relógio de mentira e, no Windows, também o leitor de verdade.
Ao mudar textos: `node ../../scripts/i18n.js extract .` (veja docs/DEVELOPERS.md). Ícones novos na tela: `node scripts/make-icons.js`.
