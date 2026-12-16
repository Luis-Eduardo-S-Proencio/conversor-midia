import { afterEach, describe, expect, it } from 'vitest'
import { PdfPage, buildPdf } from '../test/pdf-builder'
import { openPdfSession, runPdfReader } from './pdf-reader-client'
import type { PdfReaderTasks } from './pdf-reader.worker'
import type { TaskSession } from './rpc-client'

// O Worker de leitura de PDF de verdade, no Chromium: o PDF com senha no Proteger PDF e o pedaço do antes e depois do Comprimir PDF.

const pdf = (pages: PdfPage[], locked = false) => new Blob([buildPdf(pages, { locked })], { type: 'application/pdf' })

/** Página de 200 × 100 pontos: metade esquerda vermelha, direita azul. */
const halves = () => new PdfPage(200, 100).rect(0, 0, 100, 100, 'CC0000').rect(100, 0, 200, 100, '0000CC')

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
