import { LEGAL_LINK, LegalDocument, type LegalSection } from './legal/LegalDocument'

/*
 * Frases com links no meio: a exceção de alvo pequeno da WCAG 2.5.8 vale para texto corrido.
 * Cada seção diz o que a biblioteca faz no app, a licença e onde estão o texto dela e o código-fonte.
 */
const SECTIONS: readonly LegalSection[] = [
  {
    id: 'video',
    title: 'Vídeo',
    content: (
      <p>
        Os vídeos são lidos e gerados com o{' '}
        <a href="https://github.com/Vanilagy/mediabunny" rel="noopener noreferrer" className={LEGAL_LINK}>
          Mediabunny
        </a>
        , sob a licença MPL-2.0. O código-fonte está no link.
      </p>
    ),
  },
  {
    id: 'mp3',
    title: 'MP3',
    content: (
      <p>
        O MP3 é gerado pelo LAME, distribuído sob a{' '}
        <a href="/licencas/lame-lgpl.txt" className={LEGAL_LINK}>
          licença LGPL
        </a>
        , com o código-fonte em{' '}
        <a href="https://lame.sourceforge.io" rel="noopener noreferrer" className={LEGAL_LINK}>
          lame.sourceforge.io
        </a>
        .
      </p>
    ),
  },
  {
    id: 'leitura-de-pdf',
    title: 'Leitura de PDF',
    content: (
      <p>
        Os PDFs são lidos com o{' '}
        <a href="https://github.com/mozilla/pdf.js" rel="noopener noreferrer" className={LEGAL_LINK}>
          PDF.js
        </a>
        , da Mozilla, e com os decodificadores de imagem OpenJPEG e PDFium, sob as{' '}
        <a href="/licencas/pdfjs.txt" className={LEGAL_LINK}>
          licenças Apache 2.0 e BSD
        </a>
        .
      </p>
    ),
  },
  {
    id: 'documentos',
    title: 'Edição de PDF, OCR e QR Code',
    content: (
      <p>
        Os PDFs são editados e montados com o pdf-lib (MIT) e o fontkit (MIT), e as senhas e os reparos usam o qpdf (Apache 2.0). O texto
        escaneado é reconhecido pelo Tesseract (Apache 2.0), e os QR Codes são gerados pelo uqr (MIT):{' '}
        <a href="/licencas/documentos.txt" className={LEGAL_LINK}>
          textos das licenças
        </a>
        .
      </p>
    ),
  },
  {
    id: 'heic',
    title: 'Fotos HEIC',
    content: (
      <p>
        As fotos HEIC são lidas pelo libheif e pelo libde265, sob a{' '}
        <a href="/licencas/libheif-lgpl.txt" className={LEGAL_LINK}>
          licença LGPL 3.0
        </a>
        , com o código-fonte em{' '}
        <a href="https://github.com/strukturag/libheif" rel="noopener noreferrer" className={LEGAL_LINK}>
          github.com/strukturag/libheif
        </a>
        .
      </p>
    ),
  },
  {
    id: 'avif',
    title: 'AVIF',
    content: (
      <p>
        O AVIF é gerado pelo jSquash, com o libavif e o libaom, sob as{' '}
        <a href="/licencas/avif.txt" className={LEGAL_LINK}>
          licenças Apache 2.0 e BSD
        </a>
        .
      </p>
    ),
  },
  {
    id: 'transcricao',
    title: 'Transcrição',
    content: (
      <p>
        A fala é transcrita pelo modelo Whisper, da OpenAI (MIT), na versão do onnx-community (Apache 2.0). O detector de fala é o Silero VAD
        (MIT). Quem fala é separado pelo pyannote segmentation 3.0 (MIT) e pelo WeSpeaker ResNet34, treinado na VoxCeleb e publicado pelo
        pyannote (CC BY 4.0). Tudo é executado no aparelho pelo Transformers.js, do Hugging Face (Apache 2.0, com o Jinja, MIT), e pelo ONNX
        Runtime, da Microsoft (MIT):{' '}
        <a href="/licencas/transcricao.txt" className={LEGAL_LINK}>
          textos das licenças
        </a>
        .
      </p>
    ),
  },
  {
    id: 'remover-fundo',
    title: 'Remover fundo com inteligência artificial',
    content: (
      <p>
        O objeto principal da foto é achado pelo modelo ISNet, de Xuebin Qin e outros (DIS, Apache 2.0), na exportação do rembg (MIT),
        compactada em 8 bits (Apache 2.0). Ele é executado no aparelho pelo ONNX Runtime, da Microsoft (MIT):{' '}
        <a href="/licencas/remover-fundo.txt" className={LEGAL_LINK}>
          textos das licenças
        </a>
        .
      </p>
    ),
  },
  {
    id: 'ampliar',
    title: 'Ampliar com inteligência artificial',
    content: (
      <p>
        No Melhorar imagem, a ampliação com inteligência artificial usa o modelo Real-ESRGAN, de Xintao Wang e outros (BSD-3-Clause), na
        exportação para ONNX do repositório tinier-upscale-models (BSD-3-Clause). Ele é executado no aparelho pelo ONNX Runtime, da Microsoft
        (MIT):{' '}
        <a href="/licencas/ampliar.txt" className={LEGAL_LINK}>
          textos das licenças
        </a>
        .
      </p>
    ),
  },
  {
    id: 'fontes-dos-documentos',
    title: 'Fontes dos documentos',
    content: (
      <p>
        As fontes Carlito, Arimo, Tinos e Cousine, usadas nos documentos, seguem a licença OFL; as fontes padrão do PDF são da Foxit e do
        projeto Liberation:{' '}
        <a href="/licencas/fontes.txt" className={LEGAL_LINK}>
          textos das licenças das fontes
        </a>
        .
      </p>
    ),
  },
  {
    id: 'interface',
    title: 'Fontes e ícones da interface',
    content: (
      <p>
        As fontes Inter, Abril Fatface, Amatic SC, Anton, Bangers, Bebas Neue, Caveat, Cinzel, Courier Prime, Creepster, Dancing Script, Fredoka, Great Vibes, Lobster, Montserrat, Oswald, Pacifico, Playfair Display, Press Start 2P e Righteous usam a licença OFL; a Permanent Marker, a licença Apache 2.0; e os ícones Lucide, a licença ISC:{' '}
        <a href="/licencas/textos.txt" className={LEGAL_LINK}>
          textos das licenças destas fontes
        </a>
        .
      </p>
    ),
  },
]

/**
 * Licenças de código aberto: o aviso que as licenças das bibliotecas usadas pedem (LGPL do LAME e do libheif, MPL do
 * Mediabunny e outras), no mesmo formato dos Termos (abertura, índice e uma seção por grupo). Ligada pelo rodapé do
 * menu (☰) e pelos Termos de uso.
 */
export function LicensesPage() {
  return (
    <LegalDocument
      title="Licenças de código aberto"
      clauses={false}
      summary={
        <p>
          O Moldak é feito com bibliotecas, modelos e fontes de código aberto. Aqui estão todas, com o que cada uma faz no app, a licença e
          onde ficam o texto da licença e o código-fonte.
        </p>
      }
      sections={SECTIONS}
    />
  )
}
