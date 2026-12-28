/**
 * Ponte com o pdf.js, o leitor de PDF do Firefox, dentro do Worker de documentos. A parte dele que interpreta o
 * arquivo costuma rodar num Worker próprio; aqui ela é importada e roda neste mesmo: um Worker só, que ao
 * cancelar encerra tudo de uma vez. Scripts e formulários interativos do PDF nunca rodam.
 */
import { OPS, getDocument, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import 'pdfjs-dist/legacy/build/pdf.worker.mjs'
import jbig2Url from 'pdfjs-dist/wasm/jbig2.wasm?url'
import openJpegUrl from 'pdfjs-dist/wasm/openjpeg.wasm?url'
import type { Matrix, Rect } from '../core/document/geometry'
import { meanColor } from '../core/document/gradients'
import { watch } from '../core/watchdog'
import type { LinkArea } from '../core/document/page-content'
import { readPage, trackPainting, type OperatorTable, type PageSource, type Painted, type PdfFont, type ReadPage } from '../core/document/read-page'
import { readTags, type PageTags } from '../core/document/structure'
import { IMAGE_LIMITS } from '../core/image/inspect'

/** Imagem maior que isto (em pixels) não é decodificada: nenhum navegador a desenharia (ver `IMAGE_LIMITS`). */
const MAX_IMAGE_PIXELS = IMAGE_LIMITS.maxPixels

/** Decodificadores de imagem em WebAssembly (JPEG 2000 e JBIG2), baixados só quando o PDF os usa. */
const WASM_FILES: Readonly<Record<string, string>> = { 'openjpeg.wasm': openJpegUrl, 'jbig2.wasm': jbig2Url }

/** Fontes padrão do PDF (Helvetica, Times, Courier...), baixadas só quando o arquivo as usa sem trazê-las dentro. */
const FONT_URLS = import.meta.glob<string>('../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', { query: '?url', import: 'default', eager: true })
const FONT_FILES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(FONT_URLS).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]))

class SiteFiles {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const url = WASM_FILES[filename] ?? FONT_FILES[filename]
    // Tabelas de idiomas asiáticos não vêm com o site: o pdf.js segue sem elas.
    if (!url) throw new Error(`Arquivo não incluído: ${filename}`)
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Não foi possível ler ${filename}`)
    return new Uint8Array(await response.arrayBuffer())
  }
}

interface CanvasEntry {
  canvas: OffscreenCanvas | null
  context: OffscreenCanvasRenderingContext2D | null
}

/** Canvas para o pdf.js desenhar fora da página (ele espera um documento, que o Worker não tem). */
class WorkerCanvasFactory {
  create(width: number, height: number): CanvasEntry {
    const canvas = new OffscreenCanvas(width, height)
    return { canvas, context: canvas.getContext('2d', { willReadFrequently: true }) }
  }

  reset(entry: CanvasEntry, width: number, height: number): void {
    if (!entry.canvas) return
    entry.canvas.width = width
    entry.canvas.height = height
  }

  destroy(entry: CanvasEntry): void {
    if (entry.canvas) entry.canvas.width = entry.canvas.height = 0
    entry.canvas = null
    entry.context = null
  }

  getNoAlphaContext(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D | null {
    return canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  }
}

/** Sem filtros SVG no Worker: o pdf.js usa as contas dele. */
class NoFilters {
  addFilter = () => 'none'
  addHCMFilter = () => 'none'
  addAlphaFilter = () => 'none'
  addLuminosityFilter = () => 'none'
  addKnockoutFilter = () => 'none'
  addHighlightHCMFilter = () => 'none'
  addSelectionHCMFilter = () => 'none'
  addSelectionFilter = () => 'none'
  createSelectionStyle = () => null
  destroy = () => {}
}

/** Pixels como o pdf.js os entrega: 1 bit por pixel, RGB ou RGBA. */
export interface PdfImageData {
  width: number
  height: number
  kind?: number
  data: Uint8Array | Uint8ClampedArray
}

export async function openPdf(file: Blob, password?: string): Promise<PDFDocumentProxy> {
  const options = {
    data: new Uint8Array(await file.arrayBuffer()),
    verbosity: 0,
    // As fontes do PDF só servem para desenhar figuras, por contorno: o Worker não tem onde instalá-las.
    disableFontFace: true,
    useSystemFonts: false,
    fontExtraProperties: true,
    // Pixels crus, iguais em todos os navegadores, no lugar de ImageBitmap.
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    disableWorkerRendering: true,
    maxImageSize: MAX_IMAGE_PIXELS,
    useWorkerFetch: false,
    wasmUrl: '/',
    standardFontDataUrl: '/',
    ...(password !== undefined && { password }),
    BinaryDataFactory: SiteFiles,
    CanvasFactory: WorkerCanvasFactory,
    FilterFactory: NoFilters,
  }
  return getDocument(options).promise
}

/** Um objeto que o leitor nunca entrega (imagem estragada, falta de memória) não pode prender o documento inteiro. */
const OBJECT_TIMEOUT_MS = 30_000

/** Objeto do PDF já recebido do leitor (fonte ou imagem); `null` quando ele falhou ou não chegou. */
function resolveObject(page: PDFPageProxy, id: string): Promise<unknown> {
  const store = id.startsWith('g_') ? page.commonObjs : page.objs
  return new Promise((resolve) => {
    const guard = watch(() => resolve(null), OBJECT_TIMEOUT_MS)
    const settle = (value: unknown) => {
      guard.stop()
      resolve(value)
    }
    store.get(id, settle, () => settle(null))
  })
}

export async function readImage(page: PDFPageProxy, id: string): Promise<PdfImageData | null> {
  return asImageData(await resolveObject(page, id))
}

export function asImageData(value: unknown): PdfImageData | null {
  if (typeof value !== 'object' || value === null) return null
  const image = value as Partial<PdfImageData>
  const isBytes = image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray
  return isBytes && Number.isInteger(image.width) && Number.isInteger(image.height) && (image.width ?? 0) > 0 && (image.height ?? 0) > 0 ? (image as PdfImageData) : null
}

function describeFont(value: unknown): PdfFont | null {
  if (typeof value !== 'object' || value === null) return null
  const font = value as { name?: unknown; bold?: unknown; black?: unknown; italic?: unknown; isSerifFont?: unknown; isMonospace?: unknown; fontMatrix?: ArrayLike<number>; vertical?: unknown }
  return {
    name: typeof font.name === 'string' ? font.name : '',
    bold: Boolean(font.bold ?? font.black),
    italic: Boolean(font.italic),
    serif: Boolean(font.isSerifFont),
    monospace: Boolean(font.isMonospace),
    widthScale: Math.abs(font.fontMatrix?.[0] ?? 0.001) || 0.001,
    vertical: Boolean(font.vertical),
  }
}

async function readLinks(page: PDFPageProxy, viewport: { convertToViewportPoint: (x: number, y: number) => number[] }): Promise<LinkArea[]> {
  const annotations = (await page.getAnnotations()) as Array<{ subtype?: string; url?: unknown; rect?: ArrayLike<number> }>
  return annotations.flatMap((annotation): LinkArea[] => {
    const { rect, url } = annotation
    if (annotation.subtype !== 'Link' || typeof url !== 'string' || !rect) return []
    const [ax = 0, ay = 0] = viewport.convertToViewportPoint(rect[0] ?? 0, rect[1] ?? 0)
    const [bx = 0, by = 0] = viewport.convertToViewportPoint(rect[2] ?? 0, rect[3] ?? 0)
    return [{ x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by), url }]
  })
}

/** O que é preciso para acompanhar a lista de desenho de uma página (ver `trackPainting`). */
export type PaintSource = Omit<PageSource, 'fnArray' | 'argsArray'>

export interface PdfPageResult {
  read: ReadPage
  source: PaintSource
  tags: PageTags | undefined
  /** Rotação usada na leitura: figuras desenhadas depois precisam da mesma. */
  rotation: number
}

/** Conteúdo de uma página. Texto quase todo deitado (tabela larga em folha em pé) faz a página ser lida girada. */
export async function readPdfPage(doc: PDFDocumentProxy, page: PDFPageProxy): Promise<PdfPageResult> {
  const operators = await page.getOperatorList()
  const layers = await doc.getOptionalContentConfig()
  const fonts = new Map<string, PdfFont>()
  for (let index = 0; index < operators.fnArray.length; index += 1) {
    if (operators.fnArray[index] !== OPS.dependency) continue
    for (const id of operators.argsArray[index] as string[]) {
      if (!id.startsWith('g_') || fonts.has(id)) continue
      const font = describeFont(await resolveObject(page, id))
      if (font) fonts.set(id, font)
    }
  }
  const gradients = await readGradients(page, operators)
  const sourceAt = async (rotation: number): Promise<PaintSource> => {
    const viewport = page.getViewport({ scale: 1, rotation })
    return {
      operators: OPS as unknown as OperatorTable,
      viewport: viewport.transform as unknown as Matrix,
      width: viewport.width,
      height: viewport.height,
      font: (id) => fonts.get(id),
      gradient: (id) => gradients.get(id),
      isVisible: (properties) => Boolean(layers.isVisible(properties)),
      links: await readLinks(page, viewport),
    }
  }
  const read = (source: PaintSource) => readPage({ ...source, fnArray: operators.fnArray, argsArray: operators.argsArray })
  const tags = readTags(await page.getStructTree(), `p${page.pageNumber}`)
  const uprightSource = await sourceAt(page.rotate)
  const upright = read(uprightSource)
  const [normal, right, , left] = upright.directions
  const lying = Math.max(right, left)
  if (lying < 40 || lying < normal * 3) return { read: upright, source: uprightSource, tags, rotation: page.rotate }
  // Texto que desce (90°) fica em pé girando a página 270°, e vice-versa.
  const rotation = (page.rotate + (right > left ? 270 : 90)) % 360
  const source = await sourceAt(rotation)
  return { read: read(source), source, tags, rotation }
}

/** Cor média de cada degradê usado na página, pelo nome dele. */
async function readGradients(page: PDFPageProxy, operators: { fnArray: ArrayLike<number>; argsArray: unknown[] }): Promise<Map<string, string>> {
  const colors = new Map<string, string>()
  for (let index = 0; index < operators.fnArray.length; index += 1) {
    const fn = operators.fnArray[index]
    if (fn !== OPS.setFillColorN && fn !== OPS.shadingFill) continue
    const args = operators.argsArray[index] as unknown[]
    const id = fn === OPS.shadingFill ? args[0] : args[0] === 'Shading' ? args[1] : undefined
    if (typeof id !== 'string' || colors.has(id)) continue
    const color = meanColor(await resolveObject(page, id))
    if (color !== undefined) colors.set(id, color)
  }
  return colors
}

/** Desenhar só parte do que há na página: `shows` decide por comando de pintura. O que não é pintado fica transparente. */
export interface LayerFilter {
  source: PaintSource
  shows: (painted: Painted) => boolean
}

/** Desenha a página (ou uma área dela) num canvas; `null` onde o Worker não tem canvas. */
export async function drawPage(page: PDFPageProxy, rotation: number, area: Rect, scale: number, layer?: LayerFilter): Promise<OffscreenCanvas | null> {
  if (typeof OffscreenCanvas === 'undefined') return null
  const canvas = new OffscreenCanvas(Math.max(1, Math.ceil((area.x1 - area.x0) * scale)), Math.max(1, Math.ceil((area.y1 - area.y0) * scale)))
  const context = canvas.getContext('2d')
  if (!context) return null
  if (!layer) {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  const track = layer && trackPainting(layer.source)
  const parameters = {
    canvas: null,
    // O pdf.js só usa o que os dois contextos têm em comum.
    canvasContext: context as unknown as CanvasRenderingContext2D,
    viewport: page.getViewport({ scale, rotation }),
    transform: [1, 0, 0, 1, -area.x0 * scale, -area.y0 * scale],
    ...(track && {
      background: 'rgba(0, 0, 0, 0)',
      // O pdf.js consulta comando a comando, na ordem. A lista desta hora pode não ser a da leitura (ele junta
      // comandos ao desenhar): por isso a posição de cada um é recalculada aqui, e não guardada.
      operationsFilter: (index: number, list: { fnArray: ArrayLike<number>; argsArray: unknown[] }) => {
        const painted = track(list.fnArray[index] ?? -1, list.argsArray[index])
        return painted === null || layer.shows(painted)
      },
    }),
  }
  await page.render(parameters).promise
  return canvas
}
