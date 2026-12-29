import { describe, expect, it } from 'vitest'
import { UPSCALE_MODELS } from '../core/image/upscale-model'
import { createImageWorkerClient } from './image-client'
import { bytesToDownload } from './models/model-store'
import { upscaleSession } from './upscale-client'

// O Ampliar com IA no Worker real, no Chromium, com o modelo de verdade (servido de public/modelos, como no site):
// medidas, cores, contornos firmes (mais que a ampliação por cálculo do navegador), emendas entre os pedaços e a
// transparência; depois, a imagem ampliada gravada pelo Worker de imagens, como faz o Melhorar.

/** O que a tela manda quando a pessoa só escolhe o aumento. */
const PLAIN = { autoFactor: false, texture: 'auto', tone: false } as const

const SLOW = { timeout: 240_000 }
// Dois pedaços de largura e dois de altura (`TILE_SIDE` 192): as emendas (192 no original) cruzam o quadrado e o fundo.
const WIDTH = 384
const HEIGHT = 256
const BLUE = [40, 70, 160] as const
const RED = [220, 50, 40] as const
const SQUARE = { x: 120, y: 40, width: 160, height: 180 }

async function scene(transparent = false): Promise<File> {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('sem canvas')
  if (!transparent) {
    context.fillStyle = `rgb(${BLUE.join(' ')})`
    context.fillRect(0, 0, WIDTH, HEIGHT)
  }
  context.fillStyle = `rgb(${RED.join(' ')})`
  context.fillRect(SQUARE.x, SQUARE.y, SQUARE.width, SQUARE.height)
  return new File([await canvas.convertToBlob({ type: 'image/png' })], 'cena.png', { type: 'image/png' })
}

function pixelsOf(image: ImageBitmap): ImageData {
  const canvas = new OffscreenCanvas(image.width, image.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('sem canvas')
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, image.width, image.height)
}

const pixel = ({ data, width }: ImageData, x: number, y: number) => Array.from(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4))

const near = (actual: number[], expected: readonly number[], tolerance: number) => expected.every((value, channel) => Math.abs((actual[channel] ?? -1) - value) <= tolerance)

/** Quantos pixels da linha ficam no meio do caminho entre o azul e o vermelho: a largura das bordas do quadrado. */
function blurredOnRow(pixels: ImageData, y: number): number {
  let count = 0
  for (let x = 0; x < pixels.width; x += 1) {
    const red = pixel(pixels, x, y)[0] ?? 0
    const share = (red - BLUE[0]) / (RED[0] - BLUE[0])
    if (share > 0.2 && share < 0.8) count += 1
  }
  return count
}

describe('Ampliar com IA', () => {
  it('baixa o modelo uma vez e amplia 4 vezes com as cores, contornos firmes e sem emenda à vista', SLOW, async () => {
    const session = upscaleSession()
    try {
      await session.call('prepareModel', { device: 'cpu' })
      expect((await bytesToDownload(UPSCALE_MODELS)).bytes).toBe(0)

      const shares: number[] = []
      const started = performance.now()
      const { image } = await session.call('upscale', { file: await scene(), ...PLAIN, factor: 4, device: 'cpu' }, { onProgress: (share) => shares.push(share) })
      const seconds = (performance.now() - started) / 1000
      console.info(`Ampliar com IA: ${(WIDTH * HEIGHT) / 1e6} megapixel em ${seconds.toFixed(1)} s`)
      expect([image.width, image.height]).toEqual([WIDTH * 4, HEIGHT * 4])
      const pixels = pixelsOf(image)
      image.close()

      // Fundo e quadrado com as cores do original, também sobre as emendas dos pedaços (x 768 e y 768 no resultado).
      for (const [x, y] of [
        [40, 40],
        [1400, 950],
        [768, 1000],
        [100, 768],
        [700, 500],
        [768, 600],
        [600, 768],
        [767, 767],
        [768, 768],
      ] as const) {
        const inside = x >= SQUARE.x * 4 && x < (SQUARE.x + SQUARE.width) * 4 && y >= SQUARE.y * 4 && y < (SQUARE.y + SQUARE.height) * 4
        expect(near(pixel(pixels, x, y), [...(inside ? RED : BLUE), 255], 12), `${x}, ${y}: ${pixel(pixels, x, y).join()}`).toBe(true)
      }

      // Contorno firme: o navegador, ampliando por cálculo, deixa a borda borrada em vários pixels.
      const row = (SQUARE.y + SQUARE.height / 2) * 4
      const smooth = new OffscreenCanvas(WIDTH * 4, HEIGHT * 4)
      const context = smooth.getContext('2d')
      if (!context) throw new Error('sem canvas')
      context.imageSmoothingQuality = 'high'
      context.drawImage(await createImageBitmap(await scene()), 0, 0, WIDTH * 4, HEIGHT * 4)
      const byMath = blurredOnRow(context.getImageData(0, 0, WIDTH * 4, HEIGHT * 4), row)
      const byModel = blurredOnRow(pixels, row)
      // Num quadrado de borda perfeita, empatam; nas imagens estragadas, a vantagem é medida em `improve-quality.test.tsx`.
      expect(byModel).toBeLessThanOrEqual(byMath)
      expect(byModel).toBeLessThanOrEqual(4)

      expect(shares.at(-1)).toBe(1)
      expect(shares).toEqual([...shares].sort((a, b) => a - b))
    } finally {
      session.dispose()
    }
  })

  it('outros aumentos saem do resultado reduzido; a transparência continua onde estava', SLOW, async () => {
    const session = upscaleSession()
    try {
      const { image } = await session.call('upscale', { file: await scene(true), ...PLAIN, factor: 1.5, device: 'cpu' })
      expect([image.width, image.height]).toEqual([WIDTH * 1.5, HEIGHT * 1.5])
      const pixels = pixelsOf(image)
      image.close()
      expect(pixel(pixels, 20, 20)[3]).toBe(0)
      expect(pixel(pixels, 560, 370)[3]).toBe(0)
      expect(near(pixel(pixels, 300, 192), [...RED, 255], 12)).toBe(true)
    } finally {
      session.dispose()
    }
  })

  it('pedida a placa de vídeo onde não há uma, o motor dela continua no processador', SLOW, async () => {
    // O Chromium dos testes não oferece placa de vídeo: é o caminho de quando ela falha.
    const session = upscaleSession()
    try {
      const { image } = await session.call('upscale', { file: await scene(), ...PLAIN, factor: 3, device: 'gpu' })
      expect([image.width, image.height]).toEqual([WIDTH * 3, HEIGHT * 3])
      const pixels = pixelsOf(image)
      image.close()
      expect(near(pixel(pixels, 600, 384), [...RED, 255], 12)).toBe(true)
      expect(near(pixel(pixels, 45, 45), [...BLUE, 255], 12)).toBe(true)
    } finally {
      session.dispose()
    }
  })

  it('aumento fora da lista é recusado pelo Worker', SLOW, async () => {
    const session = upscaleSession()
    try {
      await expect(session.call('upscale', { file: await scene(), ...PLAIN, factor: 8, device: 'cpu' })).rejects.toThrow()
    } finally {
      session.dispose()
    }
  })

  it('a imagem ampliada vai ao Worker de imagens, que só grava (com a nitidez, se pedida)', SLOW, async () => {
    const session = upscaleSession()
    const client = createImageWorkerClient()
    try {
      const file = await scene()
      const { image } = await session.call('upscale', { file, ...PLAIN, factor: 2, device: 'cpu' })
      const output = await client.run({ kind: 'convert', file, source: image, target: 'png', quality: 0.92, background: '#ffffff', improve: { sharpen: 1, radius: 2, denoise: 0, factor: 1, crisp: 0 } })
      expect([output.width, output.height]).toEqual([WIDTH * 2, HEIGHT * 2])
      const pixels = pixelsOf(await createImageBitmap(output.blob))
      expect(near(pixel(pixels, 400, 256), [...RED, 255], 12)).toBe(true)
      expect(near(pixel(pixels, 30, 30), [...BLUE, 255], 12)).toBe(true)
    } finally {
      session.dispose()
      client.dispose()
    }
  })
})
