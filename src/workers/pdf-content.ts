/** Conteúdo de uma página do PDF com as figuras já prontas (imagens e desenhos), comum às conversões. */
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { belongsTo, findFigures, findLayers, replaceWithFigure, type Layer } from '../core/document/figures'
import { findFormulas } from '../core/document/formulas'
import { centerInside, type Rect } from '../core/document/geometry'
import { gradientAreas, settleGradients } from '../core/document/gradients'
import { spanRect } from '../core/document/lines'
import type { Gradient, PageContent, PlacedImage } from '../core/document/page-content'
import type { Painted } from '../core/document/read-page'
import type { PageTags } from '../core/document/structure'
import type { MediaStore } from './pdf-images'
import { asImageData, drawPage, readImage, readPdfPage } from './pdf-source'

/** Nitidez das figuras desenhadas (216 pontos por polegada), até o limite de pixels. */
const FIGURE_SCALE = 3
/** Fórmulas são pequenas e cheias de letras finas: 288 pontos por polegada. */
const FORMULA_SCALE = 4
const FIGURE_MAX_PIXELS = 12_000_000
/** Degradê não tem detalhe fino: 144 pontos por polegada, e no máximo o tamanho de uma tela grande. */
const GRADIENT_SCALE = 2
const GRADIENT_MAX_PIXELS = 2_500_000
/** Mais degradês que isto numa página: um desenho feito deles, e não fundos (cada figura custa um desenho da página). */
const MAX_GRADIENTS = 24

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
  /** Para slides: degradês e desenhos em figuras transparentes, com o texto de fora sempre que ele puder continuar editável. */
  layered?: boolean
}

const sameArea = (a: Rect, b: Rect) => Math.abs(a.x0 - b.x0) < 0.5 && Math.abs(a.x1 - b.x1) < 0.5 && Math.abs(a.y0 - b.y0) < 0.5 && Math.abs(a.y1 - b.y1) < 0.5

export async function readContent(doc: PDFDocumentProxy, number: number, media: MediaStore, { drawings = true, figures = true, layered = false }: ReadOptions = {}): Promise<PageReading> {
  const page = await doc.getPage(number)
  try {
    const { read, source, tags, rotation } = await readPdfPage(doc, page)
    let { content } = read
    /** Desenha a área e guarda a figura; `null` onde o Worker não tem canvas. */
    const draw = async (area: Rect, sharpness: number, maxPixels: number, shows?: (painted: Painted) => boolean): Promise<string | null> => {
      const scale = Math.min(sharpness, Math.sqrt(maxPixels / Math.max(1, (area.x1 - area.x0) * (area.y1 - area.y0))))
      const canvas = await drawPage(page, rotation, area, scale, shows && { source, shows })
      if (!canvas) return null
      const blob = await canvas.convertToBlob({ type: 'image/png' })
      canvas.width = canvas.height = 0
      return media.addDrawing(blob)
    }
    /** Cada área desenhada pelo pdf.js vira uma figura no lugar do que havia nela. */
    const drawAreas = async (areas: readonly Rect[], sharpness: number) => {
      for (const area of areas) {
        const key = await draw(area, sharpness, FIGURE_MAX_PIXELS)
        if (key === null) return
        content = replaceWithFigure(content, area, key)
      }
    }
    /** Os fundos em degradê, cada um sozinho: o texto e o resto da página ficam de fora. */
    const drawGradients = async (areas: readonly Gradient[]) => {
      const drawn: PlacedImage[] = []
      for (const { x0, y0, x1, y1, order } of areas) {
        const area = { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(content.width, x1), y1: Math.min(content.height, y1) }
        const key = await draw(area, GRADIENT_SCALE, GRADIENT_MAX_PIXELS, ({ kind, box }) => kind === 'gradient' && sameArea(box, { x0, y0, x1, y1 }))
        if (key === null) return
        drawn.push({ ...area, source: { kind: 'object', id: '' }, media: key, quarterTurns: 0, mirrored: false, order, backdrop: true })
      }
      content = { ...content, images: [...drawn, ...content.images] }
    }
    /** Os desenhos, cada um só com o que é dele: sem o fundo da página e sem o texto que continua editável. */
    const drawLayers = async (layers: readonly Layer[]) => {
      for (const layer of layers) {
        const stays = replaceWithFigure(content, layer, '').runs.map(spanRect)
        const key = await draw(layer, FIGURE_SCALE, FIGURE_MAX_PIXELS, ({ kind, box }) => {
          if (!belongsTo(box, layer)) return false
          return kind !== 'text' || (!layer.keepsText && !stays.some((run) => centerInside(box, run)))
        })
        if (key === null) return
        content = replaceWithFigure(content, layer, key)
      }
    }
    const areas = gradientAreas(content)
    if (!drawings || !figures) content = settleGradients(content)
    else if (layered) {
      // Muitos: é um desenho feito de degradês, e não os fundos da página.
      const isArt = areas.length > MAX_GRADIENTS
      content = { ...content, gradients: [], drawings: isArt ? [...content.drawings, ...areas.map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 }))] : content.drawings }
      const layers = findLayers(content)
      // O degradê que é parte de um desenho (uma elipse) sai com ele.
      await drawGradients(areas.filter((area) => !layers.some((layer) => belongsTo(area, layer))))
      await drawLayers(layers)
      await drawAreas(findFormulas(content), FORMULA_SCALE)
    } else {
      content = settleGradients(content)
      await drawAreas(findFigures(content), FIGURE_SCALE)
      // Depois das figuras: a fórmula dentro de um gráfico já foi junto com ele.
      await drawAreas(findFormulas(content), FORMULA_SCALE)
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
