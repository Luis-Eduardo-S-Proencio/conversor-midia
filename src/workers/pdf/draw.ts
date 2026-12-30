/** Desenhar sobre páginas do PDF, no espaço em que a página aparece (rotação e recorte já aplicados). */
import {
  BlendMode,
  LineCapStyle,
  LineJoinStyle,
  PDFArray,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  StandardFonts,
  concatTransformationMatrix,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setLineJoin,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { ASCENT, LINE_HEIGHT, hexToRgb, textLines, toWinAnsi, type FontFamily, type PdfElement } from '../../core/pdf/elements'
import { toEmbeddable } from '../decode-image'

export const color = (hex: string) => rgb(...hexToRgb(hex))

export interface DisplaySize {
  width: number
  height: number
}

/** Medidas da página como ela aparece. */
export function displaySize(page: PDFPage): DisplaySize {
  const { width, height } = page.getCropBox()
  return page.getRotation().angle % 180 === 0 ? { width, height } : { width: height, height: width }
}

const turns = (page: PDFPage) => ((Math.round(page.getRotation().angle / 90) % 4) + 4) % 4

/** Leva um ponto da página como aparece (origem embaixo, à esquerda) ao espaço do arquivo. */
function matrixOf(page: PDFPage): [number, number, number, number, number, number] {
  const { x, y, width, height } = page.getCropBox()
  switch (turns(page)) {
    case 1:
      return [0, 1, -1, 0, x + width, y]
    case 2:
      return [-1, 0, 0, -1, x + width, y + height]
    case 3:
      return [0, -1, 1, 0, x, y + height]
    default:
      return [1, 0, 0, 1, x, y]
  }
}

/** Desenha no espaço em que a página aparece. */
export function onDisplay(page: PDFPage, draw: (size: DisplaySize) => void): void {
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...matrixOf(page)))
  draw(displaySize(page))
  page.pushOperators(popGraphicsState())
}

/** O que acabou de ser desenhado vai para trás do conteúdo da página. */
export function sendToBack(page: PDFPage): void {
  const contents = page.node.Contents()
  if (!(contents instanceof PDFArray) || contents.size() < 2) return
  const last = contents.get(contents.size() - 1)
  contents.remove(contents.size() - 1)
  contents.insert(0, last)
}

const FONTS: Record<FontFamily, [StandardFonts, StandardFonts, StandardFonts, StandardFonts]> = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
}

/** Fontes padrão do PDF, cada uma incorporada uma vez. */
export class Fonts {
  private readonly cache = new Map<StandardFonts, PDFFont>()
  private readonly doc: PDFDocument

  constructor(doc: PDFDocument) {
    this.doc = doc
  }

  async get(family: FontFamily, bold = false, italic = false): Promise<PDFFont> {
    const name = FONTS[family][(bold ? 1 : 0) + (italic ? 2 : 0)] ?? StandardFonts.Helvetica
    const known = this.cache.get(name)
    if (known) return known
    const font = await this.doc.embedFont(name)
    this.cache.set(name, font)
    return font
  }
}

/** Imagens incorporadas uma vez, mesmo usadas em várias páginas. */
export class Images {
  private readonly cache = new Map<Blob, Promise<PDFImage>>()
  private readonly doc: PDFDocument

  constructor(doc: PDFDocument) {
    this.doc = doc
  }

  get(blob: Blob): Promise<PDFImage> {
    const known = this.cache.get(blob)
    if (known) return known
    const image = this.embed(blob)
    this.cache.set(blob, image)
    return image
  }

  private async embed(blob: Blob): Promise<PDFImage> {
    const { bytes, type } = await toEmbeddable(blob)
    return type === 'image/jpeg' ? this.doc.embedJpg(bytes) : this.doc.embedPng(bytes)
  }
}

function drawArrow(page: PDFPage, from: readonly [number, number], to: readonly [number, number], line: number, stroke: string, opacity: number): void {
  const options = { thickness: line, color: color(stroke), opacity, lineCap: LineCapStyle.Round }
  page.drawLine({ start: { x: from[0], y: from[1] }, end: { x: to[0], y: to[1] }, ...options })
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0])
  const head = Math.max(8, line * 4)
  for (const side of [-1, 1]) {
    const turned = angle + Math.PI + side * 0.45
    page.drawLine({ start: { x: to[0], y: to[1] }, end: { x: to[0] + Math.cos(turned) * head, y: to[1] + Math.sin(turned) * head }, ...options })
  }
}

/** Comentário de verdade (anotação do PDF): aparece como nota nos leitores. */
function addNote(doc: PDFDocument, page: PDFPage, element: Extract<PdfElement, { kind: 'note' }>): void {
  const { height } = displaySize(page)
  const [a, b, c, d, e, f] = matrixOf(page)
  const point = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f] as const
  const [x0, y0] = point(element.x, height - element.y - 20)
  const [x1, y1] = point(element.x + 20, height - element.y)
  const { context } = doc
  const annotation = context.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Name: 'Comment',
    Open: false,
    F: 4,
    C: [1, 0.82, 0.2],
    Rect: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)],
  })
  annotation.set(PDFName.of('Contents'), PDFHexString.fromText(element.text))
  annotation.set(PDFName.of('T'), PDFHexString.fromText('Comentário'))
  annotation.set(PDFName.of('M'), PDFString.fromDate(new Date()))
  page.node.addAnnot(context.register(annotation))
}

/** Põe os elementos nas páginas. Devolve quantas letras não existem nas fontes do PDF (viraram "?"). */
export async function drawElements(doc: PDFDocument, elements: readonly PdfElement[], onStep?: (share: number) => void): Promise<number> {
  const fonts = new Fonts(doc)
  const images = new Images(doc)
  let replaced = 0
  for (const [index, element] of elements.entries()) {
    if (element.page < 0 || element.page >= doc.getPageCount()) continue
    const page = doc.getPage(element.page)
    const opacity = element.opacity ?? 1
    if (element.kind === 'note') {
      addNote(doc, page, element)
      continue
    }
    const font = element.kind === 'text' ? await fonts.get(element.family, element.bold, element.italic) : null
    const image = element.kind === 'image' ? await images.get(element.blob) : null
    onDisplay(page, ({ height }) => {
      const bottom = height - element.y - element.height
      const { x, width } = element
      switch (element.kind) {
        case 'text':
          for (const [line, raw] of textLines(element.text).entries()) {
            const safe = toWinAnsi(raw)
            replaced += safe.replaced
            if (safe.text === '' || !font) continue
            page.drawText(safe.text, { x, y: height - element.y - element.size * (ASCENT + line * LINE_HEIGHT), size: element.size, font, color: color(element.color), opacity })
          }
          break
        case 'image':
          if (image) page.drawImage(image, { x, y: bottom, width, height: element.height, opacity })
          break
        case 'rect':
          page.drawRectangle({ x, y: bottom, width, height: element.height, borderColor: element.line > 0 ? color(element.stroke) : undefined, borderWidth: element.line, ...(element.fill && { color: color(element.fill) }), opacity, borderOpacity: opacity })
          break
        case 'ellipse':
          page.drawEllipse({ x: x + width / 2, y: bottom + element.height / 2, xScale: width / 2, yScale: element.height / 2, borderColor: element.line > 0 ? color(element.stroke) : undefined, borderWidth: element.line, ...(element.fill && { color: color(element.fill) }), opacity, borderOpacity: opacity })
          break
        case 'line':
        case 'arrow': {
          const left = [x, element.up ? bottom : bottom + element.height] as const
          const right = [x + width, element.up ? bottom + element.height : bottom] as const
          const [from, to] = element.flip ? [right, left] : [left, right]
          if (element.kind === 'arrow') drawArrow(page, from, to, element.line, element.stroke, opacity)
          else page.drawLine({ start: { x: from[0], y: from[1] }, end: { x: to[0], y: to[1] }, thickness: element.line, color: color(element.stroke), opacity, lineCap: LineCapStyle.Round })
          break
        }
        case 'highlight':
          page.drawRectangle({ x, y: bottom, width, height: element.height, color: color(element.color), opacity, blendMode: BlendMode.Multiply })
          break
        case 'cover':
          page.drawRectangle({ x, y: bottom, width, height: element.height, color: color(element.color) })
          break
        case 'ink':
          for (const stroke of element.points) {
            if (stroke.length < 2) continue
            // Um caminho só, como na prévia: um por pedaço somaria a opacidade nas pontas.
            const path = stroke.map(([px, py], at) => `${at === 0 ? 'M' : 'L'} ${px * width} ${py * element.height}`).join(' ')
            page.pushOperators(pushGraphicsState(), setLineJoin(LineJoinStyle.Round))
            page.drawSvgPath(path, { x, y: height - element.y, borderColor: color(element.stroke), borderWidth: element.line, borderOpacity: opacity, borderLineCap: LineCapStyle.Round })
            page.pushOperators(popGraphicsState())
          }
          break
      }
    })
    onStep?.((index + 1) / elements.length)
  }
  return replaced
}
