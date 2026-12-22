/** Margens e bordas do texto, pelo que as páginas do mesmo tamanho têm em comum. */
import { unionOf } from './geometry'
import { furnitureExtent, type Furniture } from './furniture'
import type { PageLayout } from './layout'
import { groupByBaseline } from './lines'
import type { Margins } from './model'
import type { PageContent, TextRun } from './page-content'

export interface Bounds {
  left: number
  right: number
  reach: number
}

/** Folga para o texto do Word, que pode ficar um pouco mais alto, não passar para outra página. */
const BOTTOM_SLACK = 10
const MIN_MARGIN = 14

interface RowEdges {
  x0: number
  x1: number
}

/** Pontas das linhas de texto da página (sem separar colunas: só as bordas de fora importam). */
function rowEdges(page: PageContent): RowEdges[] {
  const runs = page.runs.length > 0 ? page.runs : page.hiddenRuns
  return groupByBaseline(runs, (run: TextRun) => run.style.size).map((row) => ({ x0: Math.min(...row.map((run) => run.x0)), x1: Math.max(...row.map((run) => run.x1)) }))
}

/** Vizinhança, em pontos, em que duas bordas contam como a mesma. */
const NEARBY = [-2, -1, 0, 1, 2]

/**
 * Valores que se repetem em pelo menos `share` das linhas, em ordem: os picos de um histograma de 1 ponto.
 * (Juntar vizinhos em cadeia não serve: num documento longo há linhas terminando em todo lugar.)
 */
function frequentValues(values: readonly number[], share: number): number[] {
  const bins = new Map<number, { count: number; sum: number }>()
  for (const value of values) {
    const key = Math.round(value)
    const bin = bins.get(key) ?? { count: 0, sum: 0 }
    bin.count += 1
    bin.sum += value
    bins.set(key, bin)
  }
  const needed = Math.max(2, values.length * share)
  const countAt = (key: number) => bins.get(key)?.count ?? 0
  return [...bins]
    .filter(([key, bin]) => NEARBY.every((offset) => countAt(key + offset) < bin.count || (countAt(key + offset) === bin.count && offset >= 0)))
    .filter(([key]) => NEARBY.reduce((sum, offset) => sum + countAt(key + offset), 0) >= needed)
    .map(([, bin]) => bin.sum / bin.count)
    .toSorted((a, b) => a - b)
}

const percentile = (values: readonly number[], share: number) => {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * share)))] ?? 0
}

/** Bordas do texto num grupo de páginas do mesmo tamanho. */
export function textBounds(pages: readonly PageContent[], width: number): Bounds {
  const edges = pages.flatMap(rowEdges)
  if (edges.length === 0) return { left: 72, right: width - 72, reach: width - 72 }
  const lefts = edges.map((edge) => edge.x0)
  const rights = edges.map((edge) => edge.x1)
  const left = Math.max(0, Math.min(percentile(lefts, 0.03), ...frequentValues(lefts, 0.1)))
  // Texto justificado: a borda é onde termina boa parte das linhas, mesmo que uma ou outra passe dela.
  const edge = frequentValues(rights, 0.25).findLast((value) => rights.filter((x) => x > value + 3).length <= Math.max(1, rights.length * 0.05))
  const reach = Math.min(width, edge ?? Math.max(percentile(rights, 0.97), ...frequentValues(rights, 0.08)))
  // Texto que não chega à borda (não justificado, ou linhas curtas): supõe margens iguais dos dois lados.
  const justified = edge !== undefined
  const symmetric = width - left
  const right = !justified && symmetric > reach && (symmetric - reach < 40 || edges.length < 8) ? symmetric : reach
  return { left, right, reach: edges.length < 5 ? right : reach }
}

/** Páginas do mesmo tamanho têm as mesmas margens. */
export const sizeKey = (page: { width: number; height: number }) => `${Math.round(page.width)}x${Math.round(page.height)}`

export function marginsFor(key: string, layouts: readonly PageLayout[], boundsOf: (page: { width: number; height: number }) => Bounds, furniture: Furniture): Margins {
  const own = layouts.filter((layout) => sizeKey(layout) === key)
  const [sample] = own
  if (!sample) return { top: 72, right: 72, bottom: 72, left: 72, header: 36, footer: 36 }
  const { left, right } = boundsOf(sample)
  const bodies = own.map((layout) => unionOf(layout.blocks.filter((block) => !(block.kind === 'image' && block.placement === 'behind')))).filter((rect) => rect !== null)
  const top = bodies.length > 0 ? Math.min(...bodies.map((rect) => rect.y0)) : 72
  const bottom = bodies.length > 0 ? Math.max(...bodies.map((rect) => rect.y1), ...own.map((layout) => layout.notes?.y1 ?? 0)) : sample.height - 72
  const header = furniture.header && sizeKey(furniture.header) === key ? furnitureExtent(furniture.header) : null
  const footer = furniture.footer && sizeKey(furniture.footer) === key ? furnitureExtent(furniture.footer) : null
  const headerTop = Math.max(MIN_MARGIN, header?.y0 ?? Math.min(36, top / 2))
  const footerBottom = Math.max(MIN_MARGIN, footer ? sample.height - footer.y1 : 36)
  return {
    left: Math.max(0, left),
    right: Math.max(0, sample.width - right - 0.5),
    top: Math.max(MIN_MARGIN, top - 2),
    bottom: Math.max(footer ? footerBottom + (footer.y1 - footer.y0) : MIN_MARGIN, Math.min(sample.height - bottom - BOTTOM_SLACK, 90)),
    header: Math.min(headerTop, Math.max(MIN_MARGIN, top - 6)),
    footer: footer ? footerBottom : Math.min(36, Math.max(MIN_MARGIN, (sample.height - bottom) / 2)),
  }
}
