import { describe, expect, it } from 'vitest'
import { MAX_ROW, areaText, columnLetters, columnNumber, parseArea } from './refs'
import { RemovedRows } from './removed-rows'

describe('endereços', () => {
  it('vai e volta entre letras e números de coluna', () => {
    for (const column of [1, 26, 27, 52, 702, 703, 16_384]) expect(columnNumber(columnLetters(column))).toBe(column)
    expect(columnLetters(703)).toBe('AAA')
  })

  it('lê áreas em qualquer ordem, com "$", e colunas e linhas inteiras', () => {
    expect(parseArea('$C$9:A2')).toEqual({ top: 2, left: 1, bottom: 9, right: 3 })
    expect(areaText(parseArea('B:D') ?? { top: 0, left: 0, bottom: 0, right: 0 })).toBe('B:D')
    expect(areaText(parseArea('3:7') ?? { top: 0, left: 0, bottom: 0, right: 0 })).toBe('3:7')
    expect(parseArea('Total')).toBeNull()
  })
})

describe('linhas que saem', () => {
  const removed = new RemovedRows([6, 8, 11])

  it('sobe cada linha conforme as que saíram acima dela', () => {
    expect([5, 7, 9, 10, 12, 20].map((row) => removed.after(row))).toEqual([5, 6, 7, 8, 9, 17])
  })

  it('encolhe os intervalos, e some com os que saíram inteiros', () => {
    expect(removed.span(4, 13)).toEqual([4, 10])
    expect(removed.span(6, 6)).toBeNull()
    expect(removed.span(6, 7)).toEqual([6, 6])
    expect(removed.touches(9, 10)).toBe(false)
    expect(removed.touches(7, 8)).toBe(true)
  })

  it('uma coluna inteira continua inteira', () => {
    expect(removed.span(1, MAX_ROW)).toEqual([1, MAX_ROW])
  })
})
