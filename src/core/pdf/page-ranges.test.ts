import { describe, expect, it } from 'vitest'
import { formatPages, parsePages, parseRanges, positionsText } from './page-ranges'

describe('páginas escritas pela pessoa', () => {
  it('intervalos, páginas soltas, até o fim e desde o começo', () => {
    expect(parseRanges('1-3, 5; 8-', 10)).toEqual({ ok: true, ranges: [[1, 2, 3], [5], [8, 9, 10]] })
    expect(parseRanges('-2, 4 a 5, 3–4', 10)).toEqual({ ok: true, ranges: [[1, 2], [4, 5], [3, 4]] })
  })

  it('ao contrário inverte a ordem', () => {
    expect(parseRanges('3-1', 5)).toEqual({ ok: true, ranges: [[3, 2, 1]] })
  })

  it('fora do documento, texto e vazio são recusados com explicação', () => {
    expect(parseRanges('0', 5)).toMatchObject({ ok: false, message: expect.stringContaining('páginas de 1 a 5') })
    expect(parseRanges('4-9', 5)).toMatchObject({ ok: false })
    expect(parseRanges('abc', 5)).toMatchObject({ ok: false, message: expect.stringContaining('"abc"') })
    expect(parseRanges('-', 5)).toMatchObject({ ok: false })
    expect(parseRanges(' , ', 5)).toMatchObject({ ok: false })
    expect(parseRanges('999999999999', 5)).toMatchObject({ ok: false })
  })

  it('parsePages: sem repetir; vazio vale todas', () => {
    expect(parsePages('2, 1-3', 5)).toEqual({ ok: true, pages: [2, 1, 3] })
    expect(parsePages('', 3)).toEqual({ ok: true, pages: [1, 2, 3] })
  })

  it('formatPages junta o que é seguido', () => {
    expect(formatPages([5, 1, 2, 3, 3])).toBe('1-3, 5')
    expect(formatPages([])).toBe('')
  })

  it('positionsText diz as páginas de um arquivo da divisão', () => {
    expect(positionsText([5])).toBe('página 5')
    expect(positionsText([1, 2, 3])).toBe('páginas 1 a 3')
    expect(positionsText([1, 3, 4])).toBe('páginas 1 e 3 a 4')
    expect(positionsText([1, 3, 5])).toBe('páginas 1, 3 e 5')
  })
})
