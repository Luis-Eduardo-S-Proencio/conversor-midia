import { describe, expect, it } from 'vitest'
import { palette, wholePercents, type Pixels } from './filters'

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

describe('porcentagens da paleta', () => {
  it('somam 100, e a cor com quase nada fica com 0 (antes, seis cores mínimas somavam 104)', () => {
    const percents = wholePercents([0.728, 0.254, 0.004, 0.004, 0.003, 0.003, 0.002, 0.002])
    expect(percents).toEqual([73, 25, 1, 1, 0, 0, 0, 0])
    expect(sum(percents)).toBe(100)
  })

  it('partes iguais também', () => {
    expect(sum(wholePercents([1 / 3, 1 / 3, 1 / 3]))).toBe(100)
    expect(wholePercents([1])).toEqual([100])
    expect(wholePercents([0, 0])).toEqual([0, 0])
  })
})

describe('paleta', () => {
  /** Uma imagem com a cor de cada pixel, na ordem. */
  const image = (colors: ReadonlyArray<readonly [number, number, number]>): Pixels => ({ width: colors.length, height: 1, data: Uint8ClampedArray.from(colors.flatMap((color) => [...color, 255])) })

  it('tons que o olho não separa viram uma cor só', () => {
    // O branco de um JPG varia um pouco de um ponto para outro.
    const whites = Array.from({ length: 90 }, (_, index) => [250 - (index % 5), 250 - (index % 4), 250 - (index % 3)] as const)
    const found = palette(image([...whites, ...Array.from({ length: 10 }, () => [200, 30, 40] as const)]), 8)
    expect(found).toHaveLength(2)
    expect(found[0]?.share).toBeCloseTo(0.9, 5)
    expect(found[1]).toEqual({ hex: '#c81e28', share: 0.1 })
  })

  it('uma cor pequena e bem diferente continua', () => {
    const found = palette(image([...Array.from({ length: 997 }, () => [255, 255, 255] as const), ...Array.from({ length: 3 }, () => [255, 0, 0] as const)]), 8)
    expect(found.map(({ hex }) => hex)).toEqual(['#ffffff', '#ff0000'])
  })
})
