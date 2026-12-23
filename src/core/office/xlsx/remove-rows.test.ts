import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { book, bookParts, grid, sheetOf, type SheetSpec } from '../../../test/book-builder'
import { checkRemoval } from './check'
import { findDuplicates, type DuplicateChoice } from './duplicates'
import { removalNotes } from './notes'
import { readRegion } from './region'
import { removeRows } from './remove-rows'
import { Workbook, type Parts } from './workbook'

const fixture = (name: string): Parts => unzipSync(new Uint8Array(readFileSync(new URL(`../../../../tests/fixtures/documents/${name}`, import.meta.url))))

/** Tira as repetidas e confere, como o Worker faz. */
function clean(workbook: Workbook, name?: string, choice: Partial<DuplicateChoice> = {}) {
  const ref = sheetOf(workbook, name)
  const { groups } = findDuplicates(workbook, ref, readRegion(workbook, ref), { columns: null, loose: false, keep: 'first', ...choice })
  const twins = new Map(groups.flatMap(({ rows, keep }) => rows.flatMap((row) => (row === keep ? [] : [[row, keep] as const]))))
  const { parts, report, inheritors } = removeRows(workbook, ref, twins)
  checkRemoval(parts, workbook, ref, twins.keys(), inheritors)
  const result = new Workbook(parts)
  return { result, report, twins, text: (path: string) => result.text(path) ?? '' }
}

const cleanRows = (...sheets: SheetSpec[]) => clean(book(...sheets))

describe('remover linhas de uma planilha', () => {
  it('as de baixo sobem e as fórmulas acompanham', () => {
    const { result } = cleanRows({
      name: 'Dados',
      rows: [['Nome', 'Qtd', 'Dobro'], ['Ana', 1, { formula: 'B2*2', value: 2 }], ['Ana', 1, { formula: 'B3*2', value: 2 }], ['Bia', 5, { formula: 'B4*2', value: 10 }], [], ['Total', { formula: 'SUM(B2:B4)', value: 7 }]],
    })
    expect(grid(result)).toEqual({ 1: ['Nome', 'Qtd', 'Dobro'], 2: ['Ana', '1', '=B2*2'], 3: ['Bia', '5', '=B3*2'], 5: ['Total', '=SUM(B2:B3)'] })
  })

  it('o total perde o resultado antigo e é recalculado ao abrir', () => {
    const { result, report } = cleanRows({ name: 'Dados', rows: [['Nome', 'Qtd'], ['Ana', 1], ['Ana', 1], ['Bia', 5], [], ['Total', { formula: 'SUM(B2:B4)', value: 7 }]] })
    const sheet = result.sheet(sheetOf(result))
    const [, total] = sheet.rows.filter(({ number }) => number === 5).flatMap((row) => sheet.cells(row))
    expect(total && result.content(total)).toEqual({ kind: 'pending' })
    expect(result.text('xl/workbook.xml')).toContain('fullCalcOnLoad="1"')
    expect(report.recalculated).toBe(1)
  })

  it('quem citava uma linha removida passa a citar a igual que ficou, sem #REF!', () => {
    const { result } = clean(book({ name: 'Dados', rows: [['Nome', 'Qtd'], ['Ana', 7], ['Bia', 5], ['Ana', 7]] }, { name: 'Resumo', rows: [[{ formula: 'Dados!B4', value: 7 }, { formula: 'SUM(Dados!B:B)', value: 19 }]] }), 'Dados')
    expect(grid(result, 'Resumo')).toEqual({ 1: ['=Dados!B2', '=SUM(Dados!B:B)'] })
    expect(JSON.stringify(grid(result, 'Resumo'))).not.toContain('#REF!')
  })

  it('sem uma igual naquela coluna, a fórmula fica com o valor que tinha, e a pessoa é avisada', () => {
    const { result, report } = clean(book({ name: 'Dados', rows: [['Nome', 'Nota'], ['Ana', 7], ['Ana', 9]] }, { name: 'Resumo', rows: [[{ formula: 'Dados!B3*10', value: 90 }]] }), 'Dados', { columns: [1] })
    expect(grid(result, 'Resumo')).toEqual({ 1: ['90'] })
    expect(report.frozen).toEqual(['Resumo!A1'])
    expect(removalNotes(report)[0]).toContain('ficou com o valor que tinha: Resumo!A1')
  })

  it('mesclas, regras e nomes encolhem junto', () => {
    const parts = bookParts(
      [{ name: 'Dados', rows: [['Nome', 'Qtd'], ['Ana', 1], ['Ana', 1], ['Bia', 2], ['Caio', 3], ['Obs']], after: '<mergeCells count="1"><mergeCell ref="A6:B6"/></mergeCells><conditionalFormatting sqref="B2:B5"><cfRule type="cellIs" priority="1" operator="greaterThan"><formula>$B$2</formula></cfRule></conditionalFormatting>' }],
      { names: '<definedName name="Quantidades">Dados!$B$2:$B$5</definedName>' },
    )
    const { text } = clean(new Workbook(parts))
    expect(text('xl/worksheets/sheet1.xml')).toContain('<mergeCell ref="A5:B5"/>')
    expect(text('xl/worksheets/sheet1.xml')).toContain('sqref="B2:B4"')
    expect(text('xl/workbook.xml')).toContain('Dados!$B$2:$B$4')
  })
})

describe('em arquivos feitos no Excel', () => {
  it('muda só o necessário: comentários, gráfico, tabela dinâmica, filtro e impressão continuam no lugar certo', () => {
    const { result, report, twins, text } = clean(new Workbook(fixture('planilha-completa.xlsx')), 'Vendas do mes', { columns: [1, 2, 3, 4, 5, 6, 8] })
    expect([...twins]).toEqual([[6, 4], [11, 4], [8, 5], [13, 7]])
    const sheet = text('xl/worksheets/sheet1.xml')
    expect(sheet).toContain('<autoFilter ref="A3:H9"')
    // O comentário da linha repetida sai; o da Carla sobe uma linha com ela.
    expect(report.comments).toBe(1)
    expect(text('xl/comments1.xml')).toContain('ref="B6"')
    expect(text('xl/comments1.xml')).not.toContain('ref="B7"')
    expect(text('xl/charts/chart1.xml')).toContain("'Vendas do mes'!$F$4:$F$9")
    expect(text('xl/pivotCache/pivotCacheDefinition1.xml')).toContain('ref="A3:H9"')
    expect(text('xl/workbook.xml')).toContain("'Vendas do mes'!$A$1:$H$11")
    expect(report.pivots).toBe(1)
    expect(grid(result, 'Resumo')[1]?.slice(0, 2)).toEqual(['Geral', "='Vendas do mes'!F11"])
    // As partes que não têm a ver com as linhas são as mesmas, byte a byte.
    const before = fixture('planilha-completa.xlsx')
    for (const path of ['xl/styles.xml', 'xl/theme/theme1.xml', 'docProps/core.xml']) expect(result.parts[path], path).toEqual(before[path])
  })

  it('a tabela do Excel encolhe e a linha de totais continua dela', () => {
    const { result, text, twins } = clean(new Workbook(fixture('tabela-do-excel.xlsx')), 'Estoque')
    expect([...twins.keys()]).toEqual([4, 6])
    expect(text('xl/tables/table1.xml')).toContain('ref="A1:E6"')
    expect(grid(result, 'Estoque')[6]?.[0]).toBe('Total')
    // "001" e "1" são códigos diferentes: os dois ficam.
    expect(Object.values(grid(result, 'Estoque')).filter(([code]) => code === '001' || code === '1')).toHaveLength(2)
  })

  it('mesclas de várias linhas encolhem sem perder o texto', () => {
    const { result, text } = clean(new Workbook(fixture('tabela-do-excel.xlsx')), 'Mescladas')
    expect(text('xl/worksheets/sheet2.xml')).toContain('<mergeCell ref="A2:A3"/>')
    expect(grid(result, 'Mescladas')).toMatchObject({ 2: ['Sul', 'X'], 4: ['Norte', 'X'] })
  })
})

describe('conferência', () => {
  it('recusa o resultado em que uma célula mudou', () => {
    const workbook = book({ name: 'Dados', rows: [['Nome', 'Qtd'], ['Ana', 1], ['Ana', 1], ['Bia', 5]] })
    const ref = sheetOf(workbook)
    const { parts, inheritors } = removeRows(workbook, ref, new Map([[3, 2]]))
    const path = 'xl/worksheets/sheet1.xml'
    const damaged = { ...parts, [path]: new TextEncoder().encode(new TextDecoder().decode(parts[path]).replace('<v>5</v>', '<v>6</v>')) }
    expect(() => checkRemoval(parts, workbook, ref, [3], inheritors)).not.toThrow()
    expect(() => checkRemoval(damaged, workbook, ref, [3], inheritors)).toThrow(/não passou na conferência/)
  })
})
