import { describe, expect, it } from 'vitest'
import { runImageTool } from './image-tools-client'

// Comparar e Extrair cores no Worker real (Chromium).

type Draw = (context: OffscreenCanvasRenderingContext2D, width: number, height: number) => void

async function makeImage(width: number, height: number, draw: Draw) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  draw(context, width, height)
  return canvas.convertToBlob({ type: 'image/png' })
}

const solid =
  (color: string): Draw =>
  (context, width, height) => {
    context.fillStyle = color
    context.fillRect(0, 0, width, height)
  }

describe('Comparar imagens', () => {
  it('diferença abaixo do ajuste não vira imagem igual', async () => {
    const a = await makeImage(40, 40, solid('#808080'))
    const b = await makeImage(40, 40, solid('#848484'))
    expect(await runImageTool('compare', { a, b, threshold: 24 })).toMatchObject({ share: 0, identical: false })
    expect(await runImageTool('compare', { a, b: a, threshold: 24 })).toMatchObject({ share: 0, identical: true })
  })
})

describe('Extrair cores', () => {
  it('uma arte de quatro cores dá só as quatro, sem as misturas da redução', async () => {
    const colors = ['#e11d48', '#0ea5e9', '#facc15', '#111827']
    const file = await makeImage(1003, 777, (context, width, height) => {
      for (const [index, color] of colors.entries()) {
        context.fillStyle = color
        context.fillRect(Math.round(((index % 2) * width) / 2), Math.round((Math.floor(index / 2) * height) / 2), Math.ceil(width / 2) + 1, Math.ceil(height / 2) + 1)
      }
    })
    const found = await runImageTool('palette', { file, count: 8 })
    expect(found.map(({ hex }) => hex).toSorted()).toEqual(colors.toSorted())
  })
})
