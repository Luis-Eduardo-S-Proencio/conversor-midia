# Medidas da Fase 3 (30/12/2026)

Vídeos de teste com o número do quadro desenhado na imagem e um bip por segundo. Medidas lidas do arquivo baixado, no build de produção do commit `985894c`, Chromium.

| ID | Arquivo | Pedido | Saiu |
|---|---|---|---|
| F3-VID-01 | sessenta-qps.webm | até 1 MB (a tela estimava 973 KB) | 2.495.853 bytes |
| F3-VID-01 | sessenta-qps.webm | até 2 MB e até 4 MB (a tela estimava 1,7 MB) | 4.239.578 bytes |
| F3-VID-01 | sessenta-qps.mp4 | até 1 MB | 1.819.565 bytes |
| F3-VID-01 | praia-60s-1080p30.mp4 (30 quadros por segundo) | Discord, até 20 MB | 19,54 MB (certo) |
| F3-VID-01 | codificador, H.264, 1000 kbit/s pedidos em 60 qps | sem informar os quadros por segundo | 2005 kbit/s; informando 60, 1007 |
| F3-VID-01 | codificador, VP9, 1000 kbit/s pedidos em 60 qps | sem informar os quadros por segundo | 2424 kbit/s; informando 60, 1166 |
| F3-VID-02 | cortado.mp4 (3 de 7,7 MB; o cabeçalho diz 10 s) | Comprimir, Converter, Editar | 3,9 s de imagem e 3,58 s de áudio, sem aviso |
| F3-VID-02 | cortado.mp4 | GIF de 10 s | GIF de 10 s, parado nos últimos 6 |
| F3-VID-03 | sessenta-qps.webm, tirar 2 de 8 s | 360 quadros | 240 (40 por segundo) |
| F3-VID-03 | sessenta-instavel.mp4, tirar 2 de 8 s | 360 quadros | 216 (36 por segundo) |
| F3-VID-03 | sessenta-qps.mp4 (tempos regulares), tirar 2 de 8 s | 360 quadros | 360 (certo) |
| F3-VID-05 | trinta.webm, Comprimir | áudio copiado | 79 de 401 pacotes iguais; 87 passou a 105 kbit/s |
| F3-VID-05 | dez-segundos.mp4, Comprimir | áudio copiado | 469 de 469 pacotes iguais (certo) |
| F3-VID-10 | botão "Mover para a frente", 1030, 1440 e 1920 px | cabe 144 px | o texto pede 152 px |
| F3-VID-10 | nome "Enquadramento" na barra de grupos | cabe 79 px | o texto pede 85 px |
| F3-VID-11 | painel Cortar em 568 x 320 | tela de 568 x 320 | "Ficar só com ela" vai até x = 576; os botões, até y = 324 |

## Depois das correções (30/12/2026, mesma pasta de trabalho, sem commit)

| ID | Arquivo | Pedido | Saiu |
|---|---|---|---|
| F3-VID-01 | sessenta-qps.mp4 | até 1 MB | 980.930 bytes |
| F3-VID-01 | sessenta-qps.webm | até 1 MB | 1.222.810 bytes, com aviso de que passou do limite |
| F3-VID-01 | sessenta-qps.webm | até 2 MB | 2.274.619 bytes, com o mesmo aviso |
| F3-VID-01 | praia-60s-1080p30.mp4 | Discord, até 20 MB | 19.536.475 bytes |
| F3-VID-02 | cortado.mp4 | Comprimir, Editar, GIF | 3,9 s, com aviso antes; GIF de 3,9 s |
| F3-VID-03 | os três vídeos de 60, tirar 2 de 8 s | 360 quadros | 360 em todos |
| F3-VID-04 | dez-segundos.mp4, dividir em 3 com quadro parado | 3 arquivos | 3 arquivos |
| F3-VID-05 | trinta.webm, Comprimir | áudio copiado | 501 de 501 pacotes iguais |
| F3-VID-10 | botões de mover, 1030 e 1920 px | texto dentro do botão | 297 px de largura, sem passar |
| F3-VID-11 | painel Cortar em 568 x 320 | tudo na tela | até x = 554 e y = 312 |
