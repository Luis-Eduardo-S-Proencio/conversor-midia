/** Textos e imagens repetidos nas páginas: numeração, cabeçalho e rodapé, marca d'água. */
import { degrees, type PDFDocument, type PDFFont, type PDFPage } from '@cantoo/pdf-lib'
import { toWinAnsi, type FontFamily } from '../../core/pdf/elements'
import type { TaskContext } from '../rpc-host'
import { Fonts, Images, color, onDisplay, sendToBack } from './draw'
import { loadPdf, savePdf } from './load'

export type Horizontal = 'left' | 'center' | 'right'
export type Vertical = 'top' | 'middle' | 'bottom'

interface PagesInput {
  file: Blob
  /** Páginas a marcar, a partir de 1. */
  pages: number[]
}

export interface TextsInput extends PagesInput {
  items: Array<{ text: string; horizontal: Horizontal; vertical: 'top' | 'bottom' }>
  size: number
  color: string
  family: FontFamily
  bold: boolean
  /** Distância da borda, em pontos. */
  margin: number
  /** Primeiro número da contagem e o total que "{total}" mostra. */
  start: number
  /** "{pagina}" conta só as páginas marcadas, a partir de `start`. */
  fileName: string
  date: string
}

export interface StampOutput {
  blob: Blob
  replaced: number
}

const xOf = (horizontal: Horizontal, width: number, content: number, margin: number) =>
  horizontal === 'left' ? margin : horizontal === 'right' ? width - margin - content : (width - content) / 2

export async function stampTexts(input: TextsInput, context: TaskContext): Promise<StampOutput> {
  const doc = await loadPdf(input.file)
  const font = await new Fonts(doc).get(input.family, input.bold)
  let replaced = 0
  const total = input.start + input.pages.length - 1
  for (const [index, number] of input.pages.entries()) {
    const page = doc.getPage(number - 1)
    onDisplay(page, ({ width, height }) => {
      for (const item of input.items) {
        const filled = item.text
          .replaceAll('{pagina}', String(input.start + index))
          .replaceAll('{total}', String(total))
          .replaceAll('{data}', input.date)
          .replaceAll('{arquivo}', input.fileName)
        for (const [line, raw] of filled.split('\n').entries()) {
          const safe = toWinAnsi(raw)
          if (index === 0) replaced += safe.replaced
          const textWidth = font.widthOfTextAtSize(safe.text, input.size)
          const y = item.vertical === 'top' ? height - input.margin - input.size * (0.75 + line * 1.25) : input.margin + input.size * (0.2 + (filled.split('\n').length - 1 - line) * 1.25)
          page.drawText(safe.text, { x: xOf(item.horizontal, width, textWidth, input.margin), y, size: input.size, font, color: color(input.color) })
        }
      }
    })
    context.progress((index + 1) / input.pages.length)
  }
  return { blob: await savePdf(doc), replaced }
}

export interface WatermarkInput extends PagesInput {
  mark: { kind: 'text'; text: string; family: FontFamily; bold: boolean; color: string } | { kind: 'image'; blob: Blob }
  /** Fração da largura da página. */
  scale: number
  opacity: number
  /** Graus, no sentido anti-horário. */
  rotation: number
  layout: 'single' | 'tile'
  horizontal: Horizontal
  vertical: Vertical
  behind: boolean
}

interface Mark {
  width: number
  height: number
  draw: (page: PDFPage, cx: number, cy: number, width: number, height: number) => void
}

async function makeMark(doc: PDFDocument, input: WatermarkInput): Promise<Mark & { replaced: number }> {
  const { mark, opacity } = input
  const angle = (input.rotation * Math.PI) / 180
  /** Canto que põe o centro da marca girada em (cx, cy). */
  const corner = (cx: number, cy: number, width: number, height: number) => ({
    x: cx - (Math.cos(angle) * width) / 2 + (Math.sin(angle) * height) / 2,
    y: cy - (Math.sin(angle) * width) / 2 - (Math.cos(angle) * height) / 2,
  })
  if (mark.kind === 'image') {
    const image = await new Images(doc).get(mark.blob)
    return {
      width: image.width,
      height: image.height,
      replaced: 0,
      draw: (page, cx, cy, width, height) => page.drawImage(image, { ...corner(cx, cy, width, height), width, height, opacity, rotate: degrees(input.rotation) }),
    }
  }
  const font: PDFFont = await new Fonts(doc).get(mark.family, mark.bold)
  const safe = toWinAnsi(mark.text)
  const unit = 100
  const ascent = 0.72 * unit
  return {
    width: Math.max(1, font.widthOfTextAtSize(safe.text, unit)),
    height: ascent,
    replaced: safe.replaced,
    draw: (page, cx, cy, width, height) => page.drawText(safe.text, { ...corner(cx, cy, width, height), size: (height / ascent) * unit, font, color: color(mark.color), opacity, rotate: degrees(input.rotation) }),
  }
}

const MARGIN = 24

export async function watermark(input: WatermarkInput, context: TaskContext): Promise<StampOutput> {
  const doc = await loadPdf(input.file)
  const mark = await makeMark(doc, input)
  const angle = (input.rotation * Math.PI) / 180
  for (const [index, number] of input.pages.entries()) {
    const page = doc.getPage(number - 1)
    onDisplay(page, (size) => {
      const width = size.width * input.scale
      const height = (width / mark.width) * mark.height
      const boxWidth = Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height
      const boxHeight = Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height
      if (input.layout === 'single') {
        const cx = input.horizontal === 'left' ? MARGIN + boxWidth / 2 : input.horizontal === 'right' ? size.width - MARGIN - boxWidth / 2 : size.width / 2
        const cy = input.vertical === 'top' ? size.height - MARGIN - boxHeight / 2 : input.vertical === 'bottom' ? MARGIN + boxHeight / 2 : size.height / 2
        mark.draw(page, cx, cy, width, height)
        return
      }
      const stepX = boxWidth * 1.35
      const stepY = boxHeight * 1.6
      for (let row = 0, y = stepY / 2; y < size.height + stepY / 2; row += 1, y += stepY) {
        for (let x = row % 2 === 0 ? stepX / 2 : 0; x < size.width + stepX / 2; x += stepX) mark.draw(page, x, y, width, height)
      }
    })
    if (input.behind) sendToBack(page)
    context.progress((index + 1) / input.pages.length)
  }
  return { blob: await savePdf(doc), replaced: mark.replaced }
}
