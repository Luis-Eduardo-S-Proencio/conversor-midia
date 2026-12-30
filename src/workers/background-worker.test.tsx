import { describe, expect, it } from 'vitest'
import { BACKGROUND_MODEL } from '../core/image/background-model'
import { backgroundSession } from './background-client'
import { runImageTool } from './image-tools-client'
import { bytesToDownload } from './models/model-store'

// O Remover fundo com IA no Worker real, no Chromium, com o modelo de verdade (servido de public/modelos, como no
// site): um objeto em destaque sobre um fundo com textura, que a regra da cor lisa não separaria.

const SLOW = { timeout: 180_000 }
const WIDTH = 900
const HEIGHT = 600
const RADIUS = 170

/** Um disco vermelho no meio de um fundo verde com listras e ruído. */
async function scene(): Promise<File> {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('sem canvas')
  const gradient = context.createLinearGradient(0, 0, WIDTH, HEIGHT)
  gradient.addColorStop(0, '#2f9e44')
  gradient.addColorStop(1, '#8ce99a')
  context.fillStyle = gradient
  context.fillRect(0, 0, WIDTH, HEIGHT)
  context.fillStyle = 'rgba(255, 255, 255, 0.25)'
  for (let x = 0; x < WIDTH; x += 36) context.fillRect(x, 0, 12, HEIGHT)
  context.fillStyle = '#d6336c'
  context.beginPath()
  context.arc(WIDTH / 2, HEIGHT / 2, RADIUS, 0, Math.PI * 2)
  context.fill()
  return new File([await canvas.convertToBlob({ type: 'image/png' })], 'cena.png', { type: 'image/png' })
}

/** Um produto sobre um fundo digital, de uma cor exata: sem o grão de uma foto. */
async function flatScene(background: string): Promise<File> {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('sem canvas')
  context.fillStyle = background
  context.fillRect(0, 0, WIDTH, HEIGHT)
  context.fillStyle = '#c92a2a'
  context.beginPath()
  context.roundRect(300, 150, 300, 300, 40)
  context.fill()
  return new File([await canvas.convertToBlob({ type: 'image/png' })], 'produto.png', { type: 'image/png' })
}

async function pixelsOf(blob: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob)
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('sem canvas')
  context.drawImage(bitmap, 0, 0)
  return context.getImageData(0, 0, bitmap.width, bitmap.height)
}

describe('Remover fundo com IA', () => {
  it('baixa o modelo uma vez, acha o objeto e recorta sem o verde do fundo no contorno', SLOW, async () => {
    const session = backgroundSession()
    try {
      await session.call('prepareModel', {})
      expect((await bytesToDownload([BACKGROUND_MODEL])).bytes).toBe(0)

      const file = await scene()
      const started = performance.now()
      const mask = await session.call('findSubject', { file })
      const seconds = (performance.now() - started) / 1000
      expect(mask.side).toBe(1024)
      const at = (x: number, y: number) => mask.data[Math.round(y) * mask.side + Math.round(x)] ?? -1
      expect(at(512, 512)).toBeGreaterThan(200)
      for (const [x, y] of [
        [20, 20],
        [1000, 20],
        [20, 1000],
        [1000, 1000],
      ] as const)
        expect(at(x, y)).toBeLessThan(30)
      // No computador dos testes, numa linha de execução só: alguns segundos.
      expect(seconds).toBeLessThan(60)

      const output = await runImageTool('edit', { file, edit: { kind: 'cutout', mask, fill: null }, format: 'png', quality: 0.92 })
      const { data, width } = await pixelsOf(output.blob)
      const pixel = (x: number, y: number) => Array.from(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4))
      expect(pixel(WIDTH / 2, HEIGHT / 2)).toEqual([0xd6, 0x33, 0x6c, 255])
      expect(pixel(10, 10)[3]).toBe(0)
      expect(pixel(WIDTH - 10, HEIGHT - 10)[3]).toBe(0)
      expect(output.removed).toBeGreaterThan(0.6)
      expect(output.removed).toBeLessThan(0.85)

      // O contorno: transparência gradual, e a cor é a do disco, não a mistura com o verde (sem halo).
      let edge = 0
      let greenish = 0
      for (let index = 0; index < data.length; index += 4) {
        const alpha = data[index + 3] ?? 0
        if (alpha < 64 || alpha > 230) continue
        edge += 1
        if ((data[index + 1] ?? 0) > (data[index] ?? 0)) greenish += 1
      }
      expect(edge).toBeGreaterThan(200)
      expect(greenish / edge).toBeLessThan(0.05)
    } finally {
      session.dispose()
    }
  })

  it('fundo digital liso sai inteiro, sem manchas, e o objeto não fica com furos', SLOW, async () => {
    const session = backgroundSession()
    try {
      await session.call('prepareModel', {})
      for (const background of ['#ffffff', '#3b82f6']) {
        const file = await flatScene(background)
        const mask = await session.call('findSubject', { file })
        const output = await runImageTool('edit', { file, edit: { kind: 'cutout', mask, fill: null }, format: 'png', quality: 0.92 })
        const { data } = await pixelsOf(output.blob)
        const share = (x0: number, y0: number, x1: number, y1: number, wrong: (alpha: number) => boolean) => {
          let count = 0
          for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) if (wrong(data[(y * WIDTH + x) * 4 + 3] ?? 0)) count += 1
          return count / ((x1 - x0) * (y1 - y0))
        }
        // Longe do objeto, nada fica; dentro dele, nada sai.
        expect(share(0, 0, 280, HEIGHT, (alpha) => alpha > 16), `${background}: manchas`).toBeLessThan(0.005)
        expect(share(620, 0, WIDTH, HEIGHT, (alpha) => alpha > 16), `${background}: manchas`).toBeLessThan(0.005)
        expect(share(320, 170, 580, 430, (alpha) => alpha < 230), `${background}: furos`).toBeLessThan(0.005)
      }
    } finally {
      session.dispose()
    }
  })
})
