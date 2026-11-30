/** Tabelas com linhas visíveis: das linhas retas da página à grade de células (com células mescladas). */
import { clusterValues, overlap, unionOf, type Rect } from './geometry'
import type { Rule } from './page-content'

export interface Border {
  color: string
  /** Em pontos. */
  thickness: number
}

export interface CellBorders {
  top?: Border
  right?: Border
  bottom?: Border
  left?: Border
}

export interface GridCell extends Rect {
  row: number
  column: number
  rowSpan: number
  columnSpan: number
  borders: CellBorders
}

export interface Grid extends Rect {
  /** Limites das colunas e das linhas, em ordem. */
  xs: number[]
  ys: number[]
  cells: GridCell[]
}

/** Distância até a qual duas linhas se encostam. */
const TOUCH = 2.5
/** Coluna ou linha mais estreita que isto é borda dupla, não célula. */
const MIN_TRACK = 5

function touches(a: Rule, b: Rule): boolean {
  if (a.horizontal !== b.horizontal) {
    const h = a.horizontal ? a : b
    const v = a.horizontal ? b : a
    return v.x0 >= h.x0 - TOUCH && v.x0 <= h.x1 + TOUCH && h.y0 >= v.y0 - TOUCH && h.y0 <= v.y1 + TOUCH
  }
  // Pedaços da mesma linha, um depois do outro (bordas desenhadas célula por célula).
  if (a.horizontal) return Math.abs(a.y0 - b.y0) <= 1.5 && a.x0 <= b.x1 + TOUCH && b.x0 <= a.x1 + TOUCH
  return Math.abs(a.x0 - b.x0) <= 1.5 && a.y0 <= b.y1 + TOUCH && b.y0 <= a.y1 + TOUCH
}

/** Grupos de linhas ligadas umas às outras. */
function connectedGroups(rules: readonly Rule[]): Rule[][] {
  const parent = rules.map((_, index) => index)
  const find = (index: number): number => {
    let root = index
    while (parent[root] !== undefined && parent[root] !== root) root = parent[root] ?? root
    let node = index
    while (node !== root) {
      const next = parent[node] ?? root
      parent[node] = root
      node = next
    }
    return root
  }
  // Em ordem vertical, só é preciso comparar com quem ainda pode encostar.
  const order = rules.map((_, index) => index).toSorted((a, b) => (rules[a]?.y0 ?? 0) - (rules[b]?.y0 ?? 0))
  let active: number[] = []
  for (const index of order) {
    const rule = rules[index]
    if (!rule) continue
    active = active.filter((other) => (rules[other]?.y1 ?? 0) >= rule.y0 - TOUCH)
    for (const other of active) {
      const candidate = rules[other]
      if (candidate && touches(rule, candidate)) parent[find(index)] = find(other)
    }
    active.push(index)
  }
  const groups = new Map<number, Rule[]>()
  rules.forEach((rule, index) => {
    const root = find(index)
    const group = groups.get(root)
    if (group) group.push(rule)
    else groups.set(root, [rule])
  })
  return [...groups.values()]
}

/** Limites de coluna (ou de linha): onde há linhas, mais as pontas da grade quando o lado é aberto. */
function tracks(positions: readonly number[], low: number, high: number): number[] {
  const clustered = clusterValues(positions, 2)
  const result: number[] = []
  for (const value of [...(low < (clustered[0] ?? 0) - MIN_TRACK ? [low] : []), ...clustered, ...(high > (clustered.at(-1) ?? 0) + MIN_TRACK ? [high] : [])]) {
    const previous = result.at(-1)
    if (previous !== undefined && value - previous < MIN_TRACK) result[result.length - 1] = (previous + value) / 2
    else result.push(value)
  }
  return result
}

/** A borda entre `from` e `to`, na posição `at`: existe se as linhas cobrem mais da metade do lado. */
function borderAt(rules: readonly Rule[], at: number, from: number, to: number): Border | undefined {
  let covered = 0
  let best: Rule | undefined
  for (const rule of rules) {
    const [position, start, end] = rule.horizontal ? [rule.y0, rule.x0, rule.x1] : [rule.x0, rule.y0, rule.y1]
    if (Math.abs(position - at) > MIN_TRACK - 1) continue
    const shared = overlap(start, end, from, to)
    if (shared <= 0) continue
    covered += shared
    if (!best || rule.thickness > best.thickness) best = rule
  }
  return best && covered >= (to - from) * 0.5 ? { color: best.color, thickness: best.thickness } : undefined
}

/** Monta a grade de um grupo de linhas ligadas; `null` quando não forma células. */
function buildGrid(group: readonly Rule[]): Grid | null {
  const horizontals = group.filter((rule) => rule.horizontal)
  const verticals = group.filter((rule) => !rule.horizontal)
  const bounds = unionOf(group)
  if (!bounds || horizontals.length < 2 || verticals.length === 0) return null
  const xs = tracks(verticals.map((rule) => rule.x0), bounds.x0, bounds.x1)
  const ys = tracks(horizontals.map((rule) => rule.y0), bounds.y0, bounds.y1)
  const columns = xs.length - 1
  const rows = ys.length - 1
  if (columns < 1 || rows < 1) return null

  const x = (index: number) => xs[index] ?? 0
  const y = (index: number) => ys[index] ?? 0
  const wallRight = (row: number, column: number) => column + 1 >= columns || borderAt(verticals, x(column + 1), y(row), y(row + 1)) !== undefined
  const wallBelow = (row: number, column: number) => row + 1 >= rows || borderAt(horizontals, y(row + 1), x(column), x(column + 1)) !== undefined

  const taken = new Set<string>()
  const cells: GridCell[] = []
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (taken.has(`${row}:${column}`)) continue
      let columnSpan = 1
      while (!wallRight(row, column + columnSpan - 1) && !taken.has(`${row}:${column + columnSpan}`)) columnSpan += 1
      let rowSpan = 1
      const canGrow = () => {
        const last = row + rowSpan - 1
        for (let c = column; c < column + columnSpan; c += 1) {
          if (wallBelow(last, c) || taken.has(`${last + 1}:${c}`)) return false
          if (c + 1 < column + columnSpan && wallRight(last + 1, c)) return false
        }
        return wallRight(last + 1, column + columnSpan - 1)
      }
      while (canGrow()) rowSpan += 1
      for (let r = row; r < row + rowSpan; r += 1) for (let c = column; c < column + columnSpan; c += 1) taken.add(`${r}:${c}`)
      const rect = { x0: x(column), x1: x(column + columnSpan), y0: y(row), y1: y(row + rowSpan) }
      cells.push({
        ...rect,
        row,
        column,
        rowSpan,
        columnSpan,
        borders: {
          top: borderAt(horizontals, rect.y0, rect.x0, rect.x1),
          bottom: borderAt(horizontals, rect.y1, rect.x0, rect.x1),
          left: borderAt(verticals, rect.x0, rect.y0, rect.y1),
          right: borderAt(verticals, rect.x1, rect.y0, rect.y1),
        },
      })
    }
  }
  return { xs, ys, cells, x0: x(0), x1: x(columns), y0: y(0), y1: y(rows) }
}

export interface GridResult {
  grids: Grid[]
  /** Linhas que não fazem parte de grade nenhuma (sublinhados, divisórias). */
  rules: Rule[]
}

/** Separa as linhas da página em grades (tabelas e quadros) e linhas soltas. */
export function findGrids(rules: readonly Rule[]): GridResult {
  const grids: Grid[] = []
  const loose: Rule[] = []
  for (const group of connectedGroups(rules)) {
    const grid = buildGrid(group)
    if (grid && grid.x1 - grid.x0 >= 20 && grid.y1 - grid.y0 >= 8) grids.push(grid)
    else loose.push(...group)
  }
  return { grids, rules: loose }
}
