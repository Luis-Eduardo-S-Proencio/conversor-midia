# Otimização da colagem

Pedido do usuário em 30/12/2026, dentro da Fase 2. **Feita, medida e enviada à `main` no mesmo dia** (`985894c`), com autorização dele. Ponto de volta: commit `5b94818`.

## O pedido (resumo fiel)

Otimizar a ferramenta Criar colagem, com foco em desempenho, memória e responsividade, principalmente em celulares de entrada com pouca RAM. Prioridade absoluta: estabilidade, eficiência de memória e qualidade; melhorias reais, comprovadas por testes.

- Memória, velocidade (gargalos reais), responsividade, e antes e depois de tudo isso.
- **Limite:** NÃO aumentar o limite de 15 por conta própria. Medir e só então avaliar se 20 é seguro em aparelho fraco.
- Restrições: não mudar design, layout, cores, espaçamentos, componentes visuais nem identidade; não mexer em outras ferramentas; não remover funções; sem dependências desnecessárias; não reduzir a qualidade para mascarar; preservar a arquitetura.
- Regras da revisão: sem subagentes, sem branch, sem commit nem push sem autorização.

## 1. Problemas do processamento original

1. **Toda foto era aberta inteira, duas vezes** (na prévia e ao criar), para aparecer num espaço de 300 a 1000 px. Uma foto de 50 MP ocupa 200 MB aberta. Era também o maior custo de tempo: cerca de 2/3 do total (`etapas.mjs`).
2. **Ao criar, havia uma cópia da parte que aparece**, com a foto inteira ainda viva: mais memória e 0,6 a 0,8 s em 9 a 15 fotos de 50 MP.
3. **O segundo Worker ficava aberto** depois de criar, com a memória que usou.
4. **Defeito achado na conferência:** no Chromium, a foto girada pelo EXIF (as tiradas em pé com o celular) e enquadrada fora do centro saía no arquivo com outra parte, diferente da prévia. Vinha de recortar uma foto girada com `createImageBitmap(bitmap, x, y, …)`. No Firefox, não acontecia.
5. **O "1 s por foto de 50 MP" ao abrir não era do site:** o medidor antigo ligava no navegador de longe, e o Playwright transferia os arquivos. Os tempos de abrir em `medidas-antes/` estão inflados; valem os de `medidas-antes-corrigidas/`. A memória bateu.

## 2. O que mudou, e por quê

| Mudança | Onde | Justificativa |
|---|---|---|
| O JPG é aberto já reduzido (1/8, 1/4 ou metade), com folga de 1,5 vez na prévia e 2 vezes no arquivo; se o espaço pede mais (zoom alto), abre inteiro | `decodeSmaller`, em `workers/decode-image.ts` | De 4 a 64 vezes menos pixels na memória, com a mesma fidelidade à redução exata |
| Uma sonda de listras confere se o navegador reduz bem; o Firefox não passa e continua abrindo inteira | `opensSmallerWell` | Sem depender do nome do navegador |
| Os bytes do arquivo são entregues ao decodificador, sem cópia (`transfer`) | `decodeReduced` | Menos 40 a 60 MB de pico em 15 fotos de 50 MP |
| A parte que aparece é desenhada direto da foto | `workers/draw-scaled.ts` (`crop`), `image.worker.ts` | Sem a cópia; corrige o defeito 4 |
| A foto seguinte é aberta enquanto a atual termina, só quando abre menor | `collage`, em `image.worker.ts` | 2,9 para 1,9 s em 15 fotos de 50 MP, por 22 MB a mais |
| As medidas da foto original vão com a peça | `image-protocol.ts` (`photo`), `useCollage.ts` | O enquadramento é o mesmo com a foto aberta menor |
| O segundo Worker é encerrado ao terminar | `useCollage.ts` | Devolve a memória |

As outras ferramentas de imagem não pedem nada disso: a prévia reduzida é uma opção (`smallerPreview`), desligada por padrão. O único trecho comum que muda para elas é a entrega dos bytes sem cópia, usada só quando a foto não cabe num celular fraco. Sem dependência nova e sem mudança visual.

**Num celular Android com até 4 GB**, a colagem deixa de trocar a foto acima de 24 MP por uma cópia regravada em JPG (perda a mais e 10 s em 15 fotos). Com isso, some ali o aviso de "aberta em tamanho reduzido", que deixou de ser verdade na colagem.

## 3 e 4. Desempenho e memória, antes e depois

Chromium sem janela, 360 px, fotos diferentes com peso de câmera (12 MP: 3,3 MB; 50 MP: 13 MB), valor do meio de 3 execuções. Memória somada dos processos do navegador, menos o de rede, a mais que a página vazia. **É simulação, não aparelho.** Dados em `medidas-antes-corrigidas/` e `medidas-depois/`.

| Caso | Abrir | Criar | Pico ao abrir | Pico ao criar | Parada, com as fotos |
|---|---|---|---|---|---|
| 9 de 12 MP | 1,4 → 1,4 s | 1,4 → 0,9 s | 132 → 98 MB | 214 → 151 MB | 87 → 85 MB |
| 15 de 12 MP | 2,4 → 2,2 s | 1,4 → 0,9 s | 159 → 125 MB | 183 → 148 MB | 75 → 81 MB |
| 9 de 50 MP | 3,2 → 2,3 s | 3,5 → 1,4 s | 391 → 218 MB | 516 → 222 MB | 134 → 134 MB |
| 15 de 50 MP | 5,4 → 3,8 s | 5,0 → 1,9 s | 499 → 338 MB | 539 → 303 MB | 217 → 215 MB |
| 15 de 12 MP, um núcleo só | 3,3 → 3,1 s | 1,9 → 1,1 s | 160 → 125 MB | 184 → 146 MB | 75 → 79 MB |
| 15 de 50 MP, um núcleo só | 6,8 → 5,0 s | 6,5 → 3,1 s | 525 → 301 MB | 544 → 305 MB | 217 → 214 MB |
| 15 de 50 MP, Android de 2 GB simulado (2 execuções) | 10,1 → 3,9 s | 2,4 → 2,0 s | 543 → 335 MB | 291 → 303 MB | 156 → 214 MB |

Dos 303 MB do pior caso, 186 são os próprios arquivos, guardados de propósito (o Android recusa ler a mesma foto duas vezes).

**Memória limitada, 15 fotos de 50 MP, 3 execuções cada:**

| Limite do navegador inteiro | Antes | Agora |
|---|---|---|
| 600 MB | 0 de 3 (página caiu, erro de memória ou tela parada) | não medido |
| 500 MB | 0 de 3 | 3 de 3 |
| 400 MB | 0 de 3 | 2 de 3 |
| 350 e 300 MB | não medido | 0 de 3 |

15 fotos de 12 MP já cabiam em 300 MB antes (1 execução em cada limite).

## 5. Qualidade e responsividade

- **Contra a redução exata**, calculada pixel a pixel (`ensaio-qualidade.mjs`): hoje 34,2 a 40,2 dB; agora 34,1 a 40,1 dB. As duas erram o mesmo tanto, em lados diferentes; por isso um arquivo contra o outro dá de 36 a 41 dB. Ampliados, não se distinguem.
- **13 casos difíceis no build de antes e no de agora** (`comparar.mjs`): Firefox idêntico, bit a bit, em todos. Chromium: enquadramento igual em todos, menos o girado pelo EXIF, que estava errado e ficou certo (12 → 34 dB contra a resposta certa). JPG cortado continua recusado.
- **Tela:** sem pausa perceptível (30 ms no máximo), como antes. Com um núcleo só, a maior pausa ao abrir ficou igual (0,4 s) e, ao criar, subiu de 0,17 para 0,34 s, porque duas fotos são abertas ao mesmo tempo; o tempo total caiu à metade.

- **Testes:** Vitest completo, 2.716 de 2.716; Playwright das ferramentas de imagem, 373 passaram, 207 pulados, nenhuma falha; gerais de `/imagens`, 118 passaram, 11 pulados, nenhuma falha.

## 6. Limitações

- PNG, WEBP, HEIC e TIFF continuam sendo abertos inteiros: só o JPG guarda a imagem de um jeito que abre menor. Também o JPG com zoom alto, e tudo no Firefox.
- Os arquivos escolhidos ficam na memória: é o que mais pesa agora.
- No Android de até 4 GB, a memória parada subiu (156 → 214 MB simulados), porque fica a foto original, e não a cópia menor. O pico caiu.
- Não testado: aparelho de verdade e Safari. O WebKit daqui não tem `OffscreenCanvas`.

## 7. Limite: 15 ou 20

Medido num build só de teste (`vinte.config.ts`), 20 fotos de 50 MP: abrir 5,4 s, criar 1,9 s, pico 383 MB (menos que as 15 de antes). Com 500 MB, 3 de 3; com 400 MB, 0 de 3, onde 15 ainda passa 2 de 3.

**Recomendação: manter 15.** Cada foto a mais soma o arquivo inteiro à memória, e é no aparelho apertado que 20 falha e 15 passa. Além disso, 20 exigiria grades novas, e em 16:9 a menor foto da prévia já tem 33 px com 10 a 15. Só reconsiderar depois de testar 15 num celular de verdade. A decisão é do usuário.

## Como medir de novo

`PASTA` é uma pasta temporária, com barras normais. Nada pode rodar junto com `banco.mjs` e `etapas.mjs`.

```
PASTA=... node pesadas.mjs                      # cria as 40 fotos (demora uns minutos)
npx vite build --outDir <build> ; npx vite preview --port 4274 --strictPort --outDir <build>
PASTA=... node etapas.mjs 4274 "50mp:15"        # quanto leva cada etapa
PASTA=... node banco.mjs 4274 rotulo memoriaMB cpu vezes "12mp:9 50mp:15"
PASTA=... node ensaio-qualidade.mjs chromium    # fidelidade de cada jeito de abrir
PASTA=... node comparar.mjs 4274 4280 chromium  # builds em PASTA/dist-antes e PASTA/dist-depois
```

`cpu` em centésimos de por cento do computador inteiro (1250 = um núcleo de 8; 0 = sem limite). `LIMITE` é o tempo máximo de cada execução, em segundos (40). `FRACO=1` simula um Android de 2 GB. O aviso "falha … 5" é o processo de rede, que não entra no grupo e não lida com as fotos.
