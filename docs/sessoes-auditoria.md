# Auditoria e redesenho em sessões

Pedido do usuário (14/12/2026): gastar o mínimo de tokens. Cada fase roda numa sessão nova do Claude Code, **sem subagentes**, com o prompt desta página. Ao terminar, a sessão marca o estado aqui e para.

## Situação em 14/12/2026 (publicada em 15/12/2026; ver Andamento)

- Branch `feat/auditoria` (a partir de `cee10c8`, com 4 commits ainda não publicados: termos, sem limites e Ampliar com IA, zoom, PDF para Word). Sem push. A `main` não foi tocada.
- Os 4 agentes da auditoria pararam no limite de uso e deixaram trabalho **sem commit**, separado por área:
  - **Editores** (sessão 1): `src/core/image/photo-elements.ts` (+ teste), `src/core/pdf/edit.ts` (+ teste), `src/features/image-tools/collage/CollageCanvas.tsx` (+ `CollageCanvas.test.tsx`, novo), `src/features/image-tools/edit/ElementLayer.tsx` (+ teste), `PhotoStage.tsx` (+ `PhotoStage.test.tsx`, novo), `src/features/pdf-tools/edit/PdfEditor.tsx`, `PdfStage.tsx` (+ `PdfStage.test.tsx`, novo).
  - **PDF** (sessão 2): `src/core/office/docx-layout.ts`, `docx-read.ts`, `xlsx-layout.ts` (+ `docx-layout.test.ts` e `xlsx-layout.test.ts`, novos), `src/core/zip-path.ts` (+ teste), `src/workers/office.worker.ts`, `src/workers/office/write-pdf.ts` (+ `write-pdf.test.tsx`, novo), `tests/e2e/pdf-tools.spec.ts`.
  - **Desempenho** (sessão 3): `scripts/service-worker-build.ts` (+ teste).
  - **Visual, primeira rodada** (sessão 4; revisada pelo Tech Lead, falta o E2E): `src/app/tool-search.ts` (+ teste), `src/components/layout/AppHeader.tsx`, `AppShell.tsx`, `NavigationProgress.tsx` (+ teste, novos), `src/components/tool/Dropzone.tsx`, `ResultMedia.tsx`, `ResultHeading.tsx` (novo), `ToolSearch.tsx`, `tool-components.test.tsx`, `src/features/editor/ExportSheet.tsx`, `src/features/kit/KitToolPage.tsx`, `src/features/utility-tools/generate-tools.tsx`, `src/pages/DesignPage.tsx`, `HomePage.tsx`, `docs/design-system.md`.
  - **Redesenho** (Marco 1): `docs/agente-4-progresso.md` (auditoria visual, 18 nomes, três direções, recomendação). Protótipos fora do repositório, em `C:\Users\EXCELLENCE\Documents\Programas\conversor-midia\prototipos-redesenho\` (para ver: `node servir-prototipos.mjs . 5190` dentro dessa pasta e abrir http://localhost:5190/).

## Regras comuns a todas as sessões

- Leia o `CLAUDE.md` (regras do projeto) e esta página. Confirme a branch `feat/auditoria`; não troque de branch, não mexa na `main`, não faça push.
- **Economia**: sem subagentes; leia só o necessário (trechos, `git diff` dos arquivos da sessão); filtre saídas longas (`| Select-Object -Last 20`); nada de capturas de tela sem necessidade.
- Mexa só nos arquivos da área da sessão. O que precisar mudar fora dela vai anotado aqui, em "Pendências".
- Causa raiz antes de corrigir; teste que falha antes da correção; nada de dependência nova sem aprovação do usuário; não piorar a qualidade dos arquivos gerados; não remover funções.
- Validação antes do commit: `npm run typecheck`, `npx oxlint --deny-warnings`, testes da área, `npx vitest run` inteiro (falha em arquivo de outra área ainda sem commit: anotar, não corrigir) e os specs E2E indicados (`npx playwright test <specs> 2>&1 | Select-Object -Last 25`).
- Revise o próprio `git diff` como revisor antes do commit. Commit **só com os arquivos da área**, mensagem em português terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (PowerShell: mensagem num arquivo e `git commit -F`).
- Ao terminar: atualize a linha da sessão em "Andamento", anote pendências, atualize o `CLAUDE.md` se o comportamento mudou e responda ao usuário em português simples (o que mudou, o que foi testado, o que ficou).

## Andamento

| Sessão | Estado |
|---|---|
| 1. Editores (seta presa e fluidez) | Publicada na `main` em 15/12/2026 (commit "Auditoria, editores") |
| 2. PDF (limites e documentos grandes) | Publicada na `main` em 15/12/2026 (commit "Auditoria, PDF") |
| 3. Desempenho e medição da IA | Publicada na `main` em 15/12/2026 (commit "Auditoria, desempenho"); a medição da IA (WebGPU, várias linhas) foi feita na fase C, em 17/12/2026 (`docs/medicao-ia.md`), e aguarda a decisão do usuário |
| 4. Fechamento da auditoria | Feito em 15/12/2026, sem subagentes: as áreas foram aplicadas sobre a `main` (branch `feat/auditoria-final`), um commit por área; typecheck, lint, Vitest e o E2E inteiro; CLAUDE.md e roteiro (itens 169 a 173) atualizados |
| R1. Redesenho: fundação (Fase 6) | Direção escolhida pelo usuário nas rodadas de protótipos (2 a 7): "Camadas" |
| R2a. Início novo (filtro, prateleira, painéis por categoria, ícones como aplicativos) | Publicado na `main` pelos PRs #10 e #11 (15/12/2026, `57b71bb`), a pedido: formato de aplicativo só no celular (tela de toque com o lado menor abaixo de 768 px, em pé ou deitado); no computador, em qualquer largura de janela, e no tablet, de volta o Início de 10/12/2026. Validado na branch do PR: typecheck, lint, testes unitários, E2E de Início, navegação, acessibilidade, layout e tema em 360, 768 e 1280 px, capturas nos dois temas. Nesta cópia, os mesmos arquivos, sem commit e iguais aos da `main` (`HomePage.tsx`, `pages/home/` com a regra em `home-layout.ts`, `ToolApps.tsx`, `tokens.css` e o teste, os utilitários do Início em `base.css`, os testes E2E do Início e o título do Início em `routes.ts`) |
| R2. Redesenho: identidade global e Início (Fases 7 e 8, Marco 2) | Não iniciada |
| R3. Redesenho: categorias (Fase 9, Marco 3) | Não iniciada |
| R4. Redesenho: telas das ferramentas e editores (Fase 10, Marco 4) | Não iniciada |
| R5. Redesenho: acabamento, responsividade e acessibilidade (Fases 11 e 12, Marco 5) | Não iniciada |
| R6. Redesenho: validação final e documentação (Fases 13 e 14, Marco 6) | Não iniciada |

Ordem sugerida: 1, 2, 3, 4 e depois R1 a R6 (R4 mexe nas telas das áreas 1 a 3, que precisam estar com commit). R1 a R3 só mexem nos arquivos visuais comuns e podem vir antes, se o usuário preferir.

## Pendências

- A medição da IA está em `docs/medicao-ia.md` (17/12/2026): adotar várias linhas de execução ou WebGPU depende da decisão do usuário. A regra da bomba de ZIP do `util.worker.ts` foi juntada à de `core/zip-path.ts` no mesmo dia.
- As cores sóbrias dos ícones (`tone-*-fill`) valem só no Início do celular.
- Levar o estilo do Início do celular às outras telas (categorias, cabeçalho, editores) depende de decisão do usuário.

## Prompts

### Sessão 1: editores

```
Sessão 1 da auditoria do Media Tools: editores. Leia docs/sessoes-auditoria.md (situação, regras comuns) e siga as regras dela à risca, inclusive a economia de tokens.
Área: Editar imagem, Criar colagem e a área de trabalho do Editar PDF e Assinar PDF (src/features/image-tools/**, src/core/image/** menos upscale-model e background-model, src/core/pdf/edit.ts, elements.ts, stamps.ts, src/features/pdf-tools/edit/**, src/workers/photo/**, src/workers/pdf/edit.ts, draw.ts, stamp.ts, forms.ts, src/core/history.ts, src/features/editor/useEditHistory.ts e useEditorShortcuts.ts, src/components/tool/CropArea.tsx e CropOptions.tsx).
Uma sessão anterior começou e não terminou: veja o git diff dos arquivos de "Editores" listados na situação, entenda o que já foi feito e termine.
Missão: (1) Problema conhecido, prioridade máxima: desenhar ou mover uma seta faz ela ficar presa ou andar sem fluidez. Indícios no Editar PDF: a seta era uma caixa com up e flip, e resizeItem (page-items.ts) prendia em 6 pt, então uma ponta não passava da outra; 4 alças de canto para uma seta de 2 pontas; cada movimento atualizava na hora, sem requestAnimationFrame; begin() ignorava toques enquanto um gesto não terminava (pointerup perdido, lostpointercapture, segundo dedo). No Editar imagem, confira pegar e arrastar cada ponta, a seta inteira, com zoom, pinça, dois toques e vários escolhidos. Corrija na origem, com testes (prévia e arquivo continuam iguais entre si). (2) Depois, só se sobrar algo de prioridade alta: seleção, desfazer, zoom, qualidade da exportação e fotos grandes nos editores.
E2E ao final: tests/e2e/image-edit.spec.ts, pdf-edit.spec.ts, collage.spec.ts.
```

### Sessão 2: PDF

```
Sessão 2 da auditoria do Media Tools: ferramentas de PDF. Leia docs/sessoes-auditoria.md (situação, regras comuns) e siga as regras dela à risca, inclusive a economia de tokens.
Área: src/features/pdf-tools/** menos edit/**, src/core/pdf/** menos edit.ts, elements.ts e stamps.ts, src/core/document/**, src/core/office/**, src/core/file-kind.ts, zip-path.ts, src/workers/pdf/** menos edit.ts, draw.ts, stamp.ts e forms.ts, os Workers de documento, pdf-reader, office e ocr, src/test/pdf-builder.ts, docx-reader.ts, page-builder.ts, tests/fixtures/documents/ (só acrescentar).
Uma sessão anterior começou e não terminou: veja o git diff dos arquivos de "PDF" listados na situação, entenda o que já foi feito e termine.
Missão: decisão do usuário (11/12/2026): sem limite de tamanho, quantidade ou duração; ficam só travas que não são de memória (bombas de ZIP e de pixels, área máxima do canvas, limites do formato). Avalie e resolva cada limite: MAX_PAGES 1000 em docx-layout.ts e xlsx-layout.ts (se for só contra laço sem fim, troque por proteção que não barre documento legítimo); MAX_UNPACKED 400 MB em office.worker.ts (bomba de ZIP por proporção, como no Compactar e extrair ZIP); MAX_IMAGE_SIDE 3000 em workers/office/write-pdf.ts (qualidade); justifique os do canvas e do OCR. Meça um PDF de 300 e um de 1000 páginas e um .docx grande (tempo e memória) e corrija o que guardar tudo na memória sem necessidade. Não prometa ilimitado onde a arquitetura não permite.
E2E ao final: tests/e2e/pdf-tools.spec.ts, pdf-to-word.spec.ts, pdf-pages.spec.ts.
```

### Sessão 3: desempenho e medição da IA

```
Sessão 3 da auditoria do Media Tools: desempenho. Leia docs/sessoes-auditoria.md (situação, regras comuns) e siga as regras dela à risca, inclusive a economia de tokens.
Área: vite.config.ts, scripts/**, index.html, src/main.tsx, src/app/router.tsx, tool-routes.tsx, service-worker.ts, src/service-worker/**, src/workers/rpc-*.ts e site-version.ts, os Workers e o núcleo de vídeo, áudio e IA (src/features/video-tools/**, media-tools/**, src/core/video/**, audio/**, src/workers/video*, media/**, upscale/**, background/**, transcribe/**, models/**). Não altere vercel.json.
Uma sessão anterior começou e não terminou: veja o git diff de scripts/service-worker-build.ts e do teste dele, entenda e termine.
Parte A (com correções seguras e locais, com teste): tamanho do JS inicial e por rota (build e `npx vite preview --port 4183`), tempo até a interação com CPU 4x mais lenta, tarefas longas na tela ao processar arquivos grandes, vazamentos (Object URLs, Workers, bitmaps), `npm outdated` e `npm audit` só para relatar. Mudança estrutural vira proposta.
Parte B (só medir, nada definitivo; o usuário decide depois): Ampliar com IA hoje leva cerca de 1 min 40 s por megapixel (WebAssembly, uma linha de execução). Compare com várias linhas de execução (exige COOP e COEP: teste num servidor local próprio, sem mexer nos cabeçalhos do site) e com WebGPU (veja se o Chromium daqui tem). Tempo por megapixel, memória, tamanho extra a baixar, diferença de pixels contra o atual, compatibilidade por navegador com fonte e data, e impactos de segurança do COOP e COEP. Escreva os números em docs/medicao-ia.md, desfaça qualquer protótipo e confirme com git diff.
E2E ao final (se mexeu no service worker): tests/e2e/offline.spec.ts, pwa.spec.ts, stale-tab.spec.ts.
```

### Sessão 4: fechamento da auditoria

```
Sessão 4 da auditoria do Media Tools: fechamento. Leia docs/sessoes-auditoria.md (situação, regras comuns, andamento e pendências) e siga as regras dela à risca, inclusive a economia de tokens.
1. Primeira rodada visual (arquivos de "Visual, primeira rodada" na situação; já revisada): rode os testes de componente deles e os E2E home, layout, navigation, a11y, theme, design-system, kit-a11y, utility-tools, editor-shell, media-pages, audio-tools, image-kit e pdf-tools; corrija só regressão causada por eles; commit só desses arquivos ("Pesquisa por começo de palavra, linha de carregamento e começo de resultado comum").
2. Rode o E2E inteiro (`npm run test:e2e`, demora; filtre a saída) e corrija só o que a auditoria quebrou, na área certa.
3. Atualize o CLAUDE.md (Estado atual com a auditoria de 14/12/2026 e as regras que mudaram) e o docs/roteiro-teste-aparelhos.md (itens novos para o que mudou nos editores e no PDF). Commit desses documentos.
4. Responda ao usuário com o relatório da auditoria: problemas por prioridade (crítico, alto, médio, baixo), causas, correções, testes e resultados, o que ficou pendente, a decisão da IA (de docs/medicao-ia.md) e a proposta de organização das ferramentas com duas casas (Extrair cores, Criar favicon e Comparar imagens têm endereço em Imagens e aparecem em Utilitários; Reparar PDF, endereço em PDF e lista em Utilitários).
```

### Redesenho (R1 a R6)

Só depois de o usuário aprovar o Marco 1. As decisões aprovadas ficam em `docs/agente-4-progresso.md`, seção "Decisões aprovadas". Os prompts usam o mesmo molde:

```
Sessão R<n> do redesenho do Media Tools: <fases e nome>. Leia docs/sessoes-auditoria.md (regras comuns) e docs/agente-4-progresso.md (auditoria visual, direções, decisões aprovadas). Só comece se a seção "Decisões aprovadas" tiver a direção aprovada pelo usuário ou se o usuário escrever as decisões nesta mensagem (aí registre-as primeiro, com a data); senão, pare e avise. Siga as regras à risca, inclusive a economia de tokens. Protótipos de referência: C:\Users\EXCELLENCE\Documents\Programas\conversor-midia\prototipos-redesenho\ (só leitura).
Faça só as fases <x> do prompt mestre do Agente 4 resumido em docs/agente-4-progresso.md, com capturas antes e depois em 390 e 1440 px nos dois temas (poucas, só as que provam o resultado), testes e o registro em docs/agente-4-progresso.md. Pare no marco e mostre ao usuário: o que mudou, capturas (caminhos completos), testes e pendências. Não avance sem aprovação explícita.
```

- R1: Fase 6 (tokens, tipografia, fontes aprovadas, componentes base, os dois temas; vitrine `/_design` atualizada).
- R2: Fases 7 e 8 (marca e cabeçalho ou trilho, navegação, Início), Marco 2.
- R3: Fase 9 (Imagens, Vídeos, PDF, Áudio, Utilitários, uma por vez), Marco 3.
- R4: Fase 10 (telas das ferramentas e casco dos editores; a lógica dos editores não muda), Marco 4.
- R5: Fases 11 e 12 (microinterações; 360, 390, 768, 1024, 1280 e 1440 px; acessibilidade), Marco 5.
- R6: Fases 13 e 14 (validação final com o E2E inteiro, documentação), Marco 6.
