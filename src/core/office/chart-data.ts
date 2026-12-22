/** O que um gráfico do Office guarda: séries com os valores já calculados, tipos e eixos. Sem desenho (ver chart.ts). */
import { formatValue } from './number-format'
import { at, child, childrenOf, find, num, type XmlNode } from './xml'

export interface Series {
  node: XmlNode
  /** Número de criação: decide a cor quando o arquivo não diz nenhuma. */
  index: number
  name: string
  categories: string[]
  values: Array<number | undefined>
  /** Dispersão e bolhas. */
  xs: Array<number | undefined>
  sizes: Array<number | undefined>
  format: string
}

export type ChartKind = 'bar' | 'line' | 'area' | 'pie' | 'doughnut' | 'scatter' | 'bubble' | 'radar'

export interface ChartGroup {
  node: XmlNode
  kind: ChartKind
  /** Barras deitadas. */
  horizontal: boolean
  stacked: boolean
  percent: boolean
  series: Series[]
  axes: string[]
}

/** Os tipos em três dimensões saem na versão plana deles: os mesmos valores, sem o relevo. */
const KINDS: Record<string, ChartKind> = {
  barChart: 'bar',
  bar3DChart: 'bar',
  lineChart: 'line',
  line3DChart: 'line',
  areaChart: 'area',
  area3DChart: 'area',
  pieChart: 'pie',
  pie3DChart: 'pie',
  ofPieChart: 'pie',
  doughnutChart: 'doughnut',
  scatterChart: 'scatter',
  bubbleChart: 'bubble',
  radarChart: 'radar',
}

/** Contra arquivo que declara um número absurdo de pontos. */
const MAX_POINTS = 20_000

interface Points {
  texts: string[]
  format: string
}

function points(holder: XmlNode | undefined): Points {
  const cache = find(holder, 'numCache') ?? find(holder, 'numLit') ?? find(holder, 'strCache') ?? find(holder, 'strLit') ?? child(find(holder, 'multiLvlStrCache'), 'lvl')
  const texts: string[] = []
  for (const node of childrenOf(cache, 'pt')) {
    const index = num(node.attrs.idx) ?? 0
    if (index >= 0 && index < MAX_POINTS) texts[index] = child(node, 'v')?.text ?? ''
  }
  const count = Math.min(MAX_POINTS, num(child(cache, 'ptCount')?.attrs.val) ?? texts.length)
  return { texts: Array.from({ length: Math.max(count, texts.length) }, (_, index) => texts[index] ?? ''), format: child(cache, 'formatCode')?.text || 'General' }
}

const numbers = (texts: readonly string[]): Array<number | undefined> => texts.map((text) => (text.trim() === '' ? undefined : (num(text) ?? undefined)))

/** Categoria escrita como aparece: número e data seguem o formato guardado. */
function labelsOf(holder: XmlNode | undefined, epoch1904: boolean): string[] {
  const { texts, format } = points(holder)
  const numeric = find(holder, 'numCache') !== undefined || find(holder, 'numLit') !== undefined
  return numeric ? texts.map((text) => (text === '' ? '' : formatValue(Number(text), format, epoch1904).text)) : texts
}

export function readGroups(space: XmlNode): ChartGroup[] {
  const plot = at(space, 'chart', 'plotArea')
  const epoch1904 = child(space, 'date1904')?.attrs.val === '1'
  return (plot?.children ?? []).flatMap((node): ChartGroup[] => {
    const kind = KINDS[node.name]
    if (!kind) return []
    const grouping = child(node, 'grouping')?.attrs.val ?? 'standard'
    const series = childrenOf(node, 'ser').map((item, order): Series => {
      const values = points(child(item, 'val') ?? child(item, 'yVal'))
      const category = child(item, 'cat') ?? child(item, 'xVal')
      return {
        node: item,
        index: num(child(item, 'idx')?.attrs.val) ?? order,
        name: at(item, 'tx', 'v')?.text ?? points(child(item, 'tx')).texts.join(' '),
        categories: labelsOf(category, epoch1904),
        values: numbers(values.texts),
        xs: numbers(points(child(item, 'xVal')).texts),
        sizes: numbers(points(child(item, 'bubbleSize')).texts),
        format: values.format,
      }
    })
    return [
      {
        node,
        kind,
        horizontal: child(node, 'barDir')?.attrs.val === 'bar',
        stacked: grouping === 'stacked' || grouping === 'percentStacked',
        percent: grouping === 'percentStacked',
        series: series.toSorted((one, other) => (num(child(one.node, 'order')?.attrs.val) ?? 0) - (num(child(other.node, 'order')?.attrs.val) ?? 0)),
        axes: childrenOf(node, 'axId').map((item) => item.attrs.val ?? ''),
      },
    ]
  })
}

/** Tipos que não sabemos desenhar (superfície, ações): o gráfico inteiro fica de fora, com aviso. */
export function isDrawable(space: XmlNode): boolean {
  const kinds = (at(space, 'chart', 'plotArea')?.children ?? []).filter((node) => /Chart$/.test(node.name))
  return kinds.length > 0 && kinds.every((node) => KINDS[node.name] !== undefined)
}

/** De onde até onde cada valor empilhado vai, por série e por ponto. Os negativos empilham para o outro lado. */
export function stack(group: ChartGroup): Array<Array<readonly [number, number] | undefined>> {
  const length = Math.max(0, ...group.series.map((series) => series.values.length))
  const [up, down] = [new Array<number>(length).fill(0), new Array<number>(length).fill(0)]
  const totals = Array.from({ length }, (_, point) => group.series.reduce((sum, series) => sum + Math.abs(series.values[point] ?? 0), 0))
  return group.series.map((series) =>
    Array.from({ length }, (_, point) => {
      const raw = series.values[point]
      if (raw === undefined) return undefined
      const value = group.percent ? raw / (totals[point] || 1) : raw
      if (!group.stacked) return [0, value] as const
      const side = value < 0 ? down : up
      const start = side[point] ?? 0
      side[point] = start + value
      return [start, start + value] as const
    }),
  )
}

export interface Scale {
  min: number
  max: number
  ticks: number[]
  /** Base do eixo em potências; sem ela, o eixo é linear. */
  log?: number
}

/** Limite do que um arquivo pode pedir em divisões do eixo. */
const MAX_TICKS = 200

/**
 * As divisões do eixo, pela regra do Excel: o alto fica na primeira divisão depois do maior valor com 5% de folga, o
 * pé é zero a não ser que os valores variem pouco, e a divisão é a menor de 1, 2 ou 5 em que os números cabem.
 */
export function scaleOf(axis: XmlNode | undefined, low: number, high: number, percent: boolean, most: number): Scale {
  const scaling = child(axis, 'scaling')
  const set = (name: string) => num(child(scaling, name)?.attrs.val)
  const log = set('logBase')
  let [min, max] = [Number.isFinite(low) ? low : 0, Number.isFinite(high) ? high : 1]
  if (log !== undefined && log > 1 && max > 0) {
    const power = (value: number) => Math.log(value) / Math.log(log)
    const from = Math.floor(power(set('min') ?? (min > 0 ? min : 1)) + 1e-9)
    const to = Math.max(from + 1, Math.ceil(power(set('max') ?? max) - 1e-9))
    return { min: log ** from, max: log ** to, log, ticks: Array.from({ length: Math.min(MAX_TICKS, to - from + 1) }, (_, index) => log ** (from + index)) }
  }
  if (percent) [min, max] = [min < 0 ? -1 : 0, 1]
  else {
    if (min > 0 && (max - min) / max > 1 / 6) min = 0
    if (max < 0 && (min - max) / min > 1 / 6) max = 0
    if (min === max) [min, max] = min === 0 ? [0, 1] : [Math.min(0, min), Math.max(0, max)]
    const slack = (max - min) / 20
    if (max !== 0) max += slack
    if (min !== 0) min -= slack
  }
  const [fixedMin, fixedMax] = [set('min'), set('max')]
  const from = fixedMin ?? min
  let to = fixedMax ?? max
  if (to <= from) to = from + 1
  let step = num(child(axis, 'majorUnit')?.attrs.val)
  if (step === undefined || step <= 0 || (to - from) / step > MAX_TICKS) {
    // Um eixo que passa pelo zero tem no mínimo duas divisões.
    const room = Math.max(2, Math.floor(most))
    let size = 10 ** Math.floor(Math.log10((to - from) / room))
    const fits = (value: number) => (fixedMax ?? Math.ceil(to / value - 1e-9) * value) - (fixedMin ?? Math.floor(from / value + 1e-9) * value) <= value * room * (1 + 1e-9)
    step = [1, 2, 5].map((part) => part * size).find(fits)
    while (step === undefined) {
      size *= 10
      step = [1, 2, 5].map((part) => part * size).find(fits)
    }
  }
  const start = fixedMin ?? Math.floor(from / step + 1e-9) * step
  const end = fixedMax ?? Math.ceil(to / step - 1e-9) * step
  const count = Math.min(MAX_TICKS, Math.floor((end - start) / step + 1e-6))
  // O arredondamento tira a sobra da conta em binário (0,1 + 0,2).
  return { min: start, max: end, ticks: Array.from({ length: count + 1 }, (_, index) => Number((start + index * step).toPrecision(12))) }
}
