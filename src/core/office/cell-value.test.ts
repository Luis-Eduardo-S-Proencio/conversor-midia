import { describe, expect, it } from 'vitest'
import { parseCell } from './cell-value'

describe('valor de uma célula', () => {
  it.each([
    ['1.234,56', 1234.56, '#,##0.00'],
    ['1,234.56', 1234.56, '#,##0.00'],
    ['R$ 35,00', 35, '"R$" #,##0.00'],
    ['-R$ 1.000', -1000, '"R$" #,##0'],
    ['(12,5)', -12.5, '0.0'],
    ['12,5%', 0.125, '0.0%'],
    ['30/11/2026', 46356, 'dd/mm/yyyy'],
  ])('%s é número', (text, number, format) => {
    expect(parseCell(text)).toEqual({ text, number, format })
  })

  it('inteiro simples não precisa de formato', () => {
    expect(parseCell('42')).toEqual({ text: '42', number: 42 })
  })

  it.each(['007', '123.456.789-09', '(11) 99999-0000', '31/02/2026', '1234567890123456', 'Caneta', '', '1.2.3', '10h30'])('"%s" continua texto', (text) => {
    expect(parseCell(text)).toEqual({ text })
  })
})
