import { describe, expect, it } from 'vitest'
import { wholePercents } from './filters'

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
