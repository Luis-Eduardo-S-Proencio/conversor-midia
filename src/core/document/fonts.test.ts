import { describe, expect, it } from 'vitest'
import { naturalLineHeight, resolveFont } from './fonts'

const SANS = { serif: false, monospace: false }
const SERIF = { serif: true, monospace: false }

describe('resolveFont', () => {
  it.each([
    ['BCDEEE+ArialMT', 'Arial', false, false],
    ['AAAAAA+Arial-BoldMT', 'Arial', true, false],
    ['CAAAAA+Arial-ItalicMT', 'Arial', false, true],
    ['Arial,BoldItalic', 'Arial', true, true],
    ['TimesNewRomanPSMT', 'Times New Roman', false, false],
    ['TimesNewRomanPS-BoldItalicMT', 'Times New Roman', true, true],
    ['ABCDEF+Calibri-Light', 'Calibri Light', false, false],
    ['Calibri-Bold', 'Calibri', true, false],
    ['CourierNewPSMT', 'Courier New', false, false],
    ['Helvetica-Oblique', 'Arial', false, true],
    ['BAAAAA+LiberationSerif-Bold', 'Times New Roman', true, false],
    ['Carlito', 'Calibri', false, false],
    ['ArialNarrow', 'Arial Narrow', false, false],
    ['ABCDEF+NimbusRomNo9L-Medi', 'Times New Roman', true, false],
    ['ABCDEF+NimbusRomNo9L-ReguItal', 'Times New Roman', false, true],
  ])('%s → %s', (name, family, bold, italic) => {
    expect(resolveFont(name, SANS)).toEqual({ family, bold, italic })
  })

  it('fonte desconhecida mantém o nome, separado em palavras e sem o estilo', () => {
    expect(resolveFont('ABCDEF+OpenSans-SemiBold', SANS)).toEqual({ family: 'Open Sans', bold: true, italic: false })
    expect(resolveFont('Roboto-Regular', SANS)).toEqual({ family: 'Roboto', bold: false, italic: false })
    expect(resolveFont('Montserrat-ExtraBoldItalic', SANS)).toEqual({ family: 'Montserrat', bold: true, italic: true })
  })

  it('nome genérico vira a fonte comum do tipo', () => {
    expect(resolveFont('CIDFont+F1', SERIF).family).toBe('Times New Roman')
    expect(resolveFont('F3', SANS).family).toBe('Arial')
    expect(resolveFont('', { serif: false, monospace: true }).family).toBe('Courier New')
  })

  it('fontes do LaTeX', () => {
    expect(resolveFont('ABCDEF+CMR10', SANS)).toEqual({ family: 'Times New Roman', bold: false, italic: false })
    expect(resolveFont('CMBX12', SANS)).toEqual({ family: 'Times New Roman', bold: true, italic: false })
    expect(resolveFont('CMTI10', SANS)).toEqual({ family: 'Times New Roman', bold: false, italic: true })
    expect(resolveFont('CMSS10', SANS).family).toBe('Arial')
    expect(resolveFont('CMTT9', SANS).family).toBe('Consolas')
  })
})

it('altura natural da linha: as conhecidas e um padrão', () => {
  expect(naturalLineHeight('Arial')).toBe(1.15)
  expect(naturalLineHeight('Fonte Qualquer')).toBeGreaterThan(1)
})
