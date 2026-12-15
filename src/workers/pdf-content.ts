/** Conteúdo de uma página do PDF com as figuras já prontas (imagens e desenhos), comum às conversões. */
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { findFigures, replaceWithFigure } from '../core/document/figures'
import { findFormulas } from '../core/document/formulas'
import type { Rect } from '../core/document/geometry'
import type { PageContent } from '../core/document/page-content'
import type { PageTags } from '../core/document/structure'
import type { MediaStore } from './pdf-images'
import { asImageData, drawPage, readImage, readPdfPage } from './pdf-source'

/** Nitidez das figuras desenhadas (216 pontos por polegada), até o limite de pixels. */
const FIGURE_SCALE = 3
/** Fórmulas são pequenas e cheias de letras finas: 288 pontos por polegada. */
const FORMULA_SCALE = 4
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
    /** Cada área desenhada pelo pdf.js vira uma figura no lugar do que havia nela. */
    const drawAreas = async (areas: readonly Rect[], name: string, sharpness: number) => {
      for (const [index, area] of areas.entries()) {
        const scale = Math.min(sharpness, Math.sqrt(FIGURE_MAX_PIXELS / Math.max(1, (area.x1 - area.x0) * (area.y1 - area.y0))))
        const canvas = await drawPage(page, rotation, area, scale)
        if (!canvas) return
        const key = `${name}-${number}-${index}`
        media.addBlob(key, await canvas.convertToBlob({ type: 'image/png' }))
        canvas.width = canvas.height = 0
        content = replaceWithFigure(content, area, key)
      }
    }
    if (drawings && figures) {
      await drawAreas(findFigures(content), 'figura', FIGURE_SCALE)
      // Depois das figuras: a fórmula dentro de um gráfico já foi junto com ele.
      await drawAreas(findFormulas(content), 'formula', FORMULA_SCALE)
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
