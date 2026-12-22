import { describe, expect, it } from 'vitest'
import { fill, gridRules, hRule, page, run, vRule } from '../../test/page-builder'
import { findCharts } from './charts'
import { findFigures } from './figures'
import type { Fill, Rule } from './page-content'

const BLUE = '4472C4'
/** Alturas das colunas, da esquerda para a direita, sobre a base em y = 300. */
const columns = (heights: readonly number[], color = BLUE) => heights.map((height, index) => fill(110 + index * 40, 300 - height, 130 + index * 40, 300, color))
const axes = (count = 5) => Array.from({ length: count }, (_, index) => hRule(100, 300, 300 - index * 40, 0.5, '898989'))
const turned = (fills: readonly Fill[]) => fills.map(({ x0, y0, x1, y1, color }) => fill(y0, x0, y1, x1, color))
const turnedRules = (rules: readonly Rule[]) => rules.map((rule) => vRule(rule.y0, rule.x0, rule.x1, rule.thickness, rule.color))

describe('findCharts', () => {
  it('colunas de alturas diferentes sobre a mesma base, com a grade: é um gráfico', () => {
    const [chart, ...rest] = findCharts(page({ fills: columns([60, 120, 90, 150]), rules: axes() }))
    expect(rest).toEqual([])
    expect(chart).toMatchObject({ x0: 100, x1: 300, y0: 150, y1: 300 })
  })

  it('barras deitadas também', () => {
    expect(findCharts(page({ fills: turned(columns([60, 120, 90, 150])), rules: turnedRules(axes()) }))).toMatchObject([{ x0: 150, x1: 300, y0: 100, y1: 300 }])
  })

  it('valores negativos descem da linha de base', () => {
    const fills = [40, 90, 60].map((depth, index) => fill(110 + index * 40, 300, 130 + index * 40, 300 + depth, BLUE))
    expect(findCharts(page({ fills, rules: [hRule(100, 260, 300)] }))).toHaveLength(1)
  })

  it('pontos espalhados entre as linhas da grade: é um gráfico; marcadores de lista, não', () => {
    const dot = (x: number, y: number) => ({ x0: x - 2, y0: y - 2, x1: x + 2, y1: y + 2, color: BLUE })
    const points = [dot(120, 280), dot(150, 240), dot(190, 255), dot(230, 200), dot(270, 170)]
    expect(findCharts(page({ dots: points, rules: axes() }))).toHaveLength(1)
    expect(findCharts(page({ dots: points }))).toEqual([])
    const bullets = Array.from({ length: 6 }, (_, index) => dot(110, 150 + index * 25))
    expect(findCharts(page({ dots: bullets, runs: bullets.map((item, index) => run(`Item ${index}`, 125, item.y1)), rules: axes() }))).toEqual([])
  })

  it('tabela com células pintadas continua tabela', () => {
    const xs = [72, 172, 272, 372]
    const ys = [100, 120, 150, 190, 210]
    const cells = xs.slice(1).flatMap((x1, column) => ys.slice(1).map((y1, row) => ({ x0: xs[column] ?? 0, x1, y0: ys[row] ?? 0, y1 })))
    const content = page({ rules: gridRules(xs, ys), fills: cells.map((cell) => fill(cell.x0, cell.y0, cell.x1, cell.y1, 'D9E2F3')), runs: cells.map((cell) => run('Valor', cell.x0 + 5, cell.y1 - 5)) })
    expect(findCharts(content)).toEqual([])
    expect(findFigures(content)).toEqual([])
  })

  it('tabela zebrada só com filetes, e barras todas do mesmo comprimento, não são gráfico', () => {
    const rows = Array.from({ length: 6 }, (_, index) => 100 + index * 20)
    expect(findCharts(page({ fills: rows.filter((_, index) => index % 2 === 0).map((y) => fill(72, y, 520, y + 20, 'F2F2F2')), rules: [hRule(72, 520, 100), hRule(72, 520, 220)], runs: rows.map((y) => run('Produto', 75, y + 14)) }))).toEqual([])
    expect(findCharts(page({ fills: columns([80, 80, 80, 80]), rules: axes() }))).toEqual([])
  })

  it('barras sem eixo nem grade não bastam', () => {
    expect(findCharts(page({ fills: columns([60, 120, 90]) }))).toEqual([])
  })
})

describe('gráficos em findFigures', () => {
  it('a figura leva a grade, os rótulos dos eixos e a moldura', () => {
    const labels = ['Jan', 'Fev', 'Mar', 'Abr'].map((name, index) => run(name, 112 + index * 40, 312))
    const values = ['0', '40', '80', '120', '160'].map((name, index) => run(name, 80, 303 - index * 40))
    const [figure, ...rest] = findFigures(page({ fills: columns([60, 120, 90, 150]), rules: [...axes(), ...gridRules([70, 320], [105, 325])], runs: [...labels, ...values, run('Texto solto, longe do gráfico', 72, 500)] }))
    expect(rest).toEqual([])
    expect(figure?.x0).toBeLessThanOrEqual(80)
    expect(figure?.y1).toBeGreaterThanOrEqual(312)
    expect(figure?.y1).toBeLessThan(400)
    // Sem moldura, os rótulos vêm mesmo assim; a legenda da figura, embaixo, continua texto.
    const [bare] = findFigures(page({ fills: columns([60, 120, 90, 150]), rules: axes(), runs: [...labels, ...values, run('Figura 1: vendas por mês', 110, 330)] }))
    expect(bare?.x0).toBeLessThanOrEqual(80)
    expect(bare?.y1).toBeGreaterThanOrEqual(312)
    expect(bare?.y1).toBeLessThan(322)
  })
})
