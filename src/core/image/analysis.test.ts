import { describe, expect, it } from 'vitest'
import { kindOf, measureImage, sampleAreas } from './analysis'
import type { Pixels } from './filters'

const [WIDTH, HEIGHT] = [240, 240]

function paint(color: (x: number, y: number) => number | readonly [number, number, number], width = WIDTH, height = HEIGHT): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = color(x, y)
      data.set(typeof value === 'number' ? [value, value, value, 255] : [...value, 255], (y * width + x) * 4)
    }
  }
  return { width, height, data }
}

function random(seed: number) {
  let state = seed
  const uniform = () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
  return { uniform, normal: () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform()) }
}

/** Cores chapadas com contorno escuro, como uma ilustração. */
const drawing = (x: number, y: number): readonly [number, number, number] => {
  const far = Math.hypot(x - 120, y - 120)
  if (Math.abs(far - 80) < 2.5) return [20, 20, 20]
  if (far < 80) return y > 140 && Math.abs(x - 120) < 20 ? [220, 60, 40] : [250, 215, 40]
  return [245, 245, 245]
}

/** Manchas de vários tamanhos sobre um degradê, como uma foto. */
function scene(x: number, y: number): number {
  return 120 + 30 * Math.sin(x / 31 + y / 47) + 18 * Math.sin(x / 3.1) * Math.cos(y / 2.7) + 14 * Math.sin((x + y) / 1.7) + x / 6
}

const enlarge = ({ width, height, data }: Pixels, scale: number, smooth: boolean): Pixels =>
  paint(
    (x, y) => {
      const at = (column: number, row: number) => data[(Math.min(height - 1, Math.max(0, row)) * width + Math.min(width - 1, Math.max(0, column))) * 4] ?? 0
      if (!smooth) return at(Math.floor(x / scale), Math.floor(y / scale))
      const [h, v] = [(x + 0.5) / scale - 0.5, (y + 0.5) / scale - 0.5]
      const [column, row] = [Math.floor(h), Math.floor(v)]
      const [right, down] = [h - column, v - row]
      return (1 - down) * ((1 - right) * at(column, row) + right * at(column + 1, row)) + down * ((1 - right) * at(column, row + 1) + right * at(column + 1, row + 1))
    },
    width * scale,
    height * scale,
  )

describe('tipo da imagem', () => {
  it('cores chapadas com contornos são desenho; textura é foto', () => {
    expect(kindOf(measureImage([paint(drawing)]))).toBe('drawing')
    expect(kindOf(measureImage([paint(scene)]))).toBe('photo')
  })

  it('texto preto sobre branco é tratado como desenho', () => {
    const text = paint((x, y) => (y % 24 < 10 && y % 24 > 1 && x > 20 && x < 200 && (x * 7 + Math.floor(y / 24) * 13) % 11 < 3 ? 20 : 255))
    expect(kindOf(measureImage([text]))).toBe('drawing')
  })

  it('página cheia, em que quase nenhum bloco fica sem letra, também', () => {
    const page = paint((x, y) => (y % 10 < 6 && (x * 7 + Math.floor(y / 10) * 13) % 11 < 3 ? 20 : 252 - ((x + y) % 3)))
    const features = measureImage([page])
    expect(features.flat).toBeLessThan(0.3)
    expect(kindOf(features)).toBe('drawing')
  })

  it('céu liso que muda de tom aos poucos continua sendo foto', () => {
    const sky = paint((x, y) => 110 + y / 2 + (y > 200 ? 25 * Math.sin(x / 2) : 0))
    expect(kindOf(measureImage([sky]))).toBe('photo')
  })
})

describe('ruído', () => {
  it('cresce com o grão, e o contorno e o degradê não contam', () => {
    const grain = (sigma: number) => {
      const { normal } = random(20_261_229)
      return measureImage([paint((x) => (x < 120 ? 70 : 170) + x / 10 + sigma * normal())]).noise
    }
    expect(grain(0)).toBeLessThan(0.6)
    expect(grain(6)).toBeGreaterThan(3)
    expect(grain(12)).toBeGreaterThan(grain(6) * 1.6)
  })
})

describe('imagem esticada', () => {
  const small = (side: number) => paint((x, y) => scene(x * 2, y * 2) + (Math.hypot(x - side / 2, y - side / 2) < side / 4 ? 70 : 0), side, side)

  it('pixelada 2, 3 e 4 vezes', () => {
    for (const scale of [2, 3, 4] as const) expect(measureImage([enlarge(small(240 / scale), scale, false)]).stretch, String(scale)).toBe(scale)
  })

  it('borrada 4 vezes conta como esticada', () => {
    expect(measureImage([enlarge(small(60), 4, true)]).stretch).toBeGreaterThan(1)
  })

  it('imagem no tamanho de verdade, desenho e cor lisa não contam', () => {
    expect(measureImage([small(240)]).stretch).toBe(1)
    expect(measureImage([paint(drawing)]).stretch).toBe(1)
    expect(measureImage([paint(() => 128)]).stretch).toBe(1)
  })
})

describe('amostras', () => {
  it('imagem pequena: ela inteira, sem sobrar nem repetir', () => {
    const areas = sampleAreas(500, 300)
    expect(areas.reduce((sum, { width, height }) => sum + width * height, 0)).toBe(500 * 300)
  })

  it('imagem grande: nove pedaços dentro dela, na grade de 12', () => {
    const areas = sampleAreas(4000, 3000)
    expect(areas).toHaveLength(9)
    for (const { x, y, width, height } of areas) {
      expect([x % 12, y % 12]).toEqual([0, 0])
      expect(x + width <= 4000 && y + height <= 3000).toBe(true)
    }
  })

  it('imagem de 1 × 1 não quebra', () => {
    expect(measureImage([paint(() => 9, 1, 1)])).toMatchObject({ noise: 0, stretch: 1 })
  })
})
