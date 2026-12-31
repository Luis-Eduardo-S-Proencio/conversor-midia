import { describe, expect, it } from 'vitest'
import { everySeconds, parsePoints, parseSeconds, parseTimeRanges } from './parse-points'

describe('tempos escritos pela pessoa', () => {
  it('segundos, minutos e horas', () => {
    expect(parseSeconds('90')).toBe(90)
    expect(parseSeconds('1:05,5')).toBe(65.5)
    expect(parseSeconds('1:02:03')).toBe(3723)
    expect(parseSeconds('1:2:3:4')).toBeNull()
    expect(parseSeconds('abc')).toBeNull()
    expect(parseSeconds('')).toBeNull()
  })

  it('vários pontos, em ordem e sem repetir, dentro da duração', () => {
    expect(parsePoints('0:30; 10 30', 60)).toEqual({ ok: true, points: [10, 30] })
    expect(parsePoints('70', 60)).toMatchObject({ ok: false, message: expect.stringContaining('fora da duração') })
    expect(parsePoints('0', 60)).toMatchObject({ ok: false })
    expect(parsePoints('x', 60)).toMatchObject({ ok: false, message: expect.stringContaining('"x"') })
    expect(parsePoints('  ', 60)).toEqual({ ok: false, message: 'Digite pelo menos um tempo, como 1:30.' })
    expect(parseTimeRanges('  ', 60)).toEqual({ ok: false, message: 'Digite pelo menos um trecho, como 0:10-0:15.' })
  })

  it('trechos: o fim é limitado à duração; invertido e fora são recusados', () => {
    expect(parseTimeRanges('1:00-1:30; 0:10 a 0:15', 70)).toEqual({ ok: true, ranges: [{ start: 10, end: 15 }, { start: 60, end: 70 }] })
    expect(parseTimeRanges('0:20-0:10', 60)).toMatchObject({ ok: false })
    expect(parseTimeRanges('2:00-2:10', 60)).toMatchObject({ ok: false })
    expect(parseTimeRanges('10', 60)).toMatchObject({ ok: false })
  })

  it('partes iguais, sem uma sobra minúscula no fim', () => {
    expect(everySeconds(10, 4)).toEqual([4, 8])
    expect(everySeconds(8.02, 4)).toEqual([4])
    expect(everySeconds(3, 4)).toEqual([])
  })
})
