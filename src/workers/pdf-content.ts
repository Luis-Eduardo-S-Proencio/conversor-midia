/** Conteúdo de uma página do PDF com as figuras já prontas (imagens e desenhos), comum às conversões. */
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { findFigures, replaceWithFigure } from '../core/document/figures'
import type { PageContent } from '../core/document/page-content'
import type { PageTags } from '../core/document/structure'
import type { MediaStore } from './pdf-images'
import { asImageData, drawPage, readImage, readPdfPage } from './pdf-source'

/** Nitidez das figuras desenhadas (216 pontos por polegada), até o limite de pixels. */
const FIGURE_SCALE = 3
const FIGURE_MAX_PIXELS = 12_000_000

export interface PageReading {
  content: PageContent
  tags: PageTags | undefined
  missingImages: number
}

export interface ReadOptions {
  /** Desenhos vetoriais viram figura (padrão). */
  drawings?: boolean
  /** Figuras e desenhos são lidos (padrão); sem isso, só o texto. */
  figures?: boolean
}

export async function readContent(doc: PDFDocumentProxy, number: number, media: MediaStore, { drawings = true, figures = true }: ReadOptions = {}): Promise<PageReading> {
  const page = await doc.getPage(number)
  try {
    const { read, tags, rotation } = await readPdfPage(doc, page)
    let { content } = read
    for (const [index, area] of (drawings && figures ? findFigures(content) : []).entries()) {
      const scale = Math.min(FIGURE_SCALE, Math.sqrt(FIGURE_MAX_PIXELS / Math.max(1, (area.x1 - area.x0) * (area.y1 - area.y0))))
      const canvas = await drawPage(page, rotation, area, scale)
      if (!canvas) break
      const key = `figura-${number}-${index}`
      media.addBlob(key, await canvas.convertToBlob({ type: 'image/png' }))
      canvas.width = canvas.height = 0
      content = replaceWithFigure(content, area, key)
    }
    let missingImages = 0
    for (const image of figures ? content.images : []) {
      if (image.media !== undefined) continue
      const pixels = image.source.kind === 'object' ? await readImage(page, image.source.id) : asImageData(image.source.data)
      if (pixels) image.media = await media.add(pixels, image)
      else missingImages += 1
    }
    return { content, tags, missingImages }
  } finally {
    page.cleanup()
  }
}
