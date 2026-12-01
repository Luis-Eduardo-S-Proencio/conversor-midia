/** Grava no PDF as operações de desenho das páginas. */
import { PDFArray, PDFDocument, PDFName, PDFString, concatTransformationMatrix, popGraphicsState, pushGraphicsState, type PDFImage, type PDFPage } from '@cantoo/pdf-lib'
import { safeLink } from '../../core/document/docx'
import type { Op, OpsPage } from '../../core/office/ops'
import { decodeImage, createCanvas, toEmbeddable } from '../decode-image'
import { color } from '../pdf/draw'
import type { OfficeFonts } from './fonts'

/** Maior lado de uma figura no PDF: acima disto o arquivo cresce sem ganho na leitura. */
const MAX_IMAGE_SIDE = 3000

export type ImageSource = (path: string) => Blob | null

/** Figuras do documento: cada uma entra uma vez, e as recortadas são recortadas antes. */
export class OfficeImages {
  private readonly doc: PDFDocument
  private readonly source: ImageSource
  private readonly cache = new Map<string, PDFImage | null>()
  /** Figuras que não deu para ler (ex.: desenho EMF do Windows). */
  missing = 0

  constructor(doc: PDFDocument, source: ImageSource) {
    this.doc = doc
    this.source = source
  }

  private key = (op: Extract<Op, { op: 'image' }>) => `${op.image}|${op.crop ? `${op.crop.left},${op.crop.top},${op.crop.right},${op.crop.bottom}` : ''}`

  async prepare(op: Extract<Op, { op: 'image' }>): Promise<void> {
    const key = this.key(op)
    if (this.cache.has(key)) return
    const blob = this.source(op.image)
    let image: PDFImage | null = null
    try {
      if (blob) image = await this.embed(blob, op.crop)
    } catch (error) {
      if (import.meta.env.DEV) console.warn(error)
    }
    if (!image) this.missing += 1
    this.cache.set(key, image)
  }

  private async embed(blob: Blob, crop: Extract<Op, { op: 'image' }>['crop']): Promise<PDFImage> {
    if (!crop) {
      const { bytes, type } = await toEmbeddable(blob)
      return type === 'image/jpeg' ? this.doc.embedJpg(bytes) : this.doc.embedPng(bytes)
    }
    const bitmap = await decodeImage(blob)
    try {
      const x = bitmap.width * crop.left
      const y = bitmap.height * crop.top
      const width = Math.max(1, bitmap.width * (1 - crop.left - crop.right))
      const height = Math.max(1, bitmap.height * (1 - crop.top - crop.bottom))
      const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height))
      const { canvas, context } = createCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)))
      context.drawImage(bitmap, x, y, width, height, 0, 0, canvas.width, canvas.height)
      const encoded = await canvas.convertToBlob({ type: 'image/png' })
      canvas.width = canvas.height = 0
      return this.doc.embedPng(new Uint8Array(await encoded.arrayBuffer()))
    } finally {
      bitmap.close()
    }
  }

  get(op: Extract<Op, { op: 'image' }>): PDFImage | null {
    return this.cache.get(this.key(op)) ?? null
  }
}

function* imageOps(ops: readonly Op[]): Generator<Extract<Op, { op: 'image' }>> {
  for (const op of ops) {
    if (op.op === 'image') yield op
    else if (op.op === 'group') yield* imageOps(op.ops)
  }
}

function addLink(doc: PDFDocument, page: PDFPage, rect: readonly [number, number, number, number], url: string): void {
  const safe = safeLink(url)
  if (safe === null) return
  const annotation = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [...rect], Border: [0, 0, 0] })
  const action = doc.context.obj({ Type: 'Action', S: 'URI' })
  action.set(PDFName.of('URI'), PDFString.of(safe))
  annotation.set(PDFName.of('A'), action)
  const ref = doc.context.register(annotation)
  const annotations = page.node.Annots()
  if (annotations instanceof PDFArray) annotations.push(ref)
  else page.node.set(PDFName.of('Annots'), doc.context.obj([ref]))
}

function drawOps(doc: PDFDocument, page: PDFPage, ops: readonly Op[], height: number, fonts: OfficeFonts, images: OfficeImages, links: boolean): void {
  for (const op of ops) {
    switch (op.op) {
      case 'text': {
        let { x } = op
        for (const part of fonts.parts(op.text, op.font)) {
          page.drawText(part.text, { x, y: height - op.y, size: op.size, font: part.font, color: color(op.color) })
          x += part.font.widthOfTextAtSize(part.text, op.size)
        }
        if (op.link !== undefined && links) addLink(doc, page, [op.x, height - op.y - op.size * 0.25, x, height - op.y + op.size * 0.8], op.link)
        break
      }
      case 'rect':
        page.drawRectangle({
          x: op.x,
          y: height - op.y - op.height,
          width: op.width,
          height: op.height,
          ...(op.fill && { color: color(op.fill) }),
          ...(op.stroke && { borderColor: color(op.stroke), borderWidth: op.line ?? 1 }),
          ...(op.opacity !== undefined && { opacity: op.opacity }),
        })
        break
      case 'ellipse':
        page.drawEllipse({
          x: op.x + op.width / 2,
          y: height - op.y - op.height / 2,
          xScale: op.width / 2,
          yScale: op.height / 2,
          ...(op.fill && { color: color(op.fill) }),
          ...(op.stroke && { borderColor: color(op.stroke), borderWidth: op.line ?? 1 }),
          ...(op.opacity !== undefined && { opacity: op.opacity }),
        })
        break
      case 'line':
        page.drawLine({ start: { x: op.x1, y: height - op.y1 }, end: { x: op.x2, y: height - op.y2 }, thickness: op.width, color: color(op.color), ...(op.dash && { dashArray: [...op.dash] }) })
        break
      case 'path':
        page.drawSvgPath(op.d, {
          x: op.x,
          y: height - op.y,
          ...(op.fill && { color: color(op.fill) }),
          ...(op.stroke && { borderColor: color(op.stroke), borderWidth: op.line ?? 1 }),
          ...(op.opacity !== undefined && { opacity: op.opacity }),
        })
        break
      case 'image': {
        const image = images.get(op)
        if (image) page.drawImage(image, { x: op.x, y: height - op.y - op.height, width: op.width, height: op.height })
        break
      }
      case 'group': {
        const cy = height - op.cy
        const angle = (-op.rotation * Math.PI) / 180
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
        const [sx, sy] = [op.flipH ? -1 : 1, op.flipV ? -1 : 1]
        // Leva o centro à origem, espelha, gira e devolve.
        const matrix = [cos * sx, sin * sx, -sin * sy, cos * sy] as const
        page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...matrix, op.cx - (matrix[0] * op.cx + matrix[2] * cy), cy - (matrix[1] * op.cx + matrix[3] * cy)))
        drawOps(doc, page, op.ops, height, fonts, images, false)
        page.pushOperators(popGraphicsState())
        break
      }
    }
  }
}

export async function writePages(doc: PDFDocument, pages: readonly OpsPage[], fonts: OfficeFonts, images: OfficeImages, onPage: (done: number) => void): Promise<void> {
  for (const [index, content] of pages.entries()) {
    for (const op of imageOps(content.ops)) await images.prepare(op)
    const page = doc.addPage([content.width, content.height])
    drawOps(doc, page, content.ops, content.height, fonts, images, true)
    onPage(index + 1)
  }
}
