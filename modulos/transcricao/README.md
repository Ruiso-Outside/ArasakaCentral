# Transcrição

Módulo da Central que transforma gravações longas, reuniões e vídeos em texto e legenda, tudo no PC.

- **Arquivos**: vários de uma vez, em fila; vídeo e áudio de qualquer duração.
- **Gravar reunião**: microfone e som do PC em canais separados, então o texto diz quem falou. A gravação vai para o disco enquanto acontece.
- **Revisar ouvindo**: clicar numa palavra toca dali; Enter divide o trecho, Backspace junta, "Trocar tudo" conserta um nome no texto inteiro.
- **Legenda**: `.srt`, `.vtt` ou texto. "Legendar no Vídeo" grava o `.srt` ao lado do vídeo e abre o Vídeo com ela na linha do tempo.
- **IA da Central**: `list_transcriptions`, `get_transcript` e `transcribe_file`.

O que os outros apps já fazem fica com eles: ditado e voz na IA local, conversão entre formatos de legenda no Conversor, estilo e queima da legenda no Vídeo.

## Motor
`whisper.cpp` oficial, baixado no primeiro uso do Release do projeto, e os modelos do Hugging Face; ambos só valem quando o SHA-256 confere. Se a IA local já tem o Whisper, o dela é usado. No Windows com placa NVIDIA a pessoa pode escolher a versão CUDA.

## Código
`module/motor.js` (baixa e roda o motor), `module/backend.js` (fila, gravações, exportação e IA), `module/web/js/som.js` (lê e grava o som), `legendas.js` (quebra o texto em legendas) e `app.js` (tela).

`npm test` confere as regras. `npx electron modulos/transcricao/scripts/ensaio.js`, na raiz da Central, faz o caminho inteiro com o motor e fala de verdade; o workflow **Transcrição** roda isso no Windows e no Linux.
Ao mudar textos: `node scripts/i18n.js extract modulos/transcricao` (veja docs/DEVELOPERS.md).

As amostras em `test/` são de um discurso de John F. Kennedy, em domínio público.
