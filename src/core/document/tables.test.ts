import { describe, expect, it } from 'vitest'
import { gridRules, page, run, runRight } from '../../test/page-builder'
import type { TableBlock } from './blocks'
import { layoutPage } from './layout'
import { lineSpans } from './lines'
import { joinBoxes } from './tables'

const box = (x0: number, x1: number, y0: number, y1: number) => gridRules([x0, x1], [y0, y1])
const tablesOf = (content: Parameters<typeof page>[0]) => joinBoxes(layoutPage(page(content)).blocks).filter((block): block is TableBlock => block.kind === 'table')

describe('joinBoxes', () => {
  it('caixas lado a lado, da mesma altura, viram uma linha só, com o vão sem bordas', () => {
    const [table, ...rest] = tablesOf({ rules: [...box(72, 240, 100, 150), ...box(270, 440, 102, 149)], runs: [run('Primeira', 80, 128), run('Segunda', 280, 128)] })
    expect(rest).toEqual([])
    expect(table?.xs).toEqual([72, 240, 270, 440])
    expect(table?.cells.map((cell) => [cell.column, Object.keys(cell.borders).length > 0, cell.blocks.length])).toEqual([
      [0, true, 1],
      [1, false, 0],
      [2, true, 1],
    ])
  })

  it('três caixas também', () => {
    const [table, ...rest] = tablesOf({ rules: [...box(72, 200, 100, 150), ...box(220, 340, 100, 150), ...box(360, 500, 100, 150)], runs: [run('Um', 80, 128), run('Dois', 230, 128), run('Tres', 370, 128)] })
    expect(rest).toEqual([])
    expect(table?.cells.map((cell) => cell.column)).toEqual([0, 1, 2, 3, 4])
  })

  it('caixas de alturas diferentes, ou uma embaixo da outra, continuam separadas', () => {
    expect(tablesOf({ rules: [...box(72, 240, 100, 150), ...box(270, 440, 100, 220)], runs: [run('Primeira', 80, 128), run('Segunda', 280, 128)] })).toHaveLength(2)
    expect(tablesOf({ rules: [...box(72, 240, 100, 150), ...box(72, 240, 170, 220)], runs: [run('Primeira', 80, 128), run('Segunda', 80, 198)] })).toHaveLength(2)
  })
})

describe('tabela sem linhas, com as colunas bem próximas', () => {
  const textsOf = (table: TableBlock | undefined) =>
    (table?.ys ?? []).slice(1).map((_, row) =>
      (table?.cells ?? [])
        .filter((cell) => cell.row === row)
        .map((cell) => cell.blocks.flatMap((block) => (block.kind === 'paragraph' ? block.lines.flatMap(lineSpans).map((span) => span.text) : [])).join('|')),
    )

  /** As posições de uma planilha de verdade, com a largura das colunas ajustada pelo Excel: 3,8 pontos entre elas. */
  const sheet = [
    run('Código', 39, 68),
    run('Cliente', 79, 68),
    run('Emissão', 158, 68),
    run('Quantidade', 218, 68),
    run('Preço', 282, 68),
    run('Total', 333, 68),
    ...['Ângela', 'João Ação', 'José da Silva', 'Ana', 'Bia Souza', 'Caio'].flatMap((name, index) => {
      const y = 82.4 + index * 14.4
      return [run(`000${index + 2}`, 39, y), run(name, 79, y), runRight(`0${index + 3}/01/2026`, 214, y), runRight(`${index + 3}`, 278, y), runRight(index < 3 ? 'R$ 25' : 'R$ 125,00', 329, y), runRight(index < 3 ? 'R$ 75,00' : 'R$ 9.500,00', 389, y)]
    }),
  ]

  it('cada valor fica na coluna dele', () => {
    const [table, ...rest] = tablesOf({ runs: sheet })
    expect(rest).toEqual([])
    const rows = textsOf(table)
    expect(rows[0]).toEqual(['Código', 'Cliente', 'Emissão', 'Quantidade', 'Preço', 'Total'])
    expect(rows[1]).toEqual(['0002', 'Ângela', '03/01/2026', '3', 'R$ 25', 'R$ 75,00'])
    expect(rows.at(-1)).toEqual(['0007', 'Caio', '08/01/2026', '8', 'R$ 125,00', 'R$ 9.500,00'])
  })

  it('palavras alinhadas por acaso, o R$ separado do valor e a numeração não viram coluna', () => {
    const rows = ['Alfa', 'Beta', 'Gama', 'Zeta'].flatMap((name, index) => {
      const y = 82 + index * 14
      return [run(['1.', '12.', '3.', '4.'][index] ?? '', 39, y), run('Rua', 58, y), run(name, 76, y), run('R$', 200, y), runRight(['5,00', '1.250,00', '35,00', '8,00'][index] ?? '', 254, y)]
    })
    const [table] = tablesOf({ runs: rows })
    expect(table?.xs).toHaveLength(3)
  })

  /** As posições reais de uma planilha em que os números enchem todas as colunas: 3,9 pontos entre elas, sem nenhum vão largo. */
  const full = (header: boolean) => [
    ...(header ? [run('Pedido', 39.2, 68), run('Valor', 84, 68), run('Saldo', 140.8, 68), run('Obs', 203.3, 68)] : []),
    ...[
      ['1234567', '12.345.678', '123.456.789', 'ok'],
      ['7654321', '87.654.321', '-98.765.432', 'ok'],
      ['2026001', '15.000.000', '250.000.000', 'ok'],
    ].flatMap(([order = '', value = '', balance = '', note = ''], index) => {
      const y = 82.4 + index * 14.4
      return [run(order, 45, y), runRight(value, 134, y), runRight(balance, 193, y), run(note, 197, y)]
    }),
  ]

  it.each([
    ['com título', true],
    ['sem título', false],
  ])('números que enchem todas as colunas, %s', (_, header) => {
    const [table, ...rest] = tablesOf({ runs: [run('Relatório de pedidos do mês', 39, 30), ...full(header), run('Fim do relatório.', 39, 160)] })
    expect(rest).toEqual([])
    const rows = textsOf(table)
    if (header) expect(rows.shift()).toEqual(['Pedido', 'Valor', 'Saldo', 'Obs'])
    expect(rows).toEqual([
      ['1234567', '12.345.678', '123.456.789', 'ok'],
      ['7654321', '87.654.321', '-98.765.432', 'ok'],
      ['2026001', '15.000.000', '250.000.000', 'ok'],
    ])
  })

  it('a página só com três linhas de números', () => {
    expect(textsOf(tablesOf({ runs: full(false) })[0])).toHaveLength(3)
  })

  it('nomes e um valor, com uma célula vazia no meio', () => {
    const rows = [
      ['Ana Paula de Souza', '10', '1.250,00'],
      ['João', '7', '35,00'],
      ['Caio Lima', '', '98,00'],
      ['José da Silva Neto', '125', '12.500,00'],
    ].flatMap(([name = '', amount = '', total = ''], index) => {
      const y = 82 + index * 14
      return [run(name, 39, y), ...(amount ? [runRight(amount, 148, y)] : []), runRight(total, 197, y)]
    })
    expect(textsOf(tablesOf({ runs: rows })[0])).toEqual([
      ['Ana Paula de Souza', '10', '1.250,00'],
      ['João', '7', '35,00'],
      ['Caio Lima', '', '98,00'],
      ['José da Silva Neto', '125', '12.500,00'],
    ])
  })

  /** Cada palavra solta, como gravam alguns programas, com o mesmo vão entre elas. */
  const words = (text: string, y: number, gap = 3.9) => {
    let x = 39
    return text.split(' ').map((word) => {
      const made = run(word, x, y)
      x = made.x1 + gap
      return made
    })
  }

  it.each([
    ['texto com números', ['Em 2024 foram 1.250 pedidos e 35 trocas', 'Em 2025 foram 980 pedidos e 12 trocas', 'Em 2026 foram 1.100 pedidos e 9 trocas', 'No total 3.330 pedidos e 56 trocas']],
    ['títulos numerados', ['Capítulo 1', 'Capítulo 2', 'Capítulo 3', 'Capítulo 4']],
    ['lista numerada', ['1.1 Objeto do contrato', '1.2 Prazo de entrega', '1.3 Forma de pagamento', '1.4 Multa por atraso']],
    ['sumário com pontilhado', ['1.1 Objeto............ 3', '1.2 Prazos............ 5', '1.3 Multas............ 8', '1.4 Anexos............ 9']],
    ['endereços', ['Rua Alfa 123 Bauru', 'Rua Beta 456 Avaré', 'Rua Gama 789 Itapeva', 'Rua Zeta 321 Lins']],
  ])('%s continua texto', (_, rows) => {
    expect(tablesOf({ runs: rows.flatMap((row, index) => words(row, 82 + index * 14)) })).toEqual([])
  })
})
