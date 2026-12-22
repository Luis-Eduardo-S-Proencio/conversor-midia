import { describe, expect, it } from 'vitest'
import { drawChart } from './chart'
import { isDrawable, readGroups, scaleOf, stack } from './chart-data'
import type { Measure, Op } from './ops'
import { Theme } from './pptx-theme'
import { parseXml } from './xml'

/** Largura fixa por letra: o bastante para as contas de lugar, sem fonte de verdade. */
const measure: Measure = (text, _font, size) => text.length * size * 0.5
const PLACE = { x: 100, y: 50, width: 400, height: 240 }
const NS = 'xmlns:c="c" xmlns:a="a"'

const CATEGORIES = `<c:cat><c:strRef><c:strCache><c:ptCount val="3"/>${['Norte', 'Sul', 'Leste'].map((text, index) => `<c:pt idx="${index}"><c:v>${text}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`
const cache = (tag: string, values: readonly number[], format = 'General') =>
  `<c:${tag}><c:numRef><c:numCache><c:formatCode>${format}</c:formatCode><c:ptCount val="${values.length}"/>${values.map((value, index) => `<c:pt idx="${index}"><c:v>${value}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:${tag}>`
const series = (index: number, name: string, values: readonly number[], color: string, extra = '') =>
  `<c:ser><c:idx val="${index}"/><c:order val="${index}"/><c:tx><c:v>${name}</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr>${extra}${CATEGORIES}${cache('val', values)}</c:ser>`
const AXES = '<c:catAx><c:axId val="1"/><c:scaling/><c:delete val="0"/><c:axPos val="b"/><c:crossAx val="2"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling/><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:crossAx val="1"/></c:valAx>'
const IDS = '<c:axId val="1"/><c:axId val="2"/>'
const space = (plot: string, more = '') => parseXml(`<c:chartSpace ${NS}><c:chart>${more}<c:plotArea>${plot}</c:plotArea></c:chart></c:chartSpace>`)
const bars = (grouping = 'clustered', direction = 'col') =>
  space(`<c:barChart><c:barDir val="${direction}"/><c:grouping val="${grouping}"/>${series(0, 'Receita', [10, 20, 30], 'FF0000')}${series(1, 'Lucro', [5, -5, 15], '0000FF')}<c:gapWidth val="100"/>${grouping === 'clustered' ? '' : '<c:overlap val="100"/>'}${IDS}</c:barChart>${AXES}`)

const theme = new Theme(null, undefined)
const draw = (chart: ReturnType<typeof space>) => drawChart(chart, PLACE, theme, measure, false)
const flat = (ops: readonly Op[]): Op[] => ops.flatMap((op) => (op.op === 'group' || op.op === 'view' ? flat(op.ops) : [op]))
const textsOf = (ops: readonly Op[]) => flat(ops).flatMap((op) => (op.op === 'text' ? [op.text] : []))
/** Retângulos com esta cor, da esquerda para a direita. */
const filled = (ops: readonly Op[], color: string) =>
  flat(ops)
    .filter((op): op is Extract<Op, { op: 'rect' }> => op.op === 'rect' && op.fill?.toLowerCase() === color && op.height > 0)
    .toSorted((one, other) => one.x - other.x)

describe('divisões do eixo, pela regra do Excel', () => {
  it('o alto fica na primeira divisão depois do maior valor com folga, e o pé é zero', () => {
    expect(scaleOf(undefined, 0, 28_990, false, 8).ticks).toEqual([0, 5000, 10_000, 15_000, 20_000, 25_000, 30_000, 35_000])
    expect(scaleOf(undefined, 80, 240, false, 8)).toMatchObject({ min: 0, max: 300 })
  })

  it('com negativos, passa pelo zero; porcentagem vai até 100%', () => {
    const { min, max, ticks } = scaleOf(undefined, -900, 28_990, false, 8)
    expect(min).toBe(-5000)
    expect(max).toBe(35_000)
    expect(ticks).toContain(0)
    expect(scaleOf(undefined, 0, 1, true, 10)).toMatchObject({ min: 0, max: 1 })
  })

  it('respeita o que o arquivo fixa, e um pedido absurdo de divisões não vira milhões delas', () => {
    const axis = (inner: string) => parseXml(`<c:valAx ${NS}>${inner}</c:valAx>`)
    expect(scaleOf(axis('<c:scaling><c:max val="50"/><c:min val="10"/></c:scaling><c:majorUnit val="10"/>'), 0, 30, false, 8).ticks).toEqual([10, 20, 30, 40, 50])
    expect(scaleOf(axis('<c:scaling/><c:majorUnit val="0.000001"/>'), 0, 1000, false, 8).ticks.length).toBeLessThan(20)
    expect(scaleOf(axis('<c:scaling><c:logBase val="10"/></c:scaling>'), 1, 5000, false, 8).ticks).toEqual([1, 10, 100, 1000, 10_000])
    for (const [low, high] of [[0, 0], [5, 5], [-3, -3], [Number.NaN, Number.NaN], [-1e-12, 1e-12], [1e300, 1.1e300]] as const) expect(scaleOf(undefined, low, high, false, 1).ticks.length).toBeGreaterThan(1)
  })
})

describe('gráfico desenhado', () => {
  it('lê grupos, séries, nomes e valores', () => {
    const [group] = readGroups(bars())
    expect(group).toMatchObject({ kind: 'bar' })
    expect(group?.series.map((item) => item.values)).toEqual([[10, 20, 30], [5, -5, 15]])
  })

  it('colunas: alturas na proporção dos valores, a negativa para baixo do zero', () => {
    const ops = draw(bars())!
    const [red, blue] = [filled(ops, '#ff0000'), filled(ops, '#0000ff')]
    expect(red).toHaveLength(3)
    expect(red[2]!.height / red[0]!.height).toBeCloseTo(3, 1)
    const zero = red[0]!.y + red[0]!.height
    expect(blue[0]!.y + blue[0]!.height).toBeCloseTo(zero, 1)
    expect(blue[1]!.y).toBeCloseTo(zero, 1)
    expect(textsOf(ops)).toEqual(expect.arrayContaining(['Norte', 'Sul', 'Leste', '0']))
  })

  it('empilhadas: a segunda série começa onde a primeira acaba', () => {
    const ops = draw(bars('stacked'))!
    const [red, blue] = [filled(ops, '#ff0000'), filled(ops, '#0000ff')]
    expect(blue[0]!.x).toBeCloseTo(red[0]!.x, 1)
    expect(blue[0]!.y + blue[0]!.height).toBeCloseTo(red[0]!.y, 1)
    const [group] = readGroups(bars('percentStacked'))
    expect(stack(group!)[0]?.[0]?.[1]).toBeCloseTo(10 / 15)
  })

  it('tudo cabe na área do gráfico', () => {
    for (const chart of [bars(), bars('stacked', 'bar'), bars('percentStacked')]) {
      for (const op of flat(draw(chart)!)) {
        if (op.op === 'rect') expect(op.x >= PLACE.x - 1 && op.y >= PLACE.y - 1 && op.x + op.width <= PLACE.x + PLACE.width + 1 && op.y + op.height <= PLACE.y + PLACE.height + 1).toBe(true)
        if (op.op === 'text') expect(op.x >= PLACE.x - 1 && op.y <= PLACE.y + PLACE.height + 1).toBe(true)
      }
    }
  })

  it('pizza: uma fatia para cada valor, com o título e a legenda', () => {
    const pie = space(
      `<c:pieChart><c:varyColors val="1"/>${series(0, 'Vendas', [1, 1, 2], 'FF0000')}</c:pieChart>`,
      '<c:title><c:tx><c:rich><a:p><a:r><a:t>Participação</a:t></a:r></a:p></c:rich></c:tx></c:title><c:legend><c:legendPos val="b"/></c:legend>',
    )
    const ops = draw(pie)!
    expect(flat(ops).filter((op) => op.op === 'path').length).toBeGreaterThanOrEqual(3)
    expect(textsOf(ops).join(' ')).toContain('Participação')
    expect(textsOf(ops)).toEqual(expect.arrayContaining(['Norte', 'Sul', 'Leste']))
  })

  it('tipo que não é desenhado (superfície) é recusado, para o aviso contar', () => {
    const surface = space(`<c:surfaceChart>${series(0, 'A', [1, 2, 3], 'FF0000')}${IDS}</c:surfaceChart>${AXES}`)
    expect(isDrawable(surface)).toBe(false)
    expect(draw(surface)).toBeNull()
  })

  it('sem valores, ou com milhões de pontos declarados, não quebra nem trava', () => {
    expect(() => draw(space(`<c:barChart><c:barDir val="col"/>${IDS}</c:barChart>${AXES}`))).not.toThrow()
    const started = performance.now()
    draw(space(`<c:lineChart><c:ser><c:idx val="0"/><c:val><c:numRef><c:numCache><c:ptCount val="900000000"/><c:pt idx="899999999"><c:v>1</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser>${IDS}</c:lineChart>${AXES}`))
    expect(performance.now() - started).toBeLessThan(3000)
  })
})
