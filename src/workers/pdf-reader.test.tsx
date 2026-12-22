import { afterEach, describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { PdfPage, buildPdf } from '../test/pdf-builder'
import { openPdfSession, runPdfReader } from './pdf-reader-client'
import type { PdfReaderTasks } from './pdf-reader.worker'
import type { TaskSession } from './rpc-client'

// O Worker de leitura de PDF de verdade, no Chromium: o PDF com senha no Proteger PDF e o pedaço do antes e depois do Comprimir PDF.

const pdf = (pages: PdfPage[], locked = false) => new Blob([buildPdf(pages, { locked })], { type: 'application/pdf' })

/** Página de 200 × 100 pontos: metade esquerda vermelha, direita azul. */
const halves = () => new PdfPage(200, 100).rect(0, 0, 100, 100, 'CC0000').rect(100, 0, 200, 100, '0000CC')

/** O .pptx lido por fora do código que o gerou: todo XML precisa ser bem formado, senão o PowerPoint recusa o arquivo. */
async function toPptx(pages: PdfPage[]) {
  const { blob } = await runPdfReader('toPptx', { file: pdf(pages) })
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  const text = (path: string) => strFromU8(files[path] ?? new Uint8Array())
  for (const path of Object.keys(files)) if (/\.(xml|rels)$/.test(path)) expect(new DOMParser().parseFromString(text(path), 'application/xml').getElementsByTagName('parsererror')).toHaveLength(0)
  const slide = text('ppt/slides/slide1.xml')
  /** A figura de cada ligação usada no slide, na ordem. */
  const pictures = [...slide.matchAll(/r:embed="(rId\d+)"/g)].map((match) => {
    const target = new RegExp(`Id="${match[1]}"[^>]*Target="\\.\\./(media/[^"]+)"`).exec(text('ppt/slides/_rels/slide1.xml.rels'))?.[1]
    return new Blob([new Uint8Array(files[`ppt/${target}`] ?? [])])
  })
  return { slide, pictures, media: Object.keys(files).filter((path) => path.startsWith('ppt/media/')) }
}

/** Vermelho, verde, azul e opacidade no ponto (em partes da largura e da altura). */
async function colorAt(blob: Blob, x: number, y: number): Promise<readonly number[]> {
  const bitmap = await createImageBitmap(blob)
  const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
  context?.drawImage(bitmap, 0, 0)
  return [...(context?.getImageData(Math.round(bitmap.width * x), Math.round(bitmap.height * y), 1, 1).data ?? [])]
}

async function pixel(blob: Blob, x: number, y: number): Promise<readonly number[]> {
  const bitmap = await createImageBitmap(blob)
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('sem canvas')
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  return [...context.getImageData(x, y, 1, 1).data.slice(0, 3)]
}

let session: TaskSession<PdfReaderTasks> | null = null

afterEach(() => {
  session?.dispose()
  session = null
})

describe('Worker de leitura de PDF', () => {
  it('o PDF que pede senha abre marcado como trancado só para quem aceita (Proteger PDF); os outros recebem a explicação', async () => {
    const locked = pdf([halves()], true)
    expect(await runPdfReader('inspect', { file: locked, allowLocked: true })).toEqual({ pages: [], hasText: false, hasForm: false, locked: true })
    await expect(runPdfReader('inspect', { file: locked })).rejects.toThrow('Este PDF está protegido por senha. Remova a senha em Proteger PDF, na opção Desbloquear, e abra a cópia desbloqueada.')
    const open = await runPdfReader('inspect', { file: pdf([halves()]), allowLocked: true })
    expect(open.locked).toBeUndefined()
    expect(open.pages).toEqual([expect.objectContaining({ width: 200, height: 100 })])
  })

  it('PDF para PowerPoint: o degradê da página é o fundo do slide, e o texto fica por cima, editável', async () => {
    const { slide, pictures } = await toPptx([new PdfPage(400, 300).gradient(0, 0, 400, 300, 'FF0000', '0000FF').text('Capa do trabalho', 100, 150, { size: 20, color: 'FFFFFF' })])
    expect(slide).toMatch(/<p:bg><p:bgPr><a:blipFill>/)
    expect(slide).toContain('<a:t>Capa do trabalho</a:t>')
    expect(slide).not.toContain('<p:pic>')
    const [background] = pictures
    if (!background) throw new Error('sem fundo')
    // No meio das letras também: o texto não foi desenhado na figura.
    const [top, middle, bottom] = await Promise.all([colorAt(background, 0.5, 0.05), colorAt(background, 0.4, 0.49), colorAt(background, 0.5, 0.95)])
    expect((top?.[0] ?? 0) - (top?.[2] ?? 0)).toBeGreaterThan(150)
    expect((bottom?.[2] ?? 0) - (bottom?.[0] ?? 0)).toBeGreaterThan(150)
    expect(Math.abs((middle?.[0] ?? 0) - (middle?.[2] ?? 0))).toBeLessThan(40)
    expect(middle?.[1]).toBeLessThan(40)
  })

  it('PDF para PowerPoint: desenho com texto dentro sai transparente em volta e sem o texto, que continua editável', async () => {
    const { slide, pictures } = await toPptx([new PdfPage(400, 300).rect(0, 0, 400, 300, 'FFEEAA').blob(200, 150, 80, '00AA00').text('Etapa', 170, 155, { size: 20 })])
    expect(slide).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFEEAA"/>')
    expect(slide).toContain('<a:t>Etapa</a:t>')
    expect(pictures).toHaveLength(1)
    const [drawing] = pictures
    if (!drawing) throw new Error('sem desenho')
    expect((await colorAt(drawing, 0.01, 0.01))[3]).toBe(0)
    expect(await colorAt(drawing, 0.5, 0.25)).toEqual([0, 170, 0, 255])
    // Onde ficam as letras, só o verde.
    for (const x of [0.35, 0.4, 0.45, 0.5, 0.55]) expect(await colorAt(drawing, x, 0.5)).toEqual([0, 170, 0, 255])
  })

  it('PDF para PowerPoint: o mesmo desenho em duas páginas entra uma vez no arquivo', async () => {
    const drawn = () => new PdfPage(400, 300).blob(200, 150, 80, '00AA00')
    expect((await toPptx([drawn(), drawn()])).media).toHaveLength(1)
  })

  it('o mesmo pedaço de dois PDFs abertos juntos, em pixels por ponto', async () => {
    session = openPdfSession()
    await session.call('open', { key: 'antes', file: pdf([halves()]) })
    await session.call('open', { key: 'depois', file: pdf([new PdfPage(200, 100).rect(0, 0, 200, 100, '00CC00')]) })
    // Uma faixa no alto, no meio da página (pontos na página como aparece), com 3 pixels por ponto.
    const area = { x0: 80, y0: 0, x1: 120, y1: 20 }
    const before = await session.call('detail', { key: 'antes', page: 1, area, scale: 3 })
    const after = await session.call('detail', { key: 'depois', page: 1, area, scale: 3 })
    const size = await createImageBitmap(before)
    expect([size.width, size.height]).toEqual([120, 60])
    size.close()
    // Antes: vermelho à esquerda do meio da página e azul à direita; depois: tudo verde.
    expect((await pixel(before, 10, 30))[0]).toBeGreaterThan(150)
    expect((await pixel(before, 110, 30))[2]).toBeGreaterThan(150)
    expect((await pixel(after, 60, 30))[1]).toBeGreaterThan(150)
  })
})
