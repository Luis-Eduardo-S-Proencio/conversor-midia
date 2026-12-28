import { describe, expect, it } from 'vitest'
import { READY_COLORS, hexToHsv, hsvToHex, normalizeHex } from './color'

describe('cor em matiz, saturação e brilho', () => {
  it.each([
    [0, 1, 1, '#ff0000'],
    [60, 1, 1, '#ffff00'],
    [120, 1, 1, '#00ff00'],
    [240, 1, 1, '#0000ff'],
    [360, 1, 1, '#ff0000'],
    [200, 0, 1, '#ffffff'],
    [200, 1, 0, '#000000'],
    [0, 0, 0.5, '#808080'],
  ])('matiz %d, saturação %d, brilho %d é %s', (hue, saturation, brightness, hex) => {
    expect(hsvToHex({ hue, saturation, brightness })).toBe(hex)
  })

  it('ida e volta não muda a cor', () => {
    for (const { value } of READY_COLORS) expect(hsvToHex(hexToHsv(value))).toBe(value)
    for (const hex of ['#123456', '#fedcba', '#010203', '#7f8081']) expect(hsvToHex(hexToHsv(hex))).toBe(hex)
  })

  it('código escrito de outros jeitos', () => {
    expect(['#ABC', 'a1b2c3', ' #0a66ff ', '#12', 'vermelho', ''].map(normalizeHex)).toEqual(['#aabbcc', '#a1b2c3', '#0a66ff', null, null, null])
  })
})

it('as cores mais comuns vêm primeiro, sem repetir', () => {
  expect(READY_COLORS.slice(0, 5).map(({ name }) => name)).toEqual(['Preto', 'Branco', 'Verde', 'Azul', 'Vermelho'])
  expect(new Set(READY_COLORS.map(({ value }) => value)).size).toBe(READY_COLORS.length)
  for (const { value } of READY_COLORS) expect(normalizeHex(value)).toBe(value)
})
