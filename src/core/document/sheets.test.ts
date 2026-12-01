import { describe, expect, it } from 'vitest'
import { gridRules, page, run } from '../../test/page-builder'
import { assembleSheets, assembleTables, toCsv } from './sheets'
import { layoutPage } from './layout'

const XS = [50, 250, 450]
const YS = [100, 120, 140, 160]
function table(top = 0, values = ['Produto', 'Preço', 'Caneta', 'R$ 2,50', 'Caderno', '1.234,00']) {
  const runs = values.map((value, index) => run(value, (XS[index % 2] ?? 0) + 5, top + (YS[Math.floor(index / 2)] ?? 0) + 14))
  return page({ runs, rules: gridRules(XS, YS.map((y) => y + top)) })
}

describe('tabelas do PDF para planilha', () => {
  it('células com número de verdade, em linhas e colunas', () => {
    const { sheets, tables } = assembleTables([layoutPage(table())])
    expect(tables).toBe(1)
    expect(sheets[0]?.rows.map((cells) => cells.map((cell) => cell?.number ?? cell?.text))).toEqual([
      ['Produto', 'Preço'],
      ['Caneta', 2.5],
      ['Caderno', 1234],
    ])
  })

  it('tabela que continua no alto da página seguinte, com as mesmas colunas, é emendada', () => {
    const { tables, sheets } = assembleTables([layoutPage(table(660)), layoutPage(table(-60, ['Lápis', '1', 'Régua', '2', 'Cola', '3']))])
    expect(tables).toBe(1)
    expect(sheets[0]?.rows).toHaveLength(6)
  })

  it('uma planilha por página ou todas juntas', () => {
    const layouts = [layoutPage(table()), layoutPage(table())]
    expect(assembleSheets(layouts, false).sheets.map((sheet) => sheet.name)).toEqual(['Página 1', 'Página 2'])
    expect(assembleSheets(layouts, true).sheets.map((sheet) => sheet.name)).toEqual(['Documento'])
  })

  it('sem tabela, não inventa uma', () => {
    expect(assembleTables([layoutPage(page({ runs: [run('Só um parágrafo.', 50, 100)] }))])).toEqual({ sheets: [], tables: 0 })
  })

  it('CSV: aspas onde precisa, e nada vira fórmula', () => {
    const sheet = { name: 'a', rows: [[{ text: 'a;b' }, { text: 'diz "oi"' }], [{ text: '=HYPERLINK("x")' }]], merges: [], widths: [] }
    expect(toCsv(sheet, ';')).toBe('"a;b";"diz ""oi"""\r\n"\'=HYPERLINK(""x"")";')
  })
})
