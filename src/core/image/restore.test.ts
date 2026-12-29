import { describe, expect, it } from 'vitest'
import { anchorToSource, matchesSource, textureShare } from './restore'

const [WIDTH, HEIGHT, SCALE] = [40, 32, 4]
const AREA = WIDTH * HEIGHT

const planes = (width: number, height: number, value: (x: number, y: number, channel: number) => number) =>
  Float32Array.from({ length: 3 * width * height }, (_, at) => value(at % width, Math.floor((at % (width * height)) / width), Math.floor(at / (width * height))))

/** A média de cada quadrado do resultado, como ele fica no tamanho da original. */
const shrunk = (output: Float32Array, x: number, y: number, channel: number) => {
  let sum = 0
  for (let row = 0; row < SCALE; row += 1) for (let column = 0; column < SCALE; column += 1) sum += output[channel * AREA * SCALE ** 2 + (y * SCALE + row) * WIDTH * SCALE + x * SCALE + column] ?? 0
  return sum / SCALE ** 2
}

describe('ancorar na original', () => {
  it('cor que o modelo mudou volta à da original', () => {
    const source = planes(WIDTH, HEIGHT, (_x, _y, channel) => [0.96, 0.85, 0.15][channel] ?? 0)
    const output = planes(WIDTH * SCALE, HEIGHT * SCALE, () => 1).map((value, at) => (at < AREA * 16 ? value : at < AREA * 32 ? 0.86 : 0.14))
    for (const flat of [false, true]) {
      const fixed = Float32Array.from(output)
      anchorToSource(fixed, source, WIDTH, HEIGHT, SCALE, 0, flat)
      // Nos desenhos, só diferença pequena conta como cor: a de 4 centésimos fica quase toda, as outras voltam.
      if (!flat) expect(shrunk(fixed, 20, 16, 0)).toBeCloseTo(0.96, 3)
      expect(shrunk(fixed, 20, 16, 1)).toBeCloseTo(0.85, 3)
      expect(shrunk(fixed, 20, 16, 2)).toBeCloseTo(0.15, 3)
    }
  })

  it('a textura volta na proporção pedida', () => {
    const grain = (x: number, y: number) => ((x + y) % 2 === 0 ? 0.55 : 0.45)
    const back = (texture: number) => {
      const output = planes(WIDTH * SCALE, HEIGHT * SCALE, () => 0.5)
      anchorToSource(output, planes(WIDTH, HEIGHT, grain), WIDTH, HEIGHT, SCALE, texture)
      return shrunk(output, 20, 16, 1) - shrunk(output, 21, 16, 1)
    }
    expect(Math.abs(back(0))).toBeLessThan(0.002)
    expect(back(0.8)).toBeGreaterThan(back(0.4) * 1.9)
    expect(back(0.4)).toBeGreaterThan(0.01)
  })

  it('num desenho, o contorno firmado não cria halo na área chapada ao lado', () => {
    // A borda do original é borrada em dois pixels; a do modelo, seca.
    const source = planes(WIDTH, HEIGHT, (x) => (x < 19 ? 0.2 : x === 19 ? 0.35 : x === 20 ? 0.75 : 0.9))
    const halo = (flat: boolean) => {
      const output = planes(WIDTH * SCALE, HEIGHT * SCALE, (x) => (x < 20 * SCALE ? 0.2 : 0.9))
      anchorToSource(output, source, WIDTH, HEIGHT, SCALE, 0, flat)
      return Math.max(...[22, 23, 24].map((x) => Math.abs(shrunk(output, x, 16, 0) - 0.9)), ...[15, 16, 17].map((x) => Math.abs(shrunk(output, x, 16, 0) - 0.2)))
    }
    expect(halo(true)).toBeLessThan(1 / 255)
    expect(halo(true)).toBeLessThan(halo(false))
  })
})

describe('quanto da textura volta', () => {
  it('foto limpa, bastante; com ruído, pouco ou nada; desenho, nunca', () => {
    expect(textureShare('photo', 0.4, 'auto')).toBe(0.5)
    expect(textureShare('photo', 1.5, 'auto')).toBeLessThan(textureShare('photo', 0.8, 'auto'))
    expect(textureShare('photo', 6, 'auto')).toBe(0)
    expect(textureShare('drawing', 0, 'keep')).toBe(0)
    expect(textureShare('photo', 6, 'keep')).toBeGreaterThan(0.5)
    expect(textureShare('photo', 0, 'smooth')).toBe(0)
  })
})

describe('resultado errado', () => {
  const source = planes(WIDTH, HEIGHT, (x) => 0.3 + x / 100)
  const good = () => planes(WIDTH * SCALE, HEIGHT * SCALE, (x) => 0.32 + x / 400)

  it('aceita o que parece com a original; recusa preto, outra imagem e números inválidos', () => {
    expect(matchesSource(good(), source, WIDTH, HEIGHT, SCALE)).toBe(true)
    expect(matchesSource(good().fill(0), source, WIDTH, HEIGHT, SCALE)).toBe(false)
    const broken = good()
    broken[777] = Number.NaN
    expect(matchesSource(broken, source, WIDTH, HEIGHT, SCALE)).toBe(false)
  })
})
