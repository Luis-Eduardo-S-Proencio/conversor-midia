import { afterEach, describe, expect, it } from 'vitest'
import { planImagePages, type ImagePagesOptions } from '../core/pdf/image-pages'
import { imagesToPdf } from './pdf/images-to-pdf'
import { runImageTool } from './image-tools-client'
import { openPdfSession } from './pdf-reader-client'
import type { PdfReaderTasks } from './pdf-reader.worker'
import type { TaskSession } from './rpc-client'

// Imagens para PDF no Chromium: o PDF gravado, desenhado pelo leitor de PDF, tem cada imagem onde o plano (o da
// prévia) diz, com as margens e os vãos em branco.

const context = { progress: () => {}, step: () => {} }
const OPTIONS: ImagePagesOptions = { size: 'a4', orientation: 'auto', margin: 36, fit: 'contain', perPage: 1, gap: 0, numbers: false }

async function png(width: number, height: number, paint: (context: OffscreenCanvasRenderingContext2D) => void): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('sem canvas')
  paint(context)
  return canvas.convertToBlob({ type: 'image/png' })
}

const solid = (width: number, height: number, color: string) =>
  png(width, height, (context) => {
    context.fillStyle = color
    context.fillRect(0, 0, width, height)
  })

let session: TaskSession<PdfReaderTasks> | null = null
afterEach(() => {
  session?.dispose()
  session = null
})

/** Abre o PDF e devolve quem lê a cor de um ponto (em pontos) de uma página, desenhada a 1 pixel por ponto. */
async function rendered(pdf: Blob) {
  session = openPdfSession()
  const { pages } = await session.call('open', { file: pdf })
  return {
    count: pages.length,
    async page(number: number) {
      const info = pages[number - 1]
      if (!info || !session) throw new Error('página ausente')
      const blob = await session.call('render', { page: number, side: Math.max(info.width, info.height) })
      const bitmap = await createImageBitmap(blob)
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const draw = canvas.getContext('2d')
      if (!draw) throw new Error('sem canvas')
      draw.drawImage(bitmap, 0, 0)
      bitmap.close()
      return {
        size: [info.width, info.height],
        at: (x: number, y: number) => [...draw.getImageData(Math.round(x), Math.round(y), 1, 1).data.slice(0, 3)],
        dark: (x: number, y: number, width: number, height: number) => {
          const { data } = draw.getImageData(Math.round(x), Math.round(y), Math.round(width), Math.round(height))
          let found = 0
          for (let index = 0; index < data.length; index += 4) if ((data[index] ?? 255) < 160) found += 1
          return found
        },
      }
    },
  }
}

const near = (pixel: readonly number[], color: readonly number[]) => pixel.every((value, channel) => Math.abs(value - (color[channel] ?? 0)) < 40)
const RED = [255, 0, 0]
const BLUE = [0, 0, 255]
const WHITE = [255, 255, 255]

describe('Imagens para PDF', () => {
  it('quatro por página, com margem e vão: cada imagem onde o plano diz, e o número da página embaixo', async () => {
    const files = [await solid(400, 300, '#ff0000'), await solid(300, 400, '#0000ff'), await solid(400, 300, '#ff0000'), await solid(300, 400, '#0000ff'), await solid(400, 300, '#ff0000')]
    const options: ImagePagesOptions = { ...OPTIONS, perPage: 4, gap: 24, numbers: true }
    const pdf = await imagesToPdf({ files, ...options }, context)
    const plan = planImagePages([400, 300, 400, 300, 400].map((width, index) => ({ width, height: index % 2 === 0 ? 300 : 400 })), options)
    const reader = await rendered(pdf)
    expect(reader.count).toBe(plan.length)
    expect(plan.length).toBe(2)

    const first = await reader.page(1)
    expect(first.size.map(Math.round)).toEqual([Math.round(plan[0]?.width ?? 0), Math.round(plan[0]?.height ?? 0)])
    for (const { index, image } of plan[0]?.images ?? []) {
      expect(near(first.at(image.x + image.width / 2, image.y + image.height / 2), index % 2 === 0 ? RED : BLUE), `imagem ${index + 1}`).toBe(true)
    }
    const [a, b] = plan[0]?.images ?? []
    if (!a || !b) throw new Error('plano sem imagens')
    // O vão entre as duas de cima e a margem ficam em branco.
    expect(near(first.at(a.cell.x + a.cell.width + 12, a.cell.y + a.cell.height / 2), WHITE)).toBe(true)
    expect(near(first.at(10, 10), WHITE)).toBe(true)
    // O "1", embaixo, no meio.
    const [width, height] = first.size
    expect(first.dark((width ?? 0) / 2 - 10, (height ?? 0) - 36 - 30, 20, 28)).toBeGreaterThan(5)

    const second = await reader.page(2)
    const last = plan[1]?.images[0]?.image
    if (!last) throw new Error('segunda página vazia')
    expect(near(second.at(last.x + last.width / 2, last.y + last.height / 2), RED)).toBe(true)
  })

  it('página do tamanho de uma foto de celular: o número aparece, na proporção da página', async () => {
    const files = [await solid(2448, 3264, '#ff0000')]
    const reader = await rendered(await imagesToPdf({ files, ...OPTIONS, size: 'image', margin: 0, numbers: true }, context))
    const page = await reader.page(1)
    const [width = 0, height = 0] = page.size
    // Desenhada com um ponto por pixel, a letra tem mais de 30 de altura: centenas de pontos escuros, e não meia dúzia.
    expect(page.dark(width / 2 - 40, height - 100, 80, 98)).toBeGreaterThan(150)
  })

  it('preencher ocupa a página toda e corta as sobras; inteira deixa o branco em volta', async () => {
    const halves = await png(400, 300, (draw) => {
      draw.fillStyle = '#ff0000'
      draw.fillRect(0, 0, 200, 300)
      draw.fillStyle = '#0000ff'
      draw.fillRect(200, 0, 200, 300)
    })
    const cover = await rendered(await imagesToPdf({ files: [halves], ...OPTIONS, margin: 0, orientation: 'portrait', fit: 'cover' }, context))
    const page = await cover.page(1)
    const [width = 0, height = 0] = page.size
    expect(near(page.at(3, 3), RED)).toBe(true)
    expect(near(page.at(width - 3, height - 3), BLUE)).toBe(true)
    session?.dispose()

    const contain = await rendered(await imagesToPdf({ files: [halves], ...OPTIONS, margin: 0, orientation: 'portrait', fit: 'contain' }, context))
    const whole = await contain.page(1)
    expect(near(whole.at(3, 3), WHITE)).toBe(true)
    expect(near(whole.at(3, height / 2), RED)).toBe(true)
  })
})

describe('miniatura da prévia das páginas', () => {
  it('JPG de até 800 px, com o transparente em branco, como na página do PDF', async () => {
    const photo = await png(2000, 1000, (draw) => {
      draw.fillStyle = '#ff0000'
      draw.fillRect(1000, 0, 1000, 1000)
    })
    const { width, height, thumbnail } = await runImageTool('inspect', { file: photo, onPaper: true })
    expect([width, height]).toEqual([2000, 1000])
    expect(thumbnail.type).toBe('image/jpeg')
    const bitmap = await createImageBitmap(thumbnail)
    expect([bitmap.width, bitmap.height]).toEqual([800, 400])
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const draw = canvas.getContext('2d')
    if (!draw) throw new Error('sem canvas')
    draw.drawImage(bitmap, 0, 0)
    bitmap.close()
    const at = (x: number, y: number) => [...draw.getImageData(x, y, 1, 1).data.slice(0, 3)] as [number, number, number]
    expect(near(at(200, 200), WHITE)).toBe(true)
    expect(near(at(600, 200), RED)).toBe(true)
  })

  it('sem a opção, a miniatura pequena de sempre, em PNG', async () => {
    const { thumbnail } = await runImageTool('inspect', { file: await solid(2000, 1000, '#0000ff') })
    expect(thumbnail.type).toBe('image/png')
    const bitmap = await createImageBitmap(thumbnail)
    expect([bitmap.width, bitmap.height]).toEqual([96, 48])
    bitmap.close()
  })
})
