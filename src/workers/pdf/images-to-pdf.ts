import { PDFDocument } from '@cantoo/pdf-lib'
import { toEmbeddable } from '../decode-image'
import type { TaskContext } from '../rpc-host'
import { savePdf } from './load'

export interface ImagesToPdfInput {
  files: Blob[]
  size: 'image' | 'a4' | 'letter'
  orientation: 'auto' | 'portrait' | 'landscape'
  /** Em pontos. */
  margin: number
}

const SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const

/** Pixels por ponto ao ajustar a página à imagem (96 pontos por polegada, como na tela). */
const IMAGE_SCALE = 0.75
/** Maior lado de página que os leitores abrem. */
const MAX_SIDE = 14_000

export async function imagesToPdf({ files, size, orientation, margin }: ImagesToPdfInput, context: TaskContext): Promise<Blob> {
  const doc = await PDFDocument.create({ updateMetadata: false })
  for (const [index, file] of files.entries()) {
    const { bytes, type } = await toEmbeddable(file)
    const image = type === 'image/jpeg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes)
    if (size === 'image') {
      const scale = Math.min(IMAGE_SCALE, (MAX_SIDE - 2 * margin) / Math.max(image.width, image.height))
      const [width, height] = [image.width * scale, image.height * scale]
      doc.addPage([width + 2 * margin, height + 2 * margin]).drawImage(image, { x: margin, y: margin, width, height })
    } else {
      const [short, long] = SIZES[size]
      const landscape = orientation === 'landscape' || (orientation === 'auto' && image.width > image.height)
      const [pageWidth, pageHeight] = landscape ? [long, short] : [short, long]
      const scale = Math.min((pageWidth - 2 * margin) / image.width, (pageHeight - 2 * margin) / image.height)
      const [width, height] = [image.width * scale, image.height * scale]
      doc.addPage([pageWidth, pageHeight]).drawImage(image, { x: (pageWidth - width) / 2, y: (pageHeight - height) / 2, width, height })
    }
    context.progress((index + 1) / files.length)
  }
  return savePdf(doc)
}
