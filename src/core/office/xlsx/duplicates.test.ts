import { describe, expect, it } from 'vitest'
import { book, sheetOf, type CellSpec } from '../../../test/book-builder'
import { findDuplicates, type DuplicateChoice } from './duplicates'
import { readRegion } from './region'

const ALL: DuplicateChoice = { columns: null, loose: false, keep: 'first' }

function find(rows: CellSpec[][], choice: Partial<DuplicateChoice> = {}, after?: string) {
  const workbook = book({ name: 'Dados', rows, after })
  const ref = sheetOf(workbook)
  return findDuplicates(workbook, ref, readRegion(workbook, ref), { ...ALL, ...choice })
}

describe('onde estão os dados', () => {
  const region = (rows: CellSpec[][], header?: number) => {
    const workbook = book({ name: 'Dados', rows })
    return readRegion(workbook, sheetOf(workbook), header)
  }

  it('acha o cabeçalho abaixo de um título e de linhas vazias', () => {
    expect(region([['Relatório'], [], ['Nome', 'Cidade', 'Valor'], ['Ana', 'Recife', 1], ['Bia', 'Natal', 2]])).toMatchObject({ header: 3, first: 4, last: 5, above: 1, columns: [{ name: 'Nome' }, { name: 'Cidade' }, { name: 'Valor' }] })
  })

  it('não inventa cabeçalho quando a primeira linha já é de dados', () => {
    expect(region([['Ana', 10, 20], ['Bia', 30, 40]])).toMatchObject({ header: 0, first: 1, last: 2 })
  })

  it('usa a linha que a pessoa escolheu, ou nenhuma', () => {
    const rows = [['Nome', 'Cidade'], ['Ana', 'Recife'], ['Bia', 'Natal']]
    expect(region(rows, 2)).toMatchObject({ header: 2, first: 3, last: 3, above: 1 })
    expect(region(rows, 0)).toMatchObject({ header: 0, first: 1, last: 3, above: 0 })
  })
})

describe('linhas repetidas', () => {
  const HEAD = ['Nome', 'Cidade', 'Valor']

  it('junta em um grupo as linhas iguais em todas as colunas e fica com a primeira', () => {
    const { groups, compared } = find([HEAD, ['Ana', 'Recife', 1], ['Bia', 'Natal', 2], ['Ana', 'Recife', 1], ['Ana', 'Recife', 3]])
    expect(groups).toEqual([{ rows: [2, 4], keep: 2 }])
    expect(compared).toBe(4)
  })

  it('fica com a última, ou com a que a pessoa escolheu no grupo', () => {
    const rows = [HEAD, ['Ana', 'Recife', 1], ['Ana', 'Recife', 1], ['Ana', 'Recife', 1]]
    expect(find(rows, { keep: 'last' }).groups).toEqual([{ rows: [2, 3, 4], keep: 4 }])
    expect(find(rows, { picks: { 2: 3 } }).groups).toEqual([{ rows: [2, 3, 4], keep: 3 }])
    // Uma escolha de outra procura não vale aqui.
    expect(find(rows, { picks: { 2: 9 } }).groups).toEqual([{ rows: [2, 3, 4], keep: 2 }])
  })

  it('compara só as colunas escolhidas', () => {
    expect(find([HEAD, ['Ana', 'Recife', 1], ['Ana', 'Recife', 9]], { columns: [1, 2] }).groups).toEqual([{ rows: [2, 3], keep: 2 }])
  })

  it('não confunde vazio, zero, texto e número', () => {
    const rows: CellSpec[][] = [HEAD, ['Ana', null, 0], ['Ana', '', 0], ['Ana', '0', 0], ['Ana', 0, 0], ['Ana', false, 0], ['Ana', ' ', 0]]
    // Célula sem nada e célula com texto vazio são o mesmo vazio; o resto é tudo diferente.
    expect(find(rows).groups).toEqual([{ rows: [2, 3], keep: 2 }])
  })

  it('"001" e 1 são diferentes; a mesma data em formatos diferentes é igual', () => {
    expect(find([HEAD, ['001', 'x', 1], [1, 'x', 1]]).groups).toEqual([])
    expect(find([HEAD, [{ value: 45_000, style: 1 }, 'x', 1], [45_000, 'x', 1]]).groups).toEqual([{ rows: [2, 3], keep: 2 }])
  })

  it('compara o resultado da fórmula, e avisa quando ele não foi gravado', () => {
    expect(find([HEAD, ['Ana', 'x', { formula: 'A9*2', value: 4 }], ['Ana', 'x', 4]]).groups).toHaveLength(1)
    expect(find([HEAD, ['Ana', 'x', { formula: 'A9*2' }], ['Ana', 'x', 4]]).pending).toEqual(['C2'])
  })

  it('maiúsculas e espaços contam, a não ser que a pessoa peça para ignorar', () => {
    const rows = [HEAD, ['Ana  Lima', 'Recife', 1], ['ANA LIMA ', 'recife', 1]]
    expect(find(rows).groups).toEqual([])
    expect(find(rows, { loose: true }).groups).toEqual([{ rows: [2, 3], keep: 2 }])
  })

  it('linhas vazias não se repetem, e as sem nada nas colunas comparadas ficam', () => {
    expect(find([HEAD, ['Ana', 'x', 1], [], [], ['Bia', 'y', 2]]).groups).toEqual([])
    expect(find([HEAD, [null, 'x', 1], [null, 'y', 2], ['Ana', 'z', 3]], { columns: [1] })).toMatchObject({ groups: [], blank: 2 })
  })

  it('numa célula mesclada, todas as linhas dela têm o valor', () => {
    const rows = [['Região', 'Loja'], ['Sul', 'X'], [null, 'X'], ['Norte', 'X']]
    expect(find(rows, {}, '<mergeCells count="1"><mergeCell ref="A2:A3"/></mergeCells>').groups).toEqual([{ rows: [2, 3], keep: 2 }])
  })
})
