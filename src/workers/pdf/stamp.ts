/** Textos e imagens repetidos nas páginas: numeração, cabeçalho e rodapé, marca d'água. As contas são as da prévia. */
import { degrees, type PDFDocument, type PDFFont, type PDFImage } from '@cantoo/pdf-lib'
import { toWinAnsi } from '../../core/pdf/elements'
import { MARK_ASCENT, MARK_UNIT, markCorner, markPlaces, textMarkSize, textRuns, type MarkStamp, type Size, type Stamps, type TextStamp } from '../../core/pdf/stamps'
import { Fonts, Images, color, onDisplay, sendToBack } from './draw'

const inRange = (doc: PDFDocument, pages: readonly number[]) => pages.filter((number) => number >= 1 && number <= doc.getPageCount())

/** Escreve um texto repetido nas páginas marcadas. Devolve quantas letras viraram "?" (contadas uma vez). */
async function stampText(doc: PDFDocument, stamp: TextStamp, fonts: Fonts): Promise<number> {
  const font = await fonts.get(stamp.family, stamp.bold)
  const measure = (text: string, size: number) => font.widthOfTextAtSize(text, size)
  let replaced = 0
  for (const [index, number] of inRange(doc, stamp.pages).entries()) {
    const page = doc.getPage(number - 1)
    onDisplay(page, (size) => {
      for (const run of textRuns(stamp, index, size, measure)) {
        if (index === 0) replaced += run.replaced
        page.drawText(run.text, { x: run.x, y: run.y, size: stamp.size, font, color: color(stamp.color) })
      }
    })
  }
  return replaced
}

interface Mark extends Size {
  draw: (page: ReturnType<PDFDocument['getPage']>, corner: { x: number; y: number }, width: number, height: number) => void
}

async function makeMark(stamp: MarkStamp, fonts: Fonts, images: Images): Promise<Mark & { replaced: number }> {
  const { mark, opacity, rotation } = stamp
  if (mark.kind === 'image') {
    const image: PDFImage = await images.get(mark.blob)
    return { width: image.width, height: image.height, replaced: 0, draw: (page, corner, width, height) => page.drawImage(image, { ...corner, width, height, opacity, rotate: degrees(rotation) }) }
  }
  const font: PDFFont = await fonts.get(mark.family, mark.bold)
  const safe = toWinAnsi(mark.text)
  return {
    ...textMarkSize(font.widthOfTextAtSize(safe.text, MARK_UNIT)),
    replaced: safe.replaced,
    draw: (page, corner, _width, height) => page.drawText(safe.text, { ...corner, size: (height / MARK_ASCENT) * MARK_UNIT, font, color: color(mark.color), opacity, rotate: degrees(rotation) }),
  }
}

async function stampMark(doc: PDFDocument, stamp: MarkStamp, fonts: Fonts, images: Images): Promise<number> {
  const mark = await makeMark(stamp, fonts, images)
  for (const number of inRange(doc, stamp.pages)) {
    const page = doc.getPage(number - 1)
    onDisplay(page, (size) => {
      for (const place of markPlaces(stamp, mark, size)) mark.draw(page, markCorner(place, stamp.rotation), place.width, place.height)
    })
    if (stamp.behind) sendToBack(page)
  }
  return mark.replaced
}

/** Todas as marcas ligadas, por cima do que já está nas páginas (a marca d'água pode ir para trás). */
export async function stampPages(doc: PDFDocument, stamps: Stamps, onStep: (share: number) => void): Promise<number> {
  const fonts = new Fonts(doc)
  const images = new Images(doc)
  let replaced = 0
  if (stamps.numbers) replaced += await stampText(doc, stamps.numbers, fonts)
  onStep(1 / 3)
  if (stamps.header) replaced += await stampText(doc, stamps.header, fonts)
  onStep(2 / 3)
  if (stamps.watermark) replaced += await stampMark(doc, stamps.watermark, fonts, images)
  onStep(1)
  return replaced
}
