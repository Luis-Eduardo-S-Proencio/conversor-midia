import { describe, expect, it } from 'vitest'
import { BUILTIN_FORMATS, formatValue } from './number-format'

const show = (value: number | string | boolean, format: string) => formatValue(value, format).text

describe('formatos do Excel em português', () => {
  it.each([
    [1234.5, '#,##0.00', '1.234,50'],
    [0.125, '0.0%', '12,5%'],
    [-3, '0', '-3'],
    [-3, '0;(0)', '(3)'],
    [0, '0;-0;"zero"', 'zero'],
    [1500000, '#,##0.0,,"M"', '1,5M'],
    [7, '000', '007'],
    [1234, '"R$" #,##0.00', 'R$ 1.234,00'],
    [1234, '[$R$-416] #,##0.00', 'R$ 1.234,00'],
    [12345, '0.00E+00', '1,23E+04'],
    [1.5, 'General', '1,5'],
    [46356, 'dd/mm/yyyy', '30/11/2026'],
    [46356.5, 'dd/mm/yyyy hh:mm', '30/11/2026 12:00'],
    [46356, 'd "de" mmmm "de" yyyy', '30 de novembro de 2026'],
    [1.25, '[h]:mm', '30:00'],
    [2500, '#,##0,', '3'],
    [-2, '0;[Magenta]-0', '-2'],
    [0.75, 'h:mm AM/PM', '6:00 PM'],
  ])('%s em %s', (value, format, text) => {
    expect(show(value, format)).toBe(text)
  })

  it('texto, lógico e cor', () => {
    expect(show('abc', '@')).toBe('abc')
    expect(show('abc', '0;0;0;"<"@">"')).toBe('<abc>')
    expect(show(true, 'General')).toBe('VERDADEIRO')
    expect(formatValue(-1, BUILTIN_FORMATS[38] ?? '')).toEqual({ text: '-1', color: '#ff0000' })
  })

  it('a contagem de 1904 dos arquivos antigos do Mac', () => {
    expect(formatValue(0, 'dd/mm/yyyy', true).text).toBe('01/01/1904')
  })
})
