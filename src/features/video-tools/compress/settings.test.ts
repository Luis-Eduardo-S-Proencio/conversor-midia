import { describe, expect, it } from 'vitest'
import { parseMegabytes } from './settings'

describe('tamanho pedido', () => {
  it('megabytes com vírgula ou ponto', () => {
    expect(parseMegabytes('10')).toBe(10 * 1024 * 1024)
    expect(parseMegabytes(' 1,5 ')).toBe(1.5 * 1024 * 1024)
    expect(parseMegabytes('0.5')).toBe(512 * 1024)
  })

  it.each(['', '0', '0,05', 'abc', '-3', '1025', '1e3', '10 MB'])('"%s" não vale', (text) => {
    expect(parseMegabytes(text)).toBeNull()
  })
})
