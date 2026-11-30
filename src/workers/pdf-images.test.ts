import { describe, expect, it } from 'vitest'
import { imageOrientation } from '../core/document/read-page'
import { orientPixels } from './pdf-images'

/** 3 × 2 pixels, cada um com um número no vermelho: 1 2 3 / 4 5 6. */
const SOURCE = { width: 3, height: 2, rgba: Uint8ClampedArray.from([1, 2, 3, 4, 5, 6].flatMap((red) => [red, 0, 0, 255])) }

const rows = ({ width, height, rgba }: typeof SOURCE) => Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_unused, x) => rgba[(y * width + x) * 4]))

describe('orientPixels', () => {
  it.each([
    [0, false, [[1, 2, 3], [4, 5, 6]]],
    [1, false, [[4, 1], [5, 2], [6, 3]]],
    [2, false, [[6, 5, 4], [3, 2, 1]]],
    [3, false, [[3, 6], [2, 5], [1, 4]]],
    [0, true, [[3, 2, 1], [6, 5, 4]]],
    [2, true, [[4, 5, 6], [1, 2, 3]]],
    [1, true, [[1, 4], [2, 5], [3, 6]]],
  ] as const)('%d quartos de volta, espelhada: %s', (quarterTurns, mirrored, expected) => {
    expect(rows(orientPixels(SOURCE, { quarterTurns, mirrored }))).toEqual(expected)
  })

  it('sem giro nem espelho, devolve os mesmos pixels, sem copiar', () => {
    expect(orientPixels(SOURCE, { quarterTurns: 0, mirrored: false })).toBe(SOURCE)
  })

  it('combina com a orientação lida da matriz: de ponta-cabeça no PDF, a primeira linha vai para baixo', () => {
    expect(rows(orientPixels(SOURCE, imageOrientation([3, 0, 0, 2, 0, 0])))).toEqual([[4, 5, 6], [1, 2, 3]])
  })
})
