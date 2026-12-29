# Roteiro de teste em aparelhos reais

Os testes automáticos rodam no Chromium, no Firefox e no WebKit do Windows, com o celular **simulado**. Ficam de fora o Safari de verdade, o seletor de fotos, a galeria, a memória de um celular, o toque real e os vídeos gravados pela câmera (HEVC no iPhone). Este roteiro cobre esses pontos em cerca de 90 minutos por aparelho (mais a transcrição do som longo, se você fizer o item 148). Faça em pelo menos um iPhone (Safari) e um Android (Chrome).

## 1. Abrir o site no celular

**A. Prévia na Vercel (recomendado).** O endereço é https, e só assim funcionam o botão "Salvar na galeria" e a instalação como app. Exige publicar a branch: um push para o GitHub ligado à Vercel ou `npx vercel` na pasta do projeto.

**B. Rede local, sem publicar.** No computador, rode `npm run build` e depois `npm run preview -- --host`. O terminal mostra `Network: http://192.168.x.x:4173`. Abra esse endereço no celular conectado ao mesmo Wi-Fi. Se o Windows perguntar, permita o Node na rede privada.
Limite: por ser http, "Salvar na galeria" não aparece e o app não pode ser instalado. O resto funciona.

## 2. Separe na galeria

- 5 fotos da câmera, uma delas tirada com o celular em pé.
- Um print de tela.
- Uma foto na resolução máxima da câmera, se houver: 48 MP no iPhone Pro, 50 MP em muitos Android.
- Um vídeo curto da câmera (10 a 20 s), gravado com o celular em pé, com som.
- Um vídeo de 1 a 3 minutos, para medir o tempo de recodificar.
- Uma gravação de voz de 1 a 5 minutos (gravador do celular ou áudio do WhatsApp salvo), com pausas e algum barulho de fundo, uma música e um som longo (uns 30 minutos: uma aula ou um podcast baixado). Para a transcrição, também uma conversa de duas pessoas (1 a 3 minutos, gravada no celular, uma falando de cada vez).

## 3. Checklist

Marque ✔ ou ✘ e anote o que estranhar.

**Converter** (`/imagens/converter`)

1. A página abre sem o aviso de navegador sem os recursos necessários.
2. "Selecionar imagens" abre o seletor do sistema. Escolha 1 foto da galeria. No iPhone, a foto HEIC chega como JPG e é aceita.
3. A prévia aparece. Converta para PNG e baixe. Anote onde o arquivo foi parar: no iPhone, app Arquivos › Transferências; no Android, pasta Download.
4. A foto tirada em pé continua em pé no resultado.
5. WEBP: no iPhone, a opção fica desativada com explicação. No Android, gera um `.webp`.
6. Converta a mesma foto para PDF e abra o arquivo baixado: ele abre no leitor do aparelho, com a foto inteira na página.
7. Selecione as 5 fotos de uma vez, converta e toque em "Baixar todas (.zip)". O ZIP abre no aparelho.
8. Só no endereço https: "Salvar na galeria" abre a folha de compartilhamento, e a imagem salva aparece na galeria.
9. Foto grande: anote o tempo até a prévia e o tempo da conversão. A página não pode recarregar sozinha nem travar. Toque em "Cancelar" no meio de uma conversão; depois, converta de novo.

**Comprimir** (`/imagens/comprimir`)

10. Foto da câmera no nível Média: antes de processar, "Esta foto" mostra o tamanho que o arquivo terá; depois, o resultado tem esse tamanho.
11. Print de tela (PNG): no Android, sai em WEBP menor. No iPhone, sai em JPG.
12. Comprima de novo um arquivo que já foi comprimido: aparece "Já estava otimizada: mantida a original".

**Editar imagem** (`/imagens/editar`; era Redimensionar, Girar, Recortar, Texto, Marca d'água, Bordas, Ocultar, Ajustar cores e Redes sociais, e os endereços antigos levam para cá)

13. Abra uma foto da câmera e, em Recorte e tamanho › Tamanho, escolha "Em porcentagem" (50%): as medidas do arquivo aparecem antes de exportar. Exporte: o arquivo tem metade da largura e da altura. Anote o tempo.
14. A foto tirada em pé continua em pé, com a largura menor que a altura.
15. Abra 5 fotos de uma vez. Em "Em pixels", com o cadeado fechado, preencha só a largura com 1080 e exporte: sai um ZIP com todas em 1080 px de largura, sem deformar. Uma que já seja mais estreita sai como era, com o aviso.
16. Foto grande (24 MP ou mais): mexa em Exposição arrastando o controle. A prévia acompanha o dedo? Exporte e anote o tempo. Se faltar memória, a mensagem explica.
17. Em "Recorte e giro", toque em "Direita": a prévia gira na hora. A foto exportada aparece girada na galeria e em outros apps.
18. Uma selfie espelhada: "Horizontal" desfaz o espelho, e o texto que aparecer na foto fica legível. Com 5 fotos e "Todas as fotos", todas giram; com "Só esta", só a da tela.
19. Abra Recorte e tamanho, escolha 1:1 e arraste um canto com o dedo: a área muda e a tela não rola junto. Toque em "Voltar", na barra: a foto aparece quadrada.
20. Em Texto e elementos, adicione um texto, escreva na própria foto e arraste-o com o dedo; puxe a alça para aumentar. Adicione uma seta e mova as pontas. Toque em "Desenhar" e desenhe com o dedo.
21. Em Privacidade, arraste sobre um rosto: a área fica escondida. Depois recorte e gire: a tarja continua sobre o rosto, e no arquivo também.
22. Ponha um filtro, cantos redondos e uma marca d'água, toque em "Original" (o olho) e volte, desfaça dois passos e refaça um. Exporte: tudo sai junto, numa vez só. Ao voltar sem exportar, a tela pede confirmação.

**Editar vídeo** (`/videos/editar`; era o Cortar trecho, e o endereço antigo `/videos/cortar` leva para cá)

23. "Selecionar vídeo" abre a galeria. Escolha o vídeo curto: o player mostra o vídeo, a linha técnica traz formato, medidas, duração e tamanho, e a barra embaixo ganha miniaturas do vídeo em alguns segundos. Anote se apareceu aviso de que este navegador não refaz o vídeo (HEVC num navegador que não o lê).
24. Arraste a barra com o dedo: o vídeo passa por baixo da linha branca, e o player mostra o quadro daquele ponto. Os botões − e + de zoom deixam a barra mais curta ou mais longa.
25. Toque no vídeo na barra: ele fica marcado em violeta, com as alças ‹ e › nas pontas. Arraste a alça ‹ até uns 3 s e a › até uns 8 s (o player mostra o quadro de cada alça) e toque em "Excluir": a parte some da barra na hora, e "Tocar" mostra o vídeo já sem ela. Salve e baixe: o vídeo não mostra nada da parte excluída, o som acompanha a imagem depois da emenda e não há estalo forte. Anote o tempo.
26. "Desfazer" traz a parte de volta e "Refazer" a tira de novo. "Dividir" (opcional) corta o vídeo em dois pedaços no ponto da linha branca: toque num deles e em "Excluir" para tirar o pedaço inteiro.
27. Vídeo longo: exclua uma parte, salve, anote o tempo e toque em "Cancelar" no meio de uma segunda tentativa; a página volta à edição, do jeito que estava.
28. Só tirar o começo (divida e exclua o primeiro pedaço): salvar termina rápido quando o corte cai num ponto-chave do vídeo, e o resultado continua em pé na galeria, com som.

**Recortar vídeo** (hoje no Editar vídeo, grupo Enquadramento; `/videos/recortar` leva para lá)

29. Abra o vídeo curto no Editar vídeo e o grupo Enquadramento: no computador, a área aparece sobre o vídeo, e os cantos se arrastam; no celular, a janela do grupo cobre o vídeo, e o recorte é pelos campos e pelas proporções. A barra embaixo leva a outras partes do vídeo.
30. Escolha 9:16 (ou 16:9, se o vídeo estiver deitado), exporte e baixe: o vídeo sai com só a área escolhida, em pé, com som. Anote o tempo.

**Comprimir vídeo** (`/videos/comprimir`)

31. Abra o vídeo longo da câmera: aparecem a resolução final e o tamanho estimado de cada nível. Comprima no nível Média e baixe: anote o tamanho antes e depois, o tempo e se a qualidade continua boa na tela do celular.
32. No nível Forte, o vídeo sai em até 720p. Envie o resultado pelo WhatsApp e confira que ele abre e toca com som.

**Ver como ficou** (todas as ferramentas)

33. Depois de processar uma foto e um vídeo, a prévia mostra "Como ficou". Toque em "Original" para comparar e em "Ver como ficou" (no painel do resultado) para voltar. Num lote de fotos, o botão de olho de cada uma abre a comparação.

**Uso geral**

34. Os botões são fáceis de tocar, e a ação principal fica no rodapé, ao alcance do polegar. Com o celular em pé e deitado, nada fica cortado nem obriga a rolar para o lado. Nos campos de pixels e de recorte, abre o teclado numérico.
35. Opcional: com o VoiceOver ou o TalkBack ligado, o fim da conversão é anunciado ("Imagem convertida. Pronta para baixar."), cada toque em girar ou espelhar diz como a imagem ficou, e a área de recorte e os cantos têm nomes em português. No Editar vídeo, "Dividir" e "Excluir" anunciam o que aconteceu, e as alças dizem o tempo da ponta.
36. Opcional, só no endereço https, instale o app pelo menu do site: os três pontos no canto do cabeçalho › "Instalar o app". No Android (Chrome), abre o pedido de instalação do próprio Chrome. No iPhone, aparecem as instruções: Compartilhar › Adicionar à Tela de Início. Aberto pelo ícone, o app aparece sem a barra do navegador e com o ícone certo, e o menu não mostra mais "Instalar o app".

**Extrair áudio** (hoje a saída "Apenas áudio" do Converter vídeo; `/videos/extrair-audio` leva para lá; itens novos, no fim para não mudar a numeração acima)

37. Abra o vídeo curto da câmera: o formato já vem em M4A, com "Cópia exata do som do vídeo". Extraia: termina quase na hora. Toque no player de "Como ficou" e ouça o som. Baixe e abra o `.m4a` no app de música ou de arquivos do aparelho, e envie pelo WhatsApp.
38. Com o mesmo vídeo, toque em "Alterar opções", escolha MP3 e extraia. Anote o tempo com o vídeo longo. O `.mp3` baixado toca no aparelho.
39. Escolha um vídeo sem som (uma gravação de tela sem áudio, por exemplo): aparece "Este vídeo não tem som" e o botão fica desligado.

**Mudar resolução** (hoje o modo Resolução do Comprimir vídeo; `/videos/resolucao` leva para lá; itens novos, no fim para não mudar a numeração acima)

40. Abra o vídeo curto da câmera, gravado em pé: as resoluções iguais ou maiores que a do vídeo aparecem desligadas, com a explicação de que só dá para diminuir. Escolha 720p, mude e baixe: o vídeo continua em pé, sem esticar, com som, e a galeria mostra 720 de largura. Anote o tempo.
41. Com o vídeo longo, escolha 480p: anote o tempo e o tamanho antes e depois.

**Converter vídeo** (`/videos/converter`; itens novos, no fim para não mudar a numeração acima)

42. No iPhone, abra o vídeo curto da câmera (MOV): MP4 já vem marcado e aparece "Vídeo HEVC (do iPhone)" com "Compatível" e "Rápido". Em "Compatível", converta, anote o tempo e baixe: o `.mp4` toca no iPhone, em pé e com som. Se puder, abra também num computador com Windows.
43. Com o mesmo vídeo, escolha "Rápido": termina quase na hora. O `.mp4` toca no iPhone. Anote se ele toca num computador com Windows ou num Android (pode não tocar: é o aviso da opção).
44. No Android, abra o vídeo curto da câmera (MP4): MOV já vem marcado e diz "Só troca o formato do arquivo". Converta: termina quase na hora. Depois escolha WEBM, converta e anote o tempo com o vídeo longo. O `.webm` toca no aparelho, em pé e com som.

**Criar GIF** (`/videos/gif`; itens novos, no fim para não mudar a numeração acima)

45. Abra o vídeo curto da câmera, gravado em pé: ele aparece sobre a própria cor, e o trecho já vem marcado. Puxe as pontas roxas do filme para escolher uns 3 segundos (a prévia mostra o quadro da ponta e, ao soltar, repete o trecho). Deixe Tamanho em Médio e Fluidez em Normal e crie o GIF. Anote o tempo e o tamanho. O GIF aparece animado e em pé; o botão de pausar para e reproduz a animação.
46. Baixe o `.gif`, abra na galeria ou no app de arquivos e envie pelo WhatsApp: ele anima e repete sem parar.
47. Com o vídeo longo, puxe uma ponta até o limite: o trecho para em 15 segundos. Arraste a linha fina embaixo do filme: o trecho vai a outro ponto do vídeo. Toque em Trecho e digite um fim com mais de 15 segundos: aparece o aviso, e tocar em "Criar GIF" leva ao campo do fim.

**Visual novo** (redesenho de 24/11/2026; itens novos, no fim para não mudar a numeração acima)

48. Abra o site: aparece a logo nova (lâminas de câmera brancas num quadrado violeta e rosa). No celular, as abas Início, Imagens e Vídeos ficam embaixo, e os três pontos no canto do cabeçalho abrem "Instalar o app" e "Sobre o Moldak"; no computador ou no tablet, as abas ficam numa barra à esquerda, e o Sobre, no rodapé. Se o app já estiver instalado na tela inicial, o ícone novo pode demorar a aparecer: o aparelho guarda o antigo por um tempo (desinstalar e instalar de novo resolve).
49. No Início, toque em "Abrir foto, vídeo ou PDF" e escolha uma foto: aparece "O que fazer com [nome da foto]?" com as ferramentas de imagem. Toque em "Comprimir imagem": a ferramenta já abre com a foto, sem escolher de novo.
50. Volte ao Início e abra um vídeo: aparecem as 4 ferramentas de vídeo (Editar, Comprimir, Converter e Criar GIF). "Editar vídeo" abre com o vídeo.
51. No Início, escolha 3 fotos de uma vez: aparece "O que fazer com as 3 imagens?". Em "Converter imagem", as 3 estão na lista.
52. Numa ferramenta de imagem com fotos abertas, use a fileira de ferramentas do alto (Converter, Comprimir): ao trocar, as fotos continuam abertas. Com várias fotos, toque na miniatura de uma delas: ela aparece grande.
53. Numa ferramenta de vídeo com um vídeo aberto, troque de ferramenta (por exemplo, Editar, depois GIF, depois Converter): o vídeo continua aberto em cada uma.
54. Gire o celular (paisagem) e, se tiver, abra num tablet ou computador: a barra lateral aparece à esquerda e nada fica cortado para os lados.

### Criar colagem (Imagens)

55. Em Imagens, abra "Criar colagem" e escolha 4 fotos da galeria: a colagem aparece já montada em grade, com as 4 na ordem escolhida. Em Layout, troque de modelo e de proporção (1:1, 4:5, 9:16...): a prévia muda na hora.
56. Toque numa foto: ela ganha contorno rosa e o símbolo de troca no meio. Toque em outra: as duas trocam de lugar na hora. Arraste uma foto dentro do espaço dela: o enquadramento acompanha o dedo.
57. Em Borda, mude a espessura, os cantos e a cor (inclusive "Outra cor", que abre o seletor do aparelho). Crie a colagem, confira em "Como ficou" e baixe: a foto na galeria é igual à prévia. Anote o tempo e o tamanho do arquivo.
58. Em Estilo, escolha "Livre": as fotos aparecem espalhadas, com moldura branca e sombra. Arraste uma foto, use a alça do canto para girar e aumentar e, se der, dois dedos na foto. Crie e baixe: o arquivo é igual à prévia.
59. Com uma foto só, aparece "Falta pelo menos mais uma foto" e o botão de criar fica desligado. Com 10 fotos, a 10ª fica de fora com aviso.

### Texto no Editar vídeo

60. Abra um vídeo em Editar vídeo e toque no "T": aparece um texto no meio do vídeo e o campo para escrever (o teclado abre). Escreva uma frase com acentos: ela aparece no vídeo enquanto você escreve.
61. Em Estilo, experimente vários (Tarja, Neon, Bolha, Retrô...) e, em Cor, algumas cores: o vídeo muda na hora. Em Fonte, troque entre Cursiva, Máquina, Caneta e as outras. Em Ajustes, aumente o tamanho. Arraste o texto no vídeo para outro lugar.
62. Na barra, embaixo das miniaturas, aparece o bloco do texto: arraste as alças das pontas para o texto aparecer por menos tempo. Toque em Tocar: o texto aparece e some nos pontos certos.
63. Salve, confira em "Como ficou" e baixe: no vídeo salvo, o texto aparece no mesmo lugar, com o mesmo estilo e no mesmo tempo. Num vídeo gravado em pé, o texto sai em pé. Anote o tempo de salvar.

### Efeitos no Editar vídeo

64. Abra um vídeo em Editar vídeo e toque em Efeitos. Em Filtros, toque em vários (Vívido, P&B, Vintage, Cinema...): o vídeo muda de cor na hora, e as miniaturas mostram o quadro do ponto da linha com cada filtro. Diminua a Força do filtro: o efeito fica mais leve.
65. Em Ajustes, mexa em Brilho, Contraste, Saturação e Temperatura: o vídeo muda enquanto você arrasta. Toque duas vezes num controle: ele volta ao zero. Toque em Desfazer: o último controle mexido volta de uma vez.
66. No grupo Velocidade (era o "Velocidade" dos Efeitos), com "O vídeo todo", escolha 2× e toque em Tocar: o vídeo anda duas vezes mais rápido, e o som também, sem ficar com voz fina. Escolha 0,5×: anda devagar, sem voz grossa.
67. Com um filtro, um texto e 2×, salve, confira em "Como ficou" e baixe: o vídeo salvo tem as mesmas cores da prévia (o texto na cor dele, sem o filtro), dura a metade e o som acompanha a imagem até o fim. Anote o tempo de salvar e se a prévia ficou lenta ou travando com o filtro.

### Sem internet (só no endereço https; não há aviso na interface)

68. Abra o site com internet, espere alguns segundos e feche. Ligue o modo avião e abra de novo, pelo navegador e pelo ícone do app instalado: o Início aparece normalmente.
69. Ainda no modo avião, converta uma foto em Converter imagem, corte um vídeo em Editar vídeo e extraia o som de um vídeo em MP3: tudo funciona e baixa como com internet. Anote qualquer tela em branco ou mensagem de erro.
70. Depois de uma publicação nova do site, abra o app com internet, feche e abra de novo: a versão nova aparece (o número em Sobre muda, se a versão tiver mudado).

### PDF para Word (hoje no Converter PDF)

Separe no aparelho: um PDF feito no Word ou no Google Docs (contrato, trabalho), um PDF com tabela e um PDF escaneado (foto de papel).

71. No Início, toque em "Abrir arquivo" e escolha o PDF feito no Word: aparece "O que fazer com este arquivo?" com "Converter PDF". Toque nele: a ferramenta abre com o PDF, o número de páginas e a primeira página, já em "Converter para: Word".
72. Toque em "Converter para Word". Em "Como ficou", confira o texto, os títulos, as listas e as tabelas; toque em "Original" para comparar. Anote o tempo e o número de páginas.
73. Baixe e abra o arquivo no app do Word (ou no Word do computador): o texto é editável (apague e escreva no meio de um parágrafo; o texto se ajeita), as tabelas são tabelas e as listas são listas. Anote o que saiu diferente do PDF.
74. Converta o PDF com tabela: mude um valor numa célula, no Word, e confira se as colunas continuam alinhadas.
75. Escolha o PDF escaneado: a ferramenta explica que ele não tem texto e que o caminho é o OCR, o botão do Word fica indisponível, e nada trava. Escolha PowerPoint: o botão volta.
76. Com um PDF de muitas páginas, toque em "Converter para Word" e depois em Voltar: o app pergunta "Parar o processamento?". Toque em "Sair e cancelar": volta ao Início. **No iPhone, anote se a página recarregar sozinha ou fechar** (o navegador de teste parecido com o Safari cai ao voltar com a animação de troca de tela).

### Melhorar, Comprimir e Converter imagem (fase 2 da reestruturação, 01/12/2026)

77. **Melhorar imagem** (`/imagens/melhorar`; era Ampliar e Melhorar nitidez, e os endereços antigos levam para cá): abra uma foto tirada no escuro, escolha "Cálculo" (no celular, já é) e, em Ajustes, "Manuais"; zere a Nitidez e coloque Reduzir ruído em 50%. Em "Antes e depois em tamanho real", o grão do "Depois" some e os contornos ficam. Toque num rosto na foto de cima: o detalhe passa para lá; arraste a marca com o dedo: ela acompanha, e a página não rola junto. Anote o tempo até o detalhe aparecer.
78. Ligue também a Nitidez e o tamanho 2×, ainda em "Cálculo", toque em Melhorar e baixe: sai uma foto só, com tudo junto e o dobro das medidas. Anote o tempo. Com uma foto de 24 MP ou mais, escolha 4×: a tela explica que passaria de 268 megapixels, o máximo que um navegador desenha.
79. **Comprimir imagem**: escolha Livre e arraste a Qualidade até o fim, para os dois lados: o tamanho de "Esta foto" e o "Depois" mudam pouco depois de soltar, e a tela não trava. Anote se o celular esquenta ou a página recarrega sozinha com uma foto de 48 ou 50 MP.
80. Comprimir › Para sites (o endereço antigo `/imagens/otimizar-web` abre direto nele): a foto da câmera sai com 1600 px no maior lado. No Android, em WEBP; no iPhone, em JPG, com a explicação.
81. **Converter imagem**: abra uma foto HEIC vinda do iPhone (no Android ou no computador): o formato sugerido é JPG, e a linha técnica diz HEIC. Anote o tempo até a prévia.
82. Abra um arquivo TIFF (de um escâner ou programa de edição) em Converter e em Editar imagem: ele aparece com as cores certas. Um TIFF de várias páginas avisa que só a primeira é usada.

### Editar áudio (fase 3 da reestruturação, 02/12/2026)

83. Abra a gravação de voz em **Editar áudio** (`/audio/editar`; os endereços antigos de Cortar, Juntar, Dividir, Volume, Velocidade, Remover silêncio e Reduzir ruído levam para cá): a onda aparece. Toque em Ouvir: o som toca. **No iPhone, teste também com a chave do silencioso ligada** e anote se toca.
84. Arraste as alças com o dedo para marcar um trecho e toque em "Ouvir o trecho". Toque em "Tirar o trecho": a parte fica vermelha na onda. Marque e tire outra parte. Ouça desde o começo: as duas partes são puladas, sem estalo. Toque em Desfazer e Refazer.
85. Toque e arraste na régua embaixo da onda: o som passa a tocar dali. Aproxime a onda (lupa com +) e role com o dedo; as alças continuam fáceis de pegar.
86. Em Limpeza, ligue "Reduzir ruído" e "Tirar as pausas longas": o texto diz quantas pausas saem, e elas aparecem em amarelo. Ouça: o barulho de fundo diminui e as pausas ficam curtas. Toque no olho (Original) para comparar com o som de antes.
87. Em Volume, escolha Nivelar; em Velocidade, 1,5×. Toque em Exportar, escolha MP3 e exporte: anote o tempo. Baixe e ouça no player do aparelho: é o mesmo som que se ouviu antes de exportar.
88. Toque em Adicionar e escolha a música: aparecem dois sons na faixa de baixo. Em Cortes › Juntar, ponha uma pausa de 1 s e mude a ordem com as setas; exporte: sai um arquivo só, na ordem escolhida. Escolha "Um para cada" e exporte: sai um ZIP com os dois.
89. Em Cortes › Dividir, escolha "A cada tantos segundos" com 30 s e exporte: sai um ZIP com as partes. Abra uma delas no aparelho.
90. Abra o som longo e exporte em WAV; toque em Cancelar no meio: para sem travar. Exporte de novo até o fim e anote o tempo e se a página recarregou sozinha.

### Editar e Organizar PDF (fase 4 da reestruturação, 03/12/2026)

Separe no aparelho: um PDF de várias páginas (um contrato), um PDF com campos para preencher (uma ficha de inscrição) e um segundo PDF qualquer.

91. Abra o contrato em **Editar PDF** (`/documentos/editar`; os endereços antigos de Preencher formulário, Numerar, Cabeçalho e rodapé e Marca d'água levam para cá): a página aparece, com as miniaturas embaixo. Toque na miniatura da página 2: ela aparece grande.
92. Em Inserir, toque em "Adicionar texto" e escreva: o texto aparece na página. Com o dedo, arraste o texto para outro lugar e aumente pela bolinha do canto. Num texto curto, arrastar pelo meio move (não muda o tamanho).
93. Ponha uma seta e mude a Direção para a seta que desce para a esquerda: a ponta muda de canto na página. Em Marcar, toque em Desenhar e faça um risco com o dedo: a página não rola junto.
94. Em Assinar, desenhe a assinatura com o dedo e ponha na página; arraste até a linha de assinatura. Pelo **Inserir imagem de assinatura**, o editor já abre nesse grupo. Puxe a bolinha do meio de um lado: a assinatura estica só para aquele lado. Em Digitar, escreva o nome, escolha uma letra e coloque na página; depois troque a letra em "Letra": o lugar e o tamanho continuam.
95. Em Páginas, gire a página 1, duplique-a e exclua a última. Em "Em todas as páginas", ligue os números e a marca d'água. Toque em Desfazer até voltar ao começo e em Refazer até o fim.
96. Toque em Exportar e anote o tempo. Baixe e abra no leitor de PDF do aparelho: o texto, a seta, o desenho, a assinatura, o giro, os números e a marca d'água estão lá, nas páginas certas.
97. Abra a ficha: o grupo Formulário mostra os campos. Preencha, exporte e abra no leitor do aparelho: as respostas aparecem e os campos continuam editáveis. Ligue "Travar as respostas" e exporte de novo: os campos viram texto fixo.
98. Com um PDF de 100 páginas ou mais, ligue a marca d'água, exporte e toque em Cancelar no meio: para sem travar. Exporte até o fim e anote o tempo e se a página recarregou sozinha.
99. **Juntar PDF** (`/documentos/organizar?modo=unir`; os endereços antigos de Unir, Dividir, Extrair, Excluir e Girar abrem o modo certo): abra os dois PDFs e arraste uma página pela alça, com o dedo, para outro lugar. Baixe e abra: as páginas estão na ordem do quadro.
100. Escolha "Dividir em vários PDFs" e "Ao meio": sai um ZIP com duas partes. Em "Extrair páginas", toque em duas miniaturas e baixe: sai um PDF só com elas.

### Converter, Proteger, OCR e Comprimir PDF (fase 4 da reestruturação, parte 2, 03/12/2026)

Separe no aparelho, além dos PDFs de cima: um documento do Word (.docx), uma planilha do Excel (.xlsx), uma apresentação do PowerPoint (.pptx) e um PDF com fotos (um catálogo ou um relatório com imagens).

101. **Converter PDF** (`/documentos/converter`; os endereços antigos de PDF para Word, Excel, PowerPoint e imagem e de Word, Excel, PowerPoint e imagens para PDF abrem o destino certo): abra o PDF com tabela, escolha Excel e "Uma aba por página"; converta e abra no app do Excel: os números são números. Depois, em "Converter para", escolha Imagem, PNG e "Impressão", escreva "1-2" em Páginas: sai um ZIP com duas imagens.
102. Abra o .docx no Converter PDF (pelo "Abrir arquivo" do Início também): só aparece a conversão para PDF. Converta e abra o PDF: o texto está lá, e dá para selecioná-lo. Faça o mesmo com a planilha (ligue "Linhas de grade") e com a apresentação.
103. Em **PDF e documentos**, toque em "Imagens para PDF" e escolha três fotos: o Converter PDF abre com elas. Mude a ordem, escolha A4 e uma margem, toque em "Criar PDF" e abra: as fotos estão na ordem e em pé.
104. **Proteger PDF** (`/documentos/proteger`): escolha uma senha, repita, ligue "Limitar impressão e edição" e baixe. Abra no leitor do aparelho: ele pede a senha. Volte ao Proteger com o arquivo protegido: a tela passa sozinha para Desbloquear. Escreva a senha, confirme a autorização e baixe: o PDF abre sem senha.
105. **OCR e extrair conteúdo** (`/documentos/ocr`; os endereços antigos de Escaneado para Word e Extrair texto, imagens e tabelas abrem o modo certo): com o PDF escaneado, escolha "PDF pesquisável" e anote o tempo (na primeira vez, o reconhecedor de uns 4 MB é baixado). Abra o PDF que sai e procure uma palavra: ela é encontrada.
106. Escolha "Escaneado para Word" com o mesmo PDF e abra o .docx: o texto é editável. Tire duas fotos de uma folha impressa e abra as duas no OCR: as opções de extrair ficam desligadas, com o motivo; "PDF pesquisável" funciona com as fotos.
107. Com o PDF com fotos, escolha "Extrair imagens" (a partir de 64 px) e abra o ZIP: as fotos estão lá. Com o PDF com tabela, "Extrair tabelas": o CSV abre no Excel com as colunas separadas.
108. **Comprimir PDF**: com o PDF com fotos, escolha Forte e comprima. Em "Antes e depois na resolução de impressão", toque numa foto da página e arraste a marca com o dedo: os dois pedaços mudam juntos, e a página não rola junto. Toque em "Próxima página". Anote o tempo até o detalhe aparecer e se a página recarregou sozinha.

### Comprimir e Converter vídeo (fase 5 da reestruturação, parte 1, 04/12/2026)

Separe no aparelho, além dos vídeos de cima: se conseguir, um vídeo .mkv (de um computador ou baixado de um site; o celular não grava MKV).

109. **Comprimir vídeo** (`/videos/comprimir`): abra o vídeo longo. Em "Modo" aparecem Nível, Até X MB, Resolução e Avançado, em duas linhas, sem cortar nada. Em "Até X MB", toque em WhatsApp: aparecem o limite (64 MB), a resolução final e o tamanho estimado. Comprima, baixe e envie pelo WhatsApp: abre e toca com som.
110. No modo **Resolução** (o endereço antigo `/videos/resolucao` abre aqui), com o vídeo curto gravado em pé: as resoluções iguais ou maiores aparecem desligadas, com a explicação. Escolha 480p e toque em "Mudar resolução": o vídeo sai em pé, sem esticar, com som.
111. No modo **Avançado** (o endereço antigo `/videos/fps` abre aqui): aparece "Original: … quadros por segundo e … kbit/s". Escolha 15 e toque em "Aplicar": o vídeo dura o mesmo, o som acompanha a imagem, e o arquivo fica menor. Ligue "Escolher a taxa de bits" e escreva 1000: anote o "Cerca de" e o tamanho real.
112. **Converter vídeo** (`/videos/converter`): em "Saída", escolha "Apenas áudio" (o endereço antigo `/videos/extrair-audio` abre já nela). Com o vídeo curto, M4A vem marcado e termina quase na hora; em MP3, anote o tempo com o vídeo longo. Os dois tocam no aparelho. Na tela vazia, tocar em "MP3" (em "Salvar só o som em") já deixa tudo escolhido para o próximo vídeo.
113. **MKV**: abra o vídeo .mkv pelo "Abrir" do Início: o "O que fazer com este arquivo?" mostra as quatro ferramentas de vídeo (o Editar vídeo, desde a parte 3). Converta para MP4: o resultado toca no aparelho. Depois converta um vídeo do celular para MKV e anote se o aparelho o abre (no iPhone, em geral só com um app como o VLC: é o aviso da tela).
114. Abra o mesmo .mkv no Editar vídeo: ele abre (até a parte 3, era recusado; ver o item 136).

### Editar vídeo: Edição, Velocidade e Áudio (fase 5 da reestruturação, parte 2, 04/12/2026)

Dividir vídeo, Mudar velocidade, Ao contrário, Congelar quadro, Remover áudio, Adicionar ou trocar áudio e Silenciar trechos viraram partes do Editar vídeo; os endereços antigos (`/videos/dividir`, `/videos/velocidade`, `/videos/ao-contrario`, `/videos/congelar`, `/videos/remover-audio`, `/videos/trocar-audio`, `/videos/silenciar`) abrem o Editar vídeo no grupo certo. Separe também uma música curta (MP3 ou M4A) no aparelho. Use o vídeo curto da câmera, com som.

115. Abra `/videos/silenciar` no navegador: abre o Editar vídeo, e, depois de escolher o vídeo, o grupo Áudio já vem aberto. No celular, os grupos (Edição, Velocidade, Áudio, Texto e legendas, Efeitos, Enquadramento) abrem numa janela que sobe de baixo; no computador, ficam em abas ao lado do vídeo.
116. **Ao contrário**: toque no vídeo na barra para marcá-lo, abra o grupo Edição e ligue "Ao contrário". Em poucos segundos, "Tocar" mostra o vídeo de trás para a frente, com o som invertido. Anote quanto tempo levou para a prévia ficar pronta.
117. **Congelar**: desligue o Ao contrário, ponha a linha branca no meio do vídeo e toque em "Congelar": aparece um pedaço novo (o quadro parado) e o vídeo fica 3 s mais longo. Marque esse pedaço e mude o "Tempo parado" para 5 s. Toque em Tocar: a imagem para ali, em silêncio, e depois segue.
118. **Velocidade de um pedaço**: divida o vídeo em dois ("Dividir"), marque o segundo pedaço, abra o grupo Velocidade, escolha "Pedaço marcado" e 2×. Toque em Tocar: só o segundo pedaço anda rápido, com o som junto e sem voz fina.
119. Toque em "Exportar": a janela mostra o que será feito e "Exportar" grava. Confira o vídeo em "Como ficou" e baixe: congela onde devia, o segundo pedaço anda rápido, e o som acompanha a imagem até o fim. Anote o tempo. Feche a janela e toque em Desfazer algumas vezes: cada mudança volta, uma por vez.
120. **Tirar o som**: abra o grupo Áudio e ligue "Tirar o som do vídeo". Exporte: termina quase na hora (a imagem é copiada), e o vídeo baixado não tem som.
121. **Silenciar trechos**: desligue o "Tirar o som", marque um pedaço na barra (ou ajuste as alças) e toque em "Silenciar a parte marcada": aparece a faixa do trecho na barra e o item em "Trechos silenciados". Escolha "Bip" em "No lugar do som" e toque em Tocar: o bip toca no lugar da fala. Exporte e baixe: o bip está no mesmo lugar.
122. Em "Trechos", escreva `0:01-0:02` e toque em "Silenciar os trechos": entra mais um item. Toque em "Devolver" num deles: o som volta naquele trecho.
123. **Som novo**: em "Som novo", toque em "Escolher áudio" e escolha a música. Com "Substituir", toque em Tocar: só a música toca. Troque para "Misturar" e mexa nos volumes: o som do vídeo volta, mais baixo. Exporte e baixe: a música termina baixando o volume no fim do vídeo.
124. **Dividir em arquivos**: no grupo Edição, em "Dividir em partes", escolha "Ao meio" e exporte: vêm dois arquivos num ZIP (no iPhone, o ZIP abre no app Arquivos). Os dois tocam, com som, e juntos têm a duração do vídeo editado.
125. Com o grupo Edição aberto, toque em "Trocar de vídeo" e em "Continuar editando": a confirmação fecha, e o grupo continua aberto. Use o botão voltar do Android (ou o gesto de voltar): o grupo fecha, e a página continua no editor.
126. Opcional: com o VoiceOver ou o TalkBack ligado, toque em "T": o campo de texto já fica pronto para escrever, com o teclado aberto.

### Editar vídeo: Unir, Texto e legendas, Enquadramento e Exportar (fase 5 da reestruturação, parte 3, 05/12/2026)

Unir vídeos, Marca d'água no vídeo, Adicionar legendas, Recortar vídeo, Mudar proporção, Girar e espelhar vídeo, Extrair quadros e Criar miniatura viraram partes do Editar vídeo; os endereços antigos (`/videos/unir`, `/videos/marca-dagua`, `/videos/legendas`, `/videos/recortar`, `/videos/proporcao`, `/videos/girar`, `/videos/quadros`, `/videos/miniatura`) abrem o Editar vídeo no grupo ou na exportação certa. Separe também um logo em PNG (ou qualquer foto) e um arquivo de legenda .srt (baixe um de exemplo, ou escreva no Bloco de Notas do computador e mande para o celular).

127. **Unir**: em Editar vídeo, escolha dois vídeos de uma vez na galeria (o curto e o de 1 a 3 minutos): a barra mostra os dois, um depois do outro, e cada pedaço diz de qual vídeo é. Toque em Tocar perto da emenda: o segundo vídeo começa logo depois do primeiro, com o som dele.
128. Exporte e baixe: um arquivo só, com os dois vídeos, no formato e nas medidas do primeiro. Anote o tempo.
129. No grupo Edição, toque em "Adicionar vídeos" e escolha um vídeo gravado na outra posição (em pé ou deitado): ele entra no fim, inteiro, com o fundo borrado em volta. Marque o pedaço dele na barra e toque em "Mover para trás": ele passa para antes do outro. Toque em Desfazer duas vezes: a ordem volta, e depois o vídeo sai.
130. **Enquadramento** (o endereço antigo `/videos/girar` abre aqui): na aba "Recorte e giro", toque em "Direita": o vídeo gira na hora no player. Com o VoiceOver ou o TalkBack ligado, ouve-se "Girado 90° para a direita".
131. Ainda em "Recorte e giro", escolha 1:1: no celular, a janela do grupo cobre o vídeo, e o recorte é pelos campos e pelas proporções; feche a janela para ver como ficou. No computador, arraste os cantos da área sobre o vídeo.
132. Na aba "Proporção", escolha 9:16 com um vídeo deitado: o vídeo aparece inteiro, com o fundo borrado em cima e embaixo. Troque "O que sobra" para "Cor" e escolha uma cor. Exporte e baixe: o arquivo sai em pé, com o som. Anote o tempo.
133. **Texto e legendas**: em "Imagens", toque em "Adicionar imagem" e escolha o logo. Mude o lugar para "Em cima, à esquerda" e o tamanho: o logo muda na hora sobre o vídeo. Marque um pedaço na barra e escolha "Na parte marcada": o logo só aparece nele.
134. Em "Legendas", toque em "Escolher SRT ou VTT" e escolha o .srt: aparece quantas legendas o arquivo tem, e as falas aparecem no vídeo nos tempos certos ao tocar. Escolha "Tarja" e mude o tamanho. Em "Marca d’água", ligue "Pôr marca d’água de texto" e escreva seu @. Exporte e baixe: logo, legendas e marca estão no vídeo, com o som.
135. **Exportar quadros e capa**: toque em "Exportar" e, em "O que exportar", escolha "Quadros", com 5 de quantidade: vem um ZIP com 5 imagens (no iPhone, abre no app Arquivos), já com as mudanças do vídeo. Escolha "Capa", ponha a linha num bom momento antes de abrir a janela (ou toque em "Usar o ponto da linha") e escolha "Até 1280 px (YouTube)": vem uma imagem só.
136. **MKV**: abra o vídeo .mkv no Editar vídeo: ele abre. Gire e exporte: sai um .mkv (no iPhone, em geral só abre com um app como o VLC).
137. Abra `/videos/recortar` e `/videos/miniatura` no navegador: abrem o Editar vídeo, no Enquadramento e na exportação da capa, depois de escolher o vídeo.

### Utilitários e teclado (fase 6 da reestruturação, 05/12/2026)

Compactar ZIP e Extrair ZIP viraram **Compactar e extrair ZIP**; Metadados da foto e Metadados do PDF viraram **Metadados**, que reconhece o arquivo aberto. Os endereços antigos (`/utilitarios/extrair`, `/imagens/metadados`, `/documentos/metadados`) abrem a ferramenta nova. O Metadados saiu do site em 15/12/2026, a pedido: os itens 140 e 141 não valem mais, e os endereços dele levam à página não encontrada.

138. **Compactar e extrair ZIP** (`/utilitarios/compactar`): escolha 3 fotos e um PDF, toque em "Criar ZIP" e baixe. Abra o ZIP no aparelho (no iPhone, pelo app Arquivos): os 4 estão lá.
139. Toque em "Processar outro arquivo" e escolha só o ZIP que você baixou: "O que fazer" passa sozinho para "Extrair", e a lista mostra o que há dentro. Baixe uma foto pela lista e depois toque em "Extrair tudo".
140. (Saiu: o Metadados não existe mais desde 15/12/2026. Pule este item.)
141. (Saiu, com o item 140. Pule este item.)
142. Opcional, com um teclado Bluetooth ligado ao celular: em Organizar páginas, abra um PDF de várias páginas e avance com Tab pelos botões das miniaturas. O botão com o foco nunca fica escondido atrás da barra de baixo (a do botão principal): a página rola o bastante para ele aparecer.
143. Opcional, com o VoiceOver ou o TalkBack ligado: em Extrair páginas, toque numa miniatura: ouve-se "Página 1" e se ela está marcada. No modo "Dividir", a miniatura é só a imagem e não é anunciada como botão.

### Transcrever áudio (fase 7 da reestruturação, 05/12/2026; melhorias de 07/12/2026)

Ferramenta nova, no Áudio: a fala de uma gravação vira texto e legenda, no próprio aparelho, sem enviar o áudio a lugar nenhum. Na primeira vez, ela baixa os modelos que reconhecem a fala e que acham onde há fala (91,7 MB), só depois de perguntar; separar quem fala e a precisão alta baixam outros, também só depois de perguntar. Faça com Wi-Fi e pelo endereço https (no http da rede local, o navegador não deixa guardar o modelo, e ele seria baixado a cada vez).

144. **Transcrever áudio** (`/audio/transcrever`): escolha a gravação de voz de 1 a 5 minutos. Antes de começar, a tela avisa os modelos de 91,7 MB e cerca de 800 MB de memória livre. Toque em "Transcrever": abre a janela "Baixar os modelos de transcrição?", com o que vai ser baixado e o tamanho. Toque em "Agora não": nada é baixado e a tela fica como estava.
145. Toque em "Transcrever" de novo e em "Baixar e transcrever". A barra mostra "Baixando os modelos" e depois "Transcrevendo", cada etapa com o tempo que falta. **Anote no Resultado** quanto tempo levou cada etapa e quanto dura a gravação. No fim, aparece o texto: confira se bate com o que foi dito (nomes e palavras raras podem sair errados), toque em "Copiar texto" e cole numa nota: o texto vem inteiro.
146. Toque em "Transcrever outro áudio" e escolha o vídeo curto da câmera, que tem fala: a janela de baixar não aparece mais. No fim, toque no botão de baixar o arquivo `.srt`. Abra o Editar vídeo com o mesmo vídeo e, no grupo Texto e legendas, toque em "Escolher SRT ou VTT" e escolha esse arquivo: as legendas aparecem no player no tempo da fala.
147. Ligue o modo avião, feche o site e abra de novo (o app instalado ou o mesmo endereço). Transcreva a gravação de voz outra vez: sem internet, a janela de baixar não aparece e a transcrição funciona.
148. Opcional, para medir o limite do aparelho: transcreva o som longo (uns 30 minutos). Comece, toque em "Cancelar" depois de alguns segundos (a transcrição para e a tela volta às opções) e comece de novo, até o fim. **Anote no Resultado** o tempo total e se o celular esquentou, travou ou recarregou a página sozinho (falta de memória).
149. **Música e barulho**: transcreva a música (sem ninguém falando): aparece "Não foi encontrada fala nesta gravação.", sem frases inventadas. Se a música tiver voz cantando, pode sair a letra: anote.
150. **Separar quem fala**: escolha a conversa de duas pessoas e ligue "Separar quem fala". A tela passa a dizer "mais 7,8 MB para separar quem fala"; ao transcrever, a janela pede só esses modelos (cerca de 7,8 MB). No fim, o texto começa por "Pessoa 1:", e cada troca abre um parágrafo com o nome; o resultado mostra "2 pessoas". **Anote no Resultado** se as falas ficaram com a pessoa certa.
151. **Detectar sozinho e nomes**: escolha a gravação de voz, mude o idioma para "Detectar sozinho" e transcreva: o resultado mostra "Idioma detectado: Português". Volte o idioma para Português, escreva em "Nomes e palavras difíceis" dois nomes que aparecem na gravação (pessoas, ruas, empresas) e transcreva de novo: compare como os nomes saíram com e sem a lista. **Anote no Resultado**.
152. **Vídeo e precisão alta**: na tela inicial, abra o vídeo curto da câmera: em "O que fazer com este arquivo?", aparece "Transcrever vídeo", que abre a transcrição já com ele. Opcional, só no Wi-Fi e num aparelho com bastante memória: escolha a precisão Alta e transcreva a gravação de voz (a janela pede cerca de 240 MB a mais). **Anote no Resultado** o tempo e se o texto melhorou ou se a página recarregou sozinha (falta de memória).

### Remover fundo com inteligência artificial (transformação, 10/12/2026)

Na primeira vez, a ferramenta baixa o modelo que acha o objeto principal da foto (57,4 MB com o motor; se o Transcrever áudio já foi usado neste aparelho, o motor já está guardado e baixa menos), só depois de perguntar. A foto não sai do aparelho. Faça com Wi-Fi e pelo endereço https.

153. **Remover fundo** (`/imagens/remover-fundo`): escolha uma foto da câmera com uma pessoa ou um objeto na frente de um fundo comum (sala, rua). Em "Como separar", "Inteligência artificial" já vem marcada. Toque em "Remover fundo": abre a janela "Baixar o modelo de remover fundo?", com o tamanho. Toque em "Agora não": nada é baixado e a tela fica como estava.
154. Toque em "Remover fundo" de novo e em "Baixar e remover". A barra mostra "Baixando o modelo" e depois "Separando o objeto". **Anote no Resultado** quanto tempo levou cada etapa. No fim, amplie o resultado: o objeto inteiro, sem pedaços do fundo, e o contorno sem uma borda da cor do fundo antigo. Cabelo solto e pelos podem sair menos precisos: anote como ficou.
155. Toque em "Escolher outras imagens" e escolha 3 fotos de uma vez (um produto sobre a mesa, um animal e uma paisagem sem nada em destaque): a janela de baixar não aparece mais. Em "No lugar do fundo", escolha "Cor" e uma cor. Na paisagem, o resultado pode avisar que quase tudo (ou quase nada) virou fundo. **Anote no Resultado** o tempo das 3 e se a página recarregou sozinha (falta de memória).
156. Ligue o modo avião, feche o site e abra de novo. Remova o fundo de uma foto: sem internet, a janela de baixar não aparece e funciona.

### Início novo e o atalho da pesquisa (11/12/2026)

157. Abra o Início no celular: no alto, a marca grande no meio (o símbolo e "Moldak", uma vez só; ao rolar, ela passa, pequena, para o cabeçalho), a pesquisa e, embaixo dela, "Abrir arquivo" na largura toda; as categorias, uma embaixo da outra, cada uma com quantas ferramentas tem. Nada passa da largura da tela.
158. No computador, abra o Início: a pesquisa e "Abrir arquivo" ficam na mesma linha. Aperte Ctrl+Espaço (no Mac, Control+Espaço): o cursor vai para a pesquisa. Abra uma categoria e aperte de novo: a pesquisa abre por cima. **Anote no Resultado** se, no Mac, o sistema trocou o idioma do teclado em vez de abrir a pesquisa (acontece com mais de um idioma instalado; lá a tecla "/" faz o mesmo).

### Sem limite de tamanho, Ampliar com IA, zoom e documentos legais (11/12/2026)

O app não limita mais o tamanho nem a quantidade dos arquivos: quem decide é a memória do aparelho. No celular, quando a memória acaba, o navegador pode recarregar a página sem aviso. Estes itens medem até onde o seu aparelho vai. Faça com Wi-Fi e pelo endereço https.

159. **Foto enorme**: no Converter imagem, abra a foto na resolução máxima da câmera (48 ou 50 MP; antes, as de mais de 50 milhões de pixels eram recusadas). Ela abre e converte. **Anote no Resultado** o tempo e se a página recarregou sozinha.
160. **Muitas fotos**: no Comprimir imagem, escolha 30 fotos da galeria de uma vez (antes, o máximo era 20). Todas entram na lista e são comprimidas, uma depois da outra. No Imagens para PDF (Converter PDF), escolha as mesmas 30: sai um PDF com todas. **Anote no Resultado** se a página recarregou sozinha.
161. **Vídeo longo**: se tiver um vídeo de mais de 1 GB (uns 10 minutos em 4K), abra no Comprimir vídeo (antes, era recusado). Comprima no nível Média. **Anote no Resultado** o tamanho, a duração e se terminou, mostrou a mensagem de memória ou recarregou a página.
162. **Melhorar com IA** (desde 19/12/2026, só no computador e no tablet; **no celular**, confira apenas que "Como melhorar" não aparece e que o automático por cálculo funciona, e pule para o item 165) (`/imagens/melhorar?modo=ampliar`): escolha uma foto pequena ou ruim (um print cortado, uma foto antiga recebida pelo WhatsApp). "Como melhorar" vem em "Inteligência artificial". Toque em Melhorar: abre a janela "Baixar os modelos de inteligência artificial?", com o tamanho (32,6 MB no computador com placa de vídeo compatível; nos outros, 20,6 MB, ou cerca de 7 MB se o Transcrever ou o Remover fundo já foram usados neste aparelho). Toque em "Agora não": nada é baixado.
163. Toque em Melhorar de novo e em "Baixar e melhorar". A barra mostra "Baixando o modelo" e depois anda conforme a foto é ampliada. No fim, a comparação já aparece em tamanho real, com a divisória para arrastar: contornos mais firmes, menos ruído e menos quadradinhos de compressão. **Anote no Resultado** o tamanho da foto (em pixels, que aparece na lista), o tempo e se algum detalhe saiu inventado (letras, rostos).
164. Escolha uma foto da câmera (12 MP): aparece o aviso "Foto grande", que diz que leva cerca de 8 minutos em um computador e mais tempo em um tablet (no computador com placa de vídeo compatível, o aviso só aparece acima de 12 MP, com cerca de 3 minutos). Troque para "Cálculo": o aviso some, e o antes e depois em tamanho real volta. Não precisa ampliar essa com IA (no computador, leva uns 8 minutos).
165. **Termos de uso e Política de privacidade**: abra os dois pelo menu (☰). Cada um mostra o título, a data, um sumário numerado e as seções numeradas, só texto. Toque num item do sumário: a página desce até a seção. Nada passa da largura da tela, e o texto é fácil de ler no celular.
166. **Zoom no Editar imagem**: abra uma foto da câmera e toque duas vezes rápido no fundo da foto: ela aparece em tamanho real no ponto tocado (o zoom diz 100%). Espere um instante: os detalhes ficam tão nítidos quanto na foto de verdade (antes, ficavam borrados ao ampliar muito). Arraste com um dedo para ver outras partes; toque duas vezes de novo: volta a foto inteira. Faça a pinça com dois dedos: amplia no meio deles, sem a página inteira crescer junto. **Anote no Resultado** se a página recarregou sozinha numa foto de 48 ou 50 MP.
167. **PDF em hebraico ou árabe** (opcional, se tiver um): no Converter PDF, converta para Word e abra no Word do celular ou do computador. As frases saem na ordem certa (como no PDF), encostadas à direita, com números e palavras em inglês no lugar. **Anote no Resultado** o que saiu diferente do PDF.
168. **PDF com fórmulas** (opcional, se tiver um, como uma lista de exercícios ou um trabalho da faculdade): no Converter PDF, converta para Word e abra o arquivo. As equações que ficam sozinhas na linha (frações, raízes, somatórios) aparecem como imagem, iguais às do PDF e nítidas ao ampliar; as que estão no meio de uma frase continuam texto. **Anote no Resultado** se alguma equação sumiu, saiu cortada ou virou letras soltas.

### Auditoria dos editores, do PDF e do visual (14/12/2026, publicada em 15/12/2026)

169. **Editar imagem com o dedo**: abra uma foto, coloque um texto e uma figura. Arraste cada um, gire pela alça de girar e mude o tamanho pela alça do canto, várias vezes seguidas e rápido. O elemento acompanha o dedo sem pular, e nada fica preso no dedo depois de soltar.
170. **Editar PDF**: abra um PDF, desenhe uma linha e solte. Toque na linha (mesmo sendo fina, ela é escolhida) e arraste cada ponta pela bolinha da ponta: só aquela ponta se move.
171. **Criar colagem, estilo livre**: com dois dedos sobre uma foto, gire e mude o tamanho. Tire um dedo e continue arrastando com o outro: a foto segue sem pular.
172. **Word para PDF longo** (opcional, se tiver um documento com mais de 100 páginas): no Converter PDF, converta. Todas as páginas saem, sem parar no meio.
173. **Internet lenta**: no celular, abra uma ferramenta que você ainda não usou. Enquanto ela carrega, uma linha fina corre no alto da tela.

### Planilhas e o grupo PDF (22/12/2026)

Separe no aparelho: duas planilhas do Excel (XLSX) com colunas parecidas, uma delas com linhas repetidas, e um PDF com rodapé.

174. **PDF e documentos**: a página mostra os grupos Planilhas (Juntar planilhas, Remover linhas duplicadas) e PDF (Juntar PDF, Dividir PDF, Girar PDF, Organizar páginas, Extrair páginas, Adicionar marca-d’água, Numerar páginas). Cada um abre com o próprio nome no alto.
175. **Juntar planilhas**: abra as duas. A tela mostra as abas, o cabeçalho encontrado e as colunas que não estão nas duas. Junte duas colunas de nomes diferentes, veja a prévia, baixe e abra no Excel do aparelho: cada valor está na coluna certa e as fórmulas da linha continuam fórmulas.
176. **Remover linhas duplicadas**: abra a que tem repetidas. Os grupos aparecem com a linha que fica marcada; em um deles, escolha outra. Baixe e abra: só as repetidas saíram, e as cores, os filtros e os totais continuam.
177. **Numerar páginas**: abra o PDF com rodapé. O número não cobre o que já estava lá, e a tela avisa que mudou de lugar. Em Formato, escolha Personalizado, escreva "Folha {pagina} de {total}" e exporte.
178. **Dividir PDF**, por intervalos: escreva "1-2, 4-". A tela separa as páginas por arquivo e mostra à parte a que ficou de fora.

## 4. Comportamentos já conhecidos

Confirme se acontecem; não precisam ser tratados como erro.

- O Safari não gera WEBP. Por isso, no iPhone, a conversão para WEBP fica indisponível, a compressão de PNG sai em JPG e um WEBP redimensionado, girado ou recortado sai em JPG (ou em PNG, se tiver transparência).
- Um PNG que declara canal de transparência não é comprimido no Safari, mesmo que todos os pixels sejam opacos. O app lê a declaração do arquivo e não confere pixel a pixel. **Avise se isso acontecer com prints de tela comuns** (item 11): dá para melhorar.
- Não há limite de tamanho nem de quantidade (desde 11/12/2026): só fotos com mais de 268 milhões de pixels (o máximo que um navegador desenha) são recusadas, com explicação. Num celular com pouca memória, arquivos grandes ou muitos de uma vez podem fazer o navegador recarregar a página sem aviso. **Anote o tamanho e a quantidade se acontecer** (itens 9, 159 a 161).
- Entrada em TIFF: são lidos os comuns (tons de cinza, paleta e RGB, de 1 a 16 bits, sem compressão, LZW, ZIP ou PackBits). CMYK, JPEG dentro do TIFF, fax e fotos RAW são recusados com explicação (o Safari lê alguns por conta própria).
- Melhorar imagem: o "Cálculo" (nitidez, ruído e ampliação) não usa inteligência artificial. No computador, numa foto de 12 MP: nitidez, 2 s; ruído, 5 s. A IA (o padrão, menos no celular) baixa dois modelos, 20,6 MB com o motor, uma vez, depois da sua confirmação, e é lenta: no computador, cerca de 40 segundos por megapixel da foto original (uns 8 minutos numa foto de 12 MP), ou 15 segundos com a placa de vídeo, qualquer que seja o aumento. Ela pode recriar detalhes finos que não são iguais aos de verdade. No celular, a IA não é oferecida.
- BMP e TIFF saem sem compressão (o jeito mais compatível): uma foto de 12 MP vira um arquivo de uns 35 MB.
- PNG de foto grande leva alguns segundos a mais que os outros formatos: o app comprime mais que o navegador (no computador, cerca de 4 s para uma foto de 12 MP, com um arquivo 38% menor). Logotipos e prints saem rápido e bem menores.
- Converter, comprimir, redimensionar, girar, espelhar e recortar removem metadados, como localização e data. A exceção é quando a original é mantida. Os vídeos editados e recortados também saem sem metadados.
- Unir vídeos: o arquivo sai no formato e nas medidas do primeiro vídeo, e a imagem e o som são refeitos (demora em vídeos longos). No Firefox, que não gera o som AAC, unir MP4 ou MOV com som fica indisponível, com explicação. Quadros e capa saem do vídeo editado, com todas as mudanças. Legendas, imagens e textos seguem os tempos do vídeo original: excluir uma parte leva junto o que estava nela.
- Vídeo recortado, girado ou com a proporção mudada (ou cortado no meio de um trecho) sai em H.264 (MP4 e MOV) ou VP9 (WEBM), recodificado em alta qualidade: pode ficar maior que o original.
- Editar vídeo: com um pedaço só, exportar copia o vídeo sem refazer quando o corte cai num ponto-chave (rápido); senão, e sempre com mais de um pedaço, ao contrário, quadro parado ou outra velocidade, o vídeo é refeito. Tirar o som, silenciar trechos ou pôr um som novo num pedaço só copia a imagem e refaz só o som. Na prévia, pode haver um "soluço" curtinho nas emendas e na troca para o ao contrário; no arquivo salvo, não. Um pedaço ao contrário pode ter qualquer duração, mas o som dele fica inteiro na memória: num celular, um pedaço longo pode fazer a página recarregar. No Firefox, que não gera o som AAC, o que refaz o som de um MP4 ou MOV fica indisponível, com explicação; texto e filtro num pedaço só continuam disponíveis (o som é copiado).
- Comprimir mostra um tamanho estimado: o real pode ficar um pouco acima ou abaixo. Nos modos Nível e Até X MB, se não ficar menor que o original, o app entrega o original; nos modos Resolução e Avançado, sai sempre o vídeo refeito, como nas ferramentas de antes.
- Não há limite de tamanho do vídeo (era 1 GB): o resultado fica na memória até ser baixado, então num celular com pouca memória um vídeo grande pode falhar com a mensagem de memória ou recarregar a página. **Anote o tamanho e a duração se acontecer.**
- Converter vídeo, saída "Apenas áudio" (era Extrair áudio): o M4A copiado é instantâneo; o MP3 é refeito e leva mais tempo (no computador, cerca de 10 s para cada 3 minutos de som). O som de vídeos WEBM sai em WEBM, que iPhones mais antigos podem não tocar: para eles, existem M4A e MP3.
- Converter vídeo: entre MP4 e MOV, um vídeo H.264 só é copiado (instantâneo). Para WEBM, ou de WEBM para MP4 e MOV, o vídeo é refeito e demora em vídeos longos. Um vídeo pequeno e já bem comprimido pode sair um pouco maior ao ser refeito. No Firefox, MP4 e MOV ficam indisponíveis quando o som precisa ser refeito (o Firefox não gera AAC); o MKV, que copia quase tudo, continua disponível. iPhones e muitos celulares só abrem MKV com um app, como o VLC.
- Efeitos no Editar vídeo: com filtro ou ajustes, o vídeo é sempre refeito, e cada quadro passa pela conta das cores (mais lento que só o texto em vídeos grandes, como 4K). Em outra velocidade, o vídeo e o som são refeitos; no Firefox, que não gera o som AAC, mudar a velocidade de MP4 e MOV fica indisponível, com explicação. Acelerado, o vídeo não passa de 60 quadros por segundo; a 0,25×, um vídeo de 30 quadros por segundo fica com 7,5 (anda aos pulinhos, como em qualquer câmera lenta sem quadros inventados). No Safari, a prévia das cores usa um filtro que versões antigas podem não mostrar no vídeo: **anote se o vídeo não mudar de cor na prévia** (o arquivo salvo sai certo do mesmo jeito).
- Texto no Editar vídeo: com texto, a imagem é sempre refeita (mais lenta que só cortar); num pedaço só, sem mexer no som, o som é copiado. No Safari, o texto do arquivo salvo pode sair numa fonte um pouco diferente da prévia (lá, a fonte do app não carrega na parte que salva o vídeo). **Anote se acontecer.**
- Criar colagem: o arquivo sai em JPG, com até 2048 px no lado maior (menos, se as fotos forem pequenas). Sobre a prévia, arrastar move a foto e não rola a página: para rolar, toque fora da colagem.
- Sem internet: o app precisa ter sido aberto uma vez com internet. Versão nova do site só chega com internet: ela é baixada numa abertura e aparece na seguinte. No iPhone, pelo Safari sem instalar, o sistema pode apagar a cópia guardada depois de algumas semanas sem uso; instalado na Tela de Início, não. Pelo endereço http da rede local, não funciona (o navegador só permite em https).
- PDF para Word: o PDF guarda letras em posições, não parágrafos nem tabelas; o app deduz a estrutura. Textos comuns saem bem; revistas, folhetos e formulários complicados precisam de ajuste no Word. Se o aparelho não tem a fonte do PDF, o Word usa uma parecida, e as quebras de linha mudam um pouco. Ao abrir um arquivo baixado, o Word pode mostrar a faixa "Modo de exibição protegido": é só tocar em "Habilitar edição". PDF com senha é recusado, com explicação; PDF escaneado (sem texto) abre, mas a conversão para Word fica indisponível, com a explicação (o caminho é o OCR). A prévia mostra só o começo, sem cabeçalho, rodapé nem colunas lado a lado. Equações sozinhas na linha entram como imagem, iguais às do PDF, mas não dá para editá-las no Word; as do meio da frase e as de tabelas continuam texto.
- Criar GIF: o GIF não tem som e usa no máximo 256 cores (degradês podem aparecer em faixas). Com fundo parado ele fica leve; com a câmera em movimento, pesa vários MB (no computador, cerca de 2 MB para 5 s em 480 px).
- Editar PDF: o que se põe entra por cima; o texto que já existe no PDF não é reescrito (para isso, PDF para Word). A Cobertura só tapa: o texto de baixo continua dentro do arquivo. A assinatura é um desenho, sem certificado digital (ICP-Brasil). Mudar as páginas (duplicar, excluir, mudar de lugar, pôr em branco) faz os campos do formulário virarem texto fixo, com aviso; só girar, não. Letras que não existem nas fontes padrão do PDF (emoji, alfabetos não latinos) viram "?", com aviso. O item novo entra no meio da página, no tamanho padrão: para mudar, arraste ou use os controles do grupo.
- Editar áudio: reduzir ruído e tirar pausas são feitos por cálculo, sem inteligência artificial: vozes ao fundo, latidos e trânsito não saem. Ao ligar o ruído, o app mede o som de novo ("Medindo o som sem o ruído", alguns segundos num som longo), e Exportar espera. O WAV é bem maior que o MP3 (cerca de 10 MB por minuto). Ao ouvir, o som pode demorar um instante para começar depois de uma mudança.
- Transcrever áudio: os modelos (91,7 MB; mais 7,8 MB para separar quem fala e cerca de 240 MB para a precisão alta) são baixados uma vez, só depois da sua confirmação, e ficam guardados no navegador; apagar os dados do site os apaga também. Numa janela anônima ou pelo http da rede local, o navegador não deixa guardar: a janela avisa, e eles são baixados a cada transcrição. No computador, a transcrição leva cerca de um terço do tempo da gravação (a precisão alta, quase o tempo todo da gravação, e precisa de cerca de 1,4 GB de memória); no celular, pode levar mais que a própria gravação. Nenhum reconhecimento acerta tudo: nomes, palavras raras e a pontuação ainda podem sair errados (a lista de nomes ajuda, sem garantir). Separar quem fala acerta mais com uma pessoa falando de cada vez; vozes parecidas ou falando juntas podem trocar de pessoa. Música e barulho sem fala ficam de fora, mas uma música cantada pode virar texto. Não há limite de duração nem de tamanho (eram 2 horas e 300 MB): uma gravação muito longa pode levar horas no celular. Num vídeo, só o som é usado.
- Remover fundo com IA: o modelo (57,4 MB com o motor, que é o mesmo do Transcrever áudio) é baixado uma vez, depois da sua confirmação, e fica guardado no navegador; apagar os dados do site o apaga também. Ele acha o objeto principal: cabelo solto, pelos, grades e folhas finas podem sair com o contorno impreciso, e numa foto sem nada em destaque ele pode escolher outra coisa. No computador, cerca de 11 s numa foto de 12 MP; no celular, mais. A opção "Fundo liso" apaga uma cor, sem baixar nada.

## 5. Resultado

Copie, preencha e mande:

```
Aparelho e sistema: (ex.: iPhone 13, iOS 18.2)
Navegador e versão: (ex.: Safari; Chrome 131)
Acesso: Vercel (https) ou rede local (http)
Itens com problema: (número do item + o que aconteceu)
Foto grande: resolução ___ · ___ s até a prévia · ___ s para converter · ___ s para redimensionar a 50%
Melhorar imagem: foto de ___ MP · ruído ___ s · ampliar 2× ___ s
Vídeo: duração ___ · tamanho ___ · formato (HEVC/H.264) ___ · ___ s para salvar a edição com uma parte excluída · ___ s para recortar · ___ s para unir os dois vídeos · comprimir (Média): ___ MB → ___ MB em ___ s
Converter vídeo, Apenas áudio (vídeo longo): ___ s em M4A · ___ s em MP3
Comprimir vídeo, modo Resolução (vídeo longo, 480p): ___ s · ___ MB → ___ MB
Converter vídeo (vídeo longo): ___ s em Compatível (iPhone) · ___ s para WEBM · ___ MB → ___ MB
Criar GIF (3 s, 480 px, Normal): ___ s · ___ MB
PDF para Word: ___ páginas · ___ MB · ___ s
Editar áudio: som de ___ min · ___ s para exportar em MP3 com ruído, pausas e 1,5× · ___ s em WAV (som longo)
Editar PDF: ___ páginas · ___ MB · ___ s para exportar com marca d'água em todas
Juntar PDF: ___ PDFs · ___ páginas · ___ s
Juntar planilhas: ___ arquivos · ___ linhas · ___ s
Remover linhas duplicadas: ___ linhas · ___ s
Converter PDF: PDF para Excel ___ s · Word para PDF ___ s · Imagens para PDF (___ fotos) ___ s
OCR (PDF pesquisável): ___ páginas · ___ s · primeira vez ___ s
Comprimir PDF (Forte): ___ MB → ___ MB · ___ s até o antes e depois
Transcrever áudio: download dos modelos ___ s · gravação de ___ min transcrita em ___ s · som longo (opcional): ___ min transcrito em ___ min · esquentou, travou ou recarregou? ___ · quem fala certo? ___ · nomes com e sem a lista: ___ · precisão alta (opcional): ___ s, melhorou? ___
Remover fundo com IA: download do modelo ___ s · uma foto ___ s · 3 fotos ___ s · contorno e cabelo: ___ · recarregou? ___
Sem limite: foto de ___ MP convertida em ___ s · 30 fotos comprimidas em ___ s · 30 fotos num PDF em ___ s · vídeo de ___ GB: terminou? ___ · recarregou? ___
Ampliar com IA: download ___ s · foto de ___ × ___ px ampliada 2× em ___ s · ficou melhor? ___ · detalhe inventado? ___
Zoom do Editar imagem: dois toques funcionam? ___ · nítido em tamanho real? ___ · foto de ___ MP recarregou? ___
PDF em hebraico ou árabe (opcional): ordem certa? ___ · lado certo? ___
PDF com fórmulas (opcional): equações inteiras e nítidas? ___ · alguma sumiu ou virou letras soltas? ___
Prints ou gravação de tela dos problemas
```

**Correções de 28/12/2026** (de preferência em um celular simples, além do seu)

1. Editar imagem: escolha uma foto da câmera direto da galeria. Ela abre, e continua aberta depois de alguns minutos.
2. No meio da edição, vá para outro app pesado (câmera, jogo) e volte. A foto e a edição continuam lá; se a página recarregou, a edição volta sozinha.
3. Puxe a foto para baixo com o dedo: a página não recarrega. Role os ajustes: nenhum valor muda.
4. Adicione um texto, toque nele e digite na própria foto. Toque em Copiar: o botão vira Colar. Toque nele: a cópia aparece, e o botão volta a ser Copiar. Use também Excluir.
5. Bordas: com moldura, arraste a foto e use dois dedos para ampliar dentro dela.
6. Remover fundo: no resultado, "Apagar ou restaurar partes", com o dedo e com dois dedos para ampliar.
7. Editar vídeo: adicione um áudio gravado no celular (gravador ou WhatsApp) e grave um pelo microfone.
8. Editar vídeo, Enquadramento, Zoom: adicione um zoom, mude a duração e exporte.
9. Converter para Word: um PDF de verdade termina ou mostra uma mensagem; nunca fica carregando sem fim.
10. Transcrever áudio: a mesma gravação na precisão Normal e na Alta. Anote o tempo e os erros de cada uma.
11. Barra de edição (Editar imagem, Editar vídeo, Editar PDF, Inserir imagem de assinatura e Editar áudio): abra cada grupo. A barra de baixo troca pelas opções, nada cobre a prévia, e "Voltar" traz os grupos. Com o teclado aberto, o texto que está sendo digitado continua à vista? Repita com o celular deitado.
12. Cores e textos do Editar imagem: adicione um texto e, na linha de opções, toque em Estilos, Letra, Cor (cores prontas, a roda e o conta-gotas), Contorno, Sombra, Fundo e Curvar. A roda acompanha o dedo sem a página rolar? Todas as letras aparecem diferentes? Exporte e confira se a foto salva está igual à tela, com texto curvo e com sombra.
13. Ainda no Editar imagem, com um texto selecionado: Escrever, Copiar (que vira Colar) e Excluir ficam sobre a foto, sem cobrir o que você está editando?

## Auditoria de conformidade (29/12/2026)

1. Abra um PDF assinado no GOV.BR em Comprimir PDF, Organizar páginas, Converter PDF e Editar PDF (neste, toque em Exportar): aparece "Este PDF tem assinatura digital" antes de processar. Com um PDF comum, o aviso não aparece.
2. Inserir imagem de assinatura: os dois avisos da tela de abrir cabem sem empurrar o botão, e o link abre o serviço do GOV.BR em outra aba, também com o app instalado.
3. Editar imagem: faça uma edição, feche a aba sem sair do editor, abra Sobre e toque em "Apagar rascunho e histórico". Volte ao Editar imagem: nenhuma edição anterior é oferecida, e o Início do computador não mostra mais "Suas ferramentas".

### Melhorar imagem refeito (29/12/2026)

1. No computador, abra um desenho pequeno (o do Pikachu, por exemplo) e toque em Melhorar sem mudar nada: a linha do arquivo diz "Tipo reconhecido: desenho ou texto.", os traços ficam firmes, o fundo continua da mesma cor e não há sombra clara em volta deles.
2. Repita com um rosto pequeno e com uma foto com grão: a pele não pode parecer de plástico. Se parecer, escolha "Preservar" em "Textura da foto" e anote.
3. No celular, repita os dois: é por cálculo, sem baixar nada. No desenho, a diferença é clara; na foto, é discreta. Arraste a divisória com o dedo: a página não rola para o lado.
