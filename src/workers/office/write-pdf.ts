/** Grava no PDF as operações de desenho das páginas. */
import { PDFArray, PDFDocument, PDFName, PDFString, clip, concatTransformationMatrix, endPath, popGraphicsState, pushGraphicsState, rectangle, type PDFImage, type PDFPage } from '@cantoo/pdf-lib'
import { safeLink } from '../../core/document/docx'
import type { Op, OpsPage } from '../../core/office/ops'
import { toEmbeddable } from '../decode-image'
import { color } from '../pdf/draw'
import type { OfficeFonts } from './fonts'
import { drawGradient } from './gradient'

export type ImageSource = (path: string) => Blob | null

/**
 * Figuras do documento: cada arquivo de imagem entra uma vez, como está (o JPEG sem recodificar), e serve a todas as
 * vezes que aparece, recortada ou não. O recorte é feito na hora de desenhar (ver drawImage).
 */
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

  async prepare(op: Extract<Op, { op: 'image' }>): Promise<void> {
    if (this.cache.has(op.image)) return
    const blob = this.source(op.image)
    let image: PDFImage | null = null
    try {
      if (blob) {
        const { bytes, type } = await toEmbeddable(blob)
        image = type === 'image/jpeg' ? await this.doc.embedJpg(bytes) : await this.doc.embedPng(bytes)
      }
    } catch (error) {
      if (import.meta.env.DEV) console.warn(error)
    }
    if (!image) this.missing += 1
    this.cache.set(op.image, image)
  }

  get(op: Extract<Op, { op: 'image' }>): PDFImage | null {
    return this.cache.get(op.image) ?? null
  }
}

function* imageOps(ops: readonly Op[]): Generator<Extract<Op, { op: 'image' }>> {
  for (const op of ops) {
    if (op.op === 'image') yield op
    else if (op.op === 'group' || op.op === 'view') yield* imageOps(op.ops)
  }
}

/**
 * Figura no lugar dela. Recortada, é a imagem inteira, do tamanho que teria sem o recorte, vista só pela janela do
 * recorte (um clip do PDF), como o Word faz. Antes, a parte recortada virava um PNG novo (cinco vezes o JPEG, num
 * documento com fotos) e diminuído para 3000 px; agora nada é recodificado nem diminuído.
 */
function drawImage(page: PDFPage, image: PDFImage, op: Extract<Op, { op: 'image' }>, height: number): void {
  const bottom = height - op.y - op.height
  const { crop } = op
  if (!crop) {
    page.drawImage(image, { x: op.x, y: bottom, width: op.width, height: op.height })
    return
  }
  const shownX = 1 - crop.left - crop.right
  const shownY = 1 - crop.top - crop.bottom
  // Recorte que tira tudo: não sobra nada para mostrar.
  if (shownX <= 0 || shownY <= 0) return
  const fullWidth = op.width / shownX
  const fullHeight = op.height / shownY
  page.pushOperators(pushGraphicsState(), rectangle(op.x, bottom, op.width, op.height), clip(), endPath())
  page.drawImage(image, { x: op.x - fullWidth * crop.left, y: bottom - fullHeight * crop.bottom, width: fullWidth, height: fullHeight })
  page.pushOperators(popGraphicsState())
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

/** Fundo e contorno, comuns às formas. O degradê é desenhado antes, no lugar da cor lisa. */
function paintOf(op: Extract<Op, { op: 'rect' | 'ellipse' | 'path' }>) {
  return {
    ...(op.fill && !op.gradient && { color: color(op.fill) }),
    ...(op.stroke && { borderColor: color(op.stroke), borderWidth: op.line ?? 1, ...(op.dash && { borderDashArray: [...op.dash] }) }),
    ...(op.opacity !== undefined && { opacity: op.opacity }),
  }
}

function drawOps(doc: PDFDocument, page: PDFPage, ops: readonly Op[], height: number, fonts: OfficeFonts, images: OfficeImages, links: boolean): void {
  for (const op of ops) {
    if ((op.op === 'rect' || op.op === 'ellipse' || op.op === 'path') && op.gradient) {
      drawGradient(doc, page, op, op.gradient, height)
      if (!op.stroke) continue
    }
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
          ...paintOf(op),
        })
        break
      case 'ellipse':
        page.drawEllipse({
          x: op.x + op.width / 2,
          y: height - op.y - op.height / 2,
          xScale: op.width / 2,
          yScale: op.height / 2,
          ...paintOf(op),
        })
        break
      case 'line':
        page.drawLine({ start: { x: op.x1, y: height - op.y1 }, end: { x: op.x2, y: height - op.y2 }, thickness: op.width, color: color(op.color), ...(op.dash && { dashArray: [...op.dash] }) })
        break
      case 'path':
        page.drawSvgPath(op.d, {
          x: op.x,
          y: height - op.y,
          ...paintOf(op),
        })
        break
      case 'image': {
        const image = images.get(op)
        if (image) drawImage(page, image, op, height)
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
      case 'view': {
        const { scale } = op
        page.pushOperators(pushGraphicsState(), rectangle(op.x, height - op.y - op.height, op.width, op.height), clip(), endPath(), concatTransformationMatrix(scale, 0, 0, scale, op.x - op.left * scale, height - op.y + (op.top - height) * scale))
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
