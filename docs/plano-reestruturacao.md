# Plano de reestruturação: menos ferramentas, editores completos

Situação: **plano autorizado** (01/12/2026), com a fase 8 acrescentada a pedido. Fases 0, 1 e 2 concluídas em 01/12/2026, fase 3 (Editar áudio) em 02/12/2026 e fase 4 (Editar, Organizar, Converter e Proteger PDF, OCR e o antes e depois do Comprimir PDF) em 03/12/2026, em duas partes (branch `feat/editores`). A fase 5 foi dividida em três partes; a parte 1 (Comprimir vídeo, Converter vídeo e MKV) e a parte 2 (o Editar vídeo sobre o projeto, com os grupos Edição, Velocidade e Áudio) ficaram prontas em 04/12/2026, e a parte 3 (Unir vídeos, os grupos Texto e legendas, Enquadramento e Exportar quadros e capa, imagens sobre o vídeo e MKV no Editar) em 05/12/2026: a fase 5 está concluída. A fase 6 (utilitários reunidos, limpeza do código antigo, acessibilidade, celular, documentação e E2E completo nos três navegadores) ficou pronta também em 05/12/2026. A fase 7 (Transcrever áudio), decidida e aprovada em 05/12/2026 (seção 8), ficou pronta no mesmo dia, e em 07/12/2026 ganhou as melhorias pedidas pelo usuário (detector de fala, idioma, nomes, separar quem fala, precisão alta; ver "Melhorias do Transcrever áudio"). A **fase 8 (layout e design finais)** foi feita em 07/12/2026, na branch `feat/fase-8-layout`, e aprovada pelo usuário no mesmo dia (ver "O que a fase 8 vai fazer"). Auditoria feita no código e no app rodando (1280 px e 360 px); as imagens citadas no pedido não chegaram, então a referência foi o próprio app.

Base antes de começar: 1.219 testes do Vitest, typecheck e lint passando. Os testes E2E não foram rodados nesta etapa.

## 1. Auditoria

### O que existe

89 ferramentas em cinco categorias: 20 de imagem, 22 de vídeo, 30 de PDF e documentos, 10 de áudio e 7 utilitários. Algumas aparecem em mais de uma página, e por isso a página mostra mais cartões do que isso (Imagens, 22; Áudio, 11; Utilitários, 11).

| Página | Cartões | Altura no celular (360 px) |
|---|---|---|
| PDF e documentos | 30 | 3.244 px (4 telas) |
| Imagens | 22 | 2.514 px |
| Vídeos | 22 | 2.430 px |
| Áudio | 11 | 1.541 px |
| Utilitários | 11 | 1.386 px |

### Problemas encontrados

1. **Cada operação refaz o arquivo.** Para girar, pôr legenda e marca d'água num vídeo, a pessoa passa por três ferramentas e o vídeo é recodificado três vezes, perdendo qualidade a cada uma. O mesmo vale para JPG. Juntar só as telas não resolveria: o ganho real é **um projeto com todas as edições e uma exportação só**.
2. **Três telas-molde diferentes** (`ImageToolPage`, `VideoToolPage`, `KitToolPage`) e dois históricos de desfazer diferentes (vídeo e PDF). As ferramentas de imagem e de áudio não têm desfazer.
3. **Lógica repetida**: duas marcas d'água (imagem e vídeo), dois modelos de texto (12 estilos no vídeo, outro na foto), dois motores de cor, duas quebras de linha (texto e legenda).
4. **Ferramentas que são a mesma coisa**: Comprimir e Otimizar para sites; Comprimir vídeo, Mudar resolução e FPS e bitrate; Organizar, Girar, Extrair e Excluir páginas; velocidade dentro e fora do Editar vídeo.
5. **Editor espremido**: painel abaixo da imagem, texto de ajuda de 4 linhas, foto pequena mostrada minúscula, ação longe do conteúdo.
6. **Bug: página do PDF em branco.** Em Editar e Assinar, a página 1 não aparece; em Organizar e Girar, as miniaturas não aparecem (Chromium e Firefox). Extrair e Excluir páginas usam o mesmo quadro de páginas. Causa: `usePdfPages` pede o desenho antes de o Worker terminar de abrir o arquivo, e a falha é engolida (`pdf-reader.worker.ts`, tarefa `render`). Os testes conferem só o arquivo salvo, não a tela.

## 2. Nova estrutura

De 89 ferramentas para **32**: 20 principais, Gravar áudio e 11 utilitários; com o Transcrever áudio (fase 7, aprovado em 05/12/2026), **33**. Os números entre parênteses são quantas ferramentas atuais cada uma reúne.

| Imagens | Vídeos | PDF e documentos | Áudio | Utilitários |
|---|---|---|---|---|
| **Editar imagem** (9) | **Editar vídeo** (16) | **Editar PDF** (5) | **Editar áudio** (7) | QR Code |
| Converter imagem (1) | Converter vídeo (2) | Converter PDF (8) | Converter áudio (1) | Código de barras |
| Comprimir imagem (2) | Comprimir vídeo (3) | Organizar PDF (6) | Comprimir áudio (1) | Senhas |
| Melhorar imagem (2) | Criar GIF (1) | Comprimir PDF (1) | Gravar áudio (1) | Unidades |
| Remover fundo (1) | | Assinar PDF (1) | Transcrever áudio (nova) | Informações do arquivo |
| Criar colagem (1) | | Proteger PDF (2) | | ZIP (2) |
| | | OCR e extrair (5) | | Extrair cores |
| | | | | Criar favicon |
| | | | | Metadados (2) |
| | | | | Comparar imagens |
| | | | | Reparar PDF |

Extrair cores, favicon, metadados e comparar aparecem também no pé da página Imagens, e Extrair som também no Áudio (já existe o mecanismo, `alsoIn`).

## 3. Para onde vai cada uma das 89

### Imagens (20)

| Hoje | Passa a ser |
|---|---|
| Recortar, Redimensionar, Girar e espelhar, Para redes sociais | Editar imagem > Recorte e tamanho |
| Ajustar cores | Editar imagem > Ajustes |
| Adicionar texto, Marca d'água | Editar imagem > Texto e elementos |
| Bordas e cantos | Editar imagem > Bordas |
| Ocultar partes | Editar imagem > Privacidade |
| Converter imagem | Converter imagem |
| Comprimir, Otimizar para sites | Comprimir imagem (modos "Equilibrado" e "Para sites") |
| Ampliar, Melhorar nitidez | Melhorar imagem |
| Remover fundo, Criar colagem | Independentes |
| Extrair cores, Criar favicon, Metadados, Comparar | Utilitários (e pé de Imagens) |

**Novo:** exposição, filtros prontos (os 12 do vídeo, mesma matriz de cor), desfoque da imagem inteira, formas, desenho livre, comparar com o original, desfazer e refazer, redução de ruído (por cálculo, sem IA), qualidade livre e comparação no Comprimir.

### Vídeos (22)

| Hoje | Passa a ser |
|---|---|
| Editar, Dividir, Unir, Ao contrário, Congelar | Editar vídeo > Edição |
| Mudar velocidade | Editar vídeo > Velocidade |
| Remover áudio, Adicionar ou trocar áudio, Silenciar trechos | Editar vídeo > Áudio |
| Marca d'água, Adicionar legendas | Editar vídeo > Texto e legendas |
| Recortar, Mudar proporção, Girar e espelhar | Editar vídeo > Enquadramento |
| Converter, Extrair áudio | Converter vídeo (saída "Só o som") |
| Comprimir, Mudar resolução, FPS e bitrate | Comprimir vídeo (modos "Nível", "Até X MB", "Resolução" e "Avançado") |
| Criar GIF | Independente |
| Extrair quadros, Criar miniatura | Editar vídeo > Exportar (quadros e capa) |

**Novo:** imagens sobre o vídeo, velocidade por pedaço, vários vídeos na mesma linha do tempo, MKV na entrada do Editar, Converter, Comprimir e GIF e na saída do Converter.

### PDF e documentos (30)

| Hoje | Passa a ser |
|---|---|
| Editar, Preencher formulário, Numerar, Cabeçalho e rodapé, Marca d'água | Editar PDF |
| PDF para Word, Excel, PowerPoint e imagem; Word, Excel, PowerPoint e imagens para PDF | Converter PDF (reconhece o arquivo e mostra os destinos possíveis) |
| Unir, Dividir, Organizar, Extrair, Excluir, Girar páginas | Organizar PDF |
| Comprimir PDF | Comprimir PDF |
| Assinar PDF | Assinar PDF (o mesmo editor, aberto na assinatura) |
| Proteger, Desbloquear | Proteger PDF |
| OCR, Escaneado para Word, Extrair texto, imagens e tabelas | OCR e extrair conteúdo |
| Metadados do PDF, Reparar PDF | Utilitários |

**Novo:** miniaturas das páginas no editor (com reordenar, girar, duplicar e excluir), tudo salvo de uma vez, comparação antes e depois no Comprimir.

### Áudio (10)

| Hoje | Passa a ser |
|---|---|
| Cortar, Juntar, Dividir, Volume, Velocidade, Remover silêncio, Reduzir ruído | Editar áudio |
| Converter, Comprimir, Gravar | Independentes |

**Novo:** desfazer e refazer, vários cortes, ouvir o resultado antes de exportar.

### Utilitários (7)

QR Code, Código de barras, Senhas, Unidades e Informações continuam. Compactar e Extrair viram **ZIP**. Metadados da foto e do PDF viram **Metadados**, que reconhece o arquivo.

## 4. Os editores

Um casco só (`features/editor/`), quatro editores sobre ele.

```
Computador                                         Celular
┌──────────────────────────────────────────────┐   ┌────────────────────┐
│ ← nome   ↶ ↷   Original       Exportar ▾     │   │ ←  ↶ ↷   Exportar  │
├────┬───────────────────────────┬─────────────┤   ├────────────────────┤
│    │                           │ Propriedades│   │                    │
│ab- │     prévia grande         │ do que está │   │      prévia        │
│as  │                           │ selecionado │   │                    │
├────┴───────────────────────────┴─────────────┤   ├────────────────────┤
│ linha do tempo (vídeo, áudio) ou miniaturas  │   │ linha do tempo     │
│ (PDF, várias imagens)                        │   ├────────────────────┤
└──────────────────────────────────────────────┘   │ abas com rolagem   │
                                                   └────────────────────┘
```

- Um painel aberto por vez. No celular ele sobe como folha (`BottomSheet`, que já existe).
- Exportar abre as opções de formato e qualidade, processa com progresso e cancelamento e mostra o resultado com baixar e compartilhar.
- Desfazer e refazer comuns (um histórico só, com agrupamento de gestos), teclas Ctrl+Z, Ctrl+Y, Delete e setas.
- Escolhas ficam na sessão (`sessionStorage`): só opções, nunca arquivos.

| Editor | Grupos |
|---|---|
| Imagem | Ajustes, Recorte e tamanho, Texto e elementos, Efeitos, Bordas, Privacidade |
| Vídeo | Edição, Velocidade, Áudio, Texto e legendas, Efeitos, Enquadramento |
| PDF | Inserir, Marcar, Assinar, Formulário, Páginas, Em todas as páginas |
| Áudio | Cortes, Volume, Velocidade, Limpeza |

## 5. Arquitetura

1. **Catálogo com funções.** `ToolEntry` ganha `features`: cada ferramenta antiga vira um item pesquisável que abre o editor no painel certo. Buscar "marca d'água" continua funcionando.
2. **Endereços antigos** redirecionam: `/imagens/texto` → `/imagens/editar?painel=texto`. Links salvos, favoritos e "recentes" não quebram.
3. **Motor de imagem:** o Worker aplica hoje uma edição (`ImageEdit`). Passa a aplicar uma **lista em ordem fixa** (recorte e giro → tamanho → cor → efeitos → privacidade → elementos → bordas), decodificando e gravando uma vez. As funções atuais são reaproveitadas.
4. **Motor de áudio:** as tarefas já são geradores de blocos (`AsyncIterable<Planes>`). Passam a ser encadeadas num `renderAudio` único.
5. **Motor de PDF:** uma tarefa que, num documento aberto uma vez, preenche o formulário, desenha os elementos, carimba e, só se as páginas mudaram, remonta.
6. **Motor de vídeo:** `VideoProject` (pedaços de um ou mais arquivos, velocidade, inverso, congelado, enquadramento, cor, camadas com tempo, som) e uma tarefa `render` que grava uma vez. **Caminhos sem recodificar são preservados**: só cortar (quando o início permite), só tirar o som, só trocar o som e só silenciar trechos continuam copiando a imagem, como hoje.
7. Os moldes atuais continuam para as ferramentas simples (converter, comprimir, utilitários).

Sem dependência nova nas fases 0 a 6.

## 6. O que não pode ser como no pedido

| Pedido | Situação |
|---|---|
| AVI | Não. O Mediabunny não lê nem grava AVI, e os codecs comuns dele (DivX, Xvid) os navegadores não decodificam. Só com FFmpeg (cerca de 31 MB, GPL), já descartado no projeto. |
| Gerar HEIC | Só entrada, como hoje. Não há codificador viável no navegador. |
| TIFF na entrada | Feito na fase 2, com leitor próprio: os comuns (sem compressão, LZW, Deflate e PackBits; tons de cinza, paleta e RGB). Só a primeira página. CMYK, JPEG dentro do TIFF, fax e RAW não. |
| Vídeo ao contrário na prévia | O arquivo já sai com imagem e som invertidos. Nenhum navegador toca um vídeo de trás para a frente, então a prévia usará uma cópia leve do pedaço, já invertida com o som, feita no aparelho (espera curta ao ligar, com progresso). Limite de 3 minutos por pedaço, como hoje. No Firefox, sem AAC, o som invertido de MP4 e MOV pode não ser gerado: a cópia da prévia sai em WEBM. |
| Melhorar e reduzir ruído | Por cálculo, sem IA. A tela diz isso. |
| Reescrever o texto original do PDF | Continua impossível: o que se põe entra por cima. O aviso fica. |
| Formulário com páginas reorganizadas | Os campos viram texto fixo, como hoje, com aviso. |

### Cuidado: processar em lote

Recortar trabalha com uma imagem, mas girar, redimensionar, cores, bordas e marca d'água hoje aceitam **várias fotos de uma vez**. Um editor de uma foto só perderia isso. Por isso o Editar imagem aceita várias, com miniaturas embaixo: ajustes, tamanho, giro, bordas e marca d'água podem valer para **esta** ou para **todas**, e a exportação sai em ZIP.

## 7. Fases

Cada fase termina com testes, typecheck e lint passando, e o app funcionando. Uma ferramenta antiga só sai da navegação **depois** que a função equivalente estiver pronta e testada no editor.

| Fase | Entrega | Tamanho |
|---|---|---|
| 0 | Corrigir a página em branco do PDF, com teste que confere a tela | pequeno |
| 1 | Casco do editor, histórico comum, catálogo com funções, redirecionamentos, busca; Início e categorias novos | médio |
| 2 | Editar imagem, Melhorar, Comprimir e Converter imagem | grande |
| 3 | Editar áudio | médio |
| 4 | Editar, Organizar, Converter, Proteger PDF e OCR | grande |
| 5 | Editar vídeo, Comprimir e Converter vídeo | muito grande |
| 6 | Utilitários reunidos, limpeza do código antigo, acessibilidade, celular, documentação, E2E completo nos três navegadores | médio |
| 7 | Transcrever áudio (aprovado em 05/12/2026: Whisper no aparelho, gratuito) | médio |
| 8 | Layout e design finais: revisão visual de todas as telas e dos editores juntos (hierarquia, espaçamentos, tipografia, ícones, cartões, estados, animações discretas, vazio, carregando e erro), em 360, 768 e 1280 px, com capturas de antes e depois | grande |

A fase 5 é feita em três partes (pedido de 03/12/2026):

1. **Parte 1:** Comprimir vídeo (com Mudar resolução e FPS e bitrate), Converter vídeo (com Extrair áudio) e MKV na entrada do Converter, do Comprimir e do Criar GIF e na saída do Converter. Pronta em 04/12/2026.
2. **Parte 2:** o Editar vídeo sobre o projeto (`VideoProject`), com os grupos Edição, Velocidade e Áudio. Pronta em 04/12/2026. O Unir vídeos, que também iria para o grupo Edição, passou para a parte 3, junto com os vários vídeos na mesma linha do tempo, de que ele depende.
3. **Parte 3:** Unir vídeos (vários vídeos na mesma linha do tempo), os grupos Texto e legendas, Enquadramento e Exportar (quadros e capa), imagens sobre o vídeo e MKV no Editar. Pronta em 05/12/2026.

### O que a fase 1 deixou pronto

- **Casco** (`features/editor`), com um editor de exemplo em `/_design/editor`. Nenhuma ferramenta o usa ainda: a primeira é o Editar imagem (fase 2).
- **Histórico comum** (`core/history.ts`): já é o do Editar vídeo e o do editor de PDF, no lugar dos dois de antes.
- **Catálogo:** as 32 ferramentas (`homes.ts`), o destino das 89 (`legacy.ts`) e `features`. A única função ativa é Cortar vídeo, do antigo `/videos/cortar`, que já redirecionava; as 89 continuam no ar, cada uma no próprio endereço.
- **Páginas:** as principais em cima e as demais compactas, pelo editor em que vão entrar. No celular: Imagens, 2.514 → 1.533 px; Vídeos, 2.430 → 1.507; PDF, 3.244 → 2.015; Áudio, 1.541 → 1.085; Utilitários, 1.386 → 1.350; Início, 1.957 → 1.454. Cada bloco some quando as ferramentas dele entram no editor.
- **Mudou junto:** a Política de privacidade passou a citar as opções guardadas até fechar a aba.

### O que a fase 2 deixou pronto (Editar imagem)

- **Editar imagem** (`/imagens/editar`): as nove ferramentas saíram do catálogo e viraram funções dele; os endereços antigos levam ao grupo certo (`?proporcao=1:1` também). Catálogo: 89 → 81 ferramentas.
- **Novo no editor:** exposição, 12 filtros, desfoque da foto inteira, formas, linha, seta, desenho livre, comparar com o original, desfazer e refazer, "Todas as fotos" ou "Só esta" (ajustes, giro, tamanho, efeitos, bordas e marca d'água; recorte, elementos e privacidade são de cada foto).
- **Motor:** `workers/photo` aplica a receita (`core/image/photo-edit.ts`) numa ordem fixa, decodificando e gravando uma vez; a prévia usa o mesmo caminho. Elementos e áreas escondidas ficam presos à foto: recortar ou girar não tira a tarja do lugar, e o que foi escondido não reaparece no fundo borrado.
- **Corrigido junto:** canto redondo salvo em JPG saía preto (agora branco); contorno escuro no desfoque de imagem transparente; setas do teclado no recorte de foto pequena, que não saíam do lugar.
- **Para reaproveitar:** `useKitFiles` (abrir e validar arquivos, comum ao kit e aos próximos editores), `FilterGrid` (a mesma grade de filtros do Editar vídeo), `drawScaled` (reduzir sem moiré, comum aos dois Workers de imagem); o casco ganhou `onPanelChange`, `panelRequest` e `actions`.
- **Ficou para depois:** "Usar em outra ferramenta" no resultado do editor.

### O que a fase 2 deixou pronto (Melhorar, Comprimir e Converter imagem)

- **Melhorar imagem** (`/imagens/melhorar`): nitidez, redução de ruído (nova, por cálculo) e ampliação, juntas numa gravação só. Ampliar e Melhorar nitidez saíram do catálogo e viraram funções dela (`?modo=ampliar`, `?modo=nitidez`), com "Reduzir ruído da foto" (`?modo=ruido`).
- **Comprimir imagem**: modos "Equilibrado" (Leve, Média, Forte e, nova, a qualidade livre) e "Para sites" (era Otimizar para sites, `?modo=sites`: maior lado, formato e qualidade, sem metadados). No mesmo formato e tamanho, nunca sai mais pesada: a original é mantida (limpa dos metadados, para sites).
- **Converter imagem**: TIFF na entrada; para HEIC e outros, o formato sugerido é JPG (sugeria WEBP, porque a foto já tinha virado JPG ao abrir).
- **Antes e depois em tamanho real, antes de processar** (`DetailCompare`, tarefa `detail` do Worker de imagens), comum a Comprimir e Melhorar. No Comprimir, o tamanho mostrado é o do arquivo que sai.
- **Leitor de TIFF próprio** (`core/image/decode/tiff.ts`), que serve a todas as ferramentas que abrem imagem. Conferido com 32 arquivos do codificador do Windows, idênticos pixel a pixel; CMYK, JPEG dentro do TIFF, fax e RAW são recusados com explicação.
- **Mudou junto:** HEIC, AVIF, GIF e BMP não viram mais um JPG ou PNG intermediário ao abrir: o arquivo original é decodificado na hora de gravar (sem perda a mais; e o "mantida a original" do Comprimir voltou a ser o original). GIF animado e TIFF de várias páginas avisam que só o primeiro quadro ou a primeira página vale. Metadados da foto lê o EXIF do TIFF.
- **Catálogo:** 81 → 79 ferramentas. **Sobras tiradas:** `singleImage`, `orientation` e `overlayCompare` do `ImageToolPage`; `crop` e `orientation` da tarefa `convert`; a tarefa `import`; nitidez e ampliação do Worker de ferramentas de imagem; o giro em CSS de `FilePreview` e `FileListItem`.
- **Para reaproveitar:** `?modo=` lido pela ferramenta (as próximas fases usam o mesmo em PDF, vídeo e ZIP); `inBands` (filtros que olham os vizinhos, em faixas, sem planos da imagem inteira na memória).

### O que a fase 3 deixou pronto (Editar áudio)

- **Editar áudio** (`/audio/editar`): Cortar, Juntar, Dividir, Volume, Velocidade, Remover silêncio e Reduzir ruído saíram do catálogo e viraram funções dele, nos grupos **Cortes** (cortar, juntar, dividir, entrada e saída gradual), **Volume**, **Velocidade** e **Limpeza** (ruído e pausas). Os endereços antigos levam ao grupo certo. Converter, Comprimir e Gravar continuam separados. Catálogo: 79 → 73 ferramentas.
- **Novo no editor:** tirar quantas partes quiser do mesmo som e devolver cada uma; "Ficar só com o trecho"; desfazer e refazer de tudo (Ctrl+Z, Ctrl+Y; Delete tira o trecho marcado); **ouvir o resultado antes de exportar**, de qualquer ponto (régua embaixo da onda), só o trecho marcado ou o original; a onda mostra o que foi tirado e as pausas que vão sair; aproximar e afastar a onda; várias mudanças juntas (cortar, tirar pausas, reduzir ruído, nivelar, acelerar, dividir) numa exportação só, com progresso e cancelar. Com vários sons: a ordem muda na faixa de baixo, e eles saem num arquivo só (com a pausa entre eles) ou **um para cada**, todos com a mesma edição de volume, velocidade e limpeza (em ZIP).
- **Nada se perdeu** (conferido opção por opção): Cortar (o trecho fica ou sai; entrada e saída gradual de 0 a 5 s), Juntar (2 a 30 sons em ordem; pausa de 0 a 5 s), Dividir (a cada 1 a 7.200 s, nos tempos escritos ou ao meio; agora contados no som já editado), Volume (Eu escolho, de −30 a +24 dB; Nivelar), Velocidade (0,25× a 4×; Manter o tom), Remover silêncio (abaixo de −70 a −20 dB; pausas a partir de 0,2 a 5 s; deixar de 0 a 1 s em cada uma), Reduzir ruído (10 a 100%, por cálculo, sem IA), e em todas o formato (MP3, M4A, WAV, OGG) e a qualidade. O resultado mostra Duração, Partes, Mudança de volume e Tirado, como antes.
- **Motor:** `core/audio/edit.ts` dá o plano de cada arquivo que sai (que partes de cada som ficam, volume, velocidade, emendas, pausas, ordem); `workers/media/render-audio.ts` o executa num caminho só (tarefa `renderAudio`): bloco a bloco, cortes, ruído, volume, velocidade, emendas e divisão, sem gravar nada no meio e sem o som inteiro na memória (o WAV é gravado em pedaços de 4 MB, que o navegador pode tirar da memória). **Ouvir usa o mesmo caminho** (sessão do Worker, meio segundo por vez, tocado pelo Web Audio com 2 s de folga), e um teste no Chromium confere que a prévia é igual ao arquivo, amostra por amostra.
- **Medida do som** (`core/audio/levels.ts`, janelas de 20 ms): uma leitura ao abrir desenha a onda, acha as pausas e nivela o volume, sem ler o arquivo de novo a cada ajuste. Com o ruído reduzido, o retrato do ruído é aprendido uma vez e a medida é refeita sem ele (as pausas e o nível mudam).
- **Sobras tiradas:** as tarefas `peaks`, `trimAudio`, `joinAudio`, `splitAudio`, `changeVolume`, `changeSpeed`, `removeSilence` e `denoise`, e `Waveform.tsx`; `LevelMeter` e `SilenceDetector` saíram de `dsp.ts` para `levels.ts`.
- **Para reaproveitar:** `useEditorFiles` e `EditorPage` (abrir arquivos e a tela de começo dos editores; o Editar imagem já usa), `useStamp`, `openMediaSession` (sessão do Worker de mídia), `core/audio/ranges.ts` (trechos de tempo: tirar, devolver, passar do original para o resultado).
- **Ficou para depois:** "Usar em outra ferramenta" no resultado (como no Editar imagem); conferir a prévia no iPhone com a chave do silencioso ligada (o app pede ao Safari para tocar mesmo assim, onde ele permite).

### O que a fase 4 deixou pronto (parte 1: Editar e Organizar PDF)

- **Editar PDF** (`/documentos/editar`): Preencher formulário, Numerar páginas, Cabeçalho e rodapé e Marca d'água saíram do catálogo e viraram funções dele, nos grupos **Inserir** (texto, imagem, retângulo, elipse, linha, seta, comentário), **Marcar** (destaque, cobertura, desenho livre), **Assinar**, **Formulário**, **Páginas** e **Em todas as páginas** (números, cabeçalho e rodapé, marca d'água). **Assinar PDF** (`/documentos/assinar`) continua no catálogo e é o mesmo editor, aberto na assinatura. Os endereços antigos levam ao grupo certo.
- **Organizar PDF** (`/documentos/organizar`): Unir, Dividir, Extrair páginas, Excluir páginas e Girar PDF saíram do catálogo e viraram modos dele ("O que fazer"), sobre o mesmo quadro de miniaturas; os endereços antigos abrem o modo certo (`?modo=unir`, `dividir`, `extrair`, `excluir`, `girar`). Catálogo: 73 → 64 ferramentas.
- **Novo no editor:** miniaturas das páginas embaixo (tocar mostra a página, arrastar muda a ordem); no grupo Páginas, girar, duplicar, mudar de lugar, pôr uma página em branco e excluir, e cada página leva o que foi posto nela (a cópia tem conteúdo próprio); desfazer e refazer de tudo (itens, páginas, formulário e marcas; Ctrl+Z, Ctrl+Y); ver o original; trocar de PDF com confirmação; **uma exportação só**, com progresso e cancelar. O nome do arquivo conta o que mudou, como antes (`-preenchido`, `-numerado`, `-assinado`...; com mais de uma coisa, `-editado`).
- **Mudou no jeito de pôr itens:** o item novo entra no meio da página, no tamanho padrão (antes, arrastar na página também desenhava a caixa); arrastar move, as alças mudam o tamanho, e os controles do grupo fazem o mesmo sem arrastar. A direção da linha e da seta, que vinha do sentido do arraste, virou um controle ("Direção" na seta, "Inclinação" na linha).
- **Novo no Organizar:** no Unir, as páginas de todos os PDFs ficam no mesmo quadro (dá para levar uma página para outro ponto ou tirar uma só); no Dividir, a divisão vale para a ordem do quadro.
- **Nada se perdeu** (conferido opção por opção, a partir do código de antes): Formulário (texto de uma ou várias linhas com limite, caixa de marcar, rádio, lista suspensa e lista; obrigatórios; respostas de antes; travar as respostas, com a explicação quando o formulário não deixa; XFA tirado), Numerar (os cinco formatos, alto ou pé, esquerda, centro ou direita, começar de 0 a 9.999, letra, tamanho de 6 a 72 pt, distância de 0 a 200 pt, cor, páginas), Cabeçalho e rodapé (seis lugares, `{pagina}`, `{total}`, `{data}`, `{arquivo}`, negrito, letra, tamanho, distância, cor, páginas), Marca d'água (texto ou imagem, opacidade, tamanho, inclinação, uma vez em nove lugares ou a página toda, atrás do conteúdo, páginas), Unir (2 a 30 PDFs, Subir e Descer), Dividir (a cada tantas páginas, nos intervalos escritos, ao meio), Extrair (marcar ou escrever, um PDF para cada página), Excluir (nunca todas), Girar (só giros mudam o próprio PDF: formulários, marcadores e links continuam), Editar e Assinar (as mesmas ferramentas, letras, tamanhos, cores, avisos e mensagens). Os avisos do resultado (letras que viraram "?", campos que não aceitaram a resposta, formulário que virou texto fixo) são os de antes.
- **Motor** (item 5 da seção 5): a tarefa `editPdf` (`workers/pdf/edit.ts`) abre o documento uma vez, preenche o formulário, desenha os itens, carimba números, cabeçalho e marca d'água e grava uma vez. Só remonta o documento (`arrange`, em `pages.ts`) quando as páginas mudaram, e aí o formulário vira texto fixo, com aviso; só giros mudam o próprio arquivo, e o formulário continua. O projeto (`core/pdf/edit.ts`: páginas com identidade própria, giro e itens; `core/pdf/stamps.ts`: as marcas repetidas) é o mesmo na tela e no Worker, e um teste no Chromium confere várias mudanças juntas numa exportação.
- **Corrigido junto:** nenhum PDF era reconhecido como formulário (o pdf.js devolve um `Map`, e contar as chaves dava zero; a ferramenta Informações dizia "Formulário: Não" para todos); girar uma página e duplicá-la fazia a cópia sair com o giro em dobro; num item pequeno (um texto curto), as alças cobriam o meio, e arrastar mudava o tamanho em vez de mover; no casco, a rolagem de um grupo passava para o seguinte, a folha do celular reabria no meio, e as abas do celular não mostravam que havia mais (agora esmaecem na ponta).
- **Sobras tiradas:** `edit-tools.tsx`, `page-tools.tsx`, `stamp-tools.ts` e a pasta `editor/` do PDF; as tarefas `edit`, `fillForm`, `stampTexts` e `watermark` do Worker de PDF (`stamp.ts` ficou só com o desenho das marcas, usado pelo `editPdf`).
- **Para reaproveitar:** `PickList` (lista de itens com escolher e excluir) foi para `components/tool`, comum ao Editar imagem e ao Editar PDF; o kit ganhou `fromAddress` (opções lidas do endereço, como `?modo=`) e rótulos que mudam com as opções; o casco ganhou `startPanel` (o grupo aberto ao entrar).
- **Ficou para a parte 2:** Converter PDF, Proteger PDF e OCR e extrair conteúdo. **Ficou para depois:** "Usar em outra ferramenta" no resultado do editor.

### O que a fase 4 deixou pronto (parte 2: Converter, Proteger, OCR e Comprimir PDF)

- **Converter PDF** (`/documentos/converter`): PDF para Word, Excel, PowerPoint e imagem e Word, Excel, PowerPoint e imagens para PDF saíram do catálogo e viraram funções dele. Ele reconhece o arquivo aberto e mostra só os destinos possíveis: com um PDF, "Converter para" (Word, Excel, PowerPoint, Imagem) e as opções de cada um; com um documento do Office ou com fotos, o PDF e as opções de antes. Os endereços antigos abrem o destino certo (`?para=word`, `excel`, `powerpoint`, `imagem`; `?de=word`, `excel`, `powerpoint`, `imagens`). "PDF para imagem" continua na página de Imagens, e "Imagens para PDF" continua nela, no "O que fazer com este arquivo?" das fotos e nos destaques do Início, cada uma com o próprio nome, levando ao Converter PDF já no destino.
- **Proteger PDF** (`/documentos/proteger`): "O que fazer" tem Proteger e Desbloquear (`?modo=desbloquear`, o endereço antigo do Desbloquear). Um PDF com senha aberto no Proteger passa sozinho para o Desbloquear; o Proteger explica que é preciso tirar a senha antes.
- **OCR e extrair conteúdo** (`/documentos/ocr`): "O que fazer" tem PDF pesquisável, Escaneado para Word, Extrair texto, Extrair imagens e Extrair tabelas (`?modo=word`, `texto`, `imagens`, `tabelas`). Com fotos abertas, as extrações ficam desligadas, com o motivo (só funcionam com PDF).
- **Comprimir PDF**: o resultado ganhou o antes e depois na resolução de impressão (300 DPI), prometido na seção 3: a página inteira com a marca da parte mostrada (tocar na página, arrastar a marca ou as setas), os pedaços de antes e de depois lado a lado e a troca de página. Quando o PDF não diminui e o original é mantido, não há comparação (é o mesmo arquivo), como antes.
- **Catálogo:** 64 → 52 ferramentas (contadas pelo teste `tool-catalog.test.ts`). Metadados e Reparar PDF ficaram como estão, a pedido.
- **Nada se perdeu** (conferido opção por opção, a partir do código de antes): PDF para Word (o que a tela própria tinha: páginas e primeira página ao abrir, "Como fica no Word", progresso com o tempo que falta, cancelar, confirmação ao sair, o começo do documento em "Como ficou" e a primeira página em "Original", os avisos "Confira no Word", o nome do .docx, receber o PDF do Início, funcionar sem internet e sem `OffscreenCanvas`), PDF para Excel (as três formas de montar a planilha), PDF para PowerPoint, PDF para imagem (JPG, PNG ou WEBP; Tela, Boa ou Impressão; páginas escritas), Word, PowerPoint e Excel para PDF (página, ajustar à largura, linhas de grade, nome da planilha no alto; os avisos de fontes e de fórmulas; no "O que fazer com este arquivo?", um documento do Office continua com uma opção só, agora o Converter PDF), Imagens para PDF (até 60 fotos, ordem da lista, A4, Carta ou do tamanho da imagem, posição, margem, um PDF para cada), Proteger (senha, repetir, limitar impressão, edição e cópia, senha de dono), Desbloquear (senha, autorização obrigatória, "não tinha proteção", e o PDF que o leitor não abre ainda vai ao qpdf, como antes), PDF pesquisável (páginas que já têm texto, PDF e TXT no ZIP), Escaneado para Word, Extrair texto (separar as páginas), Extrair imagens (tamanho mínimo) e Extrair tabelas (separador). Os valores padrão, os limites, os avisos e os nomes dos arquivos são os de antes.
- **Mudou no jeito:** o botão do PDF para Word se chama "Converter para Word"; sair no meio pergunta "Parar o processamento?", como nas outras ferramentas; um PDF escaneado abre (vai para PowerPoint e imagem) e só o Word fica indisponível, com a explicação de antes; dois PDFs abertos juntos pedem "Converta um PDF por vez." em vez de ficar só o primeiro; uma foto com nome .pdf é reconhecida como foto (vai para "Criar PDF"); o aviso de mais de 500 páginas das outras ferramentas de PDF sugere dividir em Organizar PDF. As mensagens que citavam ferramentas que saíram (Desbloquear PDF, Escaneado para Word, PDF para Excel) citam onde elas estão agora.
- **Uso sem internet:** o Converter PDF lê o PDF pelo Worker de documentos (o do PDF para Word, guardado na instalação do service worker), e não pelo leitor das outras ferramentas de PDF, que só entra no cache no primeiro uso. Assim o PDF para Word continua funcionando sem internet (`offline.spec.ts`). Excel, PowerPoint e imagem dependem do leitor, como antes.
- **Sobras tiradas:** a pasta `features/document-tools` (a tela própria do PDF para Word, `PdfToWordPage` e `usePdfToWord`; a `DocumentPreview` foi para `pdf-tools/convert`), `to-excel.ts`, `to-powerpoint.ts`, `to-image.ts`, `office-tools.ts`, `extract-text.ts`, `extract-images.ts` e `extract-tables.ts`; em `core/document`, o reconhecimento e as recusas que só a tela antiga usava (`detectDocument`, `checkPdfFile`, `pdfRejectionMessage`); `supportsDocumentWorker`.
- **Para reaproveitar:** no kit, rótulos e avisos que mudam também com os arquivos abertos, `maxFor` e `summary` (limite e dica que mudam com o tipo aberto), `supported` (o que o navegador precisa ter) e `ResultPreview` com `extra` e `release` (prévia própria do resultado); no catálogo, funções com `alsoIn` e `receives` (aparecem em outra página e abrem arquivos de outro tipo, com o próprio nome); a entrega de arquivos para uma ferramenta que abre vários tipos; `DetailParts` e `useTileSize` (`components/tool`), comuns ao antes e depois de imagem e de PDF; a tarefa `detail` do leitor de PDF (um pedaço da página, desenhado a 300 DPI); `SegmentedControl` com `columns={2}`.
- **Ficou para depois:** "Usar em outra ferramenta" no resultado do editor.

### O que a fase 5 deixou pronto (parte 1: Comprimir vídeo, Converter vídeo e MKV)

- **Comprimir vídeo** (`/videos/comprimir`): quatro modos, em "Modo": **Nível** (Leve, Média, Forte, como antes), **Até X MB** (WhatsApp, e-mail, Discord ou um tamanho escrito, como antes), **Resolução** (era o Mudar resolução, `?modo=resolucao`) e **Avançado** (era o FPS e bitrate, `?modo=avancado`). Os endereços antigos abrem o modo certo; `?destino=whatsapp` abre "Até X MB" já no WhatsApp; o atalho "Ajustar para enviar por" continua na tela vazia. Trocar de modo não apaga o que foi escolhido nos outros. As regras são as de antes (`core/video/compress.ts`, `resize.ts`, `sizing.ts`); quem escolhe qual vale em cada modo é `compress/plan.ts`, puro e testado.
- **Converter vídeo** (`/videos/converter`): ganhou "Saída": **Vídeo** (como antes, agora com MKV) ou **Só o som** (era o Extrair áudio, `?saida=som`; `?formato=mp3` continua escolhendo o MP3). O som continua copiado quando dá (M4A, WEBM), e o MP3 continua sendo feito no aparelho, também sem internet. Os formatos indisponíveis continuam desligados com o motivo, e o formato escolhido continua valendo para o próximo vídeo, nas duas saídas. Na tela vazia, "Salvar só o som em" MP3 ou M4A (era o atalho do Extrair áudio) já deixa a saída "Só o som" escolhida.
- **MKV**: o Mediabunny instalado (1.65.2) lê e grava MKV; nenhuma dependência nova. Entra no Converter, no Comprimir e no Criar GIF (até 1 GB, como os outros) e sai do Converter. Para MKV, o que ele comporta é copiado (H.264, VP9, VP8, AV1; AAC, Opus, Vorbis, MP3, FLAC, AC-3 e PCM), e o resto é refeito em H.264 e AAC, como no MP4. O MKV não guarda a rotação de um jeito que os players respeitem: vídeo gravado em pé é refeito já em pé, como no WEBM. HEVC para MKV tem a escolha "Compatível" ou "Rápido", como para MP4 e MOV. A tela avisa que iPhones e muitos celulares só abrem MKV com um app, como o VLC. O Comprimir mantém o MKV no MKV. As outras ferramentas de vídeo (Editar, Recortar e as do kit) recusam MKV com a explicação de antes, e o "O que fazer com este arquivo?" (e o "Usar em outra ferramenta") só oferece a um MKV as três que o abrem (`opens` no catálogo).
- **Worker de vídeo** (mudança só aditiva no protocolo): `compress` aceita `frameRate` (só 60, 30, 25, 24 ou 15), e o `inspect` informa os quadros por segundo do original (`frameRate`). A tarefa `changeBitrate` do kit saiu: o modo Avançado usa a `compress`, que também copia o som.
- **Catálogo:** 52 → 49 ferramentas (contadas pelo teste `tool-catalog.test.ts`). Mudar resolução, FPS e bitrate e Extrair áudio viraram funções (pesquisa, recentes e "Extrair áudio" na página de Áudio continuam, com o próprio nome).
- **Nada se perdeu** (conferido item por item, a partir do código de antes): Comprimir (níveis, dicas, estimativa, "já está bem comprimido", destinos e limites, tamanho escrito e o erro dele, vídeo longo demais, original mantido quando não diminui, aviso do Firefox que ignora a taxa, cancelar, nomes `-comprimido`), Mudar resolução (1080p a 360p, só diminui, iguais ou maiores desligadas com a explicação, resolução baixa, Atual e Resolução final, tamanho estimado só quando o navegador respeita a taxa, a escolha vale para o próximo vídeo, nome `-720p`), FPS e bitrate (Manter, 60, 30, 25, 24 (cinema), 15 (menor); a dica de que aumentar repete quadros; a taxa escolhida de 100 a 50.000 kbit/s; "Mude os quadros por segundo ou a taxa."; botão Aplicar; nome `-fps`), Converter (os formatos, o que é copiado e o que é refeito, "Compatível" e "Rápido" para HEVC, os motivos) e Extrair áudio (M4A, WEBM e MP3, cópia primeiro, os motivos de cada formato desligado, vídeo sem som, o player de som no resultado, nomes `-audio`). O resultado continua sem metadados, e as cópias continuam conferidas com pacotes iguais aos do original.
- **Mudou no jeito:** o modo Avançado roda no Worker de vídeo, como os outros modos (antes, no Worker do kit); o "Cerca de X" da taxa escolhida só aparece quando o navegador respeita a taxa, e onde não respeita um aviso diz isso. No Firefox, onde o codificador ignora a taxa, Nível e Até X MB continuam indisponíveis com a explicação de antes, que agora aponta os modos Resolução e Avançado, que funcionam lá. "Ajustado para WhatsApp" virou a escolha marcada em "Para enviar por". No Firefox, um WEBM com som pode ir para MKV (cópia), e no WebKit do Windows um MOV vai para MKV copiando; antes, nesses casos, a conversão ficava indisponível.
- **Testes:** Worker (MKV entra e sai copiando, com pacotes iguais e sem metadados; 30 para 15 quadros por segundo; MKV para M4A copiado; GIF de um MKV; vídeo em pé para MKV), unitários (plano de cada modo, endereços, saída, MKV no reconhecimento e no "O que fazer"), E2E do Comprimir e do Converter nos três navegadores (arquivo inválido, MKV, cancelar no meio, 360, 768 e 1280 px, axe e nenhum erro no console). Vídeo de teste novo: `quadrantes.mkv` (H.264, AAC e metadados), gerado só ele (`node scripts/generate-video-fixtures.ts quadrantes.mkv`).
- **Sobras tiradas:** as pastas `video-tools/resize` e `video-tools/audio` (o painel de formatos do som foi para `convert/AudioOptions.tsx` e o das resoluções para `compress/ResolutionOptions.tsx`), a ferramenta FPS e bitrate do kit e a tarefa `changeBitrate`.
- **Ficou para depois** (fase 8, layout): o indicador do `SegmentedControl` desliza até o lugar novo quando a largura muda (girar a tela, redimensionar a janela) e, por um instante, passa da borda da tela; parado, não passa. O certo é pular para o lugar quando só a largura muda e deslizar só quando a escolha muda. Os testes de larguras esperam o deslize terminar antes de medir. Resolvido na fase 8 (07/12/2026).

### O que a fase 5 deixou pronto (parte 2: Editar vídeo sobre o projeto)

- **Editar vídeo** (`/videos/editar`): agora no casco dos editores, com os grupos **Edição**, **Velocidade**, **Áudio**, **Texto** e **Efeitos** (Enquadramento e as legendas chegam na parte 3), desfazer e refazer de tudo, o botão Original e a exportação numa folha, com o resumo do que vai sair e, quando não dá, o motivo. O projeto inteiro (`core/video/project.ts`: pedaços com velocidade, ao contrário e quadros parados, textos, cor, som e divisão em arquivos) é visto na hora no player, sem processar nada, e gravado de uma vez pela tarefa `render` do Worker de vídeo (`workers/video-render.ts`), que tomou o lugar de `trim` e `join`.
- **Edição:** dividir, excluir e as alças, como antes; **Ao contrário** por pedaço (até 3 minutos por pedaço); **Congelar** o quadro do ponto da linha (0,5 a 15 s, em silêncio); **Dividir em arquivos** (a cada tantos segundos, nos tempos escritos ou ao meio, até 60 partes, num ZIP); trocar de vídeo, perguntando antes quando há mudanças. A prévia ao contrário usa uma cópia leve do pedaço (até 640 px), invertida no aparelho (tarefa `reverse-preview`, um pedaço por vez, com progresso), em MP4 ou, sem AAC (Firefox), em WEBM; se a cópia não puder ser feita, a prévia mostra os quadros de trás para a frente sem som, com aviso, e o arquivo sai igual.
- **Velocidade:** de 0,25× a 4×, no vídeo todo ou **só no pedaço marcado** (novo), com o som sem mudar o tom.
- **Áudio:** tirar o som (imagem copiada); silenciar a parte marcada ou trechos escritos, com silêncio ou bip, numa lista com "Devolver"; som novo no lugar do som do vídeo ou misturado, com os volumes, "Começar em", "Repetir até o fim" e "Terminar baixando o volume". Mudando só o som, a imagem continua copiada.
- **Como grava** (`saveMode`): **copiar** (um trecho, nada desenhado, o som como está), **copiar a imagem** e refazer o som, **desenhar** (textos ou cor num trecho só, com o som como está: a imagem é refeita e o som, copiado, como no corte com texto de antes) e **refazer** (velocidade, ao contrário, quadro parado, vários pedaços). `core/video/save-check.ts` diz o que este navegador não consegue fazer, e a exportação fica desligada com o motivo; no Firefox, sem AAC, o que refaz o som em MP4 e MOV.
- **Catálogo:** 49 → 42 ferramentas. Dividir vídeo, Ao contrário e Congelar quadro viraram funções do grupo Edição; Mudar velocidade, do grupo Velocidade; Remover áudio, Adicionar ou trocar áudio e Silenciar trechos, do grupo Áudio. Os endereços antigos abrem o grupo (`?painel=`), e a pesquisa e as recentes os acham pelo nome de antes.
- **Nada se perdeu** (conferido item por item, a partir do código de antes): Dividir vídeo (os três modos, 1 a 3.600 s, tempos escritos e os erros deles, até 60 partes, cada parte copiada quando o começo permite, nomes `-parte-1` com tantos algarismos quanto o número de partes, `-partes.zip`), Mudar velocidade (as velocidades, a duração final antes de gravar, o tom mantido, nome `-velocidade`), Ao contrário (até 3 minutos, com o som invertido ou sem som, nome `-invertido`), Congelar quadro (0,5 a 15 s, de 0,5 em 0,5, silêncio durante a parada, nome `-congelado`), Remover áudio (imagem copiada, "Este vídeo não tem som.", nome `-sem-audio`), Adicionar ou trocar áudio (os formatos de som, até 300 MB, substituir ou misturar, misturar desligado sem som, volume do som novo de 5 a 200% e do som do vídeo de 0 a 200%, "Começar em" de 0 a 36.000 s, repetir, terminar baixando, imagem copiada, o aviso quando o começo passa do fim, nome `-com-audio`) e Silenciar trechos (trechos escritos com ponto e vírgula, silêncio ou bip, imagem copiada, "Este vídeo não tem som.", nome `-silenciado`). Do Editar vídeo de antes: tudo (dividir, excluir, alças, miniaturas, zoom, desfazer até 100 passos, textos, filtros e ajustes, velocidade). Várias mudanças juntas saem com `-editado`.
- **Mudou no jeito:** o momento do Congelar é o ponto da linha (setas de 0,1 s, ou arrastar), e não mais escrito num campo; os trechos a silenciar contam no vídeo editado, como a barra (num vídeo sem cortes, é o mesmo tempo); o Ao contrário vale por pedaço, e o som segue o grupo Áudio (antes, "Inverter o som também"; desligado, o vídeo saía sem som: agora, "Tirar o som do vídeo"); a velocidade saiu dos Efeitos para o grupo próprio; o resultado aparece na folha Exportar, e o Original fica no botão da barra (antes, "Como ficou" e "Original" na tela); no celular, como nos outros editores, a barra do editor não tem "Outras ferramentas" (no computador e no tablet, tem).
- **Corrigido junto:** o "voltar" das folhas: uma janela aberta sobre outra (a pergunta "Trocar de vídeo?" sobre a folha do grupo, no celular) fechava as duas; agora cada uma só fecha quando sai da pilha (`useBackDismiss`). Numa folha, o campo de um texto novo fica com o foco (`data-autofocus`), para escrever logo. A caixa de um texto sobre o vídeo tem pelo menos 44 px para o dedo, mesmo vazia ou pequena (`TextLayer`).
- **Testes:** unitários (projeto, planos de cada arquivo, modos de gravar, o que impede exportar, nomes, a linha do tempo), Worker no navegador (`render`: cópia, som refeito com a imagem copiada, desenho com o som copiado byte a byte, velocidade com o mesmo tom, ao contrário com o som invertido, quadro parado em silêncio, som novo repetido e terminando baixo, trechos mudos e bip, a cópia invertida da prévia) e E2E do Editar vídeo no Chromium (360, 768 e 1280 px), no Firefox e no WebKit: cada função conferida no arquivo (cores dos quadros, duração, codecs, tom e volume do som, ZIP das partes), o Firefox conferindo a explicação onde não dá, os endereços antigos, teclado, axe em cada grupo, 320 px e nada enviado.
- **Sobras tiradas:** as sete ferramentas do kit e as tarefas `mute`, `addAudio`, `silenceParts`, `reverse` e `freeze` do Worker do kit; `useEditTool`, `EditOptions`, `core/video/remove.ts` e os modos de corte Exato e Rápido (`trim.ts` ficou com `canTrimExactly`); as tarefas `trim` e `join` do Worker de vídeo (a parte comum dele foi para `workers/video-common.ts`).

### O que a fase 5 deixou pronto (parte 3: Unir, Texto e legendas, Enquadramento, Exportar quadros e capa)

- **Vários vídeos na mesma linha do tempo** (`core/video/clips.ts`): o Editar vídeo abre até 20 vídeos de uma vez, e "Adicionar vídeos", no grupo Edição, põe outros no fim, um depois do outro, de formatos e tamanhos diferentes. Os tempos guardados (pedaços, textos, imagens, legendas, trechos mudos) contam no original de todos, um vídeo depois do outro; cada pedaço fica dentro de um vídeo só. A ordem muda movendo o pedaço marcado ("Mover para trás", "Mover para a frente"); "Tirar" tira um vídeo e os pedaços dele; desfazer volta tudo, inclusive o vídeo que entrou. O arquivo sai no formato e nas medidas do primeiro vídeo que toca, e os outros entram no quadro dele, com o fundo do Enquadramento em volta. "Trocar de vídeo" começa do zero, perguntando antes quando há mudanças.
- **Texto e legendas** (o grupo Texto mudou de nome): os textos, como antes; **Imagens** (PNG, JPG ou WEBP, até 10, de até 20 MB cada: tamanho, opacidade, lugar e "Quando aparece", o vídeo todo ou só a parte marcada); **Legendas** de um arquivo SRT ou VTT (atrasar ou adiantar, tamanho, letra, cor, contorno ou tarja, embaixo ou em cima), nos tempos do original; **Marca d’água** de texto (texto, letra, cor, tamanho, opacidade e lugar). Tudo é visto na hora sobre o player (`OverlayLayer`), pelas mesmas contas do Worker (`core/video/overlays.ts`).
- **Enquadramento** (grupo novo): a aba **Recorte e giro** (girar à esquerda ou à direita e espelhar, com a posição dita ao leitor de tela; recortar pela área sobre o vídeo ou pelos campos, com as proporções Livre, 1:1, 4:5, 9:16, 16:9 e 3:2 e "Usar o vídeo inteiro") e a aba **Proporção** (Original, 16:9, 9:16, 1:1 e 4:5; o que sobra borrado, numa cor ou cortado; as medidas do arquivo). O recorte é guardado em frações do quadro girado (`core/video/frame.ts`) e vale para todos os vídeos. `?aba=proporcao` abre a segunda aba; `?proporcao=9:16` começa com o recorte nessa proporção. A prévia é exata: cada vídeo é desenhado no quadro do arquivo por uma matriz (`FrameStage`), com o fundo borrado feito do próprio vídeo.
- **Exportar quadros e capa**: na folha Exportar, "O que exportar": **Vídeo**, **Quadros** (uma quantidade espalhada, a cada tantos segundos ou nos momentos escritos, até 300, em JPG ou PNG, num ZIP) ou **Capa** (o momento, que começa no ponto da linha, com "Usar o ponto da linha"; o tamanho do vídeo, até 1280 px ou até 1920 px; JPG ou PNG). Os quadros saem do vídeo editado, com tudo o que foi mudado (cortes, enquadramento, textos, imagens, legendas, cor), pela tarefa `frames` do Worker de vídeo (`core/video/stills.ts`). `?saida=quadros` e `?saida=capa` abrem a folha já nelas.
- **MKV no Editar vídeo**: entra (até 1 GB) e, sendo o primeiro vídeo, sai em MKV. Agora todas as ferramentas de vídeo abrem MKV, e o "O que fazer com este arquivo?" oferece as quatro.
- **Como grava**: unir vídeos refaz a imagem e o som (`encode`); imagens, legendas, marca d’água e enquadramento num trecho só, com o som como está, refazem só a imagem e copiam o som (`draw`), também no Firefox. `saveBlocker` diz o motivo onde não dá (no Firefox, sem AAC, unir MP4 ou MOV com som).
- **Catálogo:** 42 → 34 ferramentas. Unir vídeos virou função do grupo Edição; Marca d’água no vídeo e Adicionar legendas, do Texto e legendas; Recortar vídeo, Mudar proporção e Girar e espelhar vídeo, do Enquadramento; Extrair quadros e Criar miniatura, da exportação (`?painel=exportar&saida=quadros` e `saida=capa`). A página de Vídeos ficou só com as quatro principais. O Editar vídeo aceita vários vídeos também no "O que fazer com este arquivo?" (`single: false` no catálogo).
- **Inventário: nada se perdeu** (conferido opção por opção, a partir do código de antes):
  - Unir: de 2 a 20 vídeos (agora de 1 a 20), formatos e tamanhos diferentes, a ordem, o som de cada um (silêncio onde um vídeo não tem som), o tamanho do primeiro (até 1920 px), faixas numa cor em volta, nome `-unido`.
  - Marca d’água: texto (até 60 letras, letra, cor) ou logo (PNG, JPG, WEBP), tamanho de 5 a 100% da largura, opacidade de 10 a 100%, os 7 lugares, "Escreva o texto da marca.", nome `-marca` (com o texto).
  - Legendas: SRT e VTT, atrasar ou adiantar até 600 s, tamanho de 3 a 14%, letra, cor, contorno ou tarja, embaixo ou em cima, "Nenhuma legenda foi encontrada nesse arquivo.", quantas legendas o arquivo tem, nome `-legendado`.
  - Recortar vídeo: a área sobre o vídeo (mouse, dedo e setas do teclado), largura, altura e margens, as 6 proporções, "Usar o vídeo inteiro", o mínimo de 16 px com o erro ligado ao campo, os lados pares com o tamanho final e o aviso, o vídeo girado medido como aparece, o formato de antes, o som mantido, sem metadados, o aviso de várias faixas, cancelar, nome `-recortado`, o atalho `?proporcao=`.
  - Mudar proporção: 16:9, 9:16, 1:1 e 4:5, com as dicas; borrado, cor (com a escolha da cor) ou cortar; até 1920 px no lado maior; lados pares; o som copiado; nome `-proporcao`.
  - Girar e espelhar: 90°, 180° e 270° e os dois espelhos (as 8 posições), nome `-girado`.
  - Extrair quadros: os três modos, quantidade de 1 a 300, intervalo de 0,1 a 600 s, momentos escritos e os erros deles, "São mais de 300 quadros: aumente o intervalo.", JPG ou PNG, nomes `-quadro-01` e `-quadros.zip`, quantos quadros saíram.
  - Criar miniatura: o momento escrito e os erros ("Escreva o momento, como 0:05.", "Esse momento passa do fim do vídeo."), usar o momento que aparece, os três tamanhos, JPG ou PNG, nome `-miniatura`.
  - De todas: o resultado sem metadados, a mensagem do arquivo que não abre, nada enviado.
- **Mudou no jeito:**
  - Unir: o quadro tem as medidas do primeiro vídeo. Os tamanhos fixos "Deitado, 1920 × 1080", "Em pé, 1080 × 1920" e "Quadrado, 1080 × 1080" viraram as proporções 16:9, 9:16 e 1:1 do Enquadramento, no tamanho do primeiro vídeo (até 1920 px): o vídeo não é mais ampliado, o que não melhorava a qualidade e pesava o arquivo. Em volta dos vídeos de outra proporção, o fundo começa borrado; "Cor", no Enquadramento, volta às faixas numa cor. A ordem muda movendo os pedaços na barra, e não arrastando na lista. No Firefox, sem AAC, unir MP4 ou MOV com som fica desligado com a explicação (antes, saía em WEBM); lá, com um WEBM primeiro ou sem o som, dá para unir.
  - Marca d’água: o logo virou uma imagem sobre o vídeo, que começa com 100% de opacidade (era 80%); agora dá para pôr até 10 e mostrar só na parte marcada, e o arquivo com imagem sai `-editado`. Os campos têm o nome do que mudam ("Tamanho da marca", "Lugar da imagem"...).
  - Legendas, imagens e textos: os tempos contam do original, antes dos cortes; excluir uma parte leva junto o que estava nela.
  - Girar: botões de girar à esquerda e à direita e de espelhar, que se somam (antes, escolher 90°, 180° ou 270° e ligar os espelhos), com a prévia exata no player.
  - Recortar: os campos são em pixels do primeiro vídeo, já girado. No celular e no tablet, a folha do grupo cobre o vídeo, então o recorte é pelos campos e pelas proporções (como no Editar imagem); a área sobre o vídeo fica no computador. "Ajuste a área de recorte antes" virou o aviso comum "Mude alguma coisa no vídeo antes de exportar.". O player com "Momento do vídeo" virou a barra do editor.
  - Quadros e capa: saem do vídeo editado (num vídeo sem mudanças, é o mesmo). O momento da capa começa no ponto da linha (era 0:01), e "Usar o momento mostrado" virou "Usar o ponto da linha".
  - Proporção: o Enquadramento começa em "Original" (a ferramenta começava em 9:16).
- **Testes:** unitários (fila de vídeos, enquadramento, imagens, legendas e marca, quadros e capa, o que impede exportar, nomes, catálogo e endereços), Worker no navegador (`render` com vários vídeos, recorte, giro, proporção, imagens, legendas e marca; `frames` do vídeo editado) e E2E do Editar vídeo no Chromium (360, 768 e 1280 px), no Firefox e no WebKit, com os testes de arquivo do Recortar vídeo e das ferramentas de vídeo do kit levados para lá (unir, recortar, girar, proporção, marca d’água, legendas, quadros, capa, arquivo que não abre) e novos: adicionar, mover e desfazer, imagem só na parte marcada, MKV de ponta a ponta, os endereços antigos, axe em cada grupo e em cada saída.
- **Sobras tiradas:** a pasta `video-tools/crop`, as oito ferramentas do kit (`media-tools/video-tools.tsx`), as tarefas `aspect`, `rotate`, `watermark`, `subtitles`, `joinVideos` e `frames` do Worker do kit (ficou `inspectVideo`, das Informações do arquivo), `encodableCrop`, `tooSmallToCrop` e `nothingCroppedMessage`; `video-kit.spec.ts` e `video-crop.spec.ts` (os testes foram para `video-edit.spec.ts`).

### O que a fase 6 deixou pronto (utilitários, limpeza, acessibilidade, celular)

- **Compactar e extrair ZIP** (`/utilitarios/compactar`): Compactar ZIP e Extrair ZIP viraram uma ferramenta, com "O que fazer": **Compactar** ou **Extrair** (`?modo=extrair`, para onde leva o endereço antigo do Extrair). Um ZIP aberto sozinho passa para Extrair; abrindo mais arquivos, volta para Compactar, e o ZIP entra no novo como está. Com outro arquivo aberto, ou com um que não é ZIP, o Extrair explica o que fazer; um ZIP estragado é explicado no Extrair e pode ser guardado num ZIP novo pelo Compactar.
- **Metadados** (`/utilitarios/metadados`): Metadados da foto e Metadados do PDF viraram uma ferramenta que reconhece o arquivo aberto. Fotos: lugar (em destaque), data, câmera e o que mais houver, e tudo removido. Um PDF: autor, programa e datas, e tudo removido ou corrigido. Fotos e PDF juntos pedem um tipo só; outro PDF toma o lugar do aberto, com os dados dele nos campos. Os endereços antigos abrem com o tipo (`?tipo=imagem`, `?tipo=pdf`), que só muda os textos antes de abrir. Continua nas páginas de Imagens e de PDF e no "O que fazer com este arquivo?" das fotos e de um PDF (de dois PDFs, não: a ferramenta abre um por vez; `single` na função).
- **Catálogo:** 34 → 32 ferramentas, as da seção 2. A página de Utilitários ficou com um grupo só.
- **Nada se perdeu** (conferido opção por opção, a partir do código de antes):
  - Compactar: até 200 arquivos de qualquer tipo, o nome do ZIP, "Comprimir" ou "Só juntar", com a dica de que fotos, vídeos e PDFs quase não diminuem.
  - Extrair: ZIP de até 500 MB (e .docx, .xlsx e .pptx, que são ZIPs por dentro), a lista do que há dentro para baixar só o que precisar, "Extrair tudo", caminhos perigosos que ficam de fora com o aviso de quantos itens ficaram, "Não há arquivos neste ZIP.", ZIP com senha, RAR e 7z não abertos, nada executado.
  - Metadados da foto: até 20 fotos de até 50 MB, a localização em destaque, "Nenhum metadado encontrado nesta imagem.", JPG, PNG e WEBP sem tocar nos pixels e os outros formatos regravados, nomes `-limpa` e o ZIP `imagens-sem-metadados.zip`.
  - Metadados do PDF: PDF de até 100 MB, "Remover tudo" ou "Corrigir" com título, autor, assunto e palavras-chave, nomes `-sem-metadados` e `-metadados`.
- **Limpeza do código antigo:** uma varredura de exportações que nada usa e de arquivos que nada importa tirou o que as fases anteriores deixaram para trás: os destinos de enquadramento (`FRAME_DESTINATIONS`), ler a área de transferência (`readClipboardFiles`), `Region` dos filtros, o reconhecimento de mídia antigo (`detectMediaKind`, `detectMedia`, `MEDIA_SIGNATURE_BYTES`; os testes usam o novo), `VideoEffects`, `NO_EFFECTS` e `sanitizeSpeed`, `EMPTY_LOOK`, `projectDuration` e `projectHasAudio`, `ToolPageMeta`, o tipo `KitTool`, `pageCount` do PDF, `activeTabIndex` (as abas antigas), `initialEdit` e `isWholeVideo` da linha do tempo, as partes de Metadados que ficaram em `info-tools.tsx` e no `file-tools.tsx` do PDF, e no `playwright.config.ts` os testes que já não existiam (`video-crop`, `video-kit`).
- **Acessibilidade e celular:** as ferramentas do kit eram conferidas só vazias. O teste novo `kit-a11y.spec.ts` abre 21 delas com arquivo (ou com os campos preenchidos), processa e confere antes e depois do resultado, em 360, 768 e 1280 px: axe, rolagem lateral, alvos de 44 px no celular, o foco no título do resultado e, no celular, uma volta com Tab que acusa qualquer controle focado coberto pela barra de ação fixa ou pelo cabeçalho (WCAG 2.4.11). Ele achou dois problemas, os dois no Organizar PDF, e foram corrigidos:
  - A miniatura de cada página era um botão sem nome (o leitor de tela dizia só "botão"), e nos modos que não marcam páginas, um botão que não fazia nada. Agora, nesses modos, é só a imagem; onde se marca, o botão se chama "Página 1" e diz se está marcado.
  - No celular, a barra de ação fixa no rodapé cobria o botão focado pelo teclado (girar, mover e excluir das miniaturas). A barra informa a própria altura, e a página reserva esse espaço ao rolar até o foco. O teste confere que, sem essa reserva, o problema aparece (cinco botões escondidos) e que, com ela, nenhum.
- **Documentação:** CLAUDE.md, este plano e o roteiro de teste em aparelhos.
- **Corrigido junto:** no Editar vídeo, quem movia a linha com as setas e logo tocava em Congelar, Dividir ou Excluir ouvia, pelo leitor de tela, o aviso da ação e, um instante depois, o tempo da linha no lugar dele (o anúncio do tempo espera 0,4 s e não era cancelado). Agora o aviso de uma ação cancela o tempo que ainda ia ser falado. Achado pelo E2E completo (o teste do Congelar falhava 1 vez em 20; depois da correção, 40 de 40).
- **Testes:** unitários (catálogo, endereços, seções; 1.641 no total), E2E novos do ZIP e do Metadados (conferidos no arquivo: o ZIP aberto de volta, o caminho perigoso, o ZIP estragado, a foto sem GPS, o PDF corrigido e depois limpo, os endereços antigos) e `kit-a11y.spec.ts`. **E2E completo nos três navegadores** (05/12/2026): 2.483 testes em 32 min; 1.932 passaram, 548 foram pulados de propósito (quase todos no WebKit e no Firefox, onde falta um recurso do navegador) e 3 falharam. Cada falha foi repetida sozinha: a do Congelar era o defeito acima; a do Editar vídeo a 320 px era do teste (o botão foi medido enquanto a folha ainda deslizava, e a conta deu 43,99994 px a um botão de 44 px; a medida passou a ser arredondada a centésimos; 20 de 20); a do Editar PDF no Firefox passou 20 de 20 sozinha (na rodada cheia, a janela Exportar só demorou a fechar).
- **Ficou para depois:** "Usar em outra ferramenta" no resultado dos editores (desde a fase 2; não fazia parte da fase 6) e o teste em aparelhos reais, que precisa ser feito por você (`docs/roteiro-teste-aparelhos.md`).

### O que a fase 7 deixou pronto (Transcrever áudio)

- **Transcrever áudio** (`/audio/transcrever`, no grupo Principais do Áudio; o catálogo passou de 32 para 33 ferramentas): recebe uma gravação (MP3, WAV, M4A, AAC, OGG ou FLAC, ou um vídeo MP4, MOV ou WEBM escolhido dentro da ferramenta; até 300 MB e 2 horas) e devolve o que foi falado. Idioma da fala: Português (o padrão), Inglês, Espanhol ou Detectar sozinho. A pesquisa a encontra por transcrição, legenda, fala para texto, ata, reunião, aula e outros.
- **Saídas:** texto (TXT, com um parágrafo novo onde a fala para por 2 s ou mais), legenda SRT (abre nas legendas do Editar vídeo, conferido pelo mesmo leitor) e VTT, os três também num ZIP, e "Copiar texto". O resultado mostra a duração, as palavras e quantas legendas saíram. Cada legenda tem até 2 linhas de 42 letras, com o tempo da fala dividido pelas letras.
- **Antes de começar**, a tela avisa: até 2 horas por gravação; na primeira vez, o modelo (89,6 MB) é baixado e fica guardado; precisa de cerca de 700 MB de memória livre; no celular, pode levar mais que a própria gravação; nomes e palavras raras podem sair errados.
- **O modelo nunca é baixado sem perguntar:** na primeira vez, "Transcrever" abre a janela "Baixar o modelo de transcrição?", com o tamanho e a frase de que o áudio não é enviado; "Agora não" não baixa nada. Se só uma parte faltar, a janela diz quanto; se o navegador não deixa guardar (janela anônima, http), ela avisa que o modelo será baixado a cada vez. Depois de guardado, a pergunta não aparece mais, e a ferramenta funciona sem internet.
- **Progresso** em duas etapas com nome ("Baixando o modelo" e "Transcrevendo"), cada uma com o próprio tempo que falta e anunciada ao leitor de tela, e "Cancelar", que encerra o Worker.
- **Como funciona:** o modelo Whisper base (OpenAI), convertido para ONNX pelo onnx-community e compactado em 8 bits, roda num Worker próprio (`workers/transcribe.worker.ts`, carregado só quando alguém transcreve) pelo Transformers.js 4.3.2 e pelo ONNX Runtime Web em WebAssembly, numa linha de execução só (várias exigiriam o isolamento COOP/COEP, que o site não tem). O som é lido em blocos, a 16 kHz e mono, sem a gravação inteira na memória, e ouvido em janelas de 30 s próprias (`core/audio/transcript.ts`): a frase cortada no fim de uma janela é ouvida de novo no começo da seguinte, o silêncio longo é pulado e o progresso anda também dentro de cada janela.
- **Nada vai para fora do site:** o Transformers.js buscaria o modelo no Hugging Face e o motor no jsDelivr; os dois caminhos estão desligados. O modelo é baixado **no build** (`scripts/model-build.ts`, um plugin do Vite) do Hugging Face, numa revisão fixa, e cada arquivo é conferido pelo tamanho e pelo SHA-256 (o build para se algo não conferir). Fica em `public/modelos/` (fora do git) e é servido pelo próprio site, em `/modelos/`, com cache de um ano (`vercel.json`). A CSP não mudou.
- **Guardado no aparelho:** o modelo e o motor (89,6 MB) ficam num cache próprio, `media-tools:modelos`, que as versões novas do site não apagam; quando o modelo mudar, os arquivos velhos saem. Sem espaço, a mensagem diz isso. O service worker não guarda uma segunda cópia (o pedido com `cache: 'no-store'` passa direto), não põe `/modelos/` na instalação e trata o motor, o Transformers.js e o Worker como motores pesados (`ON_DEMAND`).
- **Medido no computador (Chromium):** 8 s de fala em cerca de 5 s (contando abrir o modelo), 43 s em 13 s e 5 min 40 s em 99 s, ou seja, cerca de um terço do tempo da gravação. A memória da aba chega a 700 a 770 MB e fica estável numa gravação longa (medida a cada segundo nos 5 min 40 s: não cresce a cada janela). No celular falta medir (roteiro, itens 144 a 148).
- **Kit:** duas peças novas, que qualquer ferramenta pode usar: `confirm` (uma pergunta antes de começar, pelo `ConfirmDialog`) e etapas no progresso (`onProgress(valor, etapa)`: cada etapa com nome, anúncio e o próprio tempo que falta).
- **Créditos e privacidade:** em Licenças de código aberto, o Whisper (MIT), a versão do onnx-community (Apache 2.0), o Transformers.js (Apache 2.0, com o Jinja, MIT) e o ONNX Runtime (MIT), com os textos em `public/licencas/transcricao.txt`. A Política de privacidade (data: 05/12/2026) diz que nem o áudio nem o texto saem do aparelho e que o modelo fica guardado no navegador depois da confirmação.
- **Dependência:** `@huggingface/transformers` 4.3.2 (Apache 2.0), versão exata, que fixa o `onnxruntime-web`. Os pacotes de Node que vêm com ele (`onnxruntime-node`, `protobufjs`) não rodam scripts de instalação (`allowScripts`), e na Vercel a instalação pula o motor do Node (`ONNXRUNTIME_NODE_INSTALL=skip`). No site entram só o Transformers.js (121 KB comprimidos), o Worker (63 KB) e o motor em WebAssembly (2,3 MB comprimidos), baixados só por quem transcreve. `npm audit` sem vulnerabilidades.
- **Testes:** unitários das janelas e emendas, do silêncio, dos tempos, do SRT, do VTT e dos limites (`transcript.test.ts`), do download no build (`model-build.test.ts`) e da lista do que baixar (`model-store.test.ts`); no Chromium real, com o modelo de verdade, falas em português geradas pela voz do Windows (`scripts/generate-speech-fixtures.ps1`, em `tests/fixtures/audio/`; o teste confere palavras-chave, não o texto exato) em `transcribe-worker.test.tsx`; E2E (`transcribe.spec.ts`) no Chromium a 360, 768 e 1280 px e no Firefox: confirmar o download, transcrever, baixar e conferir TXT, SRT, VTT e ZIP, a segunda vez sem pergunta e sem baixar de novo, "Agora não", cancelar, a emenda entre janelas, arquivo inválido, gravação de mais de 2 horas, navegador sem suporte, axe, rolagem lateral e nenhum pedido para fora do site; no WebKit do Windows, a mensagem de navegador sem suporte. A ferramenta entrou no `kit-a11y.spec.ts`. Vitest completo: 1.683 testes. **E2E completo nos três navegadores** (05/12/2026): 2.530 testes em 33 min; 1.970 passaram, 556 foram pulados de propósito (quase todos no WebKit e no Firefox) e 4 falharam, todas em testes que ainda não conheciam a ferramenta nova: a página de licenças contava 6 textos, e agora são 7 (nas três larguras), e o teste de arquivo estragado em todas as ferramentas não respondia à pergunta de baixar o modelo (agora responde "sim" a qualquer pergunta antes de começar). Corrigidos, os dois passaram 20 de 20 sozinhos.
- **Memória:** antes de escrever o aviso, a memória foi medida a cada segundo numa gravação de 5 min 40 s, para saber se crescia a cada janela (o que tornaria impossível uma aula de 2 horas): não cresce. O aviso diz cerca de 700 MB, o valor medido (a primeira estimativa, 500 MB, era otimista).
- **Ficou de fora:** o "O que fazer com este arquivo?" de um vídeo não oferece a transcrição (o vídeo pode ser escolhido dentro dela); separar quem fala; outros modelos (só o base). Como os outros motores pesados, o código do Worker entra no cache no primeiro uso: depois de duas versões novas do site sem abrir a ferramenta com internet, ele precisa ser baixado de novo (o modelo continua guardado). *(Tudo isso foi resolvido em 07/12/2026: ver abaixo.)*

### Melhorias do Transcrever áudio (07/12/2026)

Pedido do usuário: "arrumar todos os problemas que foram encontrados" (o texto não separa quem fala; nomes, palavras raras e pontuação podem sair errados; em música ou barulho, o modelo às vezes escreve frases que ninguém disse). Depois de ver o que os sites profissionais fazem, ele aprovou as três melhorias que pedem download ("As três"), além das que não pedem.

- **Música e barulho ficam de fora:** um detector de fala (Silero VAD, 2,1 MB, sempre junto) diz, a cada 32 ms, se há voz. O que não é fala nem chega ao modelo, e uma frase que o modelo escreva onde não há fala é descartada. Medido: 10 minutos de música analisados em 13 s no computador. Testado com música sintética (nada é escrito) e com fala seguida de música (nada depois da fala).
- **Frases-fantasma e repetições:** créditos de legenda que o Whisper aprendeu de vídeos ("Legendas pela comunidade Amara.org") saem sempre; despedidas de vídeo ("Obrigado por assistir", "Inscreva-se") saem quando não há fala debaixo delas; a mesma sequência de palavras repetida 4 vezes ou mais em seguida vira uma vez só.
- **"Detectar sozinho" de verdade:** antes, por uma pendência da biblioteca, a opção escrevia em inglês. Agora o idioma é descoberto pela primeira fala (como o Whisper original faz) e vale para a gravação inteira; o resultado mostra "Idioma detectado".
- **Nomes e palavras difíceis** (campo opcional, até 300 letras, não guardado): a lista entra no modelo como se fosse o texto ouvido antes. Medido: Kwiatkowski e Guarapuava saíram certos (sem a lista, não), mas Wenceslau saiu "Vincenzo Lau": ajuda, não garante, e a tela diz isso.
- **Separar quem fala** (opcional, desligado por padrão, mais 7,8 MB): o pyannote segmentation 3.0 (MIT) diz quem fala em cada pedaço de 10 s, e o WeSpeaker ResNet34 (CC BY 4.0, com o crédito nas licenças) tira a "impressão" de cada voz; vozes parecidas viram a mesma pessoa. O texto ganha "Pessoa 1:", "Pessoa 2:", as legendas também (e a marca de voz do VTT), e o resultado mostra quantas pessoas. Testado com um diálogo de duas vozes do Windows. Deixa a transcrição cerca de 27% mais lenta e acerta mais com uma pessoa falando de cada vez.
- **Precisão alta** (opcional, Whisper small, 255,9 MB ao todo): erra menos, mas no computador leva cerca de 0,9 da duração da gravação (a normal, cerca de 0,3) e a aba chega a 1,1 a 1,4 GB (a normal, 700 a 880 MB). Os avisos dizem cerca de 1,4 GB e cerca de 800 MB.
- **Cada modelo só com a confirmação:** a janela passou a se chamar "Baixar os modelos de transcrição?" e diz quais faltam e o tamanho (91,7 MB no padrão; ligar "Separar quem fala" depois pede só os 7,8 MB que faltam).
- **Vídeo:** abrir um vídeo (no Início ou em Vídeos) oferece "Transcrever vídeo".
- **Versões novas do site:** o service worker passou a copiar, de uma versão para a outra, os motores pesados que a pessoa já usou (de todas as ferramentas, não só da transcrição): não são baixados de novo depois de duas versões. O teste de dois deploys confere.
- **Dependência:** o `onnxruntime-web` passou a ser declarado, na mesma versão exata que o Transformers.js fixa (uma cópia só; o detector de fala roda direto nele). Nada novo instalado. `npm audit`: nenhuma vulnerabilidade.
- **Conferido no primeiro deploy (07/12/2026):** o arquivo maior do Whisper small tem 156 MB, e a Vercel o serve inteiro (tamanho exato, 156.750.845 bytes; o começo e o fim chegam). O build da Vercel baixou e conferiu os modelos sem erro. O limite de 100 MB da Vercel vale só para envio pela linha de comando.

### O que a fase 8 vai fazer

Diagnóstico de 07/12/2026: 627 capturas (209 por largura, em 360, 768 e 1280 px) no build de produção, guardadas fora do git em `../fase-8/antes/`, com o roteiro em `../fase-8/script/capturas.mjs` e a lista completa em `../fase-8/relatorio.md` (cada problema com a captura, o defeito, a correção e a prioridade). Foram 2 problemas altos, 23 médios e 25 baixos. Não é um redesenho: preto, cinzas, um rosa, Inter e listas agrupadas ficam. Fora da fase 8 (dependem de decisão do usuário): "Usar em outra ferramenta" no resultado dos editores, remover fundo e ampliar com IA, e baixar vídeo por link. Pedido de 07/12/2026: fazer todas as partes, numa branch nova (`feat/fase-8-layout`), com as Skills `frontend-design` e `accessibility-review`, o E2E das telas mexidas a cada parte e o completo no fim.

1. **Peças comuns** (aparecem em todas as áreas):
   - `SegmentedControl`: o indicador desliza quando só a largura muda. Deve pular direto, e deslizar só quando a escolha muda.
   - Opção marcada em rosa cheio na grade de velocidade do Editar vídeo: deve ser igual às outras (fundo rosa claro).
   - `BottomSheet`:
     - título cortado no celular ("O que fazer com este arqui…");
     - no computador continua o painel de celular, encostado embaixo e com a alça;
     - a dica "Fechar" do X cobre o primeiro rótulo quando o painel abre pelo teclado.
   - Letra de 11 px nas abas do celular, abaixo do mínimo de 12 px.
2. **Início e navegação** (Início, categorias, menu, "O que fazer", "Outras ferramentas"):
   - no tablet, o "Abrir …" das categorias ocupa a largura toda;
   - blocos de "Usadas recentemente" desalinhados;
   - Utilitários com as 11 ferramentas em "Principais";
   - cartões de Vídeos com alturas diferentes;
   - item ímpar da grade de 2 colunas com dois tratamentos.
3. **Ferramentas simples A, um desenho só.** Converter, Comprimir e Melhorar imagem, o kit e as de vídeo desenham de três jeitos a mesma coisa. Fica um padrão para:
   - o título da lista ("1 arquivo", "Imagens", "Arquivo", "Vídeo"…);
   - o item do arquivo (linha única, pílulas empilhadas, pílulas que quebram);
   - o progresso ("Convertendo 1 de 1 0%" com a barra vazia);
   - o seletor de prévia ("Como ficou" × "Prévia", que quebra em 2 linhas no celular);
   - o cartão do resultado: nomes e conjuntos de botões, Metadados com botão cinza, Colagem sem o ✓;
   - a barra fixa do celular com 3 ou 4 botões empilhados;
   - as margens que não alinham.
4. **Ferramentas simples B, erros e textos:**
   - a prévia do Word com uma letra por linha no celular (alta);
   - erros:
     - "Formato não suportado" para arquivo estragado, com textos diferentes entre as famílias;
     - Colagem esconde o motivo na aba Fotos;
     - o erro do Código de barras e do ZIP sem cara de erro;
     - "Pronto para começar" vazio e mesmo com erro;
   - textos:
     - "Em violeta" no Criar GIF (a faixa é rosa);
     - "Prévia" como título onde não há prévia;
     - dois "Girar todas" no Organizar PDF;
     - botões apertados na pergunta do Transcrever;
     - pontuação da área de abrir;
     - "·" entre frases e "gif" minúsculo;
     - "Salvar tabela" como botão principal do Conversor de unidades.
5. **Ferramentas simples C, acabamento:**
   - botões das miniaturas do Organizar PDF;
   - círculo vazio e dois botões rosa no Gravar áudio;
   - texto da prévia vazia do QR Code e do Código de barras;
   - ícone e nome repetido no Metadados;
   - caixa de texto enorme em Senhas e Unidades;
   - porcentagem cortada no Extrair cores;
   - ícone minúsculo no resultado do Criar favicon.
6. **Editores:**
   - o "PDF pronto" esconde o Baixar embaixo da prévia, nas três larguras (alta);
   - no celular, o último grupo some da barra de baixo;
   - no tablet, o painel do grupo fica por cima da barra e das miniaturas, com pedaços aparecendo dos lados;
   - os botões de Páginas empilhados no Editar PDF;
   - dois botões rosa no Assinar;
   - o "T" com bolinha rosa no Editar vídeo;
   - velocidade em régua no áudio e em grade no vídeo;
   - "Trocar" que vira ícone de atualizar no celular.
7. **Páginas institucionais e fechamento:**
   - Licenças sem abertura e sem títulos;
   - página não encontrada pobre e encostada à esquerda no computador;
   - larguras de coluna diferentes;
   - capturas "depois" com o mesmo roteiro, comparação lado a lado e E2E completo.

**Feita em 07/12/2026 e aprovada pelo usuário no mesmo dia**, na branch `feat/fase-8-layout`. As regras que saíram dela estão em `docs/design-system.md`, "Regras do acabamento". Não eram defeito: N6 e N8 (medidos na página, os blocos já têm a mesma altura; só o texto de dentro quebra diferente) e o botão cinza do Metadados (o mouse parado em cima na captura). E8 ficou como está, com o motivo no design-system: o vídeo só grava 8 velocidades, e o áudio aceita qualquer valor. Capturas "depois" em 360 px das telas mexidas, em `../fase-8/depois/`. E2E completo: 1980 passaram e 565 foram pulados de propósito; das 5 falhas, 4 eram um teste que procurava o texto antigo de um item ("Pede senha", hoje na mesma linha do tipo e do tamanho) e 1 foi lentidão (o download dos modelos do Transcrever com outros testes rodando juntos); repetidos, passaram. Sem teste em aparelho real.

### Testes que provam que nada se perdeu

- Um teste percorre as 89 ferramentas antigas e confere que cada uma tem destino (editor e painel) e que o endereço antigo chega lá.
- Os testes E2E atuais de arquivo (formato real, medidas, pixels, pacotes copiados) são **levados** para os editores, não apagados.
- Por editor: várias operações juntas numa exportação só, desfazer e refazer, cancelar, arquivo inválido, 360, 768 e 1280 px, axe e nenhum erro no console.
- Aparelhos reais: `docs/roteiro-teste-aparelhos.md` é atualizado, mas o teste em si precisa ser feito por você.

## 8. Decisões pendentes

1. **Transcrever áudio. Decidido em 05/12/2026:** seguir com a fase 7 usando o Whisper no próprio aparelho, gratuito, sem enviar o áudio a nenhum servidor (opção a). A API paga continua descartada (01/12/2026: nada pago). A proposta da fase 7 foi aprovada no mesmo dia: Transformers.js 4.3.2; só o modelo Whisper base, compactado em 8 bits (cerca de 80 MB); o modelo baixado no build, do Hugging Face, numa revisão fixa e conferido pelo SHA-256, fora do repositório (sem Git LFS); gravações de até 2 horas. Pronta em 05/12/2026 (ver "O que a fase 7 deixou pronto").
2. **Branch.** Recomendado: `feat/editores`, a partir da `main`, sem commits até você pedir.
