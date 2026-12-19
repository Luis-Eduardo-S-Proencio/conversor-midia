/** Camada de texto invisível sobre páginas escaneadas: o PDF passa a ser pesquisável e copiável. */
import { TextRenderingMode, popGraphicsState, pushGraphicsState, setCharacterSqueeze } from '@cantoo/pdf-lib'
import { ocrLines, type OcrPage } from '../../core/ocr/words'
import { toWinAnsi } from '../../core/pdf/elements'
import type { TaskContext } from '../rpc-host'
import { Fonts, onDisplay } from './draw'
import { imagesToPdf } from './images-to-pdf'
import { loadPdf, savePdf } from './load'

export interface TextLayerInput {
  /** PDF original; ou as imagens, que viram um PDF antes. */
  source: { kind: 'pdf'; file: Blob } | { kind: 'images'; files: Blob[] }
  /** Reconhecimento de cada página; `null` nas que já têm texto. */
  pages: Array<OcrPage | null>
}

export async function addTextLayer({ source, pages }: TextLayerInput, context: TaskContext): Promise<Blob> {
  const file = source.kind === 'pdf' ? source.file : await imagesToPdf({ files: source.files, size: 'image', orientation: 'auto', margin: 0, fit: 'contain', perPage: 1, gap: 0, numbers: false }, { progress: () => {}, step: () => {} })
  const doc = await loadPdf(file)
  const font = await new Fonts(doc).get('sans')
  for (const [index, ocr] of pages.entries()) {
    if (!ocr || index >= doc.getPageCount()) continue
    const page = doc.getPage(index)
    onDisplay(page, ({ width, height }) => {
      const scale = width / ocr.width
      for (const line of ocrLines(ocr)) {
        for (const word of line.words) {
          const { text } = toWinAnsi(word.text)
          const size = Math.max(1, line.size * scale)
          const natural = font.widthOfTextAtSize(text, size)
          if (natural <= 0) continue
          // Cada palavra ocupa exatamente a largura dela na imagem: a seleção cai no lugar certo.
          const squeeze = (((word.x1 - word.x0) * scale) / natural) * 100
          page.pushOperators(pushGraphicsState(), setCharacterSqueeze(Math.min(1000, Math.max(5, squeeze))))
          page.drawText(`${text} `, { x: word.x0 * scale, y: height - line.baseline * scale, size, font, renderMode: TextRenderingMode.Invisible })
          page.pushOperators(popGraphicsState())
        }
      }
    })
    context.progress((index + 1) / pages.length)
  }
  return savePdf(doc)
}
