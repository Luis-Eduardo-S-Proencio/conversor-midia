import { describe, expect, it } from 'vitest'
import { removeBackground, type Pixels } from './filters'

type Color = readonly [number, number, number]
const RED: Color = [208, 32, 32]
const WHITE: Color = [255, 255, 255]

/** Imagem desenhada pela parte de cada pixel coberta pela forma (4 × 4 amostras): contorno suavizado, como numa foto. */
function drawn(width: number, height: number, inside: (x: number, y: number) => Color | null, background: Color = WHITE, noise = 0): Pixels & { cover: Float32Array } {
  const data = new Uint8ClampedArray(width * height * 4)
  const cover = new Float32Array(width * height)
  let seed = 7
  const random = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
    return seed / 2_147_483_648
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let hits = 0
      let color: Color = background
      for (let sy = 0; sy < 4; sy += 1) {
        for (let sx = 0; sx < 4; sx += 1) {
          const found = inside(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)
          if (found) {
            hits += 1
            color = found
          }
        }
      }
      const share = hits / 16
      const at = (y * width + x) * 4
      const jitter = noise > 0 && share === 0 ? (random() - 0.5) * 2 * noise : 0
      for (let channel = 0; channel < 3; channel += 1) data[at + channel] = (color[channel] ?? 0) * share + (background[channel] ?? 0) * (1 - share) + jitter
      data[at + 3] = 255
      cover[y * width + x] = share
    }
  }
  return { width, height, data, cover }
}

const disc = (cx: number, cy: number, radius: number, color: Color) => (x: number, y: number) => (Math.hypot(x - cx, y - cy) <= radius ? color : null)
const pixel = ({ width, data }: Pixels, x: number, y: number) => Array.from(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4))

describe('remover fundo liso', () => {
  it('o contorno suavizado fica meio transparente, na medida da mistura, e sem a cor do fundo (sem halo)', () => {
    const image = drawn(80, 80, disc(40, 40, 22.3, RED))
    removeBackground(image, { tolerance: 18, connected: true, feather: 0 })
    expect(pixel(image, 2, 2)[3]).toBe(0)
    expect(pixel(image, 40, 40)).toEqual([...RED, 255])
    let edges = 0
    for (let index = 0; index < image.cover.length; index += 1) {
      const share = image.cover[index] ?? 0
      const [r = 0, g = 0, b = 0, a = 0] = image.data.subarray(index * 4, index * 4 + 4)
      if (share > 0 && share < 1) {
        edges += 1
        expect(Math.abs(a / 255 - share), `transparência no contorno (${index})`).toBeLessThan(0.15)
      }
      // O que sobra visível tem a cor do objeto, não o branco do fundo misturado.
      if (a > 24) {
        expect(Math.abs(r - RED[0]), `vermelho (${index})`).toBeLessThan(24)
        expect(Math.max(g, b), `sem branco (${index})`).toBeLessThan(60)
      }
    }
    expect(edges).toBeGreaterThan(100)
  })

  it('ruído de JPG no fundo some todo, sem pontinhos sobrando', () => {
    const image = drawn(90, 60, (x, y) => (x >= 30 && x < 60 && y >= 20 && y < 40 ? RED : null), WHITE, 14)
    removeBackground(image, { tolerance: 18, connected: true, feather: 0 })
    let leftovers = 0
    for (let y = 0; y < 60; y += 1) {
      for (let x = 0; x < 90; x += 1) {
        const far = x < 27 || x > 62 || y < 17 || y > 42
        if (far && (pixel(image, x, y)[3] ?? 0) > 16) leftovers += 1
      }
    }
    expect(leftovers).toBe(0)
    expect(pixel(image, 45, 30)).toEqual([...RED, 255])
  })

  it('o fundo com um leve degradê também sai do contorno', () => {
    // Cinza-claro no alto, branco embaixo: o contorno do disco pega a cor do fundo que está perto dele.
    const width = 80
    const image = drawn(width, 80, disc(40, 40, 20.5, RED))
    for (let y = 0; y < 80; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const at = (y * width + x) * 4
        const share = image.cover[y * width + x] ?? 0
        const light = 235 + (20 * y) / 79
        for (let channel = 0; channel < 3; channel += 1) image.data[at + channel] = (RED[channel] ?? 0) * share + light * (1 - share)
      }
    }
    removeBackground(image, { tolerance: 18, connected: true, feather: 0 })
    for (let index = 0; index < image.cover.length; index += 1) {
      const [, g = 0, b = 0, a = 0] = image.data.subarray(index * 4, index * 4 + 4)
      if (a > 24) expect(Math.max(g, b), `sem o claro do fundo (${index})`).toBeLessThan(64)
    }
  })

  it('a cor do fundo dentro do objeto fica, a não ser que a pessoa peça para tirar em todo lugar', () => {
    const ring = (x: number, y: number) => {
      const away = Math.hypot(x - 40, y - 40)
      return away <= 30 && away > 12 ? RED : null
    }
    const kept = drawn(80, 80, ring)
    removeBackground(kept, { tolerance: 18, connected: true, feather: 0 })
    expect(pixel(kept, 40, 40)).toEqual([255, 255, 255, 255])
    const all = drawn(80, 80, ring)
    removeBackground(all, { tolerance: 18, connected: false, feather: 0 })
    expect(pixel(all, 40, 40)[3]).toBe(0)
  })

  it('devolve a parte apagada, e uma cor escolhida vale no lugar da das bordas', () => {
    const image = drawn(40, 40, (x) => (x < 20 ? RED : null), [0, 0, 255])
    const removed = removeBackground(image, { tolerance: 18, connected: false, feather: 0, color: '#d02020' })
    expect(removed).toBeCloseTo(0.5, 1)
    expect(pixel(image, 5, 20)[3]).toBe(0)
    expect(pixel(image, 35, 20)).toEqual([0, 0, 255, 255])
  })

  it('suavizar o contorno só o deixa mais transparente para dentro: o fundo não volta', () => {
    const sharp = drawn(60, 60, disc(30, 30, 15, RED))
    const soft = drawn(60, 60, disc(30, 30, 15, RED))
    removeBackground(sharp, { tolerance: 18, connected: true, feather: 0 })
    removeBackground(soft, { tolerance: 18, connected: true, feather: 3 })
    for (let index = 3; index < sharp.data.length; index += 4) expect(soft.data[index] ?? 0).toBeLessThanOrEqual((sharp.data[index] ?? 0) + 1)
    expect(pixel(soft, 30, 30)[3]).toBe(255)
  })
})
