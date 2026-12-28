import { describe, expect, it } from 'vitest'
import { safeZipPath } from '../zip-path'
import { checkDigit, makeBarcode } from './barcode'
import { entropyBits, makePassword, type PasswordOptions } from './password'
import { convertUnit, formatExact, formatUnit, parseNumber, QUANTITIES, unitWarning } from './units'

describe('código de barras', () => {
  it('EAN-13: calcula o dígito e monta 95 módulos', () => {
    expect(checkDigit('789100010010')).toBe(makeDigit('789100010010'))
    const result = makeBarcode('ean13', '590123412345')
    expect(result.ok && result.barcode.label).toBe('5901234123457')
    expect(result.ok && result.barcode.modules).toBe('10100010110100111011001100100110111101001110101010110011011011001000010101110010011101000100101')
  })

  it('recusa dígito verificador errado, dizendo o certo', () => {
    expect(makeBarcode('ean13', '5901234123450')).toEqual({ ok: false, message: 'O último número (dígito verificador) deve ser 7.' })
    expect(makeBarcode('ean8', 'abc').ok).toBe(false)
  })

  it('EAN-8 e UPC-A', () => {
    const ean8 = makeBarcode('ean8', '9638507')
    expect(ean8.ok && ean8.barcode.label).toBe('96385074')
    expect(ean8.ok && ean8.barcode.modules).toHaveLength(67)
    const upc = makeBarcode('upca', '03600029145')
    expect(upc.ok && upc.barcode.label).toBe('036000291452')
  })

  it('Code 128: texto, e números aos pares', () => {
    // "Wikipedia" no modo B: exemplo conhecido, com verificador 88.
    const text = makeBarcode('code128', 'Wikipedia')
    expect(text.ok && text.barcode.modules.length).toBe((1 + 9 + 1) * 11 + 13)
    expect(text.ok && text.barcode.modules.startsWith('11010010000')).toBe(true)
    const numbers = makeBarcode('code128', '123456')
    expect(numbers.ok && numbers.barcode.modules.startsWith('11010011100')).toBe(true)
    expect(numbers.ok && numbers.barcode.modules.length).toBe((1 + 3 + 1) * 11 + 13)
    expect(makeBarcode('code128', 'ação').ok).toBe(false)
  })

  it('Code 39 e ITF', () => {
    const code = makeBarcode('code39', 'ab-1')
    expect(code.ok && code.barcode.label).toBe('AB-1')
    expect(makeBarcode('itf', '123').ok).toBe(false)
    expect(makeBarcode('itf', '00012345678905').ok).toBe(true)
  })
})

/** Conta de conferência independente: pesos 1 e 3 da esquerda para a direita. */
function makeDigit(digits: string): number {
  const sum = Array.from(digits).reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0)
  return (10 - (sum % 10)) % 10
}

describe('unidades', () => {
  it.each([
    ['length', 1, 'mi', 'km', 1.609344],
    ['mass', 1, 'lb', 'g', 453.59237],
    ['temperature', 100, 'c', 'f', 212],
    ['temperature', 0, 'k', 'c', -273.15],
    ['speed', 36, 'kmh', 'ms', 10],
    ['data', 1, 'gib', 'mb', 1073.741824],
  ])('%s: %d %s em %s', (quantity, value, from, to, expected) => {
    expect(convertUnit(quantity, value, from, to)).toBeCloseTo(expected, 6)
  })

  it('cada grandeza abre num par do dia a dia, que existe nela', () => {
    for (const { id, units, start } of QUANTITIES) {
      expect(units.map((unit) => unit.id), id).toEqual(expect.arrayContaining([...start]))
      expect(start[0], id).not.toBe(start[1])
    }
  })

  it('avisa do valor que não existe: abaixo do zero absoluto e medida negativa', () => {
    expect(unitWarning('temperature', -300, 'c')).toContain('zero absoluto')
    expect(unitWarning('temperature', -1, 'k')).toContain('zero absoluto')
    expect(unitWarning('temperature', -273.15, 'c')).toBeNull()
    expect(unitWarning('temperature', -459.67, 'f')).toBeNull()
    expect(unitWarning('mass', -2, 'kg')).toContain('negativos')
    expect(unitWarning('mass', 2, 'kg')).toBeNull()
    expect(unitWarning('time', -2, 'h')).toBeNull()
  })

  it('lê números no jeito brasileiro e no americano, e mostra no brasileiro', () => {
    expect(parseNumber('1.234,5')).toBe(1234.5)
    expect(parseNumber('1234.5')).toBe(1234.5)
    expect(parseNumber('1.234')).toBe(1234)
    expect(parseNumber('abc')).toBeNull()
    expect(formatUnit(0.1 + 0.2)).toBe('0,3')
  })

  it.each([
    // Dízima: 6 algarismos bastam.
    ['length', 1, 'm', 'ft', '3,28084'],
    ['length', 1, 'mm', 'mi', '0,000000621371'],
    ['mass', 1, 'kg', 'lb', '2,20462'],
    // Conta exata: inteira.
    ['length', 1, 'mi', 'm', '1.609,344'],
    ['length', 2.5, 'in', 'cm', '6,35'],
    ['mass', 1, 'lb', 'kg', '0,45359237'],
    ['length', 12345.678, 'm', 'km', '12,345678'],
    // A parte inteira nunca é cortada.
    ['length', 123456789, 'm', 'ft', '405.041.959'],
    ['data', 1, 'gib', 'b', '1.073.741.824'],
    ['data', 1, 'tib', 'b', '1.099.511.627.776'],
    ['length', -1, 'm', 'ft', '-3,28084'],
    ['length', 0, 'm', 'ft', '0'],
  ])('%s: %d %s em %s aparece como %s', (quantity, value, from, to, shown) => {
    expect(formatUnit(convertUnit(quantity, value, from, to))).toBe(shown)
  })

  it('o valor digitado aparece inteiro na tabela', () => {
    expect(formatExact(3.280839895)).toBe('3,280839895')
    expect(formatExact(123456789012)).toBe('123.456.789.012')
  })
})

describe('senhas', () => {
  const options: PasswordOptions = { length: 16, lower: true, upper: true, digits: true, symbols: true, clear: true }

  it('tem o tamanho pedido, pelo menos uma letra de cada tipo e nenhuma que confunde', () => {
    for (let round = 0; round < 200; round += 1) {
      const password = makePassword(options)
      expect(password).toHaveLength(16)
      expect(password).toMatch(/[a-z]/)
      expect(password).toMatch(/[A-Z]/)
      expect(password).toMatch(/\d/)
      expect(password).toMatch(/[^A-Za-z0-9]/)
      expect(password).not.toMatch(/[l1IO0o|]/)
    }
  })

  it('a força cresce com o tamanho; sem tipos, não há senha', () => {
    expect(entropyBits(options)).toBeGreaterThan(90)
    expect(makePassword({ ...options, lower: false, upper: false, digits: false, symbols: false })).toBe('')
  })
})

describe('caminhos de ZIP', () => {
  it('não deixa sair da pasta nem usar raiz', () => {
    expect(safeZipPath('../../etc/senha')).toBeNull()
    expect(safeZipPath('/raiz/arquivo.txt')).toBe('raiz/arquivo.txt')
    expect(safeZipPath('pasta\\arquivo.txt')).toBe('pasta/arquivo.txt')
    expect(safeZipPath('C:\\x?.txt')).toBe('C_/x_.txt')
    expect(safeZipPath('./')).toBeNull()
  })
})
