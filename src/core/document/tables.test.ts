import { describe, expect, it } from 'vitest'
import { page, run, gridRules } from '../../test/page-builder'
import type { TableBlock } from './blocks'
import { layoutPage } from './layout'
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
