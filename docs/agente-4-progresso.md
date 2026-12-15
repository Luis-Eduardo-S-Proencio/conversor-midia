# Agente 4: registro de andamento da reformulação de identidade e design

Este é o arquivo que o pedido chama de `AGENTE_4_PROGRESS.md`. Os documentos de `docs/` têm nome em português, minúsculo e com hífen.

- **Fase atual:** 5, Recomendação e aprovação da direção.
- **Estado:** Aguardando aprovação (Marco 1).
- **Próxima etapa autorizada:** nenhuma. A Fase 6 só começa com a aprovação explícita do usuário.
- **Atualizado em:** 14/12/2026.
- **Branch:** `feat/auditoria`, conferida no começo. Git só para leitura: sem commit, add, stash ou troca de branch.

## Estado das fases

| Fase | Estado | Entrega |
| --- | --- | --- |
| 0. Preparação e segurança | Concluída | Diagnóstico técnico, situação do Git e riscos de conflito (abaixo) |
| 1. Auditoria visual | Concluída | Problemas por prioridade, com as capturas de antes como evidência |
| 2. Marca | Concluída | 18 nomes, 5 finalistas, recomendação (Bisel) e pesquisa de conflitos |
| 3. Direções criativas | Concluída | Três direções: Bancada, Sumário e Estúdio |
| 4. Protótipos | Concluída | Três protótipos navegáveis, 48 capturas, axe em 36 telas e contraste calculado |
| 5. Recomendação | Aguardando aprovação | Direção 1 (Bancada) com o nome Bisel; lista de arquivos afetados |
| 6 a 14 | Não iniciadas | Dependem da aprovação |

## Decisões

- **Aprovadas pelo usuário:** nenhuma nesta etapa.
- **Pendentes de aprovação:**
  1. A direção.
  2. O nome, decidido à parte da direção.
  3. Adotar uma fonte nova, que é uma dependência nova.
  4. Trocar o roxo e tirar a cor por categoria.
  5. As mudanças de estrutura: trilho lateral no computador, Início como bancada, os quatro editores em destaque e o mapa de funções nas categorias.
  6. A coordenação com os Agentes 1, 2 e 3.

## Fase 0: preparação e segurança

- **Branch e Git:** `feat/auditoria`, último commit `cee10c8`. Havia 43 entradas no `git status`, todas sem commit.
  - Minhas, da primeira rodada (14 alteradas e 3 novas), mantidas como estão por orientação do Tech Lead.
  - Dos Agentes 1, 2 e 3, que estão pausados: `src/core/pdf/edit.ts`, `src/core/office/*`, `src/core/image/photo-elements.ts`, `src/core/zip-path.ts`, `src/features/image-tools/edit/*`, `src/features/image-tools/collage/*`, `src/features/pdf-tools/edit/*`, `src/workers/office*`, `scripts/service-worker-build*` e `tests/e2e/pdf-tools.spec.ts`. Não toquei em nenhum deles.
- **Tecnologia:** React 19, TypeScript estrito, Vite 8, Tailwind 4 com os valores só em `src/styles/tokens.css`, React Router 8 e ícones Lucide.
  - A fonte atual é a Inter variável (`@fontsource-variable/inter`, 48 KB no latim).
  - A CSP não deixa carregar nada de fora do site.
- **Componentes compartilhados** (os que a reformulação mais toca):
  - `src/components/layout/*`: `AppShell`, `AppHeader`, `BottomNav`, `TopAppBar`, `MenuDrawer`, `SearchPalette`.
  - `src/components/ui/*`: `Button`, `Card`, `SegmentedControl`, `Tabs`, `BottomSheet`, `Toast`, `ToolIcon`.
  - `src/components/tool/*`: `ToolGrid`, `ToolTiles`, `ToolList`, `ToolSearch`, `Dropzone`, `ResultHeading`, `DownloadActions`.
  - `src/components/brand/Logo.tsx` e `logo-geometry.ts`.
  - `src/styles/*`.
- **Recursos para protótipos:**
  - Playwright e `@axe-core/playwright` já estão no projeto.
  - Fontes OFL baixadas para a pasta do protótipo, fora do projeto.
  - O catálogo real foi extraído direto de `src/app` pelo Vite em modo SSR, só para leitura.
- **Riscos de conflito:**
  - O logotipo atual aparece também na marca d'água do Editar imagem (`src/features/image-tools/edit/ElementsPanel.tsx` e `useWatermarkArt.ts`, do Agente 1).
  - O nome e os ícones estão em `public/manifest.webmanifest`, `index.html` e `public/icons`, que não são da minha lista.
  - As telas de ferramenta de imagem, vídeo, PDF e áudio são dos outros agentes.

## Fase 1: auditoria visual

Evidências nas 315 capturas de antes, em `C:\Users\EXCELLENCE\AppData\Local\Temp\claude\s\364725712072\scratchpad\agente4\antes\`: 360, 768, 1280 e 1440 px, temas escuro e claro, todas as páginas raiz e 16 ferramentas em até quatro estados.

### Alto

1. **A identidade não se sustenta sozinha.**
   - O símbolo "Obturador" (ladrilho em degradê roxo e rosa com um "play") lembra o ícone de um player de vídeo. É o único degradê do produto.
   - "Media Tools" é um nome descritivo, difícil de diferenciar e de proteger.
   - O roxo é a cor padrão de produtos SaaS e de IA.
   - Evidência: `antes\home-x-dark.png`, `antes\imagens-l-light.png`.
   - Impacto: o produto não é reconhecido sem o logotipo.
   - Solução: nova marca e nova direção.
2. **Um único desenho para tudo:** ladrilho de ícone colorido, título, uma linha e seta.
   - Vale para os destaques, as categorias e as ferramentas principais de todas as páginas: 8 cartões iguais e mais 5 categorias no Início.
   - Evidência: `antes\home-x-dark.png`, `antes\videos-x-dark.png`, `antes\imagens-l-light.png`.
   - Impacto: a hierarquia fica plana. O Editar imagem, com 9 funções, pesa o mesmo que o Criar GIF. É a assinatura de template SaaS.
   - Solução: listas e índices tipográficos, com destaque proporcional à importância.
3. **As categorias parecem vazias porque o que elas têm está escondido.**
   - Vídeos mostra 4 cartões e deixa cerca de metade da tela vazia em 1440 × 900 (`antes\videos-x-dark.png`).
   - Só o Editar vídeo tem 16 funções em 6 painéis. Também ficam escondidas as 9 funções do Editar imagem, as 8 conversões do Converter PDF e as 7 funções do Editar áudio.
   - Solução: mostrar o mapa de funções dos editores. São dados que já existem no catálogo (`features` e `panels`).

### Médio

4. **A hierarquia do Início é fraca.**
   - O h1 "Media Tools" repete a marca que está 100 px acima.
   - A pesquisa e o "Abrir arquivo" têm o mesmo peso, e categorias e destaques usam o mesmo estilo.
   - Evidência: `antes\home-x-dark.png`.
5. **Os ícones se repetem.**
   - O mesmo ícone serve para Comprimir imagem, vídeo, PDF e áudio, e outro serve para todos os Converter.
   - Na pesquisa "compri" aparecem quatro ícones iguais, que só mudam de cor.
   - Nos destaques, as cores misturadas parecem aleatórias.
6. **Caixas dentro de caixas nas ferramentas.**
   - O Comprimir imagem tem 6 retângulos com borda: arquivo, prévia, resumo, antes, depois e opções.
   - O conteúdo não é o protagonista, e "Adicionar" (preenchido) pesa mais que o título.
   - Evidência: `antes\img-comprimir-aberto-l-dark.png`.
7. **Editores.**
   - O painel mostra todos os controles de uma vez (7 controles deslizantes em Ajustes).
   - A foto ocupa cerca de 45% da largura em 1280 px, e os nomes do trilho quebram em duas linhas.
   - Evidência: `antes\img-editar-aberto-l-dark.png`.
   - A lógica dos editores é do Agente 1.
8. **O botão principal é roxo pastel com texto escuro no tema escuro.** Parece leve demais para uma ação principal. Evidência: "Abrir arquivo" e "Comprimir".

### Baixo

9. **Tema claro.**
   - Cartões brancos sobre `#F4F4F6` quase não se separam do fundo.
   - O brilho roxo no canto da apresentação da categoria é só enfeite.
   - Em Imagens, ladrilhos cor de âmbar (PDF para imagem) parecem fora do lugar.
10. **Raios grandes e iguais em tudo**, com brilho do tom no hover. Dão a cara de componente pronto.

### Merecem ficar

- As 33 ferramentas com funções e a pesquisa por pedido.
- O "Abrir arquivo" universal (soltar ou colar em qualquer ponto) e "O que fazer com este arquivo?".
- As cinco etapas das ferramentas e os textos simples.
- A base de acessibilidade: foco visível, 44 px, reduzir movimento e "pular para o conteúdo".
- A casca dos editores (abas = painéis).
- Os tokens como fonte única.
- O palco escuro para mídia e as abas embaixo no celular.
- O contraste alto do tema escuro.

### Não inspecionado

- Aparelho real, Firefox e Safari.
- Os editores de vídeo, áudio e PDF com edição em andamento: só vi os estados vazio e aberto.

## Fase 2: marca

**Pesquisa de conflitos** feita na web em 14/12/2026, sem nenhum dado do usuário. Não dá para confirmar daqui o registro no INPI nem a disponibilidade de domínio.

### Nomes

| Nome | Ideia | Observação |
| --- | --- | --- |
| Bisel | O chanfro de acabamento de vidro, madeira e metal: precisão e acabamento | Duas sílabas e soa igual em português, espanhol e inglês. Nenhum produto com esse nome na busca |
| Esquadro | O instrumento de desenho em L, as marcas de corte da gráfica | Nenhum app com esse nome. Existe "Squadra", app brasileiro de gestão |
| Feitio | O jeito como algo é feito, a forma | Nada encontrado. Existe "Feito", um app |
| Bancada | A mesa de trabalho: tudo acontece na sua bancada, no aparelho | Conflito: app "Bancada" na loja da Nuvemshop (bancada.app.br) |
| Cinzel | Escultura, precisão | Conflito: a fonte Cinzel é muito conhecida, e a CINCEL tem marca de 2021 para assinatura digital (México e América Latina) |
| Compasso | Instrumento de desenho e medida musical | Conflito: Compasso UOL, empresa brasileira de TI |
| Prumo | Fio de prumo, equilíbrio | Conflito provável com a Prumo Logística (não pesquisado nesta rodada) |
| Prensa | Prensa de impressão e o "apertar" da compressão | Em espanhol, "prensa" é imprensa |
| Torno | Transformação precisa | Palavra comum, difícil de proteger |
| Gume | O fio da lâmina, o corte preciso | Soa duro |
| Arremate | O acabamento final da costura | Também é "arrematar" em leilão |
| Lâmina | Corte, lâmina de microscópio e slide | Muito usado |
| Cadinho | Onde o material se funde e se transforma | "Um cadinho" (um pouquinho) pode soar diminuto |
| Talha | Talhar madeira | Também é guincho |
| Retícula | Retícula de impressão, grade | Técnico demais |
| Encaixe | Peças que se encaixam | Genérico |
| Ofício | Trabalho bem feito e o papel ofício | O acento complica o domínio |
| Oficina | O lugar de fazer | Conhecido demais |

### Finalistas (nota de 1 a 5)

| Nome | Sonoridade | Memória | Personalidade | Símbolo | Adequação | Expansão | Conflito encontrado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Bisel | 5 | 4 | 4 | 4 | 4 | 5 | Nenhum |
| Esquadro | 4 | 4 | 5 | 5 | 4 | 4 | Parecido: Squadra |
| Feitio | 4 | 3 | 4 | 3 | 4 | 4 | Parecido: Feito |
| Bancada | 4 | 4 | 3 | 3 | 5 | 3 | Direto: app Bancada |
| Cinzel | 4 | 4 | 4 | 4 | 3 | 3 | Fonte Cinzel e CINCEL |

### Recomendação: Bisel

- **Por quê:** é curto, fácil de falar em três línguas e raro em software. O sentido (acabamento preciso) combina com o produto e dá um símbolo próprio, o quadrado com um canto cortado e a peça que saiu, sem câmera, varinha nem brilho. Funciona com extensões ("Bisel PDF").
- **Ressalvas:**
  - Muita gente não conhece a palavra; uma marca não precisa ser conhecida, mas é uma ressalva.
  - Em 16 px, o símbolo lembra o ícone de "documento" com a ponta dobrada e precisa de ajuste na Fase 7 (ver `capturas\marcas.png`).
  - INPI e domínios não verificados.

## Fase 3: direções criativas

### 1. Bancada (marca de exemplo: Bisel)

- **Conceito:** um instrumento de precisão.
- **Personalidade:** técnica, calma e exata.
- **Referências** (só como parâmetro de qualidade): a densidade e os painéis do DaVinci Resolve e do Affinity, a pesquisa como comando do Raycast e do Linear.
- **Paleta:**
  - Escuro: fundo `#0E0F10`, superfícies `#161719` e `#1E1F22`, fios `#2A2C30`, texto `#ECEDEE`, `#A8ABB1` e `#8B8F97`.
  - Claro: fundo `#EFEFEC`, superfície `#FAFAF8`, texto `#141516` e `#4C4F55`, laranja como texto `#B2420A`.
  - Laranja de sinal `#FF6B1A` só na ação principal, no foco e no item atual.
- **Tipografia:** IBM Plex Sans, mais IBM Plex Mono para números, formatos e atalhos.
- **Ícones:** Lucide sem ladrilho, em cinza; a categoria se reconhece pelo ícone e pelo nome.
- **Componentes:** fios finos em vez de cartões, raio de 4 a 8 px, botões retos, segmentados finos.
- **Início:** bancada (abrir arquivo), pesquisa com pedidos comuns, os 4 editores com os seus painéis, destaques em linhas e o índice das 33 ferramentas.
- **Categorias:** "console" do editor com o mapa de painéis e funções, e as outras ferramentas em linhas com o que fazem e as funções.
- **Editores e ferramentas:** palco neutro, inspetor à direita com seções separadas por fios, barra de status com as medidas.
- **Celular:** barra de cima, abas embaixo, índice como lista de categorias e "Baixar" preso embaixo.
- **Escuro e claro:** a mesma lógica nos dois, só com a cor do laranja ajustada para o claro.

### 2. Sumário (marca de exemplo: Esquadro)

- **Conceito:** uma prova de impressão.
- **Personalidade:** editorial, confiável e cuidadosa.
- **Referências:** livros técnicos, sumários e as marcas de corte da gráfica.
- **Paleta:**
  - Papel (padrão): `#F3EFE6`, tinta `#1C1A16` e `#4F4A42`, vermelho de revisão `#B8321A`.
  - "Câmara escura": `#161410`, tinta `#EFE8DA`, vermelho `#FF7A59`.
- **Tipografia:** Newsreader nos títulos e Schibsted Grotesk na interface.
- **Ícones:** quase nenhum. Números de capítulo (01 a 05) identificam as categorias.
- **Componentes:** sem cartões; linhas pontilhadas de sumário, sublinhados e marcas de corte na área de abrir.
- **Início:** a pesquisa é a manchete; os editores são a matéria principal, com todas as funções; depois o sumário.
- **Categorias:** capítulos com título gigante, o editor como matéria e as outras ferramentas na coluna ao lado.
- **Ferramenta:** a foto como figura, com legenda, e o resultado na margem.
- **Celular:** o mesmo, em uma coluna.

### 3. Estúdio (marca de exemplo: Feitio)

- **Conceito:** cada mídia no desenho dela.
- **Personalidade:** criativa e visual.
- **Referências:** folha de contato, linha do tempo de editor de vídeo, gravador e teclado.
- **Paleta:** escuro `#111214`, com pigmentos lisos por categoria (Imagens `#F29BB2`, Vídeos `#86A8FF`, PDF `#EAB755`, Áudio `#74D39B`, Utilitários `#C9CCD3`). A ação é branca no escuro e preta no claro.
- **Tipografia:** Bricolage Grotesque, uma família só.
- **Início por mídia:**
  - Imagens: folha de contato, em que a própria foto mostra o que cada ferramenta faz.
  - Vídeos: linha do tempo, com as 16 funções do editor.
  - PDF: pilha de páginas.
  - Áudio: botão de gravar.
  - Utilitários: teclas.
- **Categoria:** faixa de cor e o editor como ilha de edição, com uma faixa por painel.
- **Ferramenta:** a foto ocupa a tela, e os controles flutuam.

## Fase 4: protótipos

- **Pasta:** `C:\Users\EXCELLENCE\AppData\Local\Temp\claude\s\364725712072\scratchpad\agente4\prototipos\`, fora do projeto.
  - `index.html`: comparação lado a lado, que funciona sozinha com caminhos relativos.
  - `direcao-1\`, `direcao-2\` e `direcao-3\`: os protótipos navegáveis (Início, categorias e Comprimir imagem).
  - `marcas.html`: os símbolos em tamanho real.
  - `capturas\`: 36 capturas, mais 12 páginas inteiras do celular, `marcas.png` e `indice-comparacao.png`.
- **Telas:** Início no computador (1440 × 900) e no celular (390 × 844), Vídeos, e Comprimir imagem com o resultado, nos temas escuro e claro.
- **Dados reais:** o catálogo foi extraído de `src/app` (`extract.mjs`): 33 ferramentas, as funções e os painéis dos editores. A foto é de exemplo, gerada pelo próprio protótipo. Os tamanhos (1,9 MB para 420 KB) são reais: o navegador comprime a foto na hora.
- **Validação:**
  - axe (WCAG 2.0 a 2.2 A e AA) nas 36 telas: 0 violações, depois de corrigir os 2 problemas de contraste encontrados na primeira passada (texto de sucesso no claro da direção 1 e texto dos clipes curtos no escuro da direção 3).
  - Rolagem lateral: nenhuma.
  - O índice de comparação também passou no axe sem violações.
  - Contraste calculado: todos os pares de texto ficaram em 5,0:1 ou mais (`contraste.mjs`).
- **Limitações:**
  - As páginas são estáticas: nenhum botão abre ou processa arquivos, e a pesquisa é simplificada.
  - Só o Chromium.
  - Só as larguras de 390 e 1440 px; 360, 768, 1024 e 1280 px ficam para a Fase 12.
  - Sem teste com leitor de tela.

## Fase 5: recomendação (aguardando aprovação)

**Direção 1, Bancada, com o nome Bisel.** Detalhes no relatório do Marco 1 e no `index.html` dos protótipos.

### Arquivos que a implementação provavelmente muda

**Meus:**
- `src/styles/tokens.css`, `base.css`, `fonts.css`, `index.css` e o teste `tokens.test.ts`.
- `src/components/layout/*`: `AppShell`, `AppHeader` (vira trilho), `BottomNav`, `TopAppBar`, `MenuDrawer`, `SearchPalette`, `Container`, `PageHeader`, `BackButton`, `ThemeToggle`.
- `src/components/ui/*`: `Button` e `button-classes`, `Card`, `SegmentedControl`, `Tabs`, `Alert`, `ProgressBar`, `Toast`, `BottomSheet`, `EmptyState`, `ToolIcon`, `Icon`.
- `src/components/tool/*`, menos `CropArea` e `CropOptions`.
- `src/components/brand/Logo.tsx` e `logo-geometry.ts`, quando o nome for aprovado.
- `src/pages/*`: Início, Categoria, Sobre, Não encontrada, Erro, Carregando e Vitrine; nos legais, só o visual.
- `src/app/catalog/*`, `tool-sections.ts` e `tool-catalog.ts`: o mapa de funções e os editores em destaque.
- `src/features/kit/*`, `open/*`, `utility-tools/*` e `editor/EditorShell.tsx`, `EditorTabs.tsx`, `ExportSheet.tsx`.
- `public/tema.js`, `docs/design-system.md` e os specs E2E da minha área.

**Dos outros (só com coordenação):**
- Agente 1: `src/features/image-tools/**`, incluindo `edit/ElementsPanel.tsx` e `edit/useWatermarkArt.ts`, que usam o logotipo, e `CropArea` e `CropOptions`.
- Agente 2: `src/features/pdf-tools/**`.
- Agente 3: `src/features/video-tools/**` e `src/features/media-tools/**`.

**Do Tech Lead, com aprovação do usuário:**
- `package.json`: fontes novas `@fontsource/ibm-plex-sans` e `@fontsource/ibm-plex-mono`, OFL-1.1, cerca de 100 KB no latim, contra 48 KB da Inter.
- `index.html`: título e `theme-color`.
- `public/manifest.webmanifest`, `public/icons/*`, `favicon.svg`, `favicon.ico` e `apple-touch-icon.png`.
- `CLAUDE.md` e `docs/roteiro-teste-aparelhos.md`.
- O pré-cache das fontes em `scripts/service-worker-build.ts`, a conferir.

## Arquivos

- **Modificados no projeto nesta etapa:** só este (`docs/agente-4-progresso.md`).
- **Protegidos:** todos os arquivos com mudanças dos Agentes 1, 2 e 3, as minhas mudanças da primeira rodada (que não foram desfeitas), `docs/design-system.md`, `CLAUDE.md`, `docs/roteiro-teste-aparelhos.md`, `src/`, `public/`, `index.html`, o manifest, `vite.config.ts`, `vercel.json` e `package.json`.

## Testes executados nesta etapa

- axe nos protótipos (36 telas e o índice): 0 violações.
- Rolagem lateral: nenhuma nas 36 telas.
- Contraste calculado para todos os pares de texto das três paletas.
- Nenhum teste da aplicação foi rodado: a aplicação não mudou.

## Pendências

- Aprovação do usuário: direção, nome, fonte e mudanças de estrutura.
- Refinar o símbolo Bisel em 16 px.
- Coordenar com os Agentes 1, 2 e 3 antes de mexer nas telas deles.
