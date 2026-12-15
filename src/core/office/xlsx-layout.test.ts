import { describe, expect, it } from 'vitest'
import type { Measure, Op, OpsPage } from './ops'
import { layoutXlsx, type XlsxOptions } from './xlsx-layout'

/** Largura fixa por letra: o bastante para as contas de página, sem fonte de verdade. */
const measure: Measure = (text, _font, size) => text.length * size * 0.5

const OPTIONS: XlsxOptions = { orientation: 'portrait', fitWidth: true, gridLines: false, titles: false }

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

/** Pacote mínimo com uma planilha: o que vai dentro de `<worksheet>`. */
function workbook(sheet: string): (path: string) => string | null {
  const parts: Record<string, string> = {
    'xl/workbook.xml': `<workbook ${NS}><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<worksheet ${NS}>${sheet}</worksheet>`,
  }
  return (path) => parts[path] ?? null
}

const cell = (ref: string, text: string) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`

function layout(sheet: string, options: XlsxOptions = OPTIONS): OpsPage[] {
  return layoutXlsx(workbook(sheet), options, measure).pages
}

const textsOf = (page: OpsPage | undefined): string[] => (page?.ops ?? []).flatMap((op: Op) => (op.op === 'text' ? [op.text] : []))

describe('Excel para PDF: páginas', () => {
  it('planilha de mais de 1000 páginas não é recusada: o número de páginas vem dos dados', () => {
    // Linhas de 60 pontos: 12 por página A4 em pé.
    const rows = Array.from({ length: 12_100 }, (_, index) => `<row r="${index + 1}">${cell(`A${index + 1}`, `L${index + 1}`)}</row>`).join('')
    const pages = layout(`<sheetFormatPr defaultRowHeight="60"/><sheetData>${rows}</sheetData>`)
    expect(pages).toHaveLength(Math.ceil(12_100 / 12))
    expect(textsOf(pages.at(-1))).toEqual(['L12097', 'L12098', 'L12099', 'L12100'])
  })

  it('página sem nenhuma célula fica de fora, como no Excel', () => {
    const pages = layout(`<sheetData><row r="1">${cell('A1', 'Começo')}</row><row r="300">${cell('A300', 'Fim')}</row></sheetData>`)
    expect(pages.map(textsOf)).toEqual([['Começo'], ['Fim']])
  })

  it('células muito distantes (a primeira e a última do Excel) dão duas páginas, sem percorrer o vazio', () => {
    const started = performance.now()
    const pages = layout(`<sheetData><row r="1">${cell('A1', 'Começo')}</row><row r="1048576">${cell('XFD1048576', 'Fim')}</row></sheetData>`, { ...OPTIONS, orientation: 'auto' })
    expect(pages.map(textsOf)).toEqual([['Começo'], ['Fim']])
    expect(performance.now() - started).toBeLessThan(5000)
  })

  it('mesclagem enorme não trava: só a célula de cima à esquerda aparece', () => {
    const pages = layout(`<sheetData><row r="1">${cell('A1', 'Título')}</row><row r="1048576">${cell('XFD1048576', 'Fim')}</row></sheetData><mergeCells count="1"><mergeCell ref="A1:XFD1048575"/></mergeCells>`)
    expect(pages.map(textsOf)).toEqual([['Título'], ['Fim']])
  })

  it('a ordem das páginas é a do Excel: primeiro para baixo, depois para o lado', () => {
    // Colunas largas (200 pontos) sem encolher: duas por página; 49 linhas de 15 pontos por página.
    const rows = [1, 100].map((row) => `<row r="${row}">${['A', 'B', 'C', 'D'].map((column) => cell(`${column}${row}`, `${column}${row}`)).join('')}</row>`).join('')
    const pages = layout(`<cols><col min="1" max="4" width="37" customWidth="1"/></cols><sheetData>${rows}</sheetData>`, { ...OPTIONS, fitWidth: false })
    expect(pages.map(textsOf)).toEqual([['A1', 'B1'], ['A100', 'B100'], ['C1', 'D1'], ['C100', 'D100']])
  })
})
