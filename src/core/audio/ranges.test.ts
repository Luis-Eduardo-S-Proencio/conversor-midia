import { describe, expect, it } from 'vitest'
import { addRange, outside, queuedAt, slice, takeRange, tidyRanges, totalLength, unqueuedAt, within } from './ranges'

const range = (start: number, end: number) => ({ start, end })

describe('trechos', () => {
  it('ficam em ordem, dentro da duração e juntos quando se encostam', () => {
    expect(tidyRanges([range(5, 7), range(-1, 2), range(6, 20), range(2, 3), range(4, 4)], 10)).toEqual([range(0, 3), range(5, 10)])
  })

  it('o de fora é o que sobra, até nas pontas', () => {
    expect(outside([range(2, 3), range(5, 6)], 10)).toEqual([range(0, 2), range(3, 5), range(6, 10)])
    expect(outside([range(0, 4)], 10)).toEqual([range(4, 10)])
    expect(outside([range(0, 10)], 10)).toEqual([])
    expect(outside([], 10)).toEqual([range(0, 10)])
  })

  it('pôr e tirar: um trecho pode partir outro', () => {
    expect(addRange([range(1, 2)], range(1.5, 4), 10)).toEqual([range(1, 4)])
    expect(takeRange([range(1, 4)], range(2, 3), 10)).toEqual([range(1, 2), range(3, 4)])
    expect(takeRange([range(1, 4)], range(0, 10), 10)).toEqual([])
    expect(within([range(1, 4), range(6, 9)], range(3, 7))).toEqual([range(3, 4), range(6, 7)])
  })

  it('em fila: uma parte do som que sobrou aponta para as partes do original', () => {
    const pieces = [range(2, 4), range(6, 9)] // 5 s em fila
    expect(totalLength(pieces)).toBe(5)
    expect(slice(pieces, 1, 3)).toEqual([range(3, 4), range(6, 7)])
    expect(slice(pieces, 2, 100)).toEqual([range(6, 9)])
    expect(slice(pieces, 0, 5)).toEqual(pieces)
  })

  it('ida e volta entre o original e a fila; no trecho tirado, vale o começo do próximo', () => {
    const pieces = [range(2, 4), range(6, 9)]
    expect([0, 2, 3, 5, 7, 9, 12].map((time) => queuedAt(pieces, time))).toEqual([0, 0, 1, 2, 3, 5, 5])
    expect([0, 1, 2, 4, 5, 9].map((time) => unqueuedAt(pieces, time))).toEqual([2, 3, 6, 8, 9, 9])
  })
})
