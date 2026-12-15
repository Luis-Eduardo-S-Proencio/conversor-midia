import { describe, expect, it } from 'vitest'
import { clampCenter, detailArea } from './detail'
import { denoise, sharpen, type Pixels } from './filters'
import { fitsImproved, improveSource, improvedSize, isImproveIdle, upscaleSteps, type ImproveSettings } from './improve'

const NONE: ImproveSettings = { denoise: 0, factor: 1, crisp: 0, sharpen: 0, radius: 2 }

/** Ruído gaussiano determinístico (Box-Muller sobre um gerador simples). */
function noiseSource(sigma: number) {
  let state = 20_261_201
  const uniform = () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform()) * sigma
}

/** Metade esquerda escura, direita clara, com ruído por canal. */
function noisyEdge(sigma: number): Pixels {
  const noise = noiseSource(sigma)
  const [width, height] = [96, 64]
  const data = new Uint8ClampedArray(width * height * 4)
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const base = pixel % width < width / 2 ? 70 : 180
    for (let channel = 0; channel < 3; channel += 1) data[pixel * 4 + channel] = base + noise()
    data[pixel * 4 + 3] = 255
  }
  return { width, height, data }
}

/** Média e desvio de um canal numa parte da imagem. */
function stats({ data, width }: Pixels, [left, right]: [number, number], channel = 1) {
  const values: number[] = []
  for (let y = 8; y < 56; y += 1) for (let x = left; x < right; x += 1) values.push(data[(y * width + x) * 4 + channel] ?? 0)
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  return { mean, deviation: Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length) }
}

describe('reduzir ruído', () => {
  it('tira o grão das áreas lisas sem mudar a cor delas', () => {
    const image = noisyEdge(9)
    const before = stats(image, [8, 40])
    denoise(image, 0.6)
    const after = stats(image, [8, 40])
    expect(before.deviation).toBeGreaterThan(8)
    expect(after.deviation).toBeLessThan(before.deviation * 0.3)
    expect(Math.abs(after.mean - before.mean)).toBeLessThan(1)
  })

  it('o contorno continua firme: de um lado ao outro em poucos pixels', () => {
    const image = noisyEdge(9)
    denoise(image, 0.6)
    expect(stats(image, [44, 46]).mean).toBeLessThan(90)
    expect(stats(image, [50, 52]).mean).toBeGreaterThan(160)
  })

  it('mais força tira mais; força zero não muda nada', () => {
    const deviation = (strength: number) => {
      const image = noisyEdge(9)
      denoise(image, strength)
      return stats(image, [8, 40]).deviation
    }
    expect(deviation(0.3)).toBeLessThan(deviation(0.1))
    expect(deviation(0.6)).toBeLessThan(deviation(0.3))
    const untouched = noisyEdge(9)
    denoise(untouched, 0)
    expect(untouched.data).toEqual(noisyEdge(9).data)
  })

  it('manchas de cor somem, e a transparência não é mexida', () => {
    const noise = noiseSource(14)
    const [width, height] = [96, 64]
    const data = new Uint8ClampedArray(width * height * 4)
    for (let pixel = 0; pixel < width * height; pixel += 1) {
      const tint = noise()
      data.set([128 + tint, 128, 128 - tint, pixel % 200], pixel * 4)
    }
    const image = { width, height, data }
    denoise(image, 0.6)
    expect(stats(image, [8, 88], 0).deviation).toBeLessThan(4)
    for (let pixel = 0; pixel < width * height; pixel += 1) expect(data[pixel * 4 + 3]).toBe(pixel % 200)
  })

  it('imagem limpa fica como estava', () => {
    const clean = noisyEdge(0)
    const original = clean.data.slice()
    denoise(clean, 0.4)
    for (let at = 0; at < original.length; at += 1) expect(Math.abs((clean.data[at] ?? 0) - (original[at] ?? 0))).toBeLessThanOrEqual(6)
  })
})

describe('nitidez', () => {
  it('o contorno fica mais marcado, e o que é liso não muda', () => {
    const image = noisyEdge(0)
    sharpen(image, 1.5, 2)
    expect(stats(image, [8, 30]).deviation).toBe(0)
    expect(stats(image, [46, 48]).mean).toBeLessThan(60)
    expect(stats(image, [48, 50]).mean).toBeGreaterThan(190)
  })
})

describe('o que Melhorar faz', () => {
  it('sem ruído, aumento nem nitidez, não há o que fazer (o realce só vale na ampliação)', () => {
    expect(isImproveIdle(NONE)).toBe(true)
    expect(isImproveIdle({ ...NONE, crisp: 0.5 })).toBe(true)
    expect(isImproveIdle({ ...NONE, denoise: 0.1 })).toBe(false)
    expect(isImproveIdle({ ...NONE, sharpen: 0.1 })).toBe(false)
    expect(isImproveIdle({ ...NONE, factor: 1.5 })).toBe(false)
  })

  it('a ampliação anda em etapas de até 2 vezes, e as medidas seguem as etapas', () => {
    expect(upscaleSteps(1)).toEqual([])
    expect(upscaleSteps(1.5)).toEqual([1.5])
    expect(upscaleSteps(3)).toEqual([2, 1.5])
    expect(upscaleSteps(4)).toEqual([2, 2])
    expect(improvedSize({ width: 200, height: 121 }, 3)).toEqual({ width: 600, height: 363 })
    expect(improvedSize({ width: 201, height: 121 }, 1.5)).toEqual({ width: 302, height: 182 })
    expect(improvedSize({ width: 201, height: 121 }, 1)).toEqual({ width: 201, height: 121 })
  })

  it('o resultado não passa do que um navegador desenha (16384 × 16384)', () => {
    expect(fitsImproved({ width: 8192, height: 8192 }, 2)).toBe(true)
    expect(fitsImproved({ width: 8192, height: 8193 }, 2)).toBe(false)
  })

  it('o detalhe sai da parte certa da foto, com folga e sem passar da borda', () => {
    const size = { width: 1001, height: 800 }
    const settings = { ...NONE, factor: 2, sharpen: 1, radius: 4 }
    const source = improveSource(size, settings, { x: 800, y: 0, width: 300, height: 200 })
    expect(source.x % 2).toBe(0)
    expect(source.x).toBeLessThanOrEqual(400 - 12)
    expect(source.x + source.width).toBeGreaterThanOrEqual(550 + 12)
    expect(source.y).toBe(0)
    const corner = improveSource(size, settings, { x: 1702, y: 1400, width: 300, height: 200 })
    expect(corner.x + corner.width).toBe(1001)
    expect(corner.y + corner.height).toBe(800)
    // Sem nada a olhar em volta, só o próprio pedaço (em medidas pares).
    expect(improveSource(size, NONE, { x: 100, y: 100, width: 50, height: 50 })).toEqual({ x: 100, y: 100, width: 50, height: 50 })
  })
})

describe('detalhe em tamanho real', () => {
  it('fica dentro da imagem, em pixels inteiros', () => {
    expect(detailArea({ width: 1000, height: 600 }, { x: 0.5, y: 0.5, width: 200, height: 100 })).toEqual({ x: 400, y: 250, width: 200, height: 100 })
    expect(detailArea({ width: 1000, height: 600 }, { x: 0, y: 1, width: 200, height: 100 })).toEqual({ x: 0, y: 500, width: 200, height: 100 })
    expect(detailArea({ width: 90, height: 60 }, { x: 0.2, y: 0.9, width: 200, height: 100 })).toEqual({ x: 0, y: 0, width: 90, height: 60 })
  })

  it('arrastar além da borda para nela', () => {
    const size = { width: 1000, height: 600 }
    expect(clampCenter({ x: -0.4, y: 2 }, size, { width: 200, height: 120 })).toEqual({ x: 0.1, y: 0.9 })
    expect(clampCenter({ x: 0.3, y: 0.3 }, size, { width: 2000, height: 120 })).toEqual({ x: 0.5, y: 0.3 })
  })
})
