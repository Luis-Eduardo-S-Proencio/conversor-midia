import { PDFDocument, StandardFonts, clip, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb, type PDFImage } from '@cantoo/pdf-lib'
import { NUMBER_GRAY, NUMBER_SIZE, numberBaseline, planImagePages, type ImagePagesOptions } from '../../core/pdf/image-pages'
import { toEmbeddable } from '../decode-image'
import type { TaskContext } from '../rpc-host'
import { savePdf } from './load'

export interface ImagesToPdfInput extends ImagePagesOptions {
  files: Blob[]
}

/**
 * As imagens entram uma vez cada (o JPG como chega, sem os metadados) e são postas nas páginas pelo plano comum
 * (`planImagePages`), o mesmo da prévia. "Preencher" corta pela célula com um recorte do próprio PDF: a imagem
 * continua inteira no arquivo.
 */
export async function imagesToPdf({ files, ...options }: ImagesToPdfInput, context: TaskContext): Promise<Blob> {
  const doc = await PDFDocument.create({ updateMetadata: false })
  const embedded: PDFImage[] = []
  context.step(files.length > 1 ? 'Preparando as imagens' : 'Preparando a imagem')
  for (const [index, file] of files.entries()) {
    const { bytes, type } = await toEmbeddable(file)
    embedded.push(type === 'image/jpeg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes))
    context.progress(((index + 1) / files.length) * 0.9)
  }
  context.step('Montando as páginas')
  const font = options.numbers ? await doc.embedFont(StandardFonts.Helvetica) : null
  for (const plan of planImagePages(embedded, options)) {
    const page = doc.addPage([plan.width, plan.height])
    // O PDF conta de baixo para cima; o plano, de cima para baixo.
    const flip = (y: number, height: number) => plan.height - y - height
    for (const { index, cell, image } of plan.images) {
      const picture = embedded[index]
      if (!picture) continue
      const cut = options.fit === 'cover' && (image.width > cell.width + 0.01 || image.height > cell.height + 0.01)
      if (cut) page.pushOperators(pushGraphicsState(), rectangle(cell.x, flip(cell.y, cell.height), cell.width, cell.height), clip(), endPath())
      page.drawImage(picture, { x: image.x, y: flip(image.y, image.height), width: image.width, height: image.height })
      if (cut) page.pushOperators(popGraphicsState())
    }
    if (font && plan.number !== null) {
      const text = String(plan.number)
      page.drawText(text, { x: (plan.width - font.widthOfTextAtSize(text, NUMBER_SIZE)) / 2, y: plan.height - numberBaseline(plan, options.margin), size: NUMBER_SIZE, font, color: rgb(NUMBER_GRAY, NUMBER_GRAY, NUMBER_GRAY) })
    }
  }
  context.step('Gravando o PDF')
  context.progress(1)
  return savePdf(doc)
}
