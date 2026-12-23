import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { book, bookParts, grid, sheetOf } from '../../../test/book-builder'
import { checkMerge } from './check'
import { mergeSheets, type MergeChoice } from './merge'
import { mergeNotes } from './notes'
import { readRegion } from './region'
import { Workbook } from './workbook'

const fixture = (name: string) => new Workbook(unzipSync(new Uint8Array(readFileSync(new URL(`../../../../tests/fixtures/documents/${name}`, import.meta.url)))))

type Input = Workbook | [workbook: Workbook, sheet: string]

/** Junta e confere, como o Worker faz. */
function join(inputs: readonly Input[], choice: MergeChoice = {}) {
  const sources = inputs.map((input, index) => {
    const [workbook, name] = Array.isArray(input) ? input : [input, undefined]
    const sheet = sheetOf(workbook, name)
    return { workbook, sheet, region: readRegion(workbook, sheet), label: `Arquivo ${index + 1}`, origin: `arquivo${index + 1}.xlsx` }
  })
  const { parts, report, plan, placed } = mergeSheets(sources, choice)
  const originColumn = choice.origin ? plan.columns.length + 1 : null
  checkMerge(parts, placed, report, originColumn)
  const result = new Workbook(parts)
  return { result, report, parts, placed, rows: grid(result), text: (path: string) => result.text(path) ?? '' }
}

describe('juntar planilhas', () => {
  it('põe cada valor na coluna certa, mesmo com outra ordem e outros nomes', () => {
    const { rows } = join([book({ name: 'A', rows: [['Nome', 'Valor'], ['Ana', 1], ['Bia', 2]] }), book({ name: 'B', rows: [['VALOR', 'Cidade', 'nome'], [3, 'Natal', 'Caio']] })])
    expect(rows).toEqual({ 1: ['Nome', 'Valor', 'Cidade'], 2: ['Ana', '1'], 3: ['Bia', '2'], 4: ['Caio', '3', 'Natal'] })
  })

  it('as fórmulas da linha continuam fórmulas, com os endereços do lugar novo', () => {
    const file = () => book({ name: 'A', rows: [['Qtd', 'Preço', 'Total'], [2, 10, { formula: 'A2*B2', value: 20 }], [3, 10, { formula: 'A3*B3', value: 30 }]] })
    const other = book({ name: 'B', rows: [['Total', 'Qtd', 'Preço'], [{ formula: 'B2*C2', value: 40 }, 4, 10]] })
    const { rows, report } = join([file(), other])
    expect(rows[4]).toEqual(['4', '10', '=A4*B4'])
    expect(report).toMatchObject({ formulas: 3, frozen: 0 })
  })

  it('a fórmula que cita outra aba fica com o valor, e isso é dito', () => {
    const file = book({ name: 'A', rows: [['Nome', 'Taxa'], ['Ana', { formula: 'Taxas!A1', value: 0.5 }]] }, { name: 'Taxas', rows: [[0.5]] })
    const { rows, report } = join([[file, 'A'], book({ name: 'B', rows: [['Nome', 'Taxa'], ['Bia', 1]] })])
    expect(rows[2]).toEqual(['Ana', '0,5'])
    expect(report.frozen).toBe(1)
    expect(mergeNotes(report, false).join(' ')).toContain('ficou com o valor calculado')
  })

  it('datas de um arquivo do Mac antigo (calendário de 1904) continuam no mesmo dia', () => {
    const mac = new Workbook(bookParts([{ name: 'A', rows: [['Nome', 'Data'], ['Ana', { value: 43_538, style: 1 }]] }], { epoch1904: true }))
    const { rows } = join([book({ name: 'B', rows: [['Nome', 'Data'], ['Bia', { value: 45_000, style: 1 }]] }), mac])
    expect(rows[3]?.[1]).toBe(rows[2]?.[1])
  })

  it('mantém o tipo de cada valor: texto com zeros à esquerda, número, lógico e erro', () => {
    const { result } = join([book({ name: 'A', rows: [['Código', 'Ativo', 'Conta'], ['007', true, { error: '#N/A' }]] }), book({ name: 'B', rows: [['Código', 'Ativo', 'Conta'], [7, false, 1]] })])
    const sheet = result.sheet(sheetOf(result))
    const kinds = sheet.rows.slice(1).map((row) => sheet.cells(row).map((cell) => result.content(cell)))
    expect(kinds).toEqual([
      [{ kind: 'text', text: '007' }, { kind: 'boolean', value: true }, { kind: 'error', text: '#N/A' }],
      [{ kind: 'number', number: 7 }, { kind: 'boolean', value: false }, { kind: 'number', number: 1 }],
    ])
  })

  it('escreve o arquivo de origem de cada linha, quando a pessoa pede', () => {
    const { rows } = join([book({ name: 'A', rows: [['Nome'], ['Ana']] }), book({ name: 'B', rows: [['Nome'], ['Bia']] })], { origin: true })
    expect(rows).toEqual({ 1: ['Nome', 'Arquivo de origem'], 2: ['Ana', 'arquivo1.xlsx'], 3: ['Bia', 'arquivo2.xlsx'] })
  })

  it('sem cabeçalho em nenhum arquivo, junta coluna por coluna sem inventar um', () => {
    expect(join([book({ name: 'A', rows: [['Ana', 1, 2]] }), book({ name: 'B', rows: [['Bia', 3, 4]] })]).rows).toEqual({ 1: ['Ana', '1', '2'], 2: ['Bia', '3', '4'] })
  })

  it('arquivos do Excel de verdade: valores, formatos e avisos do que não veio', () => {
    const { report, text, rows } = join([[fixture('planilha-completa.xlsx'), 'Vendas do mes'], [fixture('tabela-do-excel.xlsx'), 'Estoque'], [fixture('vendas.xlsx'), 'Vendas']])
    expect(report.rows).toBe(22)
    expect(rows[1]?.slice(0, 7)).toEqual(['Data', 'Cliente', 'Produto', 'Qtd', 'Preco', 'Total', 'Acumulado'])
    expect(rows[2]?.[5]).toBe('=D2*E2')
    expect(rows[3]?.[6]).toBe('=G2+F3')
    expect(text('xl/worksheets/sheet1.xml')).toContain('<conditionalFormatting')
    const notes = mergeNotes(report, false).join(' ')
    expect(notes).toContain('2 comentários')
    expect(notes).toContain('1 figura ou gráfico')
    expect(notes).toContain('linha de totais de tabela não entrou')
  })

  it('a conferência recusa uma planilha unida com uma célula trocada', () => {
    const inputs = [book({ name: 'A', rows: [['Nome', 'Valor'], ['Ana', 1]] }), book({ name: 'B', rows: [['Nome', 'Valor'], ['Bia', 2]] })]
    const { parts, placed, report } = join(inputs)
    const path = 'xl/worksheets/sheet1.xml'
    const damaged = { ...parts, [path]: new TextEncoder().encode(new TextDecoder().decode(parts[path]).replace('<v>2</v>', '<v>3</v>')) }
    expect(() => checkMerge(damaged, placed, report, null)).toThrow(/não passou na conferência/)
  })
})
