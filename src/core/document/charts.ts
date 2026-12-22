/**
 * Gráficos feitos só de peças retas: colunas, barras e pontos espalhados. São retângulos e linhas, como os de uma
 * tabela, e sem as curvas que denunciam os outros desenhos: o que os entrega é a linha de base comum, os
 * comprimentos diferentes e o eixo (ou as linhas de grade) que atravessa todos.
 */
import { areaOf, centerInside, heightOf, intersectionArea, unionOf, widthOf, type Rect } from './geometry'
import { findGrids, type Grid } from './grid'
import { spanRect } from './lines'
import type { PageContent, Rule } from './page-content'

/** Com menos barras (ou pontos) que isto, não dá para dizer que é um gráfico. */
const MIN_BARS = 3
const MIN_POINTS = 5
/** Menor que isto é traço. */
const MIN_THICKNESS = 1.5
/** Acima disto (barras x linhas), a página é um mapa ou uma planta, e a busca ficaria lenta. */
const MAX_PAIRS = 2_000_000
/** Rótulo de eixo: curto e encostado no gráfico. Mais comprido que isto, já pode ser a legenda da figura. */
const LABEL = { chars: 14, distance: 12 }
/** Texto comprido dentro da moldura: ela é de um quadro com texto, e não do gráfico. */
const MAX_FRAME_TEXT = 60

const near = (a: number, b: number, tolerance = 1.5) => Math.abs(a - b) <= tolerance

/** Quantos valores diferentes há, com folga para o arredondamento. */
const variety = (values: readonly number[]) => values.toSorted((a, b) => a - b).filter((value, index, sorted) => index === 0 || value - (sorted[index - 1] ?? 0) > 2).length

/** Tabela de verdade: duas linhas e duas colunas ou mais, com texto na maior parte das células. */
const isTable = (grid: Grid, page: PageContent) =>
  grid.xs.length > 2 && grid.ys.length > 2 && grid.cells.filter((cell) => page.runs.some((run) => centerInside(spanRect(run), cell))).length >= grid.cells.length / 2

/** Girar o eixo: as contas das barras deitadas são as das colunas com x no lugar de y. */
const turn = <T extends Rect>(rect: T): T => ({ ...rect, x0: rect.y0, x1: rect.y1, y0: rect.x0, y1: rect.x1 })

/** Grupos de colunas em pé sobre a mesma linha de base, cortadas pelo mesmo eixo ou pela mesma grade. */
function columnGroups(bars: readonly Rect[], rules: readonly Rule[], base: 'y0' | 'y1'): Rect[] {
  const groups: Array<{ axis: Rule; bars: Rect[] }> = []
  // A linha que passa por várias colunas: a mais curta delas (a da moldura do gráfico é mais comprida).
  const lines = rules.filter((rule) => rule.horizontal).toSorted((a, b) => widthOf(a) - widthOf(b))
  for (const bar of bars) {
    const width = widthOf(bar)
    const center = (bar.x0 + bar.x1) / 2
    const reach = heightOf(bar) + 40
    const axis = lines.find((rule) => rule.x0 <= center && rule.x1 >= center && widthOf(rule) > width * MIN_BARS && rule.y0 >= bar.y0 - reach && rule.y0 <= bar.y1 + reach)
    if (!axis) continue
    const group = groups.find(({ axis: other, bars: [first] }) => first && near(other.x0, axis.x0) && near(other.x1, axis.x1) && near(first[base], bar[base]) && near(widthOf(first), width, Math.max(0.75, width * 0.1)))
    if (group) group.bars.push(bar)
    else groups.push({ axis, bars: [bar] })
  }
  return groups.flatMap(({ axis, bars: own }) => {
    if (own.length < MIN_BARS || variety(own.map((bar) => bar.x0)) < MIN_BARS || variety(own.map(heightOf)) < 2) return []
    const area = unionOf(own)
    return area ? [{ ...area, x0: Math.min(area.x0, axis.x0), x1: Math.max(area.x1, axis.x1) }] : []
  })
}

/** Pontos soltos entre as linhas de uma grade. O marcador de lista tem texto logo à direita, e fica de fora. */
function scatters(page: PageContent, isFree: (rect: Rect) => boolean): Rect[] {
  const isBullet = (dot: Rect) => page.runs.some((run) => run.x0 >= dot.x1 - 1 && run.x0 - dot.x1 < 40 && run.y > dot.y0 && run.y - run.style.size < dot.y1)
  const points = page.dots.filter((dot) => dot.color !== undefined && isFree(dot) && !isBullet(dot))
  if (points.length < MIN_POINTS) return []
  const plots: Array<Rect & { lines: number }> = []
  for (const { horizontal, x0, x1, y0 } of page.rules) {
    if (!horizontal) continue
    const plot = plots.find((other) => near(other.x0, x0) && near(other.x1, x1))
    if (!plot) plots.push({ x0, x1, y0, y1: y0, lines: 1 })
    else {
      plot.y0 = Math.min(plot.y0, y0)
      plot.y1 = Math.max(plot.y1, y0)
      plot.lines += 1
    }
  }
  return plots.flatMap(({ lines, ...plot }) => {
    if (lines < 3) return []
    const own = points.filter((dot) => centerInside(dot, plot, 3))
    return own.length >= MIN_POINTS && variety(own.map((dot) => dot.x0)) >= 4 && variety(own.map((dot) => dot.y0)) >= 4 ? [plot] : []
  })
}

/** O gráfico com os rótulos dos eixos e, quando ele tem uma, a moldura (com o título e a legenda que estão nela). */
function complete(plot: Rect, page: PageContent, frames: readonly Grid[]): Rect {
  const near = { x0: plot.x0 - LABEL.distance, x1: plot.x1 + LABEL.distance, y0: plot.y0 - LABEL.distance, y1: plot.y1 + LABEL.distance }
  const labels = page.runs.filter((run) => run.text.length <= LABEL.chars && intersectionArea(spanRect(run), near) > 0).map(spanRect)
  const area = unionOf([plot, ...labels]) ?? plot
  const frame = frames
    .filter((grid) => centerInside(plot, grid) && areaOf(grid) < areaOf(area) * 5 && page.runs.every((run) => run.text.length <= MAX_FRAME_TEXT || !centerInside(spanRect(run), grid)))
    .toSorted((a, b) => areaOf(a) - areaOf(b))[0]
  return frame ? (unionOf([area, frame]) ?? area) : area
}

/** Onde há gráficos de colunas, de barras ou de pontos. A área ainda cresce com o que encosta nela (ver `findFigures`). */
export function findCharts(page: PageContent): Rect[] {
  if (page.rules.length === 0 || page.fills.length + page.dots.length < MIN_BARS) return []
  const { grids } = findGrids(page.rules)
  const tables = grids.filter((grid) => isTable(grid, page))
  const frames = grids.filter((grid) => grid.cells.length === 1 && areaOf(grid) < page.width * page.height * 0.5)
  const isFree = (rect: Rect) => !tables.some((table) => centerInside(rect, table))
  const bars = page.fills
    .filter((fill) => fill.color !== 'FFFFFF' && Math.min(widthOf(fill), heightOf(fill)) >= MIN_THICKNESS && areaOf(fill) < page.width * page.height * 0.1 && isFree(fill))
    .map(({ x0, x1, y0, y1 }): Rect => ({ x0, x1, y0, y1 }))
  if ((bars.length + page.dots.length) * page.rules.length > MAX_PAIRS) return []
  const turned = page.rules.map((rule) => ({ ...turn(rule), horizontal: !rule.horizontal }))
  return [
    // Valores negativos descem da linha de base: valem as duas pontas.
    ...(['y1', 'y0'] as const).flatMap((base) => [...columnGroups(bars, page.rules, base), ...columnGroups(bars.map(turn), turned, base).map(turn)]),
    ...scatters(page, isFree),
  ].map((plot) => complete(plot, page, frames))
}
