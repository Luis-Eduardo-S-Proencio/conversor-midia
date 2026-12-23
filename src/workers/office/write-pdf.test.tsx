import { PDFDocument } from '@cantoo/pdf-lib'
import { afterEach, describe, expect, it } from 'vitest'
import type { Op } from '../../core/office/ops'
import { openPdfSession, runPdfReader } from '../pdf-reader-client'
import type { PdfReaderTasks } from '../pdf-reader.worker'
import type { TaskSession } from '../rpc-client'
import { OfficeFonts, allKeys } from './fonts'
import { OfficeImages, writePages } from './write-pdf'

// Figura recortada no Word e no PowerPoint (srcRect), gravada no PDF no Chromium: aparece só a parte escolhida, no
// lugar certo, e a foto entra como está (o JPEG original, sem recodificar nem diminuir).

let session: TaskSession<PdfReaderTasks> | null = null
afterEach(() => {
  session?.dispose()
  session = null
})

/** Foto em JPEG com quatro quadrantes: vermelho, verde (alto) e azul, amarelo (baixo). */
async function quadrants(width: number, height: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('sem canvas')
  const paint = (color: string, x: number, y: number) => {
    context.fillStyle = color
    context.fillRect(x, y, width / 2, height / 2)
  }
  paint('#ff0000', 0, 0)
  paint('#00c000', width / 2, 0)
  paint('#0000ff', 0, height / 2)
  paint('#ffff00', width / 2, height / 2)
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
}

async function pdfWith(photo: Blob, ops: Op[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false })
  const images = new OfficeImages(doc, (path) => (path === 'media/foto.jpg' ? photo : null))
  await writePages(doc, [{ width: 400, height: 400, ops }], new OfficeFonts(doc), images, () => {})
  expect(images.missing).toBe(0)
  return doc.save({ useObjectStreams: false })
}

/** A página desenhada a 1 pixel por ponto: a cor de um ponto. */
async function colorsOf(pdf: Uint8Array) {
  session = openPdfSession()
  await session.call('open', { file: new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }) })
  const bitmap = await createImageBitmap(await session.call('render', { page: 1, side: 400 }))
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const draw = canvas.getContext('2d')
  if (!draw) throw new Error('sem canvas')
  draw.drawImage(bitmap, 0, 0)
  bitmap.close()
  return (x: number, y: number) => {
    const [red = 0, green = 0, blue = 0] = draw.getImageData(x, y, 1, 1).data
    return red > 200 && green > 200 && blue > 200 ? 'branco' : green > 150 && red < 100 && blue < 100 ? 'verde' : red > 200 && green > 200 ? 'amarelo' : 'outra'
  }
}

describe('Office para PDF: figura recortada', () => {
  it('mostra só a parte recortada, no lugar dela, com a foto original no PDF', async () => {
    const photo = await quadrants(4000, 3000)
    // Recorte do quadrante de cima à direita (o verde): sobra metade da largura e metade da altura.
    const pdf = await pdfWith(photo, [{ op: 'image', x: 100, y: 100, width: 200, height: 150, image: 'media/foto.jpg', crop: { left: 0.5, top: 0, right: 0, bottom: 0.5 } }])
    const text = new TextDecoder('latin1').decode(pdf)
    // A foto entra uma vez, em JPEG e no tamanho original: o PDF fica do tamanho dela, não de um PNG maior.
    expect(text.match(/\/Subtype \/Image/g)).toHaveLength(1)
    expect(text).toContain('/DCTDecode')
    expect(text).toMatch(/\/Width 4000\b/)
    expect(pdf.length).toBeLessThan(photo.size + 20_000)

    const at = await colorsOf(pdf)
    expect(at(200, 175)).toBe('verde')
    expect(at(110, 110)).toBe('verde')
    expect(at(290, 240)).toBe('verde')
    // Fora da janela do recorte, nada da foto (o resto dela ficaria à esquerda e embaixo).
    expect(at(50, 175)).toBe('branco')
    expect(at(200, 300)).toBe('branco')
    expect(at(60, 300)).toBe('branco')
  })

  it('dois recortes da mesma foto usam a mesma imagem no PDF', async () => {
    const photo = await quadrants(800, 600)
    const pdf = await pdfWith(photo, [
      { op: 'image', x: 20, y: 20, width: 100, height: 75, image: 'media/foto.jpg', crop: { left: 0.5, top: 0, right: 0, bottom: 0.5 } },
      { op: 'image', x: 200, y: 200, width: 100, height: 75, image: 'media/foto.jpg', crop: { left: 0.5, top: 0.5, right: 0, bottom: 0 } },
      { op: 'image', x: 20, y: 300, width: 80, height: 60, image: 'media/foto.jpg' },
    ])
    expect(new TextDecoder('latin1').decode(pdf).match(/\/Subtype \/Image/g)).toHaveLength(1)
    const at = await colorsOf(pdf)
    expect(at(70, 57)).toBe('verde')
    expect(at(250, 237)).toBe('amarelo')
  })
})

describe('Office para PDF: fontes', () => {
  it('só com as letras usadas: o arquivo fica pequeno, e o texto continua selecionável em todas as aparências e alfabetos', async () => {
    const doc = await PDFDocument.create({ updateMetadata: false })
    const fonts = new OfficeFonts(doc)
    const keys = allKeys(['carlito', 'arimo', 'tinos', 'cousine'])
    const words = ['Ação', 'fluído', 'R$ 1.234,56', 'Žluťoučký', 'Привет', 'Αθήνα']
    await fonts.prepare(keys, words.join(''))
    const ops: Op[] = keys.flatMap((font, row) => words.map((text, column): Op => ({ op: 'text', x: 10 + column * 95, y: 20 + row * 20, text, font, size: 11, color: '#000000' })))
    await writePages(doc, [{ width: 600, height: 400, ops }], fonts, new OfficeImages(doc, () => null), () => {})
    const bytes = await doc.save()
    expect(fonts.missing).toBe(0)
    // Inteiras, só estas fontes passavam de 700 KB.
    expect(bytes.length).toBeLessThan(150_000)
    const overview = await runPdfReader('text', { file: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }) })
    const text = JSON.stringify(overview).normalize('NFC')
    for (const word of words) expect(text.split(word).length - 1, word).toBe(keys.length)
  })
})
