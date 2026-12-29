import type { ReactNode } from 'react'
import { LEGAL_LINK, LegalDocument, LegalList, Strong, type LegalSection } from './legal/LegalDocument'
import { LAME_VERSION, LIBDE265_VERSION, LIBRARY_VERSIONS, SOURCES } from './library-versions'

function Source({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} rel="noopener noreferrer" className={LEGAL_LINK}>
      {children}
    </a>
  )
}

function Code({ children }: { children: string }) {
  return <code className="font-mono text-[0.92em] wrap-anywhere text-fg">{children}</code>
}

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
        , sob a{' '}
        <a href="/licencas/mediabunny-mpl.txt" className={LEGAL_LINK}>
          licença MPL 2.0
        </a>
        , sem alterações. O código-fonte da versão usada está em Código-fonte e troca de bibliotecas, no fim desta página.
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
        . A versão exata e como trocá-la estão em Código-fonte e troca de bibliotecas, no fim desta página.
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
        , da Mozilla (que inclui o core-js, MIT), e com os decodificadores de imagem OpenJPEG e PDFium, sob as{' '}
        <a href="/licencas/pdfjs.txt" className={LEGAL_LINK}>
          licenças Apache 2.0, MIT e BSD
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
        escaneado é reconhecido pelo Tesseract (Apache 2.0), e os QR Codes são gerados pelo uqr (MIT). Os
        arquivos ZIP usam o fflate (MIT), e o pdf-lib, o pako (MIT e Zlib). O qpdf e o Tesseract incluem as bibliotecas zlib, libjpeg-turbo,
        libjpeg, Leptonica, libpng, libtiff, libwebp, giflib e openlibm, sob licenças permissivas. Este software se baseia, em parte, no trabalho
        do Independent JPEG Group:{' '}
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
        . As versões exatas e como trocá-las estão em Código-fonte e troca de bibliotecas, no fim desta página.
      </p>
    ),
  },
  {
    id: 'avif',
    title: 'AVIF',
    content: (
      <p>
        O AVIF é gerado pelo jSquash, com o libavif, o libaom e o libsharpyuv, sob as{' '}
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
        compactada em 8 bits (Apache 2.0). A procedência do modelo está descrita no arquivo das licenças. Ele é executado no aparelho pelo ONNX Runtime, da Microsoft (MIT):{' '}
        <a href="/licencas/remover-fundo.txt" className={LEGAL_LINK}>
          textos das licenças
        </a>
        .
      </p>
    ),
  },
  {
    id: 'ampliar',
    title: 'Melhorar imagem com inteligência artificial',
    content: (
      <p>
        O Melhorar imagem com inteligência artificial usa dois modelos do Real-ESRGAN, de Xintao Wang e outros (BSD-3-Clause): um para fotos, na
        exportação para ONNX do repositório tinier-upscale-models (BSD-3-Clause), e outro para desenhos e textos, na do repositório
        skillsafe-ai/realesr-animevideov3 (BSD-3-Clause). A procedência dos modelos está descrita no arquivo das licenças. Eles são executados no aparelho pelo ONNX Runtime, da Microsoft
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
    title: 'Interface, fontes e ícones',
    content: (
      <p>
        A interface é feita com o React, o React Router, o culori, o html-entities e o node-html-better-parser (MIT), o React Image Crop (ISC), os
        ícones Lucide (ISC), a fonte Inter (OFL) e o tslib (0BSD):{' '}
        <a href="/licencas/interface.txt" className={LEGAL_LINK}>
          textos das licenças da interface
        </a>
        .{' '}
        Nos textos sobre fotos e vídeos, as fontes Abril Fatface, Amatic SC, Anton, Bangers, Bebas Neue, Caveat, Cinzel, Courier Prime, Creepster, Dancing Script, Fredoka, Great Vibes, Lobster, Montserrat, Oswald, Pacifico, Playfair Display, Press Start 2P e Righteous usam a licença OFL, e a Permanent Marker, a licença Apache 2.0:{' '}
        <a href="/licencas/textos.txt" className={LEGAL_LINK}>
          textos das licenças destas fontes
        </a>
        .
      </p>
    ),
  },
  {
    id: 'codigo-fonte',
    title: 'Código-fonte e troca de bibliotecas',
    content: (
      <>
        <p>
          As licenças MPL e LGPL garantem a você o código-fonte destas bibliotecas, e a LGPL, também o direito de usar o Moldak com uma versão
          modificada delas. Todas são usadas <Strong>sem alterações</Strong>, nestas versões:
        </p>
        <LegalList>
          <li>
            <Source href={SOURCES.mediabunny}>{`Mediabunny ${LIBRARY_VERSIONS.mediabunny}`}</Source> e <Source href={SOURCES.mp3Encoder}>{`mp3-encoder ${LIBRARY_VERSIONS['@mediabunny/mp3-encoder']}`}</Source> (MPL 2.0);
          </li>
          <li>
            <Source href={SOURCES.lame}>{`LAME ${LAME_VERSION}`}</Source> (LGPL 2 ou posterior), compilado dentro do mp3-encoder;
          </li>
          <li>
            <Source href={SOURCES.libheif}>{`libheif ${LIBRARY_VERSIONS['libheif-js']}`}</Source> e <Source href={SOURCES.libde265}>{`libde265 ${LIBDE265_VERSION}`}</Source> (LGPL 3.0), compilados pelo{' '}
            <Source href={SOURCES.libheifJs}>{`libheif-js ${LIBRARY_VERSIONS['libheif-js']}`}</Source> com o <Source href={SOURCES.libheifBuild}>libheif-emscripten</Source>.
          </li>
        </LegalList>
        <p>Para usar a sua versão de uma delas:</p>
        <ol className="grid list-decimal gap-2.5 pl-5 marker:text-fg-subtle">
          <li>
            Baixe o <Source href={SOURCES.moldak}>código do Moldak</Source> e execute <Code>npm install</Code>. Para este fim, você pode copiar, compilar e executar o Moldak.
          </li>
          <li>
            LAME: altere o código, siga a seção Building and development do mp3-encoder e substitua a pasta <Code>node_modules/@mediabunny/mp3-encoder/dist</Code>.
          </li>
          <li>
            libheif e libde265: altere o código, compile com o libheif-emscripten e substitua os arquivos <Code>libheif.js</Code> e{' '}
            <Code>libheif.wasm</Code> em <Code>node_modules/libheif-js/libheif-wasm</Code>.
          </li>
          <li>
            Execute <Code>npm run build</Code> e <Code>npm run preview</Code>: o Moldak abre no seu computador com a sua versão.
          </li>
        </ol>
      </>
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
