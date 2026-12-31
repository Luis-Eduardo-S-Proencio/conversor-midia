# Revisão completa do Moldak: plano e andamento

## Prompt da revisão (cópia integral)

Este é o texto a entregar de novo, sem mudar nada, ao fim de cada sessão.

````markdown
# REVISÃO COMPLETA DO MOLDAK — SUPERPOWERS

Vamos revisar o Moldak inteiro em fases, uma por sessão, utilizando as skills do Superpowers.

**O andamento deve ficar registrado em `docs/revisao/plano.md`.** Esse arquivo será a referência principal para saber o que já foi feito, o que está pendente e onde continuar.

## 1. PRIMEIRA SESSÃO — CRIAÇÃO DO PLANO

Primeiro, verifique se `docs/revisao/plano.md` existe.

**Se NÃO existir:**

1. Utilize `superpowers:writing-plans` para elaborar o planejamento completo da revisão.
2. Divida o projeto em fases, separando uma fase para cada categoria de ferramentas existente no Moldak:
   - PDF.
   - Imagens.
   - Vídeos.
   - Áudio.
   - Utilitários.
   - PWA, navegação, páginas gerais e funcionalidades compartilhadas (fase final).
3. Identifique todas as ferramentas existentes no código e liste cada uma dentro da fase correspondente, com caixas de seleção individuais.
4. Inclua também os testes necessários, critérios de conclusão e espaço para registrar problemas encontrados.
5. Copie este prompt inteiro para o início do arquivo `docs/revisao/plano.md`.

**Não comece nenhuma auditoria nesta sessão.** Apenas crie e salve o plano. Depois, encerre a sessão.

## 2. DEMAIS SESSÕES — EXECUÇÃO DAS FASES

Se o arquivo já existir:

1. Leia o plano antes de qualquer ação.
2. Utilize `superpowers:executing-plans`.
3. Identifique a próxima fase pendente.
4. Execute somente essa fase, sem avançar para as seguintes.
5. Se houver uma fase parcialmente concluída, retome exatamente de onde parou, sem repetir desnecessariamente os testes já realizados.

Não faça alterações no projeto durante a auditoria inicial.

## 3. O QUE VERIFICAR EM CADA FERRAMENTA

Analise individualmente todas as ferramentas da fase atual.

**A. Código e arquitetura**
- Procure erros, código frágil, duplicações desnecessárias e possíveis problemas de manutenção.
- Verifique tratamento de erros, validações e situações inesperadas.
- Identifique possíveis problemas de segurança, desempenho e compatibilidade.
- Verifique se a implementação está adequada à finalidade da ferramenta.

**B. Funcionamento**
- Execute os testes automatizados existentes.
- Utilize a ferramenta no navegador com arquivos reais e representativos.
- Teste diferentes situações, incluindo entradas inválidas, arquivos grandes e casos extremos quando aplicável.
- Verifique se o resultado produzido está correto e se não existem perdas de qualidade, dados ou formatação.
- Não considere uma ferramenta funcional apenas porque a interface abre ou porque um teste automatizado passou.

**C. Design e consistência**
- Compare a ferramenta com as demais ferramentas da mesma categoria.
- Verifique cores, botões, ícones, textos, espaçamentos, alinhamentos e comportamento dos componentes.
- Identifique inconsistências sem presumir que toda diferença é um erro.
- Consulte sempre a memória do projeto antes de apontar algo como fora do padrão.

**D. Responsividade — celular**
Teste individualmente as larguras:
- 320 px.
- 360 px.
- 390 px.
- 412 px.
- 430 px.

Em cada largura, verifique orientação vertical e horizontal.

Observe cortes, sobreposições, rolagem, botões inacessíveis, textos quebrados e problemas de interação.

**E. Responsividade — computador**
- Verifique a ferramenta em uma janela de aproximadamente 1.030 px.
- Confira também o comportamento em uma tela maior.
- Observe alinhamentos, proporções, espaçamentos e aproveitamento da área disponível.

## 4. REGRAS OBRIGATÓRIAS DE DESIGN

Estas regras devem ser respeitadas durante toda a revisão:

1. O design de celular e computador é diferente de propósito. Nunca tente igualar os dois.
2. Compare celular somente com celular e computador somente com computador.
3. O tablet deve continuar seguindo o comportamento já implementado no código. Algumas telas utilizam o visual de computador e outras o de celular. Não padronize isso.
4. Antes de classificar qualquer diferença visual como erro, consulte a memória do projeto para verificar se foi uma escolha minha.
5. Toda sugestão de correção visual deve informar claramente se vale para celular, computador ou ambos.
6. Nunca altere um visual sem apresentar opções e aguardar minha aprovação.
7. Para qualquer correção visual aprovada, registre capturas de tela do celular e do computador antes e depois da alteração.
8. Compare as capturas para comprovar que a alteração não prejudicou a outra versão.
9. Não faça melhorias estéticas por preferência pessoal. Respeite a identidade e as decisões já estabelecidas para o Moldak.

## 5. APRESENTAÇÃO DOS PROBLEMAS

Ao terminar a auditoria da fase, apresente um relatório organizado do mais grave ao mais leve.

Para cada problema, informe:

- Ferramenta afetada.
- Gravidade: crítica, alta, média ou baixa.
- Descrição objetiva do problema.
- Como foi identificado.
- Evidência, incluindo prints quando aplicável.
- Consequência para o usuário.
- Solução recomendada.
- Se a solução envolve código, funcionamento ou design.
- Se a correção visual afetaria celular, computador ou ambos.

Não misture problemas confirmados com suspeitas. Identifique claramente aquilo que ainda precisa de investigação.

**Depois do relatório, pergunte quais problemas desejo corrigir.**

Não corrija absolutamente nada antes da minha autorização.

## 6. CORREÇÕES APROVADAS

Depois que eu aprovar as correções:

1. Utilize `superpowers:systematic-debugging` para investigar a causa raiz dos erros.
2. Não aplique soluções superficiais que apenas escondam os sintomas.
3. Corrija exclusivamente os problemas que aprovei.
4. Preserve as funcionalidades existentes e evite alterações fora do escopo autorizado.
5. Nas correções visuais, apresente as opções antes de implementar e respeite as regras de capturas de tela.
6. Execute novamente os testes relacionados às alterações.
7. Verifique se a correção não provocou regressões em outras ferramentas ou funcionalidades.

Registre todas as correções e os resultados dos novos testes no plano.

## 7. FASE FINAL — PWA E TELAS GERAIS

Além das verificações anteriores, faça uma auditoria específica de:

- Instalação do PWA.
- Manifest e configurações de instalação.
- Service Worker e cache.
- Funcionamento sem internet.
- Recuperação após perda de conexão.
- Atualização para uma nova versão do sistema.
- Navegação entre páginas e ferramentas.
- Telas gerais, menus, cabeçalhos, rodapés e componentes compartilhados.
- Consistência geral entre celular, tablet e computador.

Verifique também se a atualização do sistema não deixa o usuário preso em arquivos antigos ou versões inconsistentes.

## 8. REGRAS GERAIS DE EXECUÇÃO

- Não utilize subagentes.
- Não crie branches.
- Não faça push ou alterações no Git sem autorização.
- Não altere configurações, dependências ou arquitetura sem necessidade e aprovação.
- Não execute duas fases na mesma sessão.
- Não invente resultados de testes.
- Não considere simulação de navegador como teste em aparelho físico.
- Informe claramente o que foi realmente testado, o que foi apenas analisado e o que não foi possível testar.
- Preserve o trabalho existente e não descarte alterações anteriores.
- Trabalhe exclusivamente na fase atual.

## 9. ENCERRAMENTO DE CADA SESSÃO

Ao terminar a fase atual, atualize `docs/revisao/plano.md` com:

- Ferramentas efetivamente revisadas.
- Testes realizados e respectivos resultados.
- Problemas encontrados.
- Correções aprovadas e executadas.
- Problemas ainda pendentes.
- Testes que não puderam ser realizados.
- Pontos que precisam de validação em um celular físico, especialmente no Galaxy A23.
- Estado exato da fase para permitir a continuidade em outra sessão.

Se a fase estiver concluída, informe:

**"Fase X concluída. Abra uma sessão nova e cole o mesmo prompt."**

Em seguida, entregue novamente este prompt inteiro, sem resumir, modificar ou omitir nenhuma parte.

Se a fase não estiver concluída, informe o que falta e deixe o plano preparado para continuar na próxima sessão.

**Nunca comece a fase seguinte na mesma sessão.**

## 10. CONCLUSÃO GERAL

Quando todas as fases estiverem concluídas:

1. Confirme que todas as categorias foram revisadas.
2. Apresente um resumo geral dos problemas encontrados e das correções realizadas.
3. Liste os problemas que permaneceram pendentes.
4. Separe claramente os testes realizados em ambiente simulado daqueles que exigem aparelhos físicos.
5. Entregue uma lista curta e prática de verificações para fazer pessoalmente em um celular real, especialmente no Galaxy A23.

O objetivo é terminar com uma revisão técnica completa do Moldak, garantindo qualidade, estabilidade, funcionamento correto e consistência visual, sem perder nenhuma decisão de design já estabelecida.

**PRIORIDADE MÁXIMA: auditar primeiro, apresentar evidências, aguardar minha aprovação e somente depois corrigir.**
````

---

# Plano

> **Para quem executa:** use `superpowers:executing-plans`, uma fase por sessão. Onde a skill sugerir subagentes, branch, worktree, commit ou push, vale o prompt acima: nada disso sem autorização.

**Objetivo:** auditar as 34 ferramentas e as 63 funções do Moldak, mais o PWA e as telas gerais, com evidência, e corrigir só o que o usuário aprovar.

**Como funciona:** cada fase audita sem alterar o projeto, apresenta um relatório, espera a escolha do usuário e só então corrige. Este arquivo guarda o andamento.

**Tecnologias:** React 19, TypeScript, Vite, Tailwind 4, Workers com WebAssembly, Vitest e Playwright. Tudo roda no aparelho, sem servidor.

**Especificação:** o prompt acima. Regras do projeto: `CLAUDE.md` e `docs/design-system.md`.

## 1. Andamento

| Fase | Assunto | Tamanho | Estado | Problemas confirmados | Corrigidos |
|---|---|---|---|---|---|
| 1 | PDF e documentos | 10 ferramentas, 22 funções | Concluída em 30/12/2026, na `main` (`3f4486f`) | 12 | 12 |
| 2 | Imagens | 9 ferramentas, 13 funções | Concluída em 30/12/2026, na `main` (`5b94818` e `985894c`) | 14 + 1 achado na otimização | 15 |
| 3 | Vídeos | 4 ferramentas, 19 funções | Concluída em 31/12/2026, na `main` (`3f18092`) | 15 | 15 |
| 4 | Áudio | 5 ferramentas, 8 funções | Concluída em 31/12/2026, na `main` (`91cb361`) | 14 | 14 |
| 5 | Utilitários | 6 ferramentas, 1 função | Não iniciada | – | – |
| 6 | PWA, navegação, páginas gerais e compartilhados | 13 itens | Não iniciada | – | – |

Estados possíveis: não iniciada, auditoria em andamento, aguardando aprovação, corrigindo, concluída.

**Aparelho:** o Galaxy A23 citado no prompt foi só um exemplo, não é do usuário (ele avisou em 30/12/2026). Não citar esse modelo: dizer "um celular de verdade".

**Próxima ação:** Fase 5, Utilitários, em uma sessão nova. A Fase 4 está concluída e na `main`.

## 2. Situação em 29/12/2026, quando o plano foi criado

- Nenhuma auditoria foi feita. Os testes foram apenas listados e contados, não executados.
- Código a auditar: commit `0b48859`, igual à `main` do GitHub nessa data. A cópia que está nele é `C:\Users\EXCELLENCE\Documents\Programas\conversor-midia\melhorar-imagem`, onde fica este arquivo.
- A cópia `conversor-midia\conversor-midia` está em `d5a4857`, de 24/12: **não serve para auditar**, falta o trabalho de 24 a 29/12.
- A cópia `abrir-celular` não tem mais nada pendente (conferido em 31/12/2026): o Vite 8.3.8 foi para a `main` em `2008ebb`, e a correção da caixa de seleção do texto já tinha sido feita na Fase 2 (F2-IMG-08).
- `docs/revisao/` está no Git desde 31/12/2026, a pedido do usuário. O repositório é público: nada de arquivo pessoal aqui. Commit só com autorização.

Pistas anotadas na memória do projeto. São pontos de partida, **não** problemas confirmados:

| Fase | Pista |
|---|---|
| 1 | Proteger PDF: causa provável, não provada, da falha relatada em 22/12 |
| 1 | PDF para Excel: a aparência nunca foi comparada com o original |
| 1 | Editar PDF no Firefox: o painel Exportar às vezes falha nos testes em paralelo |
| 2 | Editar imagem: letra que passa da caixa de seleção (correção sem commit em `abrir-celular`) |
| 2 | Erro ao adicionar imagem: corrigido em 29/12, falta confirmar no aparelho do usuário |
| 3 | Comprimir vídeo: o teste "cancelar no meio" no celular falhava porque o vídeo de teste é curto |
| 6 | `/sobre/licencas`: teste de alvos de toque falhando por links em listas |

## 3. Preparação comum de cada sessão

1. Ler este plano, a tabela de andamento e o "Parou em" da fase.
2. Conferir o código: `git status --short` e `git rev-parse HEAD origin/main`. Se a `main` tiver mudado, anotar o commit novo no registro e avisar o usuário.
3. Ler as memórias indicadas na fase, em `C:\Users\EXCELLENCE\.claude\projects\c--Users-EXCELLENCE-Documents-Programas-conversor-midia\memory\`.
4. Conferir se a porta 4173 está livre. O Playwright reaproveita a prévia que estiver nela, e pode ser a de outra cópia.
5. Rodar os testes pelo PowerShell: no Git Bash, um filtro que começa com `/` vira caminho do Windows e nenhum teste roda. Conferir sempre a contagem.

Para os testes demorarem menos sem perder nenhum: fazer o build uma vez, deixar uma prévia só na porta 4173 e rodar partes independentes ao mesmo tempo, uma por projeto (`--project=desktop`, `mobile`, `tablet`, `firefox`, `webkit`), cada uma com o próprio `--output`, em pasta temporária. No máximo 4 workers somados. Não rodar Vitest e Playwright juntos, nem fazer build durante os testes: as falhas por falta de tempo parecem defeitos. Falha que aparecer deve ser repetida sozinha com `--repeat-each=20` antes de virar "instável".

Scripts de auditoria e arquivos gerados ficam na pasta temporária da sessão, fora do projeto. As evidências que precisam durar ficam em `docs/revisao/evidencias/fase-N/`, com o nome `ID-aparelho-largura-tema.png`.

## 4. Amostras de teste

As amostras de `tests/fixtures/` são minúsculas (a foto tem 1 KB): servem aos testes automatizados, não à conferência de qualidade. Para esta, usar:

| Tipo | De onde vem |
|---|---|
| Documentos | Word, Excel e PowerPoint têm registro de instalação neste computador: criar um contrato, um relatório com tabela e imagens, uma planilha com fórmulas e uma apresentação, e exportar em PDF |
| PDF escaneado | Páginas do PDF acima transformadas em imagem, tortas e com ruído, e reunidas em PDF |
| Fotos | Papéis de parede em `C:\Windows\Web`; versões de 12 e 50 megapixels geradas a partir deles, com EXIF de orientação e localização |
| HEIC | Só há a amostra `quadrantes.heic`. Para foto real, pedir ao usuário |
| Vídeos | Gerados no Chromium com o Mediabunny (como `scripts/generate-video-fixtures.ts`): 1080p de 60 s, vertical, 4K curto, sem som, 24, 30 e 60 quadros |
| Vídeo do celular | Para um HEVC real de celular, pedir ao usuário |
| Áudio | `C:\Windows\Media` e falas de `tests/fixtures/audio/`; versões longas, em estéreo e mono, e com ruído |

Não usar arquivos pessoais do usuário sem pedir. O que for gerado por script deve ser descrito no registro como gerado, não como arquivo real de uso.

## 5. Roteiros

### Roteiro A: código e arquitetura

Ler a definição da ferramenta, o núcleo e o Worker dela. Procurar: erro engolido, validação só na tela, mensagem que não diz o que fazer, trabalho pesado na linha da interface, memória que não é liberada (`URL.createObjectURL`, `ImageBitmap`, `VideoFrame`, Workers), cancelamento que não para o Worker, condição de corrida ao trocar de arquivo, conteúdo do arquivo usado sem escapar, código repetido, código sem uso, recurso que Safari ou Firefox não têm.

### Roteiro B: funcionamento

Fazer no navegador, no build de produção, em cada ferramenta que abre arquivo:

1. Arquivo comum: processar, baixar, abrir o resultado fora do site e comparar com a entrada.
2. Todas as opções da tela, uma a uma, com o efeito conferido no arquivo.
3. Vários arquivos, onde aceita; e o segundo arquivo aberto depois do primeiro, sem sobra do anterior.
4. Arquivo vazio, corrompido e de outro tipo com a extensão trocada.
5. Arquivo grande, com tempo e memória anotados.
6. Nome com acento, espaço, emoji e muito longo.
7. Cancelar no meio e processar de novo.
8. Mudar uma opção depois do resultado: o resultado antigo não pode ser baixado como se fosse o novo.
9. Voltar sem baixar, recarregar e "Usar em outra ferramenta".
10. Teclado sozinho, foco visível e console sem erros.
11. Chromium sempre; Firefox e WebKit pelos testes automatizados. O WebKit daqui não é o Safari real e não tem `OffscreenCanvas` nem decodificador de vídeo: imagem e vídeo quase não são testados nele. Declarar.

Nas ferramentas sem arquivo (QR Code, Código de barras, Senhas, Unidades, Gravar áudio), trocar 1, 3, 4 e 5 por entradas comuns, vazias, inválidas e no limite.

### Roteiro C: design e consistência

Comparar com as outras ferramentas da mesma categoria, nos estados vazio, com arquivo, processando, erro e resultado, nos temas escuro e claro. Celular só com celular; computador só com computador. Antes de anotar uma diferença, procurar na memória. Comuns a todas as fases: [[botao-preto-e-branco]], [[barra-em-vidro]], [[fundo-do-celular]], [[menu-do-celular]], [[menu-do-computador]], [[inicio-celular]], [[logo-no-topo-do-celular]], [[celular-sem-lupa-e-sem-zoom]], [[celular-deitado]], [[abrir-arquivo-celular]], [[abrir-arquivo-computador]], [[ajuda-das-ferramentas]], [[progresso-das-operacoes]], [[carregamento-computador]], [[transicao-das-abas]], [[tintura-do-tema]], [[textos-profissionais]].

### Roteiro D: celular

Emular tela de toque (`isMobile` e `hasTouch`): sem isso o site mostra a versão do computador. V é vertical, H é horizontal.

| Largura | Vertical | Horizontal |
|---|---|---|
| 320 | 320 x 568 | 568 x 320 |
| 360 | 360 x 780 | 780 x 360 |
| 390 | 390 x 844 | 844 x 390 |
| 412 | 412 x 915 | 915 x 412 |
| 430 | 430 x 932 | 932 x 430 |

Em cada medida, com a tela vazia, com arquivo aberto e com resultado: cortes, sobreposições, rolagem lateral, botões inacessíveis, alvos menores que 44 px, texto quebrado, teclado virtual sobre o campo, arrastar e tocar. Um script mede rolagem, cortes e alvos; as capturas são olhadas uma a uma.

### Roteiro E: computador

Mouse, sem toque: 1030 x 640 (a janela do usuário), 1440 x 900 e 1920 x 1080. Ver alinhamento, proporção, espaço vazio e se a ação principal e o carregamento cabem na tela.

### Como preencher a matriz

`ok`: conferido, sem problema. ID do problema: há problema. `n/t`: não testado, com o motivo no registro. `–`: ainda não feito.

### Entradas que costumam escapar

| Situação | O que uma pessoa espera | Onde conferir |
|---|---|---|
| Trocar de arquivo durante o processamento | O resultado é do arquivo que está na tela | Roteiro B, 3 e 7 |
| Mudar uma opção depois do resultado | O download corresponde às opções da tela | Roteiro B, 8 |
| O celular descarta a aba em segundo plano | A edição volta, ou há aviso | Editores: F1.5, F2.1, F3.1, F4.1 |
| Arquivo com extensão errada | Vale o conteúdo, ou uma mensagem clara | Roteiro B, 4 |
| Site atualizado com a aba aberta | A ferramenta abre, ou pede para atualizar | F6.4 |

## 6. Ficha de problema

ID: fase, categoria e número (`F1-PDF-01`). Suspeita usa `S` (`F1-PDF-S01`) e fica em tabela separada até ser reproduzida.

| Gravidade | Critério |
|---|---|
| Crítica | Perde dados, entrega resultado errado sem avisar, envia arquivo para fora ou impede o uso do site |
| Alta | Uma função não funciona, ou o resultado perde qualidade ou formatação de forma visível |
| Média | Funciona com dificuldade, em situação menos comum ou com mensagem confusa |
| Baixa | Detalhe visual, de texto ou de manutenção, sem impedir nada |

```markdown
#### F1-PDF-01: título curto
- Ferramenta:
- Gravidade:
- Problema:
- Como foi identificado (passos, arquivo, navegador, medida):
- Evidência:
- Consequência para o usuário:
- Solução recomendada:
- Tipo: código, funcionamento ou design
- Se visual, afeta: celular, computador ou ambos
- Memória consultada:
- Situação: aguardando aprovação
```

## 7. Depois da aprovação

1. Corrigir só os IDs aprovados, um por vez, com `superpowers:systematic-debugging`: reproduzir, achar a causa raiz e escrever o teste que falha antes da correção.
2. Visual: mostrar opções lado a lado, nos dois temas, e esperar a escolha. Capturar celular (412 x 915) e computador (1030 x 640) antes e depois, e comparar para provar que a outra versão não mudou.
3. Repetir os testes da ferramenta e os da fase. Se a mudança for em `src/components/`, `src/features/kit/`, `src/features/editor/` ou `src/styles/`, repetir também os testes gerais das outras categorias.
4. `npm run typecheck` e `npm run lint`.
5. Registrar tudo na fase. Perguntar antes de commit ou push: a autorização antiga de enviar direto para a `main` não vale nesta revisão.

## 8. Quando uma fase está concluída

- Cada ferramenta tem A, B, C, D e E marcados, ou o motivo de não ter.
- Todo resultado escrito veio de um teste realmente executado, com data.
- O usuário recebeu o relatório e decidiu sobre cada problema.
- As correções aprovadas passaram nos testes; as demais estão como pendentes.
- A lista para conferir em um celular de verdade está escrita. Este computador não tem `adb`: nada aqui conta como teste em aparelho físico.

---

## Fase 1: PDF e documentos

10 ferramentas, 22 funções. Página da categoria: `/documentos`. É a fase com mais ferramentas e provavelmente vai precisar de mais de uma sessão: feche uma ferramenta por vez.

**Memória a consultar antes de apontar diferença visual:** as comuns (seção 5) e [[conversoes-pdf-office]], [[planilhas-e-grupo-pdf]], [[assinatura-edicao]], [[auditoria-legal]], [[qa-22-12]], [[qa-27-12]], [[cores-e-texto]], [[ajustes-do-usuario]].

### Preparação

- [x] Preparação comum (seção 3) feita e commit anotado no registro
- [x] Testes de lógica e de componentes: `npx vitest run src/core/document src/core/office src/core/pdf src/core/ocr src/features/pdf-tools src/workers/document src/workers/office src/workers/pdf src/workers/images-to-pdf src/workers/sheet`
- [x] Testes próprios no navegador, 638 casos: `npx playwright test pdf-tools pdf-to-word pdf-pages pdf-edit pdf-sections sheet-tools compliance`
- [x] Testes gerais que passam por esta categoria, 210 casos: `npx playwright test robustness kit-a11y e2e.a11y e2e.layout tool-help operation-progress open-files --grep "/documentos"`
- [x] Amostras reais desta fase separadas (seção 4), geradas no Office instalado

### Ferramentas

#### F1.1 Juntar planilhas (`/documentos/juntar-planilhas`)

Código: `src/features/sheet-tools/merge-tools.tsx`, `src/workers/sheet.worker.ts`, `src/core/office/`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] XLSX com fórmulas, datas, células mescladas e várias abas: conferir no Excel
  - [x] XLS antigo entra só com valores; XLSB é recusado com explicação
  - [x] Planilhas com colunas diferentes ou em outra ordem
  - [x] Planilha com muitas linhas (50 mil ou mais)
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F1.2 Remover linhas duplicadas (`/documentos/remover-linhas-duplicadas`)

Código: `src/features/sheet-tools/dedupe-tools.tsx`, `src/workers/sheet.worker.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Repetidas exatas, com espaço a mais, com maiúsculas e com acento
  - [x] Escolher qual linha fica em cada grupo
  - [x] Formatação e fórmulas das linhas que ficam: conferir no Excel
  - [x] XLS e XLSB recusados com explicação
  - [x] Planilha sem nenhuma repetida
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F1.3 Converter PDF (`/documentos/converter`)

Código: `src/features/pdf-tools/convert/`, `src/core/document/`, `src/core/office/`, `src/workers/office.worker.ts`, `src/workers/document.worker.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: PDF para Word (`?para=word`)
  - [x] Função: Word para PDF (`?de=word`)
  - [x] Função: PDF para Excel (`?para=excel`)
  - [x] Função: Excel para PDF (`?de=excel`)
  - [x] Função: PDF para PowerPoint (`?para=powerpoint`)
  - [x] Função: PowerPoint para PDF (`?de=powerpoint`)
  - [x] Função: PDF para imagem (`?para=imagem`)
  - [x] Função: Imagens para PDF (`?de=imagens`)
  - [x] Cada saída do Office aberta no Word, Excel ou PowerPoint instalado e comparada lado a lado com o original
  - [x] DOC, XLS e PPT antigos
  - [x] PDF escaneado (sem texto), PDF com senha e PDF da direita para a esquerda
  - [x] PDF para Excel: comparar a aparência com o PDF (a memória diz que isso nunca foi feito)
  - [x] Trocar de conversão com um arquivo aberto e recarregar a página
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F1.4 Organizar páginas (`/documentos/organizar`)

Código: `src/features/pdf-tools/organize/`, `src/workers/pdf/pages.ts`, `src/core/pdf/organize.ts`, `src/core/pdf/page-ranges.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Juntar PDF (`?modo=unir`)
  - [x] Função: Dividir PDF (`?modo=dividir`)
  - [x] Função: Extrair páginas (`?modo=extrair`)
  - [x] Função: Excluir páginas (`?modo=excluir`)
  - [x] Função: Girar PDF (`?modo=girar`)
  - [x] Reordenar, duplicar e excluir na mesma sessão
  - [x] Links, marcadores, campos e tamanhos de página continuam depois de juntar
  - [x] Intervalos digitados: 1-3, 5, invertido, fora do total, vazio
  - [x] Excluir todas as páginas
  - [x] PDF com 200 páginas ou mais: miniaturas e rolagem
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F1.5 Editar PDF (`/documentos/editar`)

Código: `src/features/pdf-tools/edit/`, `src/features/editor/`, `src/workers/pdf/edit.ts`, `src/workers/pdf/forms.ts`, `src/workers/pdf/stamp.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Preencher formulário (`?painel=formulario`)
  - [x] Função: Numerar páginas (`?painel=numerar`)
  - [x] Função: Cabeçalho e rodapé (`?painel=todas-as-paginas`)
  - [x] Função: Adicionar marca-d’água (`?painel=marca-dagua`)
  - [x] Grupo do editor: Inserir
  - [x] Grupo do editor: Marcar
  - [x] Grupo do editor: Assinar
  - [x] Grupo do editor: Formulário
  - [x] Grupo do editor: Páginas
  - [x] Grupo do editor: Em todas as páginas
  - [x] Página girada ou de tamanho misto: o item sai no lugar em que foi posto
  - [x] Desfazer, refazer, copiar, colar, excluir
  - [x] Formulário real com texto, caixas, opções e listas
  - [x] Letras com acento e emoji
  - [x] Comparar a prévia com o PDF exportado
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F1.6 Inserir imagem de assinatura (`/documentos/assinar`)

Código: `src/features/pdf-tools/edit/ (PdfSignPage`, SignaturePad, SignatureFontField, typed-signature)

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Desenhar, digitar e usar imagem
  - [x] Cantos mantêm a proporção e lados esticam
  - [x] Ctrl+C e Ctrl+V; trocar a letra da assinatura
  - [x] O aviso de representação visual aparece (exceção pedida pelo usuário: não apontar como erro)
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F1.7 Comprimir PDF (`/documentos/comprimir`)

Código: `src/features/pdf-tools/file-tools.tsx`, `src/features/pdf-tools/compress/`, `src/workers/pdf/compress.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] PDF com fotos, PDF só com texto e PDF já comprimido
  - [x] O resultado nunca fica maior sem aviso
  - [x] Texto continua selecionável; comparar a nitidez das imagens
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F1.8 Reparar PDF (`/documentos/reparar`)

Código: `src/features/pdf-tools/file-tools.tsx`, `src/workers/pdf/qpdf.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] PDF cortado no fim, com xref estragado e com cabeçalho estragado
  - [x] PDF sadio
  - [x] Arquivo que não tem conserto: mensagem clara
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F1.9 Proteger PDF (`/documentos/proteger`)

Código: `src/features/pdf-tools/protect-tools.tsx`, `src/workers/pdf/security.ts`, `src/workers/pdf/qpdf.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Desbloquear PDF (`?modo=desbloquear`)
  - [x] Abrir o resultado em um leitor fora do site: pede a senha e abre com ela
  - [x] Senha com acento, com mais de 32 letras, acima de 127 bytes (recusada) e só com espaços
  - [x] Desbloquear com a senha certa e com a errada
  - [x] Reabrir a pendência do QA de 22/12: a causa da falha do Proteger PDF é provável, não provada
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F1.10 OCR e extrair conteúdo (`/documentos/ocr`)

Código: `src/features/pdf-tools/ocr-tools.tsx`, `src/workers/ocr.worker.ts`, `src/core/ocr/words.ts`, `src/workers/pdf-images.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Escaneado para Word (`?modo=word`)
  - [x] Função: Extrair texto (`?modo=texto`)
  - [x] Função: Extrair imagens (`?modo=imagens`)
  - [x] Função: Extrair tabelas (`?modo=tabelas`)
  - [x] Página escaneada nítida, torta e com pouca resolução
  - [x] PDF pesquisável: o texto fica em cima da palavra certa
  - [x] Acentos do português
  - [x] Extrair tabelas: conferir o CSV no Excel (acentos e separador)
  - [x] PDF sem imagens e sem tabelas: mensagem clara
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase
### Matriz de responsividade da Fase 1

| Tela | 320 V | 320 H | 360 V | 360 H | 390 V | 390 H | 412 V | 412 H | 430 V | 430 H | 1030 | 1440 | 1920 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F1.1 Juntar planilhas | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F1.2 Remover linhas duplicadas | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F1.3 Converter PDF | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F1.4 Organizar páginas | ok (eram F1-PDF-09 e 10) | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F1.5 Editar PDF | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F1.6 Inserir imagem de assinatura | ok (era F1-PDF-11) | ok (era F1-PDF-11) | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F1.7 Comprimir PDF | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F1.8 Reparar PDF | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F1.9 Proteger PDF | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F1.10 OCR e extrair conteúdo | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |

### Fechamento

- [x] Todas as ferramentas acima com A, B, C, D e E marcados, ou com o motivo escrito no registro (ver "Apenas analisado")
- [x] Relatório apresentado ao usuário, do mais grave ao mais leve
- [x] Usuário respondeu quais problemas corrigir
- [x] Correções aprovadas feitas, testadas e registradas (seção 7)
- [x] Registro preenchido e tabela de andamento atualizada
- [x] Mensagem de encerramento e prompt inteiro entregues

### Registro da Fase 1

**Estado:** os 12 problemas foram corrigidos e testados em 30/12/2026, com autorização do usuário ("pode corrigir todos os 12 problemas"). Enviado à `main` no mesmo dia, com autorização dele (`3f4486f`). **Commit auditado:** `0b48859` (igual à `main`), build refeito em 30/12/2026. **Sessões:** 1 (30/12/2026)

**Parou em:** nada pendente na Fase 1. A próxima sessão começa (ou continua) a Fase 2.

| Testes automatizados | Data | Passaram | Falharam | Pulados | Observação |
|---|---|---|---|---|---|
| Vitest da fase (56 arquivos) | 30/12/2026 | 650 | 0 | 0 | `npm run lint` e `npm run build` também limpos |
| Playwright próprios (638 casos) | 30/12/2026 | 523 | 4 | 111 | As 4 falhas ocorreram com o computador sobrecarregado (100% de CPU); ver a linha das repetições |
| Playwright gerais (210 casos) | 30/12/2026 | 176 | 3 | 31 | Idem, 3 falhas |
| Repetição dos 7 testes que falharam | 30/12/2026 | 141 | 0 | 0 | 127 na rodada de 20 vezes (cortada pelo limite de tempo, com 4 execuções interrompidas) e 14 em outra: não são falhas do site |

| Depois das correções: Vitest (129 arquivos) | 30/12/2026 | 1213 | 0 | 0 | Da fase, dos componentes e das telas. Um aviso solto da troca de tema, não repetido em 2 rodadas |
| Depois das correções: Playwright próprios (666 casos) | 30/12/2026 | 544 | 0 | 122 | 534 na rodada e 10 na repetição: páginas que não abriram em 5 s com o computador ocupado e um teste novo que não esperava o formulário |
| Depois das correções: Playwright gerais | 30/12/2026 | 643 | 1 | 127 | A falha (links com 20 px em /sobre/licencas) já estava anotada na Fase 6, em F6.10; a página não foi alterada. Repetida 4 vezes: falha sempre |
| Depois da tabela sem vão largo (F1-PDF-04): Vitest | 30/12/2026 | 2098 | 0 | 0 | Todos os unitários e a leitura de documentos. Dois esgotaram o tempo com o processador em 100% e passaram na repetição |
| Depois da tabela sem vão largo: Playwright `pdf-to-word` e `pdf-tools` (computador e celular simulado) | 30/12/2026 | 156 | 0 | 2 | Um não abriu a tela em 5 s, pelo mesmo motivo, e passou 3 de 3 na repetição |

| Teste no navegador | Arquivo usado | Resultado | Como foi conferido |
|---|---|---|---|
| Juntar planilhas | XLSX, XLS, XLSB, vazio, foto renomeada, cortado, 2 de 60 mil linhas, nome com emoji | certo, menos F1-PDF-02 | Excel instalado, conteúdo das células |
| Remover linhas duplicadas | repetidas com espaço e maiúscula, sem repetidas, XLS, XLSB, 60 mil linhas | certo | Excel instalado, soma recalculada |
| Converter PDF, 8 funções | contrato, planilha e apresentação do Office, DOC, XLS, PPT, escaneado, com senha, direita para a esquerda, foto renomeada | Word, PowerPoint e imagens certos; F1-PDF-03 e F1-PDF-04 | Word, Excel e PowerPoint instalados e leitor de PDF do Windows, lado a lado |
| Organizar páginas | contrato, 220 páginas, 3 PDFs | certo: juntar, dividir, extrair, excluir, girar, mover, duplicar; intervalos vazio, invertido, fora do total, repetido e com letras | texto e giro de cada página do resultado |
| Editar PDF | página girada com A3, formulário com texto, lista e caixas | posição e acentos certos; F1-PDF-05, F1-PDF-06 e F1-PDF-08 | prévia ao lado do arquivo, no pdf.js |
| Inserir imagem de assinatura | digitada, copiada para outra página e imagem | certo | tela e exportação |
| Comprimir PDF | contrato (3 níveis), 220 páginas, já comprimido, foto Adobe RGB | F1-PDF-01 e F1-PDF-07 | leitor do Windows e pdf.js |
| Reparar PDF | cortado, xref estragado, lixo antes, cabeçalho estragado, sadio, sem conserto | certo | texto comparado; cabeçalho estragado é recusado com mensagem |
| Proteger PDF | acento, 40 letras, 127 bytes, espaços nas pontas, só espaços, curta, 128 bytes, só limites | certo; a falha de 22/12 não se repetiu | pdf.js com a senha certa e a errada |
| OCR e extrair | página nítida, torta 3°, 80 DPI; texto, imagens, tabelas, Word | certo na nítida e na torta; na de 80 DPI, algumas letras trocadas, como a tela avisa; F1-PDF-04 nas tabelas e F1-PDF-12 | texto do resultado, CSV |

**Problemas confirmados** (ficha completa na seção 6)

| ID | Ferramenta | Gravidade | Problema | Tipo | Celular, computador ou ambos | Situação |
|---|---|---|---|---|---|---|
| F1-PDF-01 | Comprimir PDF | Crítica | Imagem com transparência some do PDF, sem aviso (a máscara `SMask` é regravada como JPG colorido), nos três níveis. Causa: `compressImages` em `src/workers/pdf/compress.ts` trata a máscara como foto | código | ambos | corrigido |
| F1-PDF-02 | Juntar planilhas | Média | Remover o único arquivo durante a releitura do cabeçalho deixa a tela presa em "Lendo a aba novamente…" | código | ambos | corrigido |
| F1-PDF-03 | Converter PDF (Excel para PDF) | Crítica | Número ou data que quase enche a coluna perde os últimos algarismos, sem aviso: 1234567 sai como 123456; 12.345.678 como 12.345.67 | código | ambos | corrigido |
| F1-PDF-04 | Converter PDF (PDF para Excel) | Alta | Tabela sem linhas desenhadas e com colunas próximas: 6 colunas viram 2, com vários valores na mesma célula | código | ambos | corrigido |
| F1-PDF-05 | Editar PDF | Média | Traço à mão com opacidade sai no arquivo com bolinhas escuras; na prévia é liso. Causa: `src/workers/pdf/draw.ts` grava cada pedaço do traço separado, e as pontas se somam | código | ambos | corrigido |
| F1-PDF-07 | Comprimir PDF | Média | Foto com perfil de cor amplo (Adobe RGB) perde saturação: o perfil é descartado (`compress.ts`, `DeviceRGB`) | código | ambos | corrigido |
| F1-PDF-06 | Editar PDF | Baixa | Emoji e letras fora do alfabeto latino aparecem na prévia e viram "?" no arquivo; o aviso só vem depois de exportar | funcionamento | ambos | corrigido |
| F1-PDF-08 | Editar PDF (formulário) | Baixa | Lista que aceita várias respostas só deixa escolher uma, e mostra só a primeira | funcionamento | ambos | corrigido |
| F1-PDF-09 | Organizar páginas (dividir) | Baixa | Em 320 px, os nomes dos arquivos são cortados no fim, e os quatro ficam iguais na lista | design | celular | corrigido |
| F1-PDF-10 | Organizar páginas | Baixa | Em 320 px, os cinco botões de cada página têm 22 px de largura (o mínimo de acessibilidade é 24) | design | celular | corrigido |
| F1-PDF-11 | Inserir imagem de assinatura | Baixa | Em 320 × 568 e 568 × 320, o aviso de assinatura visual fica abaixo da tela: só aparece ao rolar | design | celular | corrigido |
| F1-PDF-12 | OCR e extrair conteúdo | Baixa | Extrair texto de PDF sem texto manda usar "OCR e extrair conteúdo", que é a própria tela | texto | ambos | corrigido |

**Suspeitas ainda sem confirmação**

| ID | Ferramenta | O que foi visto | O que falta investigar |
|---|---|---|---|
| – | – | – | – |

**Correções aprovadas e executadas**

| ID | Causa raiz | Arquivos alterados | Testes repetidos e resultado | Capturas antes e depois |
|---|---|---|---|---|
| F1-PDF-01 e 07 | `compressImages` regravava em JPG colorido também as máscaras de transparência (`/SMask`) e trocava o perfil de cor por `DeviceRGB` | `workers/pdf/compress.ts` | `pdf-compress.test.tsx` (novo, 3 casos). Transparência e Adobe RGB no leitor do Windows: iguais ao original | `depois-F1-PDF-01-03-07-…` |
| F1-PDF-02 | A releitura cancelada ao tirar o arquivo não apagava o aviso, e a tela esperava por um arquivo que já não existe | `sheet-tools/merge-tools.tsx` | `sheet-tools.spec.ts`: tirar durante a releitura e juntar outras duas | não é visual |
| F1-PDF-03 | Número entre a largura útil e a largura da célula caía na regra do texto, que corta | `core/office/xlsx-layout.ts` | `xlsx-layout.test.ts` (3 casos). `inteiros.xlsx` e `vendas-janeiro.xlsx`: números, datas e preços inteiros | `depois-F1-PDF-01-03-07-…` |
| F1-PDF-04 | O vão mínimo entre colunas era 0,7 da letra; o Excel deixa 3,8 pontos (0,35). Agora entram vãos estreitos que se repetem linha a linha, com os dois lados alinhados | `core/document/columns.ts`, `tables.ts`, `lines.ts` | `tables.test.ts` (2 casos). `vendas-janeiro.pdf`: 6 colunas no Excel, no CSV e no Word | não é visual |
| F1-PDF-05 | Cada pedaço do traço era um desenho separado, e as pontas somavam a opacidade | `workers/pdf/draw.ts` | `pdf-edit.test.tsx`. Traço de 40% no leitor do Windows, igual à prévia | `depois-F1-PDF-05-…` |
| F1-PDF-06 | O aviso só existia depois de exportar | `edit/EditPanels.tsx` | `pdf-edit.spec.ts`: aviso ao digitar, no texto e no formulário | `depois-F1-PDF-06-08-…` |
| F1-PDF-08 | A lista era lida e gravada com uma resposta só | `workers/pdf/forms.ts`, `edit/EditPanels.tsx` | `pdf-edit.test.tsx` (2 casos) e `pdf-edit.spec.ts` | `depois-F1-PDF-06-08-…` |
| F1-PDF-09 | Nome em uma linha só, cortado no fim | `kit/ResultView.tsx` (só abaixo de 768 px) | `responsive.spec.ts` | `depois-F1-PDF-06-08-…` |
| F1-PDF-10 | Cinco botões dentro da margem do cartão | `organize/PageBoard.tsx` (só até 352 px) | `responsive.spec.ts`: 24 px ou mais | `depois-F1-PDF-06-08-…` |
| F1-PDF-11 | A área de abrir não cedia lugar ao aviso | `editor/EditorPage.tsx`, `styles/base.css` (só no celular; deitado, o aviso fica ao lado) | `pdf-edit.spec.ts`, em 320 × 568 e 568 × 320 | `depois-F1-PDF-11-…` |
| F1-PDF-12 | Mensagem comum a várias telas | `workers/pdf-reader.worker.ts` | `pdf-tools.spec.ts` | não é visual |

**Computador:** 30 telas da fase (Organizar, assinatura, Editar PDF e Juntar, em 1030, 1440 e 1920 px) comparadas ponto a ponto com as de antes: o desenho é o mesmo; só mudaram miniaturas que ainda carregavam (`depois-computador-sem-mudanca.png`).

**Tabela sem nenhum vão largo (F1-PDF-04, segunda parte, a pedido):** os números que enchem todas as colunas em todas as linhas viravam uma célula só. `findTightTable` (`core/document/columns.ts`) reconhece esse caso só com três linhas ou mais, valores (números, datas, preços) e colunas alinhadas, e só na página, nunca dentro de uma célula. Conferido no Word e no Excel gerados pelo site de antes e pelo de agora: `inteiros.pdf` e 2 de 5 planilhas novas do Excel (5 letras diferentes) passaram a sair certas, e o resto ficou igual; 17 PDFs de texto, slides e fórmulas, 8 deles cheios de números e feitos para enganar a regra, saíram idênticos. **Limite:** tabela sem linhas, sem vão largo e só com texto (nenhum número) continua como texto: não há como distingui-la de frases.

**Apenas analisado, ou coberto só pelos testes automáticos:** links, marcadores e campos depois de juntar; escolher qual linha fica em cada grupo; esticar a assinatura e trocar a letra; desfazer e refazer; numerar, cabeçalho e marca-d’água; teclado e foco. `EditPanels.tsx`, `PdfStage.tsx` e os leitores de DOC, XLS e PPT não foram lidos por inteiro. As amostras foram geradas no Office instalado, não são arquivos de terceiros. O perfil Adobe RGB de teste foi montado por script.

**Não foi possível testar:** aparelho físico, Safari de verdade, foto HEIC real de iPhone, digitalização feita em papel. O celular foi simulado no Chromium.

**Conferir em um celular de verdade:** abrir e baixar um PDF em cada ferramenta; OCR de uma foto de documento; assinar com o dedo; Organizar com muitas páginas; editores com o celular deitado.

---

## Fase 2: Imagens

9 ferramentas, 13 funções. Página da categoria: `/imagens`. Editar imagem sozinho tem 9 funções e 6 grupos: comece por ele.

**Memória a consultar antes de apontar diferença visual:** as comuns (seção 5) e [[cores-e-texto]], [[melhorar-imagem]], [[ampliar-ia-e-ajustes]], [[ia-pesada-so-no-computador]], [[erro-ao-adicionar-imagem]], [[ver-resultado]], [[carregamento-computador]], [[qa-27-12]].

### Preparação

- [x] Preparação comum (seção 3) feita e commit anotado no registro
- [x] Testes de lógica e de componentes: `npx vitest run src/core/image src/features/image-tools src/workers/image src/workers/photo src/workers/improve src/workers/upscale src/workers/background src/workers/models`
- [x] Testes próprios no navegador, 580 casos: `npx playwright test "e2e.compress\.spec" "e2e.convert\.spec" image- photo- collage background-eraser`
- [x] Testes gerais que passam por esta categoria, 129 casos: `npx playwright test robustness kit-a11y e2e.a11y e2e.layout tool-help operation-progress open-files --grep "/imagens"`
- [x] Amostras reais desta fase separadas (seção 4)

### Ferramentas

#### F2.1 Editar imagem (`/imagens/editar`)

Código: `src/features/image-tools/edit/`, `src/features/editor/`, `src/core/image/photo-edit.ts`, `src/workers/photo/`

- [ ] A. Código e arquitetura (roteiro A): lido em parte, ver registro
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Recortar imagem (`?painel=recorte`)
  - [x] Função: Redimensionar imagem (`?painel=recorte`)
  - [x] Função: Girar e espelhar (`?painel=recorte`)
  - [x] Função: Para redes sociais (`?painel=recorte`)
  - [x] Função: Ajustar cores (`?painel=ajustes`)
  - [x] Função: Adicionar texto (`?painel=texto`)
  - [x] Função: Marca d’água na imagem (`?painel=texto`)
  - [x] Função: Bordas e cantos (`?painel=bordas`)
  - [x] Função: Ocultar partes (`?painel=privacidade`)
  - [x] Grupo do editor: Ajustes
  - [x] Grupo do editor: Recorte e tamanho
  - [x] Grupo do editor: Texto e elementos
  - [x] Grupo do editor: Efeitos
  - [x] Grupo do editor: Bordas
  - [x] Grupo do editor: Privacidade
  - [x] Comparar a prévia com o arquivo salvo, em pixels
  - [x] Várias fotos no mesmo editor
  - [x] As 24 letras, a Roda de cor e a cápsula sobre a foto
  - [x] Letra que passa da caixa de seleção (Praia, acento em maiúscula, contorno): há uma correção sem commit em abrir-celular
  - [x] Ocultar partes: a área fica mesmo irrecuperável no arquivo
  - [x] Rascunho depois de a aba ser descartada
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F2.2 Converter imagem (`/imagens/converter`)

Código: `src/features/image-tools/convert/`, `src/core/image/encode/`, `src/core/image/decode/`, `src/workers/image.worker.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [ ] Matriz de formatos: entrada JPG, PNG, WEBP, AVIF, HEIC, GIF, BMP, TIFF, ICO; todas as saídas: JPG, PNG, HEIC e TIFF na entrada e as 8 saídas à mão; as outras entradas, só pelos testes automáticos
  - [x] Transparência ao ir para JPG
  - [x] Foto com orientação EXIF
  - [x] Metadados de localização removidos
  - [x] Lote com formatos misturados
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F2.3 Comprimir imagem (`/imagens/comprimir`)

Código: `src/features/image-tools/compress/`, `src/core/image/jpeg-quality.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Otimizar para sites (`?modo=sites`)
  - [x] Foto, logotipo e print
  - [x] Imagem já comprimida: não cresce
  - [x] Tamanho estimado contra o real
  - [x] Lote de 20 fotos
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F2.4 Melhorar imagem (`/imagens/melhorar`)

Código: `src/features/image-tools/improve/`, `src/core/image/improve.ts`, `src/workers/upscale.worker.ts`, `src/workers/improve.ts`

- [ ] A. Código e arquitetura (roteiro A): lido em parte, ver registro
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Melhorar nitidez (`?modo=nitidez`)
  - [x] Função: Reduzir ruído da foto (`?modo=ruido`)
  - [x] Função: Ampliar imagem (`?modo=ampliar`)
  - [x] Foto, desenho e texto: o tipo é reconhecido
  - [x] Com IA no computador e por cálculo no celular (a opção de IA some no celular de propósito)
  - [x] Imagem acima de 4 megapixels: aviso de tempo
  - [x] Cancelar no meio
  - [x] Cores e proporção iguais às da original
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F2.5 Criar colagem (`/imagens/colagem`)

Código: `src/features/image-tools/collage/`, `src/core/image/collage.ts`

- [ ] A. Código e arquitetura (roteiro A): lido em parte, ver registro
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] De 2 a 9 fotos, em pé e deitadas
  - [x] Grade pronta e posição livre
  - [x] Comparar a prévia com o JPG salvo (até 2048 px)
  - [x] Uma foto só
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F2.6 Remover fundo (`/imagens/remover-fundo`)

Código: `src/features/image-tools/kit/edit-tools.tsx`, CutoutResult.tsx, RetouchSheet.tsx, `src/workers/background.worker.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [ ] Pessoa, produto e animal; cabelo solto: só produto; faltam fotos reais
  - [x] Foto sem objeto claro
  - [x] Retoque com o pincel, cor de fundo e PNG transparente
  - [x] Primeira vez (baixa o modelo, com confirmação) e falha no download
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F2.7 Extrair cores (`/imagens/cores`)

Código: `src/features/image-tools/kit/info-tools.tsx`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] HEX e RGB do ponto tocado iguais aos do pixel real
  - [x] Imagem de uma cor só e imagem transparente
  - [x] Copiar o código
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F2.8 Criar favicon (`/imagens/favicon`)

Código: `src/features/image-tools/kit/info-tools.tsx`, `src/core/image/encode/ico.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Todos os tamanhos e arquivos do pacote, abertos um a um
  - [x] Imagem que não é quadrada, muito pequena e transparente
  - [x] O ICO funciona em uma página de teste
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F2.9 Comparar imagens (`/imagens/comparar`)

Código: `src/features/image-tools/kit/info-tools.tsx`, `src/components/tool/CompareView.tsx`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Divisória, lado a lado e diferenças
  - [x] Imagens iguais, de tamanhos diferentes e de proporções diferentes
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase
### Matriz de responsividade da Fase 2

| Tela | 320 V | 320 H | 360 V | 360 H | 390 V | 390 H | 412 V | 412 H | 430 V | 430 H | 1030 | 1440 | 1920 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F2.1 Editar imagem | F2-IMG-08, 09 | F2-IMG-08, 09 | F2-IMG-08, 09 | F2-IMG-08, 09 | F2-IMG-08, 09 | F2-IMG-08, 09 | F2-IMG-08, 09 | F2-IMG-08, 09 | F2-IMG-08, 09 | F2-IMG-08, 09 | F2-IMG-08 | F2-IMG-08 | F2-IMG-08 |
| F2.2 Converter imagem | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F2.3 Comprimir imagem | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F2.4 Melhorar imagem | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F2.5 Criar colagem | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 | F2-IMG-03, 07, 11 |
| F2.6 Remover fundo | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F2.7 Extrair cores | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F2.8 Criar favicon | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 | F2-IMG-10 |
| F2.9 Comparar imagens | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |

### Fechamento

- [x] Todas as ferramentas acima com A, B, C, D e E marcados, ou com o motivo escrito no registro
- [x] Relatório apresentado ao usuário, do mais grave ao mais leve
- [x] Usuário respondeu quais problemas corrigir (30/12/2026: os 14)
- [x] Correções aprovadas feitas, testadas e registradas (seção 7)
- [x] Registro preenchido e tabela de andamento atualizada
- [x] Mensagem de encerramento e prompt inteiro entregues

### Registro da Fase 2

**Estado:** auditoria feita em 30/12/2026; o usuário aprovou os 14 no mesmo dia; os 14 estão corrigidos, testados e na `main` (`5b94818`). **Commit auditado:** `0b48859` mais as correções da Fase 1 que estavam no computador às 13:04 (as de PDF feitas depois disso não tocam nas imagens). **Sessões:** 2 (30/12/2026)

**Parou em:** nada pendente na Fase 2, além das três suspeitas abaixo e do teste em um celular de verdade. A próxima sessão começa a Fase 3.

| Testes automatizados | Data | Passaram | Falharam | Pulados | Observação |
|---|---|---|---|---|---|
| Vitest da fase (62 arquivos, 608 testes) | 30/12/2026 | 607 | 1 | 0 | A falha é do próprio Vitest ("Cannot find vitest-iframe"); repetida, 10 de 10. `npm run lint` e `npm run build` limpos |
| Playwright próprios (580 casos) | 30/12/2026 | 372 | 2 | 206 | As 2 falhas foram a página que não abriu (conexão recusada no Firefox, tempo esgotado no WebKit), com o computador ocupado |
| Playwright gerais (129 casos) | 30/12/2026 | 118 | 0 | 11 | – |
| Repetição das 2 falhas, 20 vezes cada | 30/12/2026 | 20 | 0 | 20 | Firefox: 20 de 20. WebKit: a página abriu as 20 vezes, e o teste se pula porque esse motor não tem `OffscreenCanvas` |
| Depois das 13 correções: Vitest (117 arquivos: imagens, kit, componentes e Workers) | 30/12/2026 | 1057 | 0 | 0 | `npm run lint` e `npm run typecheck` limpos |
| Depois das 13 correções: Playwright próprio (computador, celular, tablet, Firefox, WebKit) | 30/12/2026 | 372 | 1 | 207 | A falha foi ao abrir a janela de escolher arquivo, com o computador ocupado; repetida sozinha, 6 de 6 |
| Depois das 13 correções: Playwright geral (computador, celular, tablet) | 30/12/2026 | 118 | 0 | 11 | |
| Depois das 14 correções: Vitest completo, do site inteiro (246 arquivos) | 30/12/2026 | 2700 | 0 | 0 | `npm run lint` e `npm run typecheck` limpos; build refeito |
| Depois das 14 correções: Playwright da colagem (computador, celular, tablet, Firefox, WebKit) | 30/12/2026 | 18 | 0 | 12 | O WebKit pula os 6: esse motor não tem `OffscreenCanvas` aqui |
| Depois das 14 correções: Playwright geral (computador, celular, tablet) | 30/12/2026 | 118 | 0 | 11 | |
| Depois da otimização da colagem: Vitest completo (247 arquivos) | 30/12/2026 | 2716 | 0 | 0 | `npm run lint` e `npm run typecheck` limpos; build refeito |
| Depois da otimização da colagem: Playwright próprio, 580 casos (computador, celular, tablet, Firefox, WebKit) | 30/12/2026 | 373 | 0 | 207 | |
| Depois da otimização da colagem: Playwright geral, 129 casos | 30/12/2026 | 118 | 0 | 11 | |

| Teste no navegador (Chromium) | Arquivo usado | Resultado | Como foi conferido |
|---|---|---|---|
| Editar imagem | foto de 2 MP, foto muito comprimida, print, 3 fotos juntas (uma girada pelo EXIF, com GPS), cor única | certo: os 6 grupos, girar todas, privacidade (os pixels de baixo somem), rascunho depois de fechar a aba, sem GPS no arquivo; F2-IMG-04, 05, 08 e 09 | pixels e bytes do arquivo, 24 letras medidas |
| Converter imagem | 8 saídas com foto girada com GPS e logotipo transparente; lote com HEIC, TIFF, vazio, cortado, lixo, texto renomeado, SVG; 50 MP; nome longo com emoji; nomes repetidos; cancelar 12 fotos | certo: medidas em pé, sem GPS, cada recusa com o motivo; F2-IMG-13 | decodificação, bytes |
| Comprimir imagem | foto, print, logotipo, já comprimida, 20 fotos, 50 MP, Para sites | certo: nada cresceu; a já otimizada fica como está, com aviso | tamanho e medidas de cada arquivo |
| Melhorar imagem | foto com ruído, logotipo, print e 7 × 5 px, por cálculo; 12 MP com IA (aviso de 8 minutos, pergunta e cancelar) | certo | medidas; com IA até o fim, só pelos testes automáticos |
| Criar colagem | 1, 2, 3, 9 e 12 fotos; transparente, HEIC e TIFF; grade e livre | F2-IMG-03, 07 e 11; o resto certo | prévia ao lado do JPG |
| Remover fundo | 9 imagens com IA (7 produtos montados e 2 fotos do Windows); fundo liso; retoque; falha no download | F2-IMG-02; o resto certo | fundo que sobrou medido em pixels, folha sobre magenta |
| Extrair cores | 4 cores exatas, 50 MP, transparente | código certo no ponto tocado; numa foto de 50 MP, é a média de uma área pequena; F2-IMG-06 e 12 | pixel do arquivo |
| Criar favicon | logotipo, 7 × 5 px, 3000 × 60 px, foto | os 8 arquivos abertos, ICO com 16, 32 e 48; F2-IMG-10 e 14 | decodificação |
| Comparar imagens | iguais, quase iguais, mesmo nome, medidas e proporções diferentes | F2-IMG-01; o resto certo | porcentagem com o limite em zero |

**Telas:** 9 ferramentas em 10 medidas de celular (escuro e claro) e 3 de computador (escuro), vazias, com arquivo e com resultado: nenhuma rolagem lateral, nada fora da tela, nenhum alvo de toque abaixo de 44 px e nenhum erro no console. Nem todas as capturas foram olhadas uma a uma: as medidas valem para todas; o olho, para as folhas em `evidencias/fase-2/`.

**Problemas confirmados**

| ID | Ferramenta | Gravidade | Problema | Tipo | Celular, computador ou ambos | Situação |
|---|---|---|---|---|---|---|
| F2-IMG-01 | Comparar imagens | Alta | Diz "As imagens são iguais." para imagens com 25% dos pixels diferentes: as diferenças abaixo do limite (24, o padrão) não contam, e a frase não diz isso | funcionamento | ambos | corrigido |
| F2-IMG-02 | Remover fundo (IA) | Alta | Com fundo digital liso (branco, azul), sobram manchas em 23% a 26% do fundo, sem aviso. Com fundo fotográfico, sobrou de 0,4% a 1,9% | funcionamento | ambos | corrigido |
| F2-IMG-03 | Criar colagem | Média | Foto com partes transparentes: a prévia mostra fundo escuro, e o arquivo sai com a cor da colagem (branco) | funcionamento | ambos | corrigido |
| F2-IMG-04 | Editar imagem | Média | Seta com opacidade menor que 100%: haste e ponta se somam, e fica uma mancha mais forte na emenda, na tela e no arquivo (`paintLine` em `workers/photo/paint.ts`) | código | ambos | corrigido |
| F2-IMG-05 | Editar imagem | Média | Texto colorido posto em JPG muito comprimido sai borrado: o arquivo é gravado na qualidade baixa da original, embora o controle mostre 92%. O Remover fundo tem um mínimo de 60%; o Editar, não (`qualityFor`) | funcionamento | ambos | corrigido (piso de 60%, autorizado pelo usuário) |
| F2-IMG-06 | Extrair cores | Média | Imagem toda transparente: paleta vazia, sem explicação, e exportar diz que o arquivo "pode estar corrompido". Ponto transparente é informado como preto (#000000) | funcionamento | ambos | corrigido |
| F2-IMG-07 | Criar colagem | Média | Com mais de 9 fotos, as que sobram ficam de fora, e o aviso só aparece dentro da aba Fotos | design | ambos | corrigido (aviso acima da colagem, opção 1, escolhida pelo usuário; limite de 9 para 15 fotos, também por decisão dele) |
| F2-IMG-08 | Editar imagem | Baixa | As letras passam da caixa de seleção (acento em maiúscula, pernas do j, g e y): em 23 das 24 letras; a Praia, 26 px em cima e 11 embaixo numa caixa de 86. Já há uma correção sem commit na cópia `abrir-celular` | design | ambos | corrigido |
| F2-IMG-09 | Editar imagem | Baixa | Escrevendo na foto, aparecem duas molduras roxas, uma dentro da outra (a do campo de texto é mais larga que a da seleção) | design | celular (no computador, o mesmo campo; não conferido) | corrigido |
| F2-IMG-10 | Criar favicon | Baixa | A prévia mostra o ícone de 180 px transparente, e ele sai com fundo branco (o iPhone não aceita transparência), sem aviso | design | ambos | corrigido |
| F2-IMG-11 | Criar colagem | Baixa | A tela diz "JPG, PNG ou WEBP", mas a ferramenta também abre HEIC, AVIF, GIF, BMP e TIFF | texto | ambos | corrigido |
| F2-IMG-12 | Extrair cores | Baixa | Imagem com 4 cores exatas ganha 4 cores a mais, quase iguais, com "Menos de 1%": nascem da redução da imagem | funcionamento | ambos | corrigido |
| F2-IMG-13 | Converter imagem | Baixa | PNG sem nenhuma transparência (print de tela) mostra a opção "Fundo das áreas transparentes" | funcionamento | ambos | corrigido |
| F2-IMG-14 | Criar favicon | Baixa | Com o nome do site apagado, o `site.webmanifest` sai com o nome vazio | funcionamento | ambos | corrigido |
| F2-IMG-15 | Criar colagem | Alta | No Chromium, foto girada pelo EXIF (tirada em pé com o celular) e enquadrada fora do centro, na grade, sai no arquivo com outra parte, diferente da prévia. Achado durante a otimização | código | ambos | corrigido |

**Suspeitas ainda sem confirmação**

| ID | Ferramenta | O que foi visto | O que falta investigar |
|---|---|---|---|
| F2-IMG-S01 | Comparar imagens e Extrair cores | No código, uma falha ao ler a imagem só vai para o console de desenvolvimento: a tela ficaria em "Comparando…" ou com a paleta vazia | Provocar a falha: mudar o arquivo no disco não bastou |
| F2-IMG-S02 | Converter, Comprimir e Melhorar | No código, o aviso de imagem aberta em tamanho reduzido usa o título "Limite de arquivos" | Um aparelho que abra a imagem reduzida |
| F2-IMG-S03 | Comprimir imagem | No código, um PNG opaco pode ser recusado como transparente no navegador que não grava WEBP | Safari de verdade |

**Correções aprovadas e executadas**

| ID | Causa raiz | Arquivos alterados | Testes repetidos e resultado | Capturas antes e depois |
|---|---|---|---|---|
| F2-IMG-01 | A frase dependia só da parte acima do ajuste | `core/image/filters.ts`, `workers/image-tools.worker.ts`, `kit/info-tools.tsx` | `image-tools-worker.test.tsx` e `info-tools.test.tsx` (novos) | não é visual |
| F2-IMG-02 | O modelo foi treinado com fotos, que têm ruído; numa área sem variação nenhuma, ele se perde. Medido: um grão leve só na cópia que ele lê leva a sujeira de 24% a 26% para 0%. Entra só com a borda de uma cor (as 28 imagens do Windows medidas ficam de fora e saem iguais às de antes) | `core/image/background-grain.ts` (novo), `workers/background/find-subject.ts` | `background-grain.test.ts` (novo) e `background-worker.test.tsx`, com o modelo de verdade. Os 7 produtos do teste: 0,0% de fundo sobrando | `depois-F2-IMG-02-…` |
| F2-IMG-03 | O espaço de cada foto pintava uma cor da tela por cima da cor da colagem | `collage/CollageCanvas.tsx` | `CollageCanvas.test.tsx` | `depois-F2-IMG-03-…` |
| F2-IMG-04 | Haste e ponta pintadas uma sobre a outra | `workers/photo/paint.ts` | `photo-worker.test.tsx` | `depois-F2-IMG-04-…` |
| F2-IMG-05 | A qualidade do arquivo não tinha piso no Editar imagem. Agora, 60%, autorizado pelo usuário; a dica do controle diz isso | `workers/image-tools.worker.ts`, `edit/PhotoEditor.tsx` | `photo-worker.test.tsx`: JPG de 30 sai com 60 | não é visual |
| F2-IMG-06 | A paleta vazia e o ponto sem cor não eram tratados | `kit/info-tools.tsx` | `info-tools.test.tsx` (2 casos) | só texto |
| F2-IMG-07 | O aviso existia, mas só dentro da aba Fotos, que não é a que abre. Agora fica acima da colagem: "1 foto ficou de fora: a colagem usa até 15." O limite subiu de 9 para 15 a pedido do usuário, com 22 grades novas, de 10 a 15 fotos | `core/image/collage.ts`, `core/image/messages.ts`, `collage/CollagePage.tsx`, `collage/CollageOptions.tsx`, `app/catalog/tool-help.ts`, `CLAUDE.md` | `CollagePage.test.tsx`, `messages.test.ts`, `batch-state.test.ts`, `collage.test.ts` e `collage.spec.ts`. À mão: as 22 grades criadas em 360 px e em 1030 px, com todas as fotos no arquivo | `depois-F2-IMG-07-aviso.png` e `depois-F2-IMG-07-grades-10-a-15.png` |
| F2-IMG-08 | A caixa era a altura da linha, e não a das letras desenhadas. Mesma correção que estava, sem envio, na cópia `abrir-celular` | `core/image/text-shape.ts`, `core/image/photo-edit.ts`, `edit/useWatermarkArt.ts` | `photo-text.test.tsx`: as 24 letras, com acento, contorno, itálico e duas linhas | `depois-F2-IMG-08-…` |
| F2-IMG-09 | O campo de texto tinha moldura própria, além da do texto selecionado (também no computador) | `edit/TextOnPhoto.tsx`, `edit/PhotoStage.tsx` | `PhotoStage.test.tsx` | `depois-F2-IMG-09-…` |
| F2-IMG-10 | A prévia usava a mesma regra em todos os tamanhos, e o arquivo de 180 px tem fundo e cantos retos | `kit/info-tools.tsx` | `info-tools.test.tsx` | `depois-F2-IMG-10-…` |
| F2-IMG-11 | Texto fixo, fora da lista comum de formatos | `collage/CollagePage.tsx`, `collage/CollageOptions.tsx` | `CollagePage.test.tsx` (novo) | só texto |
| F2-IMG-12 | A redução suavizada misturava as cores na borda, e tons iguais aos olhos viravam cores separadas | `core/image/filters.ts`, `workers/image-tools.worker.ts` | `filters.test.ts` e `image-tools-worker.test.tsx`: 4 cores dão 4 | não é visual |
| F2-IMG-13 | Valia o que o cabeçalho do PNG permite, e não os pixels | `shared/useImageBatch.ts`, `shared/batch-state.ts` | `useImageBatch.test.tsx` (novo) | não é visual |
| F2-IMG-14 | O nome vazio ia direto para o arquivo | `kit/info-tools.tsx` | `info-tools.test.tsx` | não é visual |
| F2-IMG-15 | `createImageBitmap(bitmap, x, y, …)` recorta a parte errada, no Chromium, de uma foto girada pelo EXIF. A parte passou a ser desenhada direto da foto | `workers/draw-scaled.ts`, `workers/image.worker.ts` | `image-worker.test.tsx` (3 casos; 2 falham no código antigo). Contra um leitor independente: 12 → 34 dB | `otimizacao-colagem/` |

**Peso da colagem com 15 fotos** (medição superada: fotos leves e iguais, e o freio provavelmente só valia para a tela; valem os números de `otimizacao-colagem/LEIA.md`) (30/12/2026, Chromium em tela de 360 px, processador 4 vezes mais lento, memória somada de todos os processos do navegador de teste; é simulação, não aparelho; uma medição de cada):

| Fotos | Abrir | Memória a mais ao abrir | Criar | Memória a mais ao criar |
|---|---|---|---|---|
| 9 de 12 MP | 1,9 s | 72 MB | 1,6 s | 148 MB |
| 15 de 12 MP | 2,8 s | 94 MB | 1,7 s | 140 MB |
| 9 de 50 MP | 3,0 s | 265 MB | 3,3 s | 464 MB |
| 15 de 50 MP | 4,7 s | 298 MB | 4,3 s | 382 MB |

O pico quase não depende da quantidade, porque as fotos são lidas uma de cada vez: quem pesa é o tamanho de cada foto. As amostras são a mesma foto repetida, mais leve em MB que uma foto de câmera. Na proporção 16:9, em 360 px, a menor foto da prévia fica com 33 px de altura em 6 das 22 grades novas; em 1:1, a menor tem 59 px.

**Apenas analisado, ou coberto só pelos testes automáticos:** AVIF, GIF, BMP e WEBP animado na entrada (a amostra animada que montei era inválida); melhorar com IA até o fim; desfazer e refazer, teclado e foco; Roda de cor e cápsula; marca-d’água; redes sociais. Não foram lidos por inteiro: `ElementsPanel`, `TextFields`, `CropPanel`, `LookPanels`, `CollageOptions`, `analysis.ts`, `restore.ts` e `tone.ts`. As amostras são papéis de parede do Windows e imagens montadas por script.

**Não foi possível testar:** aparelho físico; Safari de verdade; foto HEIC real de iPhone; pessoa, animal e cabelo solto no Remover fundo (não há fotos assim neste computador). O celular foi simulado no Chromium.

**Conferir em um celular de verdade:** adicionar fotos em cada ferramenta (o erro corrigido em 29/12); escrever, mover e girar um texto com o dedo; Remover fundo com IA e o retoque; colagem com 15 fotos da câmera, e com 16 para ver o aviso; editor com o celular deitado; voltar ao editor depois de usar outro app.

---

## Fase 3: Vídeos

4 ferramentas, 19 funções. Página da categoria: `/videos`. São só 4 ferramentas, mas Editar vídeo tem 16 funções e duas telas diferentes. Provavelmente vai precisar de mais de uma sessão.

**Memória a consultar antes de apontar diferença visual:** as comuns (seção 5) e [[video-no-celular]], [[criar-gif]], [[musica-por-trecho]], [[ver-resultado]], [[carregamento-computador]], [[qa-27-12]], [[cores-e-texto]], [[abrir-arquivo-computador]].

### Preparação

- [x] Preparação comum (seção 3) feita e commit anotado no registro
- [x] Testes de lógica e de componentes: `npx vitest run src/core/video src/features/video-tools src/workers/video src/workers/media`
- [x] Testes próprios no navegador, 609 casos: `npx playwright test video-`
- [x] Testes gerais que passam por esta categoria, 42 casos: `npx playwright test robustness kit-a11y e2e.a11y e2e.layout tool-help operation-progress open-files --grep "/videos"`
- [x] Amostras reais desta fase separadas (seção 4)

### Ferramentas

#### F3.1 Editar vídeo (`/videos/editar`)

Código: `src/features/video-tools/edit/ (computador)`, `src/features/video-tools/edit/phone/ (celular e tablet)`, `src/core/video/`, `src/workers/video.worker.ts`, `src/workers/video-render.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Cortar vídeo (`?painel=edicao`)
  - [x] Função: Dividir vídeo (`?painel=edicao`)
  - [x] Função: Vídeo ao contrário (`?painel=edicao`)
  - [x] Função: Congelar quadro (`?painel=edicao`)
  - [x] Função: Mudar velocidade (`?painel=velocidade`)
  - [x] Função: Remover áudio (`?painel=audio`)
  - [x] Função: Adicionar ou trocar áudio (`?painel=audio`)
  - [x] Função: Silenciar trechos (`?painel=audio`)
  - [x] Função: Unir vídeos (`?painel=edicao`)
  - [x] Função: Marca d’água no vídeo (`?painel=texto`)
  - [x] Função: Adicionar legendas (`?painel=texto`)
  - [x] Função: Recortar vídeo (`?painel=enquadramento`)
  - [x] Função: Mudar proporção (`?painel=enquadramento&aba=proporcao`)
  - [x] Função: Girar e espelhar vídeo (`?painel=enquadramento`)
  - [x] Função: Extrair quadros (`?painel=exportar&saida=quadros`)
  - [x] Função: Criar miniatura (`?painel=exportar&saida=capa`)
  - [x] Grupo do editor: Edição
  - [x] Grupo do editor: Velocidade
  - [x] Grupo do editor: Áudio
  - [x] Grupo do editor: Texto e legendas
  - [x] Grupo do editor: Efeitos (Filtros no celular)
  - [x] Grupo do editor: Enquadramento
  - [x] Computador e celular têm telas diferentes: auditar cada uma por inteiro
  - [x] Comparar a prévia com o vídeo exportado (tempo, texto, áudio, cor)
  - [x] Vários vídeos com tamanhos, orientação e taxa de quadros diferentes
  - [x] Vários áudios sobrepostos (a música fica no lugar ao cortar)
  - [x] Trocar a ordem com textos: a pergunta "Levar os textos junto?"
  - [x] Sincronia entre imagem e som depois de cortar e mudar a velocidade
  - [x] Zoom, legendas SRT e VTT com acentos
  - [ ] Vídeo vertical, sem áudio e gravado em HEVC: vertical e sem áudio conferidos; HEVC não (nenhum navegador daqui gera nem lê)
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F3.2 Comprimir vídeo (`/videos/comprimir`)

Código: `src/features/video-tools/compress/`, `src/core/video/compress.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Mudar resolução (`?modo=resolucao`)
  - [x] Função: FPS e bitrate (`?modo=avancado`)
  - [x] Nível, até X MB, Resolução e Avançado
  - [x] Limite de MB cumprido no arquivo real
  - [x] Vídeo já comprimido
  - [x] Teste automatizado "cancelar no meio" no celular: a memória registra que falhava porque o vídeo é curto; confirmar
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F3.3 Converter vídeo (`/videos/converter`)

Código: `src/features/video-tools/convert/`, `src/core/video/convert.ts`, `src/core/video/audio.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Extrair áudio (`?saida=som`)
  - [x] Matriz MP4, MOV, WEBM e MKV; saída em áudio (M4A, MP3, WEBM)
  - [x] Vídeo sem áudio: Extrair áudio desligado, com o motivo
  - [x] Vídeo girado
  - [x] Duração e sincronia iguais às do original
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F3.4 Criar GIF (`/videos/gif`)

Código: `src/features/video-tools/gif/`, `src/core/video/gif.ts`, `src/core/video/gif-range.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Duração pronta e Personalizada (pontas e campos)
  - [x] Trecho no fim do vídeo, menor que 1 s e de 15 s
  - [x] Tamanho, fluidez, repetição e cores do GIF salvo
  - [x] Celular (Vidro) e computador (Deslizar) são telas diferentes
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase
### Matriz de responsividade da Fase 3

| Tela | 320 V | 320 H | 360 V | 360 H | 390 V | 390 H | 412 V | 412 H | 430 V | 430 H | 1030 | 1440 | 1920 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F3.1 Editar vídeo | ok | F3-VID-11 | ok | ok | ok | F3-VID-12 | ok | ok | ok | ok | F3-VID-10 | F3-VID-10 | F3-VID-10 |
| F3.2 Comprimir vídeo | ok | ok | ok | F3-VID-09 | ok | F3-VID-09 | ok | F3-VID-09 | ok | F3-VID-09 | F3-VID-09 | ok | ok |
| F3.3 Converter vídeo | ok | ok | ok | F3-VID-09 | ok | F3-VID-09 | ok | F3-VID-09 | ok | F3-VID-09 | ok | ok | ok |
| F3.4 Criar GIF | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |

### Fechamento

- [x] Todas as ferramentas acima com A, B, C, D e E marcados, ou com o motivo escrito no registro
- [x] Relatório apresentado ao usuário, do mais grave ao mais leve
- [x] Usuário respondeu quais problemas corrigir
- [x] Correções aprovadas feitas, testadas e registradas (seção 7)
- [x] Registro preenchido e tabela de andamento atualizada
- [x] Mensagem de encerramento e prompt inteiro entregues

### Registro da Fase 3

**Estado:** os 15 problemas corrigidos, testados e na `main` (`3f18092`), com autorização do usuário em 31/12/2026. **Commit auditado:** `985894c` **Sessões:** 1 (30/12/2026)

**Parou em:** nada pendente na Fase 3, além das suspeitas abaixo e do teste em um celular de verdade. A próxima sessão começa a Fase 4.

**Decisões do usuário (30/12/2026):** corrigir os 15. Visual, escolhido na página https://claude.ai/artifact/XTjCTbCBWFKLH6v4mZYqoc: 1C (celular deitado: botão na barra do alto), 2A (computador: botão preso no pé do cartão, com as opções rolando acima), 3A (os dois botões de mover, um embaixo do outro) e 5A (aviso sobre o vídeo). O nome "Enquadramento" na barra de grupos **fica como está**: não apontar de novo.

| Testes automatizados | Data | Passaram | Falharam | Pulados | Observação |
|---|---|---|---|---|---|
| Vitest (`src/core/video src/features/video-tools src/workers`) | 30/12/2026 | 762 | 0 | 0 | 69 arquivos |
| Playwright `video-`, computador | 30/12/2026 | 106 | 0 | 23 | |
| Playwright `video-`, celular | 30/12/2026 | 105 | 0 | 24 | |
| Playwright `video-`, tablet | 30/12/2026 | 86 | 0 | 43 | |
| Playwright `video-`, Firefox e WebKit | 30/12/2026 | 101 | 0 | 121 | Pulados por falta de recurso do navegador |
| Gerais com `--grep "/videos"` | 30/12/2026 | 42 | 0 | 0 | |
| "Cancelar no meio" no celular, 20 repetições | 30/12/2026 | 40 | 0 | 0 | A falha antiga da memória não voltou |
| **Depois das correções:** Vitest inteiro | 30/12/2026 | 2.744 | 0 | 0 | 249 arquivos |
| Playwright `video-`: computador, celular, tablet, Firefox e WebKit | 30/12/2026 | 427 | 0 | 231 | 115, 117, 92, 85 e 18 |
| Playwright, todas as outras categorias, computador e celular | 30/12/2026 | 1.380 | 1 | 209 | A falha já existe no `985894c`: alvos de 20 px na página de Licenças (ver Fase 6). Rodado antes do ajuste do F3-VID-07 no Firefox |
| Gerais que abrem vídeo, repetidos com o código final | 30/12/2026 | 414 | 2 | 92 | As duas do Transcrever esgotaram o tempo com quatro transcrições ao mesmo tempo; sozinhas, passaram em 15 e 16 s |

| Teste no navegador | Arquivo usado | Resultado | Como foi conferido |
|---|---|---|---|
| Comprimir: Nível, Até X MB, Resolução, Avançado | 30 e 60 quadros por segundo, 4K, em pé, já comprimido, 121 MB | Certo em 30; F3-VID-01 em 60 | Tamanho, medidas, quadros e bips do arquivo |
| Converter: 10 casos entre MP4, MOV, WEBM, MKV, MP3 e M4A | girado, ímpar, sem áudio, mono | Certo; F3-VID-08 no atalho | Idem |
| Editar: cortar, 2×, 0,5×, ao contrário, congelar, unir três, zoom, 4K, em pé | os mesmos | Certo; F3-VID-03 e 04 | Idem |
| Prévia contra arquivo: texto, legenda com acento, imagem, marca, filtro, 9:16, giro e recorte, P&B | dez-segundos.mp4, em-pe | Iguais a olho; diferença média de 0,2 a 4,8 em 255 | Quadro do arquivo ao lado da tela |
| Percurso com toque, em 390 e 844 px: cortar, texto, música, filtro e exportar | dois vídeos | Arquivo de 11,2 s certo | Arquivo e capturas |
| Dois áudios sobrepostos (1 a 6 s e 4 a 9 s), com 1 s da imagem cortado depois | dez-segundos.mp4 e dois tons | Os dois tocam juntos de 4 a 6 s e ficam no lugar | Força de cada tom, segundo a segundo, no arquivo |
| Criar GIF: 0,3 s, 4,9 s no fim, 15 s, em pé, 24 e 60 quadros por segundo | seis vídeos | Duração, quadros e repetição certos | Quadro a quadro, pelo leitor do navegador |
| Vazio, foto disfarçada, texto, cortado, danificado | cinco arquivos | Recusas claras; F3-VID-02 e 07 | Tela |
| Cancelar, segundo vídeo, Alterar opções, sair sem baixar, Usar em outra ferramenta | praia-60s, trinta.webm | Certo | Tela |
| 13 telas no tema escuro, 390 e 1440 px no claro | dez-segundos.mp4 | Sem rolagem lateral nem alvo menor que 44 px | Medida na página e capturas |

**Problemas confirmados** (medidas em `evidencias/fase-3/F3-medidas.md`)

| ID | Ferramenta | Gravidade | Problema | Tipo | Celular, computador ou ambos | Situação |
|---|---|---|---|---|---|---|
| F3-VID-01 | Comprimir (também Converter e Editar) | Crítica | Vídeo de 60 quadros por segundo: "Até X MB" passa do limite sem avisar (1 MB pedido, 2,4 MB entregues) | Funcionamento | Ambos | corrigido |
| F3-VID-02 | As quatro | Alta | Vídeo incompleto (download interrompido): entrega 3,9 s de 10 s como pronto; no GIF, a imagem para | Funcionamento | Ambos | corrigido |
| F3-VID-03 | Editar vídeo | Alta | Vídeo de 60 quadros por segundo perde um terço dos quadros ou mais (240 ou 216 de 360) | Funcionamento | Ambos | corrigido |
| F3-VID-04 | Editar vídeo | Alta | Dividir em arquivos falha sempre quando uma parte cai inteira no quadro parado | Funcionamento | Ambos | corrigido |
| F3-VID-05 | Comprimir vídeo | Média | WEBM: o áudio é refeito, e a tela diz que é copiado sem perda | Funcionamento | Ambos | corrigido |
| F3-VID-06 | Editar vídeo | Média | Legenda SRT salva em "Unicode" (UTF-16) é recusada como se não fosse SRT | Funcionamento | Ambos | corrigido |
| F3-VID-07 | Comprimir vídeo | Média | Vídeo danificado no meio: a mensagem só manda tentar novamente, o que nunca resolve | Funcionamento | Ambos | corrigido |
| F3-VID-08 | Converter vídeo | Média | "Converter para MP4" com um MP4: troca para MOV sem dizer | Funcionamento | Ambos | corrigido |
| F3-VID-09 | Comprimir e Converter | Baixa | Botão principal fora da tela ao abrir o vídeo: celular deitado de 780 px ou mais e, no Comprimir, computador de 1030 px | Design | Ambos | corrigido |
| F3-VID-10 | Editar vídeo | Baixa | "Mover para a frente" passa da borda do botão (8 px); "Enquadramento" encosta nas bordas da barra (6 px) | Design | Computador | corrigido |
| F3-VID-11 | Editar vídeo | Baixa | Painel Cortar em 568 x 320: os botões passam 8 px à direita e 4 px embaixo | Design | Celular | corrigido |
| F3-VID-12 | Editar vídeo | Baixa | Celular deitado: o aviso "Música colocada" cobre um controle do painel | Design | Celular | corrigido |
| F3-VID-13 | Editar vídeo | Baixa | O resumo da exportação não cita o zoom; sem recodificação no navegador, a mensagem também não o cita (esta parte, só lida no código) | Código | Ambos | corrigido |
| F3-VID-14 | Editar vídeo | Baixa | Textos fora do vocabulário: "Escreva pelo menos um tempo", "Escreva pelo menos um trecho", "Tirar" (nome lido pelo leitor de tela) e "fica sem som" | Código | Ambos | corrigido |
| F3-VID-15 | Editar vídeo | Baixa | Imagem e marca d’água nascem no mesmo canto, uma sobre a outra, e tocam a legenda | Design | Ambos | corrigido |

| ID | Causa vista no código | Solução recomendada | Evidência |
|---|---|---|---|
| F3-VID-01 | `output.addVideoTrack` sem `frameRate` em `video-render.ts:624` e `709`, e `transcodeOptions` só o recebe no modo Avançado: o codificador supõe 30 e gasta o dobro | Informar os quadros por segundo do original ao codificador e conferir o tamanho final contra o limite | F3-VID-01-*.png, F3-medidas.md |
| F3-VID-02 | A duração vem do cabeçalho; ninguém compara com o que foi lido | Conferir até onde a imagem e o áudio vão e avisar que o arquivo está incompleto, com os segundos que restam | F3-VID-02-*.png, F3-medidas.md |
| F3-VID-03 | `frameWriter` (`video-render.ts`) descarta quadro a menos de 1/60 s do anterior, e o arredondamento dos tempos cai nesse caso | Dar folga à regra dos 60 quadros por segundo | F3-medidas.md |
| F3-VID-04 | `sanitizePieces` (`core/video/project.ts`) exige algum pedaço em movimento em cada arquivo | Aceitar parte só de quadro parado | F3-VID-04-*.png |
| F3-VID-05 | `compress()` sem cópia forçada do áudio; o Opus começa 7 ms antes do zero (causa provável) | Forçar a cópia, como no Extrair áudio | F3-medidas.md |
| F3-VID-06 | `file-kind.ts:116` e `decodeSubtitles` só leem UTF-8 e Windows-1252 | Reconhecer e ler UTF-16 | F3-VID-06-*.png |
| F3-VID-07 | Erro do decodificador cai na mensagem genérica | Dizer que o vídeo está danificado | F3-VID-07-*.png |
| F3-VID-08 | O formato igual ao do original não é oferecido, e a escolha passa ao primeiro da lista | Avisar que o vídeo já é MP4 | F3-VID-08-*.png |
| F3-VID-09 | Painel mais alto que a tela, e a barra fixa só existe abaixo de 768 px | Apresentar opções antes | F3-VID-09-*.png |
| F3-VID-10 | Largura fixa menor que o texto | Apresentar opções antes | F3-VID-10-*.png |
| F3-VID-11 | Painel mais alto e mais largo que o espaço | Ajustar o espaço nessa medida | F3-VID-11-*.png |
| F3-VID-12 | Aviso no centro da tela, por cima do painel | Apresentar opções antes | F3-VID-12-*.png |
| F3-VID-13 | `ExportSummary.tsx` e `encodeReason` (`save-check.ts`) não tratam o zoom | Incluir o zoom nos dois | Resumo lido na tela |
| F3-VID-14 | `parse-points.ts:21` e `38`, `EditPanels.tsx:112` e `162`, `OverlayPanels.tsx:62` | Trocar pelas palavras fixas | Código |
| F3-VID-15 | As duas posições padrão são o canto inferior direito | Começar em cantos diferentes | F3-VID-15-*.png |

**Suspeitas ainda sem confirmação**

| ID | Ferramenta | O que foi visto | O que falta investigar |
|---|---|---|---|
| F3-VID-S01 | Editar vídeo | Em 0,5×, bips até 42 ms adiantados e um eco fraco | Ouvir com fala e música de verdade |
| F3-VID-S03 | Comprimir vídeo | No Avançado, pedir 60 em um vídeo de 60 com tempos irregulares: 384 quadros diferentes de 480 (os outros se repetem). Já era assim no `985894c` | Se dá para notar em um vídeo de celular de verdade |
| F3-VID-S02 | Comprimir vídeo | No Avançado, um vídeo de 30 quadros por segundo já abre com 30 marcado e o botão ligado | Se confunde alguém |

**Correções aprovadas e executadas**

| ID | Causa raiz | Arquivos alterados | Testes repetidos e resultado | Capturas antes e depois |
|---|---|---|---|---|
| F3-VID-01 | O codificador supõe 30 quadros por segundo quando ninguém diz | `workers/encoder-rate.ts` (novo), `video-common.ts`, `video-render.ts`, `core/video/compress.ts`, `useCompressTool.ts` | `video-worker.test.tsx`. MP4 de 60, até 1 MB: 0,98 MB (era 1,82). WEBM de 60: 1,2 MB (era 2,5); passa um pouco, e agora a tela avisa | não é visual |
| F3-VID-02 | A duração vinha só do cabeçalho | `video-common.ts`, `core/video/matroska-size.ts` (novo), `messages.ts`, telas das quatro ferramentas | `video-incomplete.spec.ts` (novo). O aviso dizia 0:04, e a linha do arquivo, 0:03: igualados | `depois-F3-VID-02-…` |
| F3-VID-03 | Quadro a menos de 1/60 s do anterior era descartado, sem folga para o arredondamento | `video-render.ts` | 360 de 360 quadros nos três vídeos de 60 (eram 240 e 216) | não é visual |
| F3-VID-04 | A conferência exigia um pedaço em movimento em cada arquivo | `core/video/project.ts` | `project.test.ts`. No site: 3 partes, uma só de quadro parado | não é visual |
| F3-VID-05 | Cópia do áudio não era forçada, e o Opus começa 7 ms antes do zero | `video-common.ts`, `video.worker.ts` | `video-worker.test.tsx`. 501 de 501 pacotes iguais | não é visual |
| F3-VID-06 | Só UTF-8 e Windows-1252 eram lidos | `core/text-encoding.ts` (novo), `file-kind.ts`, `subtitles.ts` | `subtitles.test.ts`, `file-kind.test.ts`. SRT em UTF-16 aberto no site | não é visual |
| F3-VID-07 | O erro do leitor de quadros caía na mensagem genérica; o texto dele muda em cada navegador | `workers/decode-errors.ts` (novo), `video-common.ts`, `messages.ts` | `video-worker.test.tsx`, `video-compress.spec.ts` (Chrome e Firefox) | não é visual |
| F3-VID-08 | O formato do original não é oferecido, e a troca era calada | `ConvertOptions.tsx`, `ConvertPage.tsx` | `ConvertOptions.test.tsx` | só texto |
| F3-VID-09 | Painel mais alto que a tela; a barra fixa só existe abaixo de 768 px | `VideoToolPage.tsx`, `VideoActions.tsx`, `components/ui/useOverflowsY.ts` (novo) | `video-fit.spec.ts` (novo): 780, 844 e 932 px deitado; 1030 x 640; 1440 x 900 | `depois-F3-VID-09-…` |
| F3-VID-10 | Dois botões na mesma linha, em 144 px cada | `EditPanels.tsx` | `video-fit.spec.ts`. O texto cabe em 1030 e 1920 px | `depois-F3-VID-10-…` |
| F3-VID-11 | Painel mais alto e mais largo que o espaço em 568 x 320 | `phone/PartPanels.tsx`, `phone/controls.tsx`, `base.css` (variante `tiny`) | `video-phone.spec.ts`. Botões até x = 554 e y = 312 | `depois-F3-VID-11-…` |
| F3-VID-12 | O aviso ficava no centro da tela, por cima do painel | `base.css` (só no Editar vídeo deitado) | `video-fit.spec.ts`: 844 x 390 e 568 x 320 | `depois-F3-VID-12-…` |
| F3-VID-13 | O zoom ficou de fora do resumo e da mensagem | `ExportSummary.tsx`, `save-check.ts` | `ExportSummary.test.tsx` (novo), `save-check.test.ts` | só texto |
| F3-VID-14 | Textos anteriores ao vocabulário fixo | `parse-points.ts`, `EditPanels.tsx`, `OverlayPanels.tsx` | `parse-points.test.ts` | só texto |
| F3-VID-15 | As duas posições padrão eram o mesmo canto | `overlays.ts` (`freeCorner`), `VideoEditor.tsx`, `OverlayPanels.tsx` | `overlays.test.ts`, `video-edit.spec.ts` | `F3-VID-15-…` (antes) |

**O que não mudou:** as quatro telas comparadas ponto a ponto com as de antes, nos dois temas, em 360, 412, 568, 667, 768, 844, 1030 e 1440 px: iguais, menos onde a escolha pedia (Comprimir e Converter em 844 px; Comprimir em 1030 px; os botões de mover no computador; o resultado do Comprimir em 844 px, que agora sobe inteiro).

**Achados no caminho, corrigidos antes de entregar:** o botão preso cobria a última linha do texto; a linha acima dele nunca aparecia; o "Baixar" ficava fora da tela no celular deitado; e a mensagem do F3-VID-07 não valia no Firefox.

**Apenas analisado, sem executar:** a parte do F3-VID-13 sobre o navegador que não recodifica; código das telas que os testes automáticos já percorrem.

**Coberto só pelos testes automáticos:** silenciar trechos, áudio por trecho, extração de vários quadros, "Levar os textos junto?" e os gestos de arrastar na barra.

**Não foi possível testar:** HEVC (iPhone); Safari de verdade; vídeos acima de 121 MB; memória e velocidade em celular; ouvir o resultado (o áudio foi medido, não ouvido).

**Conferir em um celular de verdade:** vídeo de 60 quadros por segundo e HEVC gravados nele; exportar um vídeo de alguns minutos; arrastar as pontas e a ordem com o dedo; teclado aberto ao escrever o texto.

---

## Fase 4: Áudio

5 ferramentas, 8 funções. Página da categoria: `/audio`. Cabe em uma sessão, com folga maior para o Transcrever áudio, que é lento.

**Memória a consultar antes de apontar diferença visual:** as comuns (seção 5) e [[fase-d-linhas]], [[ia-pesada-so-no-computador]], [[ajustes-do-usuario]], [[qa-27-12]], [[celular-deitado]].

### Preparação

- [x] Preparação comum (seção 3) feita e commit anotado no registro
- [x] Testes de lógica e de componentes: `npx vitest run src/core/audio src/workers/media src/workers/transcribe`
- [x] Testes próprios no navegador, 200 casos: `npx playwright test audio-edit audio-tools transcribe`
- [x] Testes gerais que passam por esta categoria, 69 casos: `npx playwright test robustness kit-a11y e2e.a11y e2e.layout tool-help operation-progress open-files --grep "/audio"`
- [x] Amostras reais desta fase separadas (seção 4)

### Ferramentas

#### F4.1 Editar áudio (`/audio/editar`)

Código: `src/features/media-tools/audio-edit/`, `src/core/audio/`, `src/workers/media/`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Cortar áudio (`?painel=cortes`)
  - [x] Função: Juntar áudios (`?painel=cortes`)
  - [x] Função: Dividir áudio (`?painel=cortes`)
  - [x] Função: Mudar volume (`?painel=volume`)
  - [x] Função: Velocidade do áudio (`?painel=velocidade`)
  - [x] Função: Remover silêncio (`?painel=limpeza`)
  - [x] Função: Reduzir ruído (`?painel=limpeza`)
  - [x] Grupo do editor: Cortes
  - [x] Grupo do editor: Volume
  - [x] Grupo do editor: Velocidade
  - [x] Grupo do editor: Limpeza
  - [x] Comparar a prévia com o arquivo salvo (duração e volume)
  - [x] Vários áudios com taxas e canais diferentes
  - [x] Estalos nos pontos de corte
  - [x] Redução de ruído medida antes e depois
  - [x] Mais de 1 hora de áudio
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F4.2 Converter áudio (`/audio/converter`)

Código: `src/features/media-tools/audio-tools.tsx`, `src/workers/media/audio-tasks.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Entradas MP3, WAV, M4A, AAC, OGG, FLAC, OPUS; saídas MP3, WAV, M4A, OGG (o OPUS foi testado dentro de OGG e WEBM, sem um arquivo `.opus`)
  - [x] Duração, canais e taxa conferidos
  - [x] Aviso quando o arquivo cresce
  - [x] Lote
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F4.3 Comprimir áudio (`/audio/comprimir`)

Código: `src/features/media-tools/audio-tools.tsx`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Estimativa contra o tamanho real
  - [x] Áudio já leve: aviso, sem crescer calado
  - [x] Voz e música
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F4.4 Gravar áudio (`/audio/gravar`)

Código: `src/features/media-tools/record-tools.tsx`, `src/features/media-tools/useRecorder.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Microfone simulado do Chromium: gravar, pausar, continuar, parar, ouvir, baixar
  - [x] Permissão negada e sem microfone
  - [x] Sair no meio da gravação
  - [ ] Tela apagada e ligação recebida: só em aparelho físico (não testado)
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase

#### F4.5 Transcrever áudio (`/audio/transcrever`)

Código: `src/features/media-tools/transcribe-tools.tsx`, `src/workers/transcribe.worker.ts`, `src/workers/transcribe/`, `src/core/audio/transcript.ts`

- [x] A. Código e arquitetura (roteiro A)
- [x] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [x] Função: Transcrever vídeo (`?de=video`)
  - [x] Português, inglês, dois falantes e silêncio
  - [x] TXT, SRT e VTT: tempos certos e acentos
  - [ ] Primeira vez (baixa o modelo, com confirmação) e falha no download: a primeira parte foi testada; a falha no download, não
  - [x] Cancelar no meio
  - [x] Vídeo como entrada
- [x] C. Design e consistência (roteiro C)
- [x] D. Celular: 10 medidas, na matriz da fase
- [x] E. Computador: 1030 px e tela maior, na matriz da fase
### Matriz de responsividade da Fase 4

| Tela | 320 V | 320 H | 360 V | 360 H | 390 V | 390 H | 412 V | 412 H | 430 V | 430 H | 1030 | 1440 | 1920 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F4.1 Editar áudio | 11 | 10 | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok | ok |
| F4.2 Converter áudio | ok | ok | ok | 09 | ok | 09 | ok | 09 | ok | 09 | ok | ok | ok |
| F4.3 Comprimir áudio | ok | ok | ok | 09 | ok | 09 | ok | 09 | ok | 09 | ok | ok | ok |
| F4.4 Gravar áudio | ok | 08 | ok | 08 | ok | 08 | ok | 08 | ok | 08 | ok | ok | ok |
| F4.5 Transcrever áudio | ok | ok | ok | 09 | ok | 09 | ok | 09 | ok | 09 | 09 | ok | ok |

Os números são os finais dos IDs (F4-AUD-08). O F4-AUD-14 vale para toda largura. Todas as medidas passaram pelo script de rolagem, cortes e alvos, no tema escuro; no claro, 390 x 844, 844 x 390, 1030 e 1440 (menos Comprimir e Transcrever). As capturas foram olhadas por amostra, não todas.

A tabela é a da auditoria. **Depois das correções** (31/12/2026), as mesmas 13 medidas foram refeitas no tema escuro: nenhuma tela com botão principal abaixo da borda, rolagem lateral ou alvo pequeno; 140 capturas ficaram iguais às de antes, pixel a pixel, e as outras mudaram onde foi pedido. No claro, só as telas alteradas, em 320 x 568, 568 x 320, 844 x 390 e 1030 x 640.

### Fechamento

- [x] Todas as ferramentas acima com A, B, C, D e E marcados, ou com o motivo escrito no registro
- [x] Relatório apresentado ao usuário, do mais grave ao mais leve
- [x] Usuário respondeu quais problemas corrigir
- [x] Correções aprovadas feitas, testadas e registradas (seção 7)
- [x] Registro preenchido e tabela de andamento atualizada
- [x] Mensagem de encerramento e prompt inteiro entregues

### Registro da Fase 4

**Estado:** os 14 problemas corrigidos, testados e na `main` (`91cb361`), com autorização do usuário em 31/12/2026. **Commit auditado:** `1be08e6` (a `main` passou a `2008ebb` durante a fase: só a atualização do Vite, com o mesmo código do site) **Sessões:** 1

**Parou em:** nada pendente na Fase 4, além das duas suspeitas abaixo e do teste em um celular de verdade. A próxima sessão começa a Fase 5.

**Decisões do usuário (31/12/2026):** corrigir os 14. Visual, escolhido na página https://claude.ai/artifact/CYe2vQQu1KTBqodYzjU4PF: 1B (Gravar deitado em uma linha), 2A (celular deitado: botão na barra do alto), 3A (Transcrever em janela baixa: botão preso no pé do cartão), 4A e 5A (nomes curtos no editor, só em celular pequeno) e 6A ("15 palavras", "3 legendas").

| Testes automatizados | Data | Passaram | Falharam | Pulados | Observação |
|---|---|---|---|---|---|
| Vitest (`src/core/audio src/workers/media src/workers/transcribe src/features/media-tools`) | 31/12/2026 | 110 | 0 | 0 | 10 arquivos, 175 s |
| Playwright próprios (200 casos) | 31/12/2026 | 144 | 0 | 56 | Computador 39, celular 35, tablet 34, Firefox 35, WebKit 1. O WebKit pula 39: esse motor não tem `OffscreenCanvas` aqui |
| Playwright gerais (69 casos) | 31/12/2026 | 63 | 0 | 6 | Computador 23, celular 20, tablet 20. Os pulados não dependem da largura |
| **Depois das correções:** Vitest inteiro | 31/12/2026 | 2.773 | 0 | 0 | 252 arquivos |
| Playwright do áudio, com o `audio-fit` novo, nos cinco projetos | 31/12/2026 | 181 | 5 | 96 | Computador 46, celular 54, tablet 42, Firefox 38, WebKit 1. As cinco são do Transcrever, ver a linha seguinte |
| As cinco repetidas sozinhas | 31/12/2026 | 28 | 0 | 0 | Quatro no computador esgotaram o tempo com quatro transcrições ao mesmo tempo: sozinhas, 8 de 8, em 5 a 21 s. "Cancelar no meio" no Firefox: 20 de 20; a falha foi um erro interno do motor de IA ao encerrar ("The worker is shutting down"), visto uma vez |
| "Editor no celular pequeno", 30 repetições | 31/12/2026 | 120 | 0 | 0 | O teste novo falhava às vezes: media a onda enquanto o segundo áudio ainda era lido. A espera foi corrigida; o mínimo não mudou |
| Outras categorias que usam as mesmas telas, computador | 31/12/2026 | 317 | 0 | 36 | PDF, imagens, utilitários, planilhas, vídeos, telas gerais |
| As mesmas, celular | 31/12/2026 | 333 | 1 | 19 | A falha já existia: alvos de 20 px na página de Licenças (ver Fase 6) |

| Teste no navegador (Chromium, build de produção) | Arquivo usado | Resultado | Como foi conferido |
|---|---|---|---|
| Converter WAV (44,1 e 48 kHz) e FLAC para MP3, M4A, OGG e WAV | bipes em 1, 5 e 9 s, canais diferentes | Certo: 12 de 12, tempos com 0,1 ms de diferença, canais no lugar | Arquivo lido pelo decodificador do navegador |
| Converter 8, 11, 16 e 32 kHz | bipes, mono | Duração e tempos certos | Idem |
| Qualidades de 64 a 320 em M4A, OGG e MP3 | música sintética de 60 s | MP3 e OGG certos; M4A: F4-AUD-04 | Tamanho e duração |
| Tons de 1 a 18 kHz com mudança de taxa | tons gerados | F4-AUD-03 | Comparado com a conversão do próprio navegador |
| Som 5.1 | seis canais, um tom em cada | F4-AUD-01 em Converter, Comprimir, Editar e Transcrever | Força de cada tom no arquivo; transcrição |
| Cortar, volume, nivelar, velocidade de 0,25 a 4×, juntar, dividir | tons e bipes | Certo: sem estalo na emenda, duração exata; F4-AUD-13 | Idem |
| Reduzir ruído a 30, 55 e 100% | fala da voz do Windows com chiado somado | Chiado de −38,8 para −49,3, −55,7 e −63,5 dB; voz muda menos de 0,4 dB | Comparado com a fala limpa |
| Remover silêncio | fala de 42,6 s | 9 pausas, 35,8 s | Duração |
| Prévia contra arquivo | bipes, com corte e entrada gradual | Mesmos tempos e duração, sem falhas entre os pedaços | O que a prévia toca foi capturado |
| 75 minutos: abrir, achar pausas, cancelar, exportar em WAV | gerado, 144 MB | Abre em 1,8 s; exporta em cerca de 20 s | Tela |
| Gravar, pausar, continuar, parar, salvar nos quatro formatos | microfone simulado | Certo; F4-AUD-02 ao sair | Arquivo e tela |
| Permissão negada, sem microfone | – | Mensagens claras | Tela |
| Transcrever: tempos com 10 s e 50 s de silêncio | fala em 10 s e em 60 s | Legendas em 9,9 s e 59,9 s, com acentos | SRT |
| Vazio, texto, foto disfarçada, extensão trocada, nome com emoji e com 180 letras, nomes iguais no lote | oito arquivos | Certo | Tela e nomes no ZIP |
| Cortados e danificados | nove arquivos | F4-AUD-05 e 07 | Duração do arquivo |

**Problemas confirmados** (capturas em `evidencias/fase-4/`)

| ID | Ferramenta | Gravidade | Problema | Tipo | Celular, computador ou ambos | Situação |
|---|---|---|---|---|---|---|
| F4-AUD-01 | Converter, Comprimir, Editar e Transcrever | Crítica | Som 5.1 (filmes, alguns vídeos): só ficam os canais da frente; o do centro, onde costuma estar a voz, some sem aviso. O Transcrever responde "Nenhuma fala foi encontrada" | Funcionamento | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-02 | Gravar áudio | Alta | Gravação não salva se perde sem pergunta: ao sair, ao recarregar, ao sair gravando e em "Gravar novamente" | Funcionamento | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-03 | Converter, Comprimir e Editar | Média | Mudar a taxa (sempre no OGG a partir de 44,1 kHz, e ao juntar taxas diferentes) suja os agudos: distorção de −27 dB em 10 kHz e −15 dB em 15 kHz; no navegador, −80 e −74 | Funcionamento | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-04 | Comprimir, Converter e Editar | Média | M4A só sai entre 96 e 192 kbit/s: pedir 64 entrega 96 (estimativa de 469 KB, arquivo de 715 KB); pedir 256 ou 320 entrega 192. Nada avisa | Funcionamento | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-05 | Converter (Comprimir usa o mesmo laço) | Média | Um arquivo danificado no lote perde todos, e a mensagem não diz qual é | Funcionamento | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-06 | Converter e Comprimir (Editar, só lido no código) | Média | Título, artista e álbum da música somem sem aviso | Funcionamento | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-07 | Converter (as outras leem do mesmo jeito) | Média | Áudio incompleto ou danificado sai como pronto, sem aviso: WAV de 60 s com 20 s; MP3 danificado de 60 s que vira 48 s | Funcionamento | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-08 | Gravar áudio | Média | Celular deitado: "Gravar", "Pausar" e "Parar" ficam abaixo da tela nas cinco larguras | Design | Celular | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-10 | Editar áudio | Média | 568 x 320: a onda fica com uns 20 px de altura e, com um grupo aberto, é coberta | Design | Celular | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-09 | Converter, Comprimir e Transcrever | Baixa | Celular deitado a partir de 780 px: botão principal de 270 a 510 px abaixo da tela, e o de baixar também. No Transcrever, também no computador de 1030 x 640 (248 px abaixo). É o F3-VID-09 dos vídeos | Design | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-11 | Editar áudio | Baixa | 320 x 568 com um grupo aberto: "Ouvir o trecho" e o texto da análise ficam por cima da onda | Design | Celular | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-12 | Editar áudio | Baixa | Remover um áudio já editado não pergunta, e Desfazer não o traz de volta; se era o único, a edição inteira se perde | Funcionamento | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-13 | Editar áudio | Baixa | Nivelar diz que todos ficam com o mesmo volume, mas para em 20 dB: um áudio muito baixo ficou em −23 dB, e o outro em −16 | Código | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |
| F4-AUD-14 | Transcrever áudio | Baixa | No resultado, "15" e "3" aparecem sem dizer que são palavras e legendas (o nome só existe para o leitor de tela) | Design | Ambos | corrigido em 31/12/2026, na `main` (`91cb361`) |

| ID | Causa vista no código | Solução recomendada |
|---|---|---|
| F4-AUD-01 | `planesOf` (`workers/media/pcm.ts`) lê no máximo dois canais | Misturar centro e traseiros na frente, com os pesos usuais. O Editar vídeo usa a mesma leitura (`readPcm`): repetir os testes dele |
| F4-AUD-02 | `KitToolPage` só protege o resultado, não a gravação guardada nas opções | Perguntar antes de sair ou gravar por cima, como nas outras telas |
| F4-AUD-03 | `Resampler` (`core/audio/dsp.ts`) usa interpolação cúbica, sem filtro | Trocar por um filtro próprio para isso, medindo tempo e qualidade |
| F4-AUD-04 | `bitrateFor` (`pcm.ts`) arredonda para 96 a 192, o que o Windows aceita; a tela não sabe | No M4A, mostrar só as qualidades que existem e estimar por elas |
| F4-AUD-05 | O laço de `run` para no primeiro erro | Entregar os que deram certo e dizer qual falhou |
| F4-AUD-06 | `encodePcm` não grava as etiquetas | Copiar título, artista, álbum e capa |
| F4-AUD-07 | Ninguém compara o que foi lido com o que o arquivo dizia ter | Avisar com os segundos que restam, como no F3-VID-02 |
| F4-AUD-08, 09, 10, 11 | Partes fixas mais altas que a tela | Apresentar opções antes; no 09, as escolhas dos vídeos: 1C no celular (botão na barra do alto) e 2A no computador (botão preso no pé do cartão) |
| F4-AUD-12 | `onRemove` age fora do histórico | Perguntar quando há edição |
| F4-AUD-13 | `normalizeGain` limita a 20 dB | Dizer na tela quando o limite foi atingido |
| F4-AUD-14 | `MetaChips` só mostra o valor | "15 palavras" e "3 legendas" |

**Suspeitas ainda sem confirmação**

| ID | Ferramenta | O que foi visto | O que falta investigar |
|---|---|---|---|
| F4-AUD-S01 | Converter | WAV acima de 4 GB: só o Editar áudio confere o limite; no Converter, a mensagem seria a genérica (lido no código) | Testar com mais de 6 horas em estéreo |
| F4-AUD-S02 | Editar áudio | Em 0,25×, bipes até 0,1 s adiantados (é o F3-VID-S01 dos vídeos) | Ouvir com fala e música |

**Descartada:** a leitura limita buracos a 10 s, mas um áudio com 28 s de buraco saiu com os tempos certos.

**Correções aprovadas e executadas**

| ID | Causa raiz | Arquivos alterados | Testes repetidos e resultado | Capturas antes e depois |
|---|---|---|---|---|
| F4-AUD-01 | `planesOf` lia só dois canais | `core/audio/dsp.ts` (`toStereo`), `workers/media/pcm.ts` | `dsp.test.ts` e `audio-tasks.test.tsx`: falharam antes, passam agora | não muda a tela |
| F4-AUD-02 | `KitToolPage` só protegia o resultado | `kit/types.ts`, `kit/KitToolPage.tsx`, `record-tools.tsx` | `audio-tools.spec.ts`: falharam antes, passam agora | pergunta nova, no formato das outras |
| F4-AUD-03 | `Resampler` sem filtro | `core/audio/dsp.ts` | `dsp.test.ts`: 15 kHz foi de −15 dB para cerca de −93 dB; mais lento, cerca de 16 s por hora de som no computador (eram 5 s) | não muda a tela |
| F4-AUD-04 | a tela não sabia o limite do M4A | `core/audio/bitrate.ts` (novo), `common.ts`, `audio-tools.tsx`, `AudioEditor.tsx` | `bitrate.test.ts` e `audio-tools.spec.ts` | lista de qualidades |
| F4-AUD-05 | o laço parava no primeiro erro | `audio-tools.tsx`, `rpc-host.ts` | `audio-tools.spec.ts` | aviso já usado nas outras |
| F4-AUD-06 | `encodePcm` não gravava etiquetas | `pcm.ts`, `audio-tasks.ts`, `render-audio.ts` | `audio-tasks.test.tsx`: MP3, M4A, OGG e WAV | não muda a tela |
| F4-AUD-07 | ninguém comparava o lido com o anunciado | `core/audio/incomplete.ts`, `workers/playable-end.ts`, `workers/media/declared.ts` (novos) | `incomplete.test.ts`, `audio-tasks.test.tsx`, `audio-tools.spec.ts`. OGG, AAC e M4A gravado em pedaços não dizem a duração: neles não há como avisar | aviso já usado nos vídeos |
| F4-AUD-12 | `onRemove` agia fora do histórico | `AudioEditor.tsx` | `audio-edit.spec.ts` | pergunta nova, no formato das outras |
| F4-AUD-13 | o limite de 20 dB não era dito | `core/audio/edit.ts`, `AudioPanels.tsx`, `export-audio.ts` | `edit.test.ts` e `audio-edit.spec.ts` | texto do Nivelar |
| F4-AUD-08 | círculo, tempo e botões empilhados, sem versão para a tela baixa | `record-tools.tsx` | `audio-fit.spec.ts`: falhou antes, passa agora, em cinco medidas deitadas | `depois-F4-AUD-08-*` |
| F4-AUD-09 | `KitToolPage` deixava o botão no fim da página ou do cartão | `components/layout/action-on-top.ts` (novo, a regra que era dos vídeos), `kit/KitToolPage.tsx`, `VideoToolPage.tsx` | `audio-fit.spec.ts`: falhou antes, passa agora | `depois-F4-AUD-09-*` |
| F4-AUD-10 | os nomes dos três botões não encolhiam e espremiam o tempo e a onda | `audio-edit/PartButton.tsx` (novo), `AudioEditor.tsx`, `styles/base.css` (variante `cramped`) | `audio-fit.spec.ts`: a onda foi de cerca de 20 px para 119 px (87 px com um aviso embaixo) | `depois-F4-AUD-10-*` |
| F4-AUD-11 | a mesma do 10, com a tela em pé | os do 10 | `audio-fit.spec.ts`: os três botões em uma linha, e nada sobre a onda | `depois-F4-AUD-11-*` |
| F4-AUD-14 | a etiqueta só mostrava o número | `transcribe-tools.tsx` | `transcribe.spec.ts`: falhou antes, passa agora | `depois-F4-AUD-14-*` |

**Fica igual por enquanto:** PDF, imagens e utilitários usam a mesma tela (`KitToolPage`), mas o botão na barra do alto e preso no pé do cartão vale só para o áudio, porque só ali foi aprovado. Ver na Fase 5 e, para PDF e imagens, só se o usuário pedir.

**Testado só pelos testes automáticos, com os modelos de verdade:** separar quem fala, detectar o idioma, lista de nomes e vídeo como entrada no Transcrever; manter o original quando o Comprimir não diminui.

**Apenas analisado, sem executar:** falha ao baixar o modelo; etiquetas no Editar áudio.

**Não foi possível testar:** Safari de verdade; velocidade e memória em celular; ouvir o resultado (tudo foi medido, não ouvido); microfone de verdade; M4A em outro sistema (as qualidades foram vistas no Windows).

**Conferir em um celular de verdade:** gravar com a tela apagando e ao receber uma ligação; gravar deitado; transcrever um áudio de alguns minutos; arrastar as alças da onda com o dedo.

---

## Fase 5: Utilitários

6 ferramentas, 1 função. Página da categoria: `/utilitarios`. A menor das fases.

**Memória a consultar antes de apontar diferença visual:** as comuns (seção 5) e [[botao-preto-e-branco]], [[telas-das-categorias]], [[sem-duplicados]], [[qa-27-12]].

### Preparação

- [ ] Preparação comum (seção 3) feita e commit anotado no registro
- [ ] Testes de lógica e de componentes: `npx vitest run src/core/util src/core/file-kind src/core/digits src/core/format`
- [ ] Testes próprios no navegador, 80 casos: `npx playwright test utility-tools`
- [ ] Testes gerais que passam por esta categoria, 87 casos: `npx playwright test robustness kit-a11y e2e.a11y e2e.layout tool-help operation-progress open-files --grep "/utilitarios"`
- [ ] Amostras reais desta fase separadas (seção 4)

### Ferramentas

#### F5.1 Gerador de QR Code (`/utilitarios/qr-code`)

Código: `src/features/utility-tools/generate-tools.tsx`, `src/core/util/qr.ts`

- [ ] A. Código e arquitetura (roteiro A)
- [ ] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [ ] Ler cada QR gerado com um leitor independente: link, Wi-Fi, texto, contato, e-mail, telefone
  - [ ] Acentos, emoji, ; e : na senha do Wi-Fi
  - [ ] Texto no limite e acima dele
  - [ ] Cores com pouco contraste
  - [ ] PNG e SVG
- [ ] C. Design e consistência (roteiro C)
- [ ] D. Celular: 10 medidas, na matriz da fase
- [ ] E. Computador: 1030 px e tela maior, na matriz da fase

#### F5.2 Código de barras (`/utilitarios/codigo-de-barras`)

Código: `src/features/utility-tools/generate-tools.tsx`, `src/core/util/barcode.ts`

- [ ] A. Código e arquitetura (roteiro A)
- [ ] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [ ] Ler cada código com um leitor independente: EAN-13, EAN-8, UPC, Code 128, Code 39
  - [ ] Dígito verificador errado
  - [ ] Letras em código que só aceita números
- [ ] C. Design e consistência (roteiro C)
- [ ] D. Celular: 10 medidas, na matriz da fase
- [ ] E. Computador: 1030 px e tela maior, na matriz da fase

#### F5.3 Gerador de senhas (`/utilitarios/senhas`)

Código: `src/features/utility-tools/generate-tools.tsx`, `src/core/util/password.ts`

- [ ] A. Código e arquitetura (roteiro A)
- [ ] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [ ] A fonte do sorteio é crypto.getRandomValues, sem viés
  - [ ] Tamanho mínimo e máximo; cada tipo de caractere presente
  - [ ] Todas as opções desligadas
  - [ ] Copiar; a senha não fica guardada
- [ ] C. Design e consistência (roteiro C)
- [ ] D. Celular: 10 medidas, na matriz da fase
- [ ] E. Computador: 1030 px e tela maior, na matriz da fase

#### F5.4 Conversor de unidades (`/utilitarios/unidades`)

Código: `src/features/utility-tools/file-tools.tsx`, `src/core/util/units.ts`

- [ ] A. Código e arquitetura (roteiro A)
- [ ] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [ ] Conferir todos os fatores com valores conhecidos
  - [ ] Negativos, zero, muito grandes e vírgula decimal
  - [ ] Temperatura abaixo do zero absoluto
  - [ ] KB contra KiB
- [ ] C. Design e consistência (roteiro C)
- [ ] D. Celular: 10 medidas, na matriz da fase
- [ ] E. Computador: 1030 px e tela maior, na matriz da fase

#### F5.5 Informações do arquivo (`/utilitarios/informacoes`)

Código: `src/features/utility-tools/file-tools.tsx`, `src/workers/util.worker.ts`

- [ ] A. Código e arquitetura (roteiro A)
- [ ] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [ ] SHA-256 e SHA-1 conferidos com Get-FileHash
  - [ ] Extensão que não combina com o conteúdo
  - [ ] Arquivo de 1 GB ou mais
  - [ ] Tipo desconhecido
- [ ] C. Design e consistência (roteiro C)
- [ ] D. Celular: 10 medidas, na matriz da fase
- [ ] E. Computador: 1030 px e tela maior, na matriz da fase

#### F5.6 Compactar e extrair ZIP (`/utilitarios/compactar`)

Código: `src/features/utility-tools/file-tools.tsx`, `src/workers/zip-pack.ts`, `src/workers/util.worker.ts`

- [ ] A. Código e arquitetura (roteiro A)
- [ ] B. Funcionamento (roteiro B inteiro), mais o que é próprio desta ferramenta:
  - [ ] Função: Extrair ZIP (`?modo=extrair`)
  - [ ] Abrir o ZIP gerado no Explorador do Windows
  - [ ] Nomes com acento, repetidos e em pastas
  - [ ] ZIP com senha, corrompido e com caminho perigoso (../)
  - [ ] ZIP pequeno que se expande demais
  - [ ] Arquivo vazio no meio
- [ ] C. Design e consistência (roteiro C)
- [ ] D. Celular: 10 medidas, na matriz da fase
- [ ] E. Computador: 1030 px e tela maior, na matriz da fase
### Matriz de responsividade da Fase 5

| Tela | 320 V | 320 H | 360 V | 360 H | 390 V | 390 H | 412 V | 412 H | 430 V | 430 H | 1030 | 1440 | 1920 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F5.1 Gerador de QR Code | – | – | – | – | – | – | – | – | – | – | – | – | – |
| F5.2 Código de barras | – | – | – | – | – | – | – | – | – | – | – | – | – |
| F5.3 Gerador de senhas | – | – | – | – | – | – | – | – | – | – | – | – | – |
| F5.4 Conversor de unidades | – | – | – | – | – | – | – | – | – | – | – | – | – |
| F5.5 Informações do arquivo | – | – | – | – | – | – | – | – | – | – | – | – | – |
| F5.6 Compactar e extrair ZIP | – | – | – | – | – | – | – | – | – | – | – | – | – |

### Fechamento

- [ ] Todas as ferramentas acima com A, B, C, D e E marcados, ou com o motivo escrito no registro
- [ ] Relatório apresentado ao usuário, do mais grave ao mais leve
- [ ] Usuário respondeu quais problemas corrigir
- [ ] Correções aprovadas feitas, testadas e registradas (seção 7)
- [ ] Registro preenchido e tabela de andamento atualizada
- [ ] Mensagem de encerramento e prompt inteiro entregues

### Registro da Fase 5

**Estado:** não iniciada. **Commit auditado:** – **Sessões:** –

**Parou em:** –

| Testes automatizados | Data | Passaram | Falharam | Pulados | Observação |
|---|---|---|---|---|---|
| – | – | – | – | – | – |

| Teste no navegador | Arquivo usado | Resultado | Como foi conferido |
|---|---|---|---|
| – | – | – | – |

**Problemas confirmados** (ficha completa na seção 6)

| ID | Ferramenta | Gravidade | Problema | Tipo | Celular, computador ou ambos | Situação |
|---|---|---|---|---|---|---|
| – | – | – | – | – | – | – |

**Suspeitas ainda sem confirmação**

| ID | Ferramenta | O que foi visto | O que falta investigar |
|---|---|---|---|
| – | – | – | – |

**Correções aprovadas e executadas**

| ID | Causa raiz | Arquivos alterados | Testes repetidos e resultado | Capturas antes e depois |
|---|---|---|---|---|
| – | – | – | – | – |

**Apenas analisado, sem executar:** –

**Não foi possível testar:** –

**Conferir em um celular de verdade:** –

---

## Fase 6: PWA, navegação, páginas gerais e funcionalidades compartilhadas (final)

**Memória a consultar:** as comuns (seção 5) e [[inicio-do-computador]], [[telas-das-categorias]], [[qa-23-12]], [[nome-novo]], [[auditoria-legal]], [[fase-d-linhas]], [[sem-duplicados]].

**Visto na Fase 3 (30/12/2026), a confirmar aqui:** no celular, sete links da página de Licenças (`/sobre/licencas`) têm 20 px de altura, e o teste "alvos de toque têm pelo menos 44 px no celular" (`layout.spec.ts`) falha por isso. Já era assim no `985894c`.

### Preparação

- [ ] Preparação comum (seção 3) feita e commit anotado no registro
- [ ] Vitest completo: `npm test`
- [ ] Testes gerais no navegador, 1.448 casos: `npx playwright test home navigation media-pages theme about legacy pwa offline stale-tab security editor-shell design-system e2e.layout e2e.a11y tool-help open-area open-files leave-guard operation-progress responsive robustness kit-a11y phone-editing compare-result qa-27-12`
- [ ] Suíte inteira no navegador (3.555 casos na data do plano), para confirmar que as correções das fases 1 a 5 não quebraram nada
- [ ] `npm run typecheck`, `npm run lint` e `npm run build`

### Itens

#### F6.1 Instalação e manifest

- [ ] `public/manifest.webmanifest`: nome, ícones, cores, `start_url`, `scope`, `display`, cada ícone aberto no tamanho declarado
- [ ] Instalar app no menu: com o convite do navegador e com o passo a passo (iPhone e outros)
- [ ] Aberto já instalado (`display-mode: standalone`): sem o convite, com a navegação funcionando

#### F6.2 Service worker e cache

- [ ] `src/service-worker/sw.ts`, `scripts/service-worker-build.ts`: o que entra, o que sai e quando
- [ ] Os caches antigos são apagados e os modelos de IA guardados continuam
- [ ] Espaço cheio e cache apagado pelo sistema
- [ ] Cabeçalhos do `vercel.json` (CSP, COOP, COEP, cache) aplicados a `sw.js`, `index.html` e aos Workers

#### F6.3 Sem internet e volta da conexão

- [ ] Abrir o app e uma ferramenta de cada categoria com o servidor desligado
- [ ] Ferramenta nunca aberta antes, sem internet
- [ ] Conexão que cai no meio do carregamento de uma ferramenta e de um modelo de IA
- [ ] Volta da conexão sem recarregar à mão

#### F6.4 Atualização para uma versão nova

- [ ] Simular dois deploys em cópias do `dist`, fora do projeto
- [ ] Aviso de versão nova e "Atualizar app"
- [ ] Aba aberta na versão antiga que pede um arquivo que já não existe
- [ ] Duas abas em versões diferentes
- [ ] Atualizar com um arquivo aberto e edição não salva
- [ ] Ninguém fica preso em arquivo antigo: depois de recarregar, todos os arquivos são da mesma versão

#### F6.5 Navegação

- [ ] Voltar, avançar, recarregar e link direto em cada categoria e ferramenta
- [ ] Endereços antigos (`src/app/catalog/legacy.ts`) levam ao lugar certo
- [ ] Página inexistente responde 404 no site e na prévia
- [ ] "Usar em outra ferramenta" entre categorias
- [ ] Sair com resultado não baixado

#### F6.6 Início

- [ ] Celular, em pé e deitado
- [ ] Computador e tablet
- [ ] Pesquisa, Ctrl+K e Ctrl+Espaço, com acento, erro de digitação e sem resultado
- [ ] Soltar arquivo na página e colar

#### F6.7 Páginas das cinco categorias

- [ ] `/documentos`, `/imagens`, `/videos`, `/audio`, `/utilitarios`
- [ ] Toda ferramenta aparece uma vez só, com link certo

#### F6.8 Cabeçalho, barra de baixo e menu

- [ ] Barra em vidro do celular e área segura de baixo
- [ ] Menu em tela inteira no celular e cartão no computador
- [ ] Marca da aba que se estica no computador
- [ ] Teclado, foco e Esc

#### F6.9 Tema claro e escuro

- [ ] Todas as telas gerais nos dois temas, com contraste medido
- [ ] Troca de tema: Onda no toque e tinta no computador (não simplificar)
- [ ] Reduzir movimento

#### F6.10 Sobre, Licenças, Termos e Privacidade

- [ ] Links, versões das bibliotecas e textos de licença abrem
- [ ] O que os textos afirmam sobre processamento no aparelho confere com a rede medida
- [ ] Alvos de toque em `/sobre/licencas`: a memória registra uma falha aberta; confirmar (em 30/12/2026, na Fase 1, o teste de `layout.spec.ts` falhou todas as vezes: links com 20 px)

#### F6.11 Componentes compartilhados

- [ ] Área de abrir arquivo, "?" de ajuda, painel de operação, erro, aviso de sair, resultado e download
- [ ] Casco dos editores (`src/features/editor/`) e tela comum das ferramentas (`src/features/kit/`)
- [ ] Vitrine `/_design` e `/_design/editor`

#### F6.12 Consistência entre celular, tablet e computador

- [ ] Cada tela no aparelho certo, conforme `src/pages/home/home-layout.ts`
- [ ] Tablet (768 x 1024 e 1024 x 768) segue o que o código já faz, sem padronizar
- [ ] Consistência entre as cinco categorias, celular com celular e computador com computador

#### F6.13 Segurança e privacidade gerais

- [ ] Nenhum arquivo sai do aparelho: medir a rede em uma ferramenta de cada categoria
- [ ] CSP sem erro no console em todas as telas
- [ ] `npm audit` lido, sem atualizar nada

### Matriz de responsividade da Fase 6

| Tela | 320 V | 320 H | 360 V | 360 H | 390 V | 390 H | 412 V | 412 H | 430 V | 430 H | 1030 | 1440 | 1920 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Início | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Categoria (as cinco) | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Menu | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Instalar app | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Pesquisa | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Sobre | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Licenças | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Termos | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Privacidade | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Página não encontrada | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Tela de erro | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Aviso de versão nova | – | – | – | – | – | – | – | – | – | – | – | – | – |

Tablet: 768 x 1024 e 1024 x 768 em todas as linhas acima. Resultado: –

### Fechamento

- [ ] Todos os itens marcados, ou com o motivo escrito no registro
- [ ] Relatório apresentado, correções aprovadas feitas e registradas
- [ ] Conclusão geral (seção 10 do prompt): categorias confirmadas, resumo dos problemas e das correções, pendências, testes simulados separados dos físicos e lista curta para conferir em um celular de verdade

### Registro da Fase 6

**Estado:** não iniciada. **Commit auditado:** – **Sessões:** –

**Parou em:** –

| Testes automatizados | Data | Passaram | Falharam | Pulados | Observação |
|---|---|---|---|---|---|
| – | – | – | – | – | – |

| Teste no navegador | Arquivo usado | Resultado | Como foi conferido |
|---|---|---|---|
| – | – | – | – |

**Problemas confirmados** (ficha completa na seção 6)

| ID | Ferramenta | Gravidade | Problema | Tipo | Celular, computador ou ambos | Situação |
|---|---|---|---|---|---|---|
| – | – | – | – | – | – | – |

**Suspeitas ainda sem confirmação**

| ID | Ferramenta | O que foi visto | O que falta investigar |
|---|---|---|---|
| – | – | – | – |

**Correções aprovadas e executadas**

| ID | Causa raiz | Arquivos alterados | Testes repetidos e resultado | Capturas antes e depois |
|---|---|---|---|---|
| – | – | – | – | – |

**Apenas analisado, sem executar:** –

**Não foi possível testar:** –

**Conferir em um celular de verdade:** –
