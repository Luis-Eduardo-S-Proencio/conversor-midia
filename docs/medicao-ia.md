# Medição da IA: várias linhas de execução e WebGPU

Fase C, 17/12/2026. Só medição: nada mudou no site. A decisão de adotar algo é do usuário.

## Adotado (fase D, 17/12/2026)

O usuário decidiu adotar as várias linhas de execução, até 4, e deixar o WebGPU para depois.

- **Cabeçalhos**: `Cross-Origin-Opener-Policy: same-origin` e `Cross-Origin-Embedder-Policy: require-corp` na regra `/(.*)` do `vercel.json`. O `vite preview` (e, com ele, o E2E) usa os mesmos; o `npm run dev` e o Vitest ficam sem eles, e a IA apenas usa 1 linha ali.
- **Regra única** (`src/workers/models/engine-threads.ts`): metade dos núcleos, arredondada para cima, até 4; 1 linha quando a página não está isolada (por exemplo, uma página guardada antes da mudança) ou quando o navegador não informa os núcleos. Usada pelo Ampliar com IA, pelo Remover fundo e, desde 19/12/2026, pelo Transcrever áudio.
- **Transcrever áudio com várias linhas desde 19/12/2026** (fase B). Na fase D ele ficou com 1 linha, porque no Firefox as linhas do motor fechavam logo depois de criadas e a transcrição não terminava.
  - **Causa**: enquanto o motor inicia, os Workers das linhas só são alcançados por eles mesmos (o `onmessage` de cada um segura a inicialização, e ela segura os Workers). O Firefox considera o conjunto sem uso e encerra os Workers ao limpar a memória, sem erro; o motor espera para sempre. O diário de uma cópia instrumentada mostrou as 3 linhas recebendo o pedido de carregar e sumindo antes de responder, sem que o motor as fechasse. Depende do momento da limpeza; ler dezenas de MB de modelos logo antes a torna provável.
  - **Correção**: `workerEngineThreads()` guarda uma referência a cada Worker criado (`keepWorkers`). Vale para as três ferramentas: o Ampliar com IA e o Remover fundo iniciam o motor do mesmo jeito, embora não tenham sido vistos travando.
  - **Conferido**: a fala curta, 12 vezes em cada versão, dois Firefox por vez: sem a referência, 7 travaram; com ela, nenhuma.
  - **Medido** (fala-longa.wav, mesmo build, modelos já guardados, do clique ao resultado, duas rodadas): no Firefox, 12,7 s e 12,8 s com 1 linha, 8,2 s e 8,7 s com 4; no Chromium, 14,7 s e 13,0 s com 1 linha, 8,6 s e 8,6 s com 4.
- **Nomes novos dos Workers**: uma página isolada não abre um Worker cujo script veio sem o COEP. Conferido em 17/12/2026: no Chromium e no Firefox, um Worker guardado no cache do navegador antes da mudança (`/assets/` fica guardado por um ano) não abre depois; no WebKit abre. Por isso os Workers passaram a ter 10 caracteres de código no nome, em vez de 8 (`worker.rolldownOptions` no `vite.config.ts`): todos os nomes mudaram uma vez, e o navegador baixa de novo, já com o cabeçalho. O service worker procura os arquivos pelo nome, então também não reaproveita os antigos.
- **Resposta "não mudou" (304) sem os cabeçalhos**: a Vercel e o `vite preview` respondem 304 sem nenhum cabeçalho de segurança (conferido no site em 17/12/2026, já com a CSP). No E2E, o WebKit recusou abrir o Worker de documentos depois de um 304 (COEP), porque a prévia marca `/assets/` como `no-cache`. Na Vercel, `/assets/` é imutável (o navegador não pergunta de novo) e, para quem tem o service worker, os arquivos vêm da cópia guardada, inteira: risco baixo. A prévia agora entrega `/assets/` sempre inteiro (`previewFullAssets` no `vite.config.ts`). Se o Safari receber 304 na página em si, o pior caso é a página ficar sem isolamento (1 linha). Não conferido no Safari de verdade.
- **Conferido**: o motor cria as linhas a partir do pedaço montado pelo Vite (3 Workers a mais por ferramenta, com 4 linhas); o teste de segurança confere os dois cabeçalhos, o COEP nos scripts e `crossOriginIsolated`; nenhum pedido sai da origem; o uso sem internet (`offline.spec.ts`) e os resultados do Ampliar e do Remover fundo continuam passando.
- **Medido de novo no site montado** (Chromium 156, mesmo computador, foto JPEG de 1000 × 1000, mesmo build com e sem o isolamento, duas rodadas):

| Ferramenta | Com o isolamento (4 linhas) | Sem o isolamento (1 linha) | Ganho |
|---|---|---|---|
| Ampliar com IA, 1 megapixel (do clique ao resultado) | 40,3 s e 40,7 s | 111,7 s e 107,9 s | ~2,7 vezes |
| Remover fundo (abrir a página, ler o modelo guardado, montar o motor e recortar) | 4,5 s e 4,5 s | 8,1 s e 8,1 s | ~1,8 vez |

No Firefox, o Ampliar com IA levou ~36 s por megapixel com 4 linhas. Uma foto de celular de 12 MP passa de ~20 minutos para ~8 minutos no computador. Desde 19/12/2026, por decisão do usuário, o aviso do Ampliar com IA aparece acima de 4 megapixels (antes, 2) e diz o tempo estimado em um computador, a 40 s por megapixel (`upscaleMinutes`, em `core/image/upscale-model.ts`). Se o motor ficar mais rápido, essa conta precisa mudar junto.

## Melhorar imagem refeito (29/12/2026)

Diferença média até a imagem perfeita (RMS, de 0 a 255; menor é melhor), em `src/workers/improve-quality.test.tsx`. A cópia estragada tem 160 × 120 e é comparada a 640 × 480, ampliada pelo navegador (menos o ruído, no tamanho dela):

| Caso | Antes | Com os modelos | Por cálculo (celular) |
|---|---|---|---|
| Ilustração em JPG | 14,3 | 8,4 | 10,4 |
| Texto e linhas finas | 36,8 | 22,8 | 33,0 |
| Foto de baixa qualidade (JPG 40%; por cálculo, 80%: antes, 8,0) | 9,4 | 6,7 | 7,5 |
| Foto com ruído | 14,0 | 4,4 | 6,3 |
| Desenho pixelado 4 vezes | 15,2 | 8,2 | não medido |
| Foto pixelada 4 vezes | 8,5 | 5,2 | não medido |

São cenas desenhadas pelo teste. Em 4 fotos de verdade, o modelo ancorado ficou mais perto da original que o modelo sozinho nos 12 casos medidos, mas a ampliação comum ainda ganha dele nessa conta na maioria: é o esperado de um modelo que recria detalhes, e por isso a tela avisa. Tempo com a placa AMD integrada: de 0,3 a 4,2 s por imagem de até 540 px.

## WebGPU no Ampliar com IA, só no computador (19/12/2026)

O usuário decidiu usar a placa de vídeo no Ampliar com IA, só no computador, e tirar a inteligência artificial dessa ferramenta no celular, por ser pesada demais para ele (lá, "Como ampliar" não aparece e a ampliação é por cálculo). O tablet continua com a IA no processador.

- **Quando** (`workers/models/gpu.ts`): ponteiro principal fino (mouse ou touchpad) e uma placa de verdade (não a "de reserva", que é o processador). Senão, tudo continua como antes, com o motor comum.
- **Motor**: `ort-wasm-simd-threaded.asyncify.wasm` (26,9 MB), no lugar do comum, e não além dele: ele também roda no processador. No primeiro uso, 30,3 MB com o modelo (18,2 MB sem a placa); quem já tinha o motor comum guardado baixa 25,6 MB a mais.
- **Se a placa falhar**: ao abrir, um quadrado cinza tem de continuar cinza (pega a placa que abre o modelo, mas erra a conta); no meio de uma foto, o pedaço que falhou e os seguintes são feitos no processador, com o mesmo motor. Conferido derrubando a placa (`GPUDevice.destroy`) no meio de uma foto: ela terminou, com as cores certas.
- **Medido no site montado** (Chromium 156, AMD integrada, do clique ao resultado, com abrir o motor e gravar o arquivo):

| Foto | Placa de vídeo | Processador, 4 linhas |
|---|---|---|
| 1 megapixel, 2× com o download | 18,0 s | 41,8 s |
| 1 megapixel, 4× com tudo guardado | 19,3 s | 44,1 s |
| 4 megapixels (2400 × 1680), 2× com o download | 60,4 s (15 s por megapixel) | não medido |

- **Ganho**: 2,3 vezes em 1 megapixel, menos que na bancada, porque abrir o motor e gravar o arquivo não aceleram. Resultado: no máximo 1 nível de cor (em 255) de diferença, em 0,004% dos valores.
- **Aviso "Foto grande"**: com a placa, acima de 12 megapixels, a 15 s por megapixel; no processador, continua acima de 4, a 40 s.
- **Não conferido**: outras placas (as antigas podem ganhar menos), Safari e Firefox com a placa de vídeo, e a memória no site montado.

## Resumo e recomendação

- **Várias linhas de execução (COOP e COEP)**: o Ampliar com IA fica cerca de 2,5 a 3 vezes mais rápido com 4 linhas (de ~1 min 38 s para ~38 s por megapixel), e o Remover fundo, cerca de 2,3 vezes (de ~6,4 s para ~2,8 s por foto). O resultado é **idêntico pixel a pixel** ao de hoje, nos três motores testados (Chromium, Firefox e WebKit). Não há nada a mais para baixar, e a memória sobe pouco (~50 MB com 4 linhas). Funciona em todos os navegadores que o site atende (Safari/iOS 16.4+, Chrome/Edge 111+, Firefox 128+).
- **WebGPU (placa de vídeo)**: o Ampliar com IA fica cerca de 7 vezes mais rápido que hoje (~14 s por megapixel), com diferença máxima de 1 nível de cor (em 255) em 0,01% dos pixels. O Remover fundo **não** fica mais rápido (o modelo dele usa números inteiros de 8 bits, que esse caminho não acelera) e usa muito mais memória. Exige baixar mais 26,9 MB de motor e só existe em parte dos navegadores do público (Safari 26+, Chrome 113+, Firefox 141+ apenas no Windows).
- **Recomendação**: adotar primeiro as várias linhas de execução, com no máximo 4 linhas (a mesma conta padrão do ONNX Runtime: metade dos núcleos, até 4), nas duas ferramentas. Deixar o WebGPU para depois, apenas no Ampliar com IA e como extra (quem não tiver continua com as linhas de execução), se a espera ainda incomodar.

## Como foi medido

- Computador: AMD Ryzen 3 5300G (4 núcleos, 8 linhas), placa de vídeo integrada Radeon (Vega, "gcn-5"), 31 GB de memória, Windows 11.
- Navegadores do Playwright 1.64: Chromium 156 (modo headless novo, `channel: 'chromium'`; o headless antigo não oferece placa de vídeo ao WebGPU), Firefox e WebKit do Playwright no Windows (não são o Safari de verdade).
- Motor: o mesmo `onnxruntime-web` 1.31 de `node_modules`, sem dependência nova. Modelos: os de `public/modelos/` (Real-ESRGAN x4v3, 4,9 MB; ISNet quantizado, 45,9 MB).
- Bancada descartável fora do repositório (pasta temporária): um servidor local próprio, com ou sem os cabeçalhos COOP e COEP, e um Worker que repete o caminho do site: os mesmos pedaços de 192 px com 16 px de borda (`upscaleTiles`), a mesma conversão de cores e de volta para pixels; no Remover fundo, a foto esticada em 1024 × 1024 e a máscara normalizada como em `find-subject.ts`. O `vercel.json` não foi tocado.
- Foto: a mesma em todas as rodadas, 320 × 320 (0,1 megapixel), uma cena sintética com gradiente, formas, texto pequeno, linhas finas e ruído, gravada em JPEG 70% (com os blocos do JPEG, como uma foto real) e salva uma vez em pixels, para todos os navegadores receberem exatamente os mesmos.
- Tempo: duas rodadas seguidas (três no WebGPU, porque a primeira inclui montar o programa da placa de vídeo), sem contar o carregamento do modelo.
- Memória: o maior conjunto de trabalho (Windows) de cada processo do navegador durante a rodada. O Worker da IA roda no processo "renderer".
- Diferença de pixels: cada resultado comparado com o de hoje (1 linha, Chromium), canal por canal.

## Ampliar com IA (Real-ESRGAN, 0,1 megapixel)

| Opção (Chromium) | Rodadas | Por megapixel | Foto de 12 MP | Memória do renderer (pico) | Placa de vídeo (pico) | A mais para baixar | Diferença de pixels |
|---|---|---|---|---|---|---|---|
| Hoje: 1 linha, sem COOP/COEP | 9,9 s e 10,2 s | ~1 min 38 s | ~20 min | 243 a 273 MB | 104 a 106 MB | nada | referência |
| 1 linha, com COOP/COEP | 9,9 s e 10,0 s | ~1 min 38 s | ~20 min | 246 MB | 118 MB | nada | idêntico |
| 2 linhas | 6,3 s e 6,5 s | ~63 s | ~13 min | 245 MB | 120 MB | nada | idêntico |
| 4 linhas | 4,2 s e 3,6 s | ~38 s | ~8 min | 291 MB | 120 MB | nada | idêntico |
| 8 linhas | 3,6 s e 3,1 s | ~33 s | ~6,5 min | 346 MB | 119 MB | nada | idêntico |
| WebGPU | 1,7 s, 1,4 s e 1,5 s (+1,0 s para preparar) | ~14 s | ~3 min | 370 MB | 310 MB | 26,9 MB | máx. 1 nível em 255; 99,99% dos pixels iguais |

Nos outros motores (com COOP/COEP, mesma foto):

| Motor | 1 linha | 4 linhas | Ganho | Diferença de pixels |
|---|---|---|---|---|
| Firefox (Playwright) | 9,7 s e 9,6 s (~94 s/MP) | 3,3 s e 3,3 s (~32 s/MP) | 2,9 vezes | idêntico ao Chromium, nas duas |
| WebKit (Playwright, Windows) | 10,6 s e 9,9 s (~100 s/MP) | 3,7 s e 3,7 s (~36 s/MP) | 2,8 vezes | idêntico ao Chromium, nas duas |

- Com COOP/COEP e 1 linha, o tempo não muda: o ganho vem das linhas, não dos cabeçalhos.
- De 4 para 8 linhas o ganho é pequeno (~15%) e a memória sobe mais: o computador tem 4 núcleos de verdade. Em celulares, que têm núcleos rápidos e lentos misturados, o ganho deve ser menor; não conferido em aparelho real.

## Remover fundo (ISNet quantizado, sempre 1024 × 1024)

| Opção (Chromium) | Rodadas | Memória do renderer (pico) | Placa de vídeo (pico) | A mais para baixar | Diferença na máscara |
|---|---|---|---|---|---|
| Hoje: 1 linha | 6,6 s e 6,2 s | 674 MB | 131 MB | nada | referência |
| 4 linhas | 2,9 s e 2,7 s | 695 MB | 117 MB | nada | idêntica |
| 8 linhas | 2,9 s e 2,3 s | 727 MB | 117 MB | nada | idêntica |
| WebGPU | 8,0 s, 7,0 s e 6,8 s (+1,7 s para preparar) | 1.014 MB | 1.336 MB | 26,9 MB | máx. 9 níveis em 255, média 0,17; 86% dos pixels iguais |

O tempo do Remover fundo não depende do tamanho da foto (ela sempre entra como 1024 × 1024).

## Tamanho a baixar

- Hoje: motor `ort-wasm-simd-threaded.wasm`, 14.264.838 bytes, mais o modelo.
- Várias linhas: o **mesmo** arquivo (ele já traz as linhas de execução; só não as usa sem COOP/COEP). Nada a mais.
- WebGPU: outro motor, `ort-wasm-simd-threaded.asyncify.wasm`, 26.861.777 bytes, e 118 KB de JavaScript. O de hoje continua necessário para quem não tem WebGPU e para o Transcrever áudio. Para quem tem WebGPU, são 26,9 MB a mais no primeiro uso (o aviso "Baixar o modelo de ampliar?" teria de mostrar o tamanho novo).

## Compatibilidade por navegador

Consultado em 17/12/2026.

| Recurso | Safari/iOS 16.4+ | Chrome/Edge 111+ | Firefox 128+ | Fonte |
|---|---|---|---|---|
| Várias linhas (SharedArrayBuffer com COOP/COEP) | Sim (desde o Safari 15.2) | Sim (desde o Chrome 92 no computador e o 88 no Android) | Sim (desde o Firefox 79) | [MDN, SharedArrayBuffer](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer) ("Baseline", em todos os navegadores desde dezembro de 2021); [Chrome, "SharedArrayBuffer updates in Android Chrome 88 and Desktop Chrome 92"](https://developer.chrome.com/blog/enabling-shared-array-buffer); [web.dev, COOP e COEP](https://web.dev/articles/coop-coep) |
| WebGPU | Apenas no Safari 26+ (macOS, iOS e iPadOS 26) | Chrome/Edge 113+ no computador; Chrome 121+ no Android 12+ com placa Qualcomm ou ARM | Apenas Firefox 141+ no Windows e 145+ em Mac com chip Apple; Linux, Android e Mac Intel ainda não | [web.dev, "WebGPU is now supported in major browsers"](https://web.dev/blog/webgpu-supported-major-browsers) (fim de 2025) |
| COEP `credentialless` (alternativa mais flexível ao `require-corp`) | Não | Sim (Chrome 96+) | Sim (Firefox 119+) | [MDN, Cross-Origin-Embedder-Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Embedder-Policy); [WebKit, bug 230550](https://bugs.webkit.org/show_bug.cgi?id=230550) |

Sem COOP/COEP (por exemplo, numa página guardada antes da mudança), o motor apenas volta a usar 1 linha: nada quebra.

## O que ligar COOP e COEP mudaria

Cabeçalhos: `Cross-Origin-Opener-Policy: same-origin` e `Cross-Origin-Embedder-Policy: require-corp` (o `credentialless` não existe no Safari).

- **Imagens, fontes, scripts e vídeos de outros endereços**: com `require-corp`, só carregariam se o outro endereço mandasse `Cross-Origin-Resource-Policy` ou CORS. Hoje o site não carrega nada de fora: a política de segurança (`Content-Security-Policy` do `vercel.json`) já só permite o próprio site e `blob:`, e as fontes são do próprio site. Nada quebraria.
- **Arquivos da pessoa** (abertos do aparelho, `blob:`) e os modelos em `/modelos/`: são do próprio site; continuam funcionando.
- **Workers**: os do site vêm do próprio endereço e as linhas do motor nascem de `blob:`; continuam funcionando. Os scripts dos Workers precisam receber o mesmo COEP, o que a regra `/(.*)` do `vercel.json` já faria.
- **Janelas abertas**: com COOP, uma página de outro endereço aberta pelo site (ou que abriu o site) perde a ligação `window.opener`. O site só tem links comuns (licenças, aviso da Vercel) e não depende disso. Um login por janela de outro site deixaria de funcionar, mas o site não tem login.
- **Incorporar o site em outro site** (iframe): já é proibido hoje (`frame-ancestors 'none'`).
- **Service worker**: as páginas abrem pelo `index.html` guardado, que guarda junto os cabeçalhos com que veio. Quem tiver um `index.html` guardado antes da mudança abre sem isolamento (1 linha) até o service worker da versão nova guardar o novo. O `sw.js` em si não precisa dos cabeçalhos.
- **Segurança**: o isolamento aumenta a proteção (a página fica num processo só dela, longe de outros sites, contra ataques como o Spectre); em troca, os scripts do próprio site ganham relógio mais preciso e memória compartilhada, que só são liberados justamente porque a página está isolada.
- **Testes**: o `vite preview` usa os cabeçalhos do `vercel.json`, então o E2E já testaria o modo isolado. Seria preciso confirmar que o motor cria as linhas a partir do arquivo montado pelo Vite (na bancada, foi a partir do pacote direto).

## O que ficaria para conferir ao adotar

- Em aparelho real (celular e iPhone): o ganho e a memória com 2 e 4 linhas.
- O Transcrever áudio usa o mesmo motor e também ganharia com as linhas de execução (não medido aqui). Ligado em 19/12/2026: ver "Adotado".
- No WebGPU, o desempenho e a precisão mudam com a placa de vídeo; só uma placa (AMD integrada) foi medida.
