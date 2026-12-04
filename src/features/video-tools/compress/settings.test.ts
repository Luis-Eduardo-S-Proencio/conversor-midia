import { describe, expect, it } from 'vitest'
import { parseCompressAddress, parseMegabytes } from './settings'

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

describe('modo pedido no endereço', () => {
  const parse = (search: string) => parseCompressAddress(new URLSearchParams(search))

  it('sem pedido, Nível', () => {
    expect(parse('')).toEqual({ mode: 'level', size: 'whatsapp' })
  })

  it('os endereços de Mudar resolução e de FPS e bitrate abrem os modos que eles viraram', () => {
    expect(parse('?modo=resolucao').mode).toBe('resolution')
    expect(parse('?modo=avancado').mode).toBe('advanced')
    expect(parse('?modo=tamanho').mode).toBe('size')
    expect(parse('?modo=nivel').mode).toBe('level')
  })

  it('o atalho com destino abre em "Até X MB", já no destino', () => {
    expect(parse('?destino=whatsapp')).toEqual({ mode: 'size', size: 'whatsapp' })
    expect(parse('?destino=email')).toEqual({ mode: 'size', size: 'email' })
  })

  it('modo pedido vale mais que o destino; pedido desconhecido é ignorado', () => {
    expect(parse('?modo=resolucao&destino=discord')).toEqual({ mode: 'resolution', size: 'discord' })
    expect(parse('?modo=outro')).toEqual({ mode: 'level', size: 'whatsapp' })
    expect(parse('?destino=telegrama')).toEqual({ mode: 'level', size: 'whatsapp' })
  })
})
