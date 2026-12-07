import { Container } from '../components/layout/Container'
import { TopAppBar } from '../components/layout/TopAppBar'

const LINK = 'text-accent underline underline-offset-4 transition-colors hover:text-fg'

/**
 * Licenças de código aberto: o aviso que as licenças das bibliotecas usadas pedem (LGPL do LAME e do
 * libheif, MPL do Mediabunny e outras). Fora do Sobre, a pedido; ligada pelo rodapé do menu (☰), como nos apps.
 */
export function LicensesPage() {
  return (
    <>
      <title>Licenças de código aberto · Media Tools</title>
      <TopAppBar title="Licenças de código aberto" backTo="/" />
      <Container className="pt-4 pb-14 md:pt-8">
        <div className="mx-auto max-w-2xl">
          {/* Frases com links no meio: a exceção de alvo pequeno da WCAG 2.5.8 vale para texto corrido. */}
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-1 text-secondary text-fg-muted">
            <li className="px-4 py-4">
              <p>
                Os vídeos são lidos e gerados com o{' '}
                <a href="https://github.com/Vanilagy/mediabunny" rel="noopener noreferrer" className={LINK}>
                  Mediabunny
                </a>
                , sob a licença MPL-2.0. O código-fonte está no link.
              </p>
            </li>
            <li className="px-4 py-4">
              <p>
                O MP3 é gerado pelo LAME, distribuído sob a{' '}
                <a href="/licencas/lame-lgpl.txt" className={LINK}>
                  licença LGPL
                </a>
                , com o código-fonte em{' '}
                <a href="https://lame.sourceforge.io" rel="noopener noreferrer" className={LINK}>
                  lame.sourceforge.io
                </a>
                .
              </p>
            </li>
            <li className="px-4 py-4">
              <p>
                Os PDFs são lidos com o{' '}
                <a href="https://github.com/mozilla/pdf.js" rel="noopener noreferrer" className={LINK}>
                  PDF.js
                </a>
                , da Mozilla, e com os decodificadores de imagem OpenJPEG e PDFium, sob as{' '}
                <a href="/licencas/pdfjs.txt" className={LINK}>
                  licenças Apache 2.0 e BSD
                </a>
                .
              </p>
            </li>
            <li className="px-4 py-4">
              <p>
                Os PDFs são editados e montados com o pdf-lib (MIT) e o fontkit (MIT), e as senhas e os reparos usam o qpdf (Apache 2.0). O texto
                escaneado é reconhecido pelo Tesseract (Apache 2.0), e os QR Codes são gerados pelo uqr (MIT):{' '}
                <a href="/licencas/documentos.txt" className={LINK}>
                textos das licenças
                </a>
                .
              </p>
            </li>
            <li className="px-4 py-4">
              <p>
                As fotos HEIC são lidas pelo libheif e pelo libde265, sob a{' '}
                <a href="/licencas/libheif-lgpl.txt" className={LINK}>
                licença LGPL 3.0
                </a>
                , com o código-fonte em{' '}
                <a href="https://github.com/strukturag/libheif" rel="noopener noreferrer" className={LINK}>
                github.com/strukturag/libheif
                </a>
                .
              </p>
            </li>
            <li className="px-4 py-4">
              <p>
                O AVIF é gerado pelo jSquash, com o libavif e o libaom, sob as{' '}
                <a href="/licencas/avif.txt" className={LINK}>
                licenças Apache 2.0 e BSD
                </a>
                .
              </p>
            </li>
            <li className="px-4 py-4">
              <p>
                A fala é transcrita pelo modelo Whisper, da OpenAI (MIT), na versão do onnx-community (Apache 2.0). O detector de fala é o Silero
                VAD (MIT). Quem fala é separado pelo pyannote segmentation 3.0 (MIT) e pelo WeSpeaker ResNet34, treinado na VoxCeleb e publicado
                pelo pyannote (CC BY 4.0). Tudo é executado no aparelho pelo Transformers.js, do Hugging Face (Apache 2.0, com o Jinja, MIT), e
                pelo ONNX Runtime, da Microsoft (MIT):{' '}
                <a href="/licencas/transcricao.txt" className={LINK}>
                  textos das licenças
                </a>
                .
              </p>
            </li>
            <li className="px-4 py-4">
              <p>
                As fontes Carlito, Arimo, Tinos e Cousine, usadas nos documentos, seguem a licença OFL; as fontes padrão do PDF são da Foxit e do
                projeto Liberation:{' '}
                <a href="/licencas/fontes.txt" className={LINK}>
                textos das licenças das fontes
                </a>
                .
              </p>
            </li>
            <li className="px-4 py-4">
              <p>
                As fontes Inter, Dancing Script, Playfair Display, Courier Prime, Fredoka, Bebas Neue e Caveat usam a licença OFL, e os
                ícones Lucide, a licença ISC.
              </p>
            </li>
          </ul>
        </div>
      </Container>
    </>
  )
}
