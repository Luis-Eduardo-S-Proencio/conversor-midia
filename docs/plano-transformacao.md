# Plano da transformação do Media Tools

Pedido do usuário em 10/12/2026 ("Ultimate product transformation"): auditoria completa, design system com tema claro e escuro, editores profissionais, PDF com prévia, vídeo e áudio revisados, desempenho, responsividade e testes reais. Branch `feat/transformacao`; um commit no fim de cada fase que passa nos testes; nada vai para a `main` nem é publicado sem pedido.

Este arquivo é o registro de andamento: o que foi encontrado, o que foi decidido, o que está feito e o que falta. Quem continuar o trabalho começa por aqui.

## Decisões do usuário (10/12/2026)

- **Remover fundo com IA no aparelho**: modelo baixado depois de uma confirmação, guardado como os do Transcrever; a foto não sai do aparelho. A dependência é explicada antes de instalar (política de dependências do `CLAUDE.md`).
- **Roxo como cor da marca**: ação principal, foco, seleção, progresso e controles em roxo em todas as telas. As cores das categorias ficam só nos ícones (para distinguir os tipos). Substitui o "uma cor por categoria toma o lugar do acento" do redesenho v3.
- **Tema escuro por padrão**; o claro só quando a pessoa troca, e a escolha fica guardada no aparelho.
- Continua valendo: tudo gratuito e no aparelho, sem servidor (o pedido citava "processamento no servidor quando necessário": não há servidor, e o projeto não tem custos; onde o navegador não dá conta, a tela diz o limite real).

## Diagnóstico (fase 1)

Feito com o código e com capturas das telas reais (build de produção, 1280, 768 e 360 px, com arquivos abertos). Sem erro de página e sem rolagem lateral em nenhuma das 36 capturas.

### Crítico: atrapalha o uso de verdade

1. **Arrastar elementos no Editar imagem é lento e aos saltos.** A cada movimento do ponteiro, a receita inteira volta ao Worker, que redesenha a foto (cor, efeitos, privacidade, elementos) e devolve um bitmap novo (`usePhotoPreview` → `previewPhoto`). A caixa de seleção anda junto com o ponteiro, mas a seta, o texto ou a forma chegam depois, aos pulos; em foto grande com efeitos, pior. Causa estrutural, não de ajuste fino.
2. **Imagens para PDF sem prévia da página.** A pessoa escolhe A4, posição e margem sem ver o resultado. Uma imagem por página só, sem espaçamento nem modos de encaixe.
3. **Ferramentas do kit no celular: opções abaixo da prévia.** Em Remover fundo, Comprimir imagem e outras, o painel de opções fica depois da prévia e da lista de arquivos: é preciso rolar para achar as opções, e a prévia some ao mexer nelas.
4. **Remover fundo só funciona em fundo liso** (chave de cor com tolerância): sobra fundo branco perto do objeto e halos nas bordas; foto com fundo real não funciona. Decisão: IA no aparelho.
5. **Aba aberta antes de uma versão nova** dizia "pode ter faltado memória" ao abrir uma ferramenta: corrigido em 10/12/2026 na `main` (commit `4da290e`, `stale-tab.spec.ts`).

### Alto: falta o que um editor profissional tem

6. Editar imagem: sem alça de girar no palco (só pelo controle deslizante), sem duplicar, bloquear, ordem das camadas (frente e trás), sem guias de alinhamento nem encaixe magnético, sem zoom nem mover a área de trabalho, texto só aumenta pela alça de um canto.
7. **Marca d'água presa em 7 lugares fixos** e inclinação de −90° a 90° de 5 em 5. Não dá para arrastar nem pôr no ponto exato.
8. **Limites arbitrários**: Imagens para PDF e OCR até 60 imagens; Organizar (unir) até 30 PDFs; Editar imagem até 10 fotos. O Imagens para PDF grava o JPG como chega (sem decodificar): a contagem não é o que pesa, e sim a soma dos bytes. Os limites de leitura de PDF (100 MB, 500 páginas) protegem a memória do leitor e ficam, revistos com medida.
9. **Sem tema claro.** Os tokens já estão bem separados (só 5 cores fixas no `base.css` e 4 classes `white` em componentes), então o tema claro é um conjunto novo de valores, não uma reescrita.
10. **Botão de voltar discreto** (só a seta, sem fundo), pedido explícito de mais destaque.

### Médio: acabamento e consistência

11. Tablet (768 px) no editor: foto pequena num palco grande e vazio; abas embaixo com rótulos longos.
12. Cor da categoria tomando conta de botões e seleção dentro de cada categoria: cinco "acentos" diferentes pelo site. Resolvido pela decisão do roxo.
13. Vídeo, áudio e utilitários: auditoria detalhada na fase 6 (o diagnóstico acima cobriu as telas, não as conversões uma a uma).

### O que já está bom (preservar)

- Arquitetura em camadas (núcleo puro, Workers tipados, kit e casco dos editores), com 1.781 testes unitários e de navegador e cerca de 2.500 E2E.
- Processamento local com validação pelo conteúdo, limites antes de decodificar, metadados removidos, CSP restritiva.
- Casco dos editores no computador (barra no alto, abas à esquerda, palco no meio, painel à direita, faixa embaixo): é a estrutura que o pedido descreve; o trabalho é dentro dele.

## Fases

| Fase | Conteúdo | Situação |
|---|---|---|
| 1 | Auditoria e plano (este arquivo) | feita em 10/12/2026 |
| 2 | Design system: roxo da marca, tema claro, troca de tema com transição, botão de voltar, hierarquia de botões | feita em 10/12/2026 |
| 3 | Estrutura global: cabeçalho com o tema, Início, navegação; kit no celular com as opções à mão | feita em 10/12/2026 (Início e navegação revistos na fase 8) |
| 4 | Editar imagem: camada de elementos desenhada na hora, alças de girar, duplicar, bloquear, camadas, guias, zoom, marca d'água livre; Remover fundo com IA | em andamento (parte 1 feita em 10/12/2026) |
| 5 | PDF: prévia da página no Imagens para PDF (tamanhos, margens, encaixe, várias por página, espaçamento), limites revistos | a fazer |
| 6 | Vídeo, áudio e utilitários: auditoria e correções | a fazer |
| 7 | Desempenho: medir renderização, memória e carregamento | a fazer |
| 8 | Responsividade: 360, 768 e 1280 px em todas as telas tocadas | a fazer |
| 9 | Revisão completa, E2E inteiro e relatório final | a fazer |

## Registro

- 10/12/2026: fase 1. Correção da aba de antes de uma versão nova já na `main`. Branch `feat/transformacao` criada a partir de `4da290e`.
- 10/12/2026: fase 2. **Roxo da marca** em todas as telas: `[data-tone]` passou a trocar só `--color-tone` (ícones, ponto e traço da navegação, brilhos dos cartões e da área de abrir); acento `#A78BFA` no escuro. **Tema claro** (`:root[data-theme="light"]`): superfícies brancas sobre `#F5F5F7`, roxo `#6D28D9` (botão `#7C3AED` com texto branco), tons de categoria escurecidos para passar 4,5:1, sombras mais leves; o brilho do palco, o brilho do esqueleto e a alça do controle deslizante passaram a ser variáveis com versão clara. **Troca de tema**: botão no cabeçalho (Sol e Lua) e escolha no menu ☰; `app/theme.ts` guarda em `localStorage` e dá 320 ms de transição às cores (nenhuma com "reduzir movimento"); `public/tema.js` aplica o claro antes da primeira pintura (a CSP proíbe script embutido). **Voltar** em círculo com fundo e borda (`BackButton`), nas barras das telas internas e dos editores. Hierarquia de botões: já havia (um principal por vista, secundário com fundo e borda, fantasma); revista nas capturas dos dois temas, sem mudança. Testes: `tokens.test.ts` nos dois temas (contraste de todos os pares, nenhum `[data-tone]` mexe no acento), `theme.spec.ts` (padrão escuro, troca e escolha guardada, `tema.js` sem o resto do código, menu, reduzir movimento, axe em todas as páginas no claro) e `design-system.spec.ts` (botão roxo em toda parte, ícone na cor da categoria).
- 10/12/2026: fase 3. **Prévia presa no alto** abaixo de 1024 px (`StickyStage`): nas ferramentas do kit com prévia da edição (`stickyWorkspace`: Remover fundo, Cores, Ampliar e as outras de `editTool`), na lista de arquivos das ferramentas de imagem (Converter, Redimensionar, Girar) e no antes e depois do Comprimir e do Melhorar, a prévia fica no alto, com 30% da altura da tela, enquanto as opções rolam embaixo; a altura dela entra no `scroll-padding-top`, então o foco do teclado não some atrás. **Sair sem baixar**: com o resultado pronto e não baixado, voltar ou trocar de tela pergunta antes (`useUnsavedResult`, `LEAVE_UNSAVED`), nas ferramentas do kit, nas de imagem e nas de vídeo; baixar, baixar tudo e compartilhar liberam; "Usar em outra ferramenta" passa direto (o resultado vai junto); QR Code, código de barras, senhas e unidades não perguntam. O cabeçalho com o tema ficou pronto na fase 2; o Início e a navegação não mudaram aqui e serão revistos nas capturas da fase 8. Testes: `leave-guard.spec.ts` (perguntar, continuar, sair, baixar libera, reusar passa; prévia presa no celular e no tablet e solta no computador; mapa do Comprimir à vista depois de rolar), `kit-a11y.spec.ts` (a prévia presa entra na conferência de foco coberto) e a rodada das ferramentas no Chromium em 360, 768 e 1280 px (977 passaram, 142 pulados, nenhuma falha).
- 10/12/2026: fase 4, parte 1 (Editar imagem). **Camada desenhada na hora**: o Worker refaz só a foto; elementos e marca d'água vão para um canvas por cima (`ElementLayer`), na resolução da tela, com o código do arquivo (`workers/photo/paint.ts`, tirado de `draw-elements.ts`), e o arraste manda uma mudança por quadro da tela. Resolve o item crítico 1: mover um elemento não espera mais o Worker. **Marca d'água livre**: posição em 0 a 100 no espaço livre (`core/image/watermark.ts`), arrastar, alça de tamanho (com a proporção ou solta), alça e controle de inclinação de −180° a 180° de grau em grau, altura solta, nove atalhos de lugar; setas movem a marca escolhida, Delete a desliga. **Elementos**: alça de girar, guias de alinhamento com encaixe (Alt solta), duplicar, para a frente e para trás, travar. Fontes dos textos passaram para `features/shared/text-fonts.ts` (as duas telas usam). Testes: `watermark.test.ts` e `photo-elements.test.ts` (lugar, ida e volta do arraste, carimbo maior que o quadro, giro pela alça, guias, duplicar, camadas, nomes), `photo-worker.test.tsx` (marca no meio, esticada e inclinada no arquivo), `ElementLayer.test.tsx` (prévia com a camada igual ao arquivo, com moldura em círculo, forma girada e meio transparente, seta e logo inclinado: menos de 0,2% dos pixels diferem, só em bordas suavizadas) e `image-edit.spec.ts` (girar e arrastar a marca na prévia, a camada já desenhada, os controles iguais, o arquivo; duplicar, camadas e travar), 117 passaram em 360, 768 e 1280 px. Falta nesta fase: zoom e mover a área de trabalho, seleção de vários, Remover fundo com IA.
