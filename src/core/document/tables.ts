/** Tabelas: com linhas visíveis, pelo alinhamento do texto e as assinaturas lado a lado. */
import { rectOf, type Block, type Flow, type Items, type TableBlock, type TableCell } from './blocks'
import { splitByColumns, tableColumns, type Band } from './columns'
import { centerInside, intersectionArea, median, overlap, unionOf, type Rect } from './geometry'
import type { Border, CellBorders, Grid } from './grid'
import { groupByBaseline, spanRect, splitSpanAt, type Segment } from './lines'
import type { Fill, Rule } from './page-content'
import { swapSides } from './paragraphs'
import { cellSample, shadeAt } from './shading'

/** Monta o conteúdo de uma célula dentro do retângulo dela. */
export type CellLayout<T> = (content: T, rect: Rect) => Block[]

/** Tabela (ou quadro) de linhas visíveis. */
export function buildTable(grid: Grid, items: Items, fills: readonly Fill[], layoutCell: CellLayout<Items>): TableBlock {
  const walls = (rect: Rect) => {
    const xs = new Set<number>()
    for (const cell of grid.cells) if (overlap(cell.y0, cell.y1, rect.y0, rect.y1) > (rect.y1 - rect.y0) * 0.5) xs.add(cell.x0).add(cell.x1)
    return [...xs].toSorted((a, b) => a - b)
  }
  const spans = items.spans.flatMap((span) => splitSpanAt(span, walls(spanRect(span))))
  const contents = grid.cells.map((cell) => {
    const inCell = (rect: Rect) => centerInside(rect, cell)
    return {
      spans: spans.filter((span) => inCell(spanRect(span))),
      images: items.images.filter(inCell),
      grids: items.grids.filter(inCell),
      rules: items.rules.filter(inCell),
    }
  })
  const gaps = contents.flatMap((content, index) => {
    const cell = grid.cells[index]
    return cell && content.spans.length > 0 ? [Math.min(...content.spans.map((span) => span.x0)) - cell.x0] : []
  })
  const padding = Math.min(10, Math.max(1, Math.min(...(gaps.length > 0 ? gaps : [5]))))
  // À direita pode ser menor: texto que quase encosta na borda não deve quebrar no Word.
  const rightGaps = contents.flatMap((content, index) => {
    const cell = grid.cells[index]
    return cell && content.spans.length > 0 ? [cell.x1 - Math.max(...content.spans.map((span) => span.x1))] : []
  })
  const paddingRight = Math.max(0, Math.min(padding, ...rightGaps))
  const cells = grid.cells.map((cell, index): TableCell => {
    const content = contents[index] ?? { spans: [], images: [], grids: [], rules: [] }
    const rect = { x0: cell.x0 + padding, x1: cell.x1 - paddingRight, y0: cell.y0, y1: cell.y1 }
    const blocks = layoutCell(content, rect)
    const shade = shadeAt(cellSample(cell), fills)
    return {
      ...cell,
      valign: verticalAlign(cell, blocks),
      blocks,
      ...(shade !== undefined && { shade }),
    }
  })
  return alignColumns({ kind: 'table', x0: grid.x0, x1: grid.x1, y0: grid.y0, y1: grid.y1, xs: grid.xs, ys: grid.ys, cells, padding, paddingRight })
}

/** Diferença de altura até a qual duas caixas lado a lado contam como uma linha só. */
const SAME_ROW = 8

/**
 * Caixas da mesma altura, lado a lado: no Word, uma tabela não fica ao lado da outra, e a segunda desceria. Viram
 * uma tabela de uma linha, com uma célula vazia, sem bordas, em cada vão.
 */
export function joinBoxes(blocks: readonly Block[]): Block[] {
  const rows: Array<{ table: TableBlock; boxes: TableBlock[] }> = []
  // Da esquerda para a direita, e não na ordem de leitura: a do meio pode vir por último.
  for (const box of blocks.filter((block) => block.kind === 'table').filter((table) => table.cells.length === 1).toSorted((a, b) => a.x0 - b.x0)) {
    const row = rows.find(({ table }) => canJoin(table, box, blocks))
    if (!row) rows.push({ table: box, boxes: [box] })
    else {
      row.table = joined(row.table, box)
      row.boxes.push(box)
    }
  }
  /** A linha fica no lugar da primeira caixa dela na ordem de leitura. */
  const placed = new Set<TableBlock>()
  return blocks.flatMap((block): Block[] => {
    const row = block.kind === 'table' ? rows.find(({ boxes }) => boxes.includes(block)) : undefined
    if (!row) return [block]
    if (placed.has(row.table)) return []
    placed.add(row.table)
    return [row.table]
  })
}

function canJoin(row: TableBlock, box: TableBlock, blocks: readonly Block[]): boolean {
  if (box.x0 < row.x1 - 1 || Math.abs(row.y0 - box.y0) > SAME_ROW || Math.abs(row.y1 - box.y1) > SAME_ROW) return false
  const gap = { x0: row.x1, x1: box.x0, y0: Math.max(row.y0, box.y0), y1: Math.min(row.y1, box.y1) }
  return !blocks.some((block) => (block.kind === 'paragraph' || block.kind === 'table') && intersectionArea(block, gap) > 0)
}

function joined(left: TableBlock, right: TableBlock): TableBlock {
  const y0 = Math.min(left.y0, right.y0)
  const y1 = Math.max(left.y1, right.y1)
  const padding = Math.min(left.padding, right.padding)
  const paddingRight = Math.min(left.paddingRight, right.paddingRight)
  const hasGap = right.x0 - left.x1 >= 1
  const gap: TableCell = { x0: left.x1, x1: right.x0, y0, y1, row: 0, column: left.xs.length - 1, rowSpan: 1, columnSpan: 1, borders: {}, valign: 'top', blocks: [] }
  /** A distância do texto à borda é uma só na tabela: a diferença vira recuo. */
  const cellsOf = (table: TableBlock, shift: number) =>
    table.cells.map((cell): TableCell => ({
      ...cell,
      y0,
      y1,
      column: cell.column + shift,
      blocks: cell.blocks.map((block) => (block.kind === 'paragraph' ? { ...block, left: block.left + table.padding - padding, right: block.right + table.paddingRight - paddingRight } : block)),
    }))
  const shift = left.xs.length - 1 + (hasGap ? 1 : 0)
  return {
    kind: 'table',
    x0: left.x0,
    x1: right.x1,
    y0,
    y1,
    xs: [...left.xs, ...(hasGap ? right.xs : right.xs.slice(1))],
    ys: [y0, y1],
    cells: [...cellsOf(left, 0), ...(hasGap ? [gap] : []), ...cellsOf(right, shift)],
    padding,
    paddingRight,
  }
}

const RANGE = (values: readonly number[]) => Math.max(...values) - Math.min(...values)

/**
 * O alinhamento de uma coluna aparece comparando as células: se as bordas direitas coincidem e as esquerdas
 * não, é à direita (valores em dinheiro); se os centros coincidem, é centralizada.
 */
function alignColumns(table: TableBlock): TableBlock {
  for (let column = 0; column < table.xs.length - 1; column += 1) {
    const single = table.cells.flatMap((cell) => {
      const [block] = cell.blocks
      const simple = cell.column === column && cell.columnSpan === 1 && cell.blocks.length === 1 && block?.kind === 'paragraph' && block.lines.length === 1 && !block.marker
      return simple && block?.kind === 'paragraph' ? [{ cell, block }] : []
    })
    if (single.length < 2) continue
    const lefts = RANGE(single.map(({ block }) => block.x0))
    const rights = RANGE(single.map(({ block }) => block.x1))
    const centers = RANGE(single.map(({ block }) => (block.x0 + block.x1) / 2))
    const align = lefts < 2 ? 'left' : rights < 2 ? 'right' : centers < 2 ? 'center' : null
    if (align === null) continue
    for (const { cell, block } of single) {
      block.firstLine = 0
      const leftGap = align === 'left' ? Math.max(0, block.x0 - cell.x0 - table.padding) : 0
      // À direita, a folga até a borda da célula vira recuo.
      const rightGap = align === 'right' ? Math.max(0, cell.x1 - table.paddingRight - block.x1) : 0
      // Da direita para a esquerda, o começo do parágrafo é o lado direito: os dois lados trocam de nome.
      block.align = block.rtl ? swapSides(align) : align
      block.left = block.rtl ? rightGap : leftGap
      block.right = block.rtl ? leftGap : rightGap
    }
  }
  return table
}

function verticalAlign(cell: Rect, blocks: readonly Block[]): TableCell['valign'] {
  const content = unionOf(blocks)
  if (!content) return 'top'
  const above = content.y0 - cell.y0
  const below = cell.y1 - content.y1
  if (above + below < 12) return 'top'
  if (Math.abs(above - below) < Math.max(3, (above + below) * 0.2)) return 'center'
  return below < above * 0.25 ? 'bottom' : 'top'
}

/* Tabelas sem bordas */

/** Fundos que pintam linhas inteiras da tabela (zebrada): dizem onde cada linha começa e acaba. */
function rowFills(fills: readonly Fill[], boxes: readonly Rect[]): Array<readonly [number, number]> {
  const area = unionOf(boxes)
  if (!area) return []
  const ranges: Array<readonly [number, number]> = []
  for (const fill of fills) {
    if (fill.y0 < area.y0 - 12 || fill.y1 > area.y1 + 12 || overlap(fill.x0, fill.x1, area.x0, area.x1) <= 0 || fill.color === 'FFFFFF') continue
    if (!ranges.some(([y0, y1]) => Math.abs(y0 - fill.y0) < 1.5 && Math.abs(y1 - fill.y1) < 1.5)) ranges.push([fill.y0, fill.y1])
  }
  return ranges
}

/** Linhas da tabela: uma linha de texto por linha, menos as que só continuam a de cima. */
function tableRows(segments: readonly Segment[], firstColumnEnd: number, painted: ReadonlyArray<readonly [number, number]>): Segment[][] {
  const paintedRow = (y: number) => painted.findIndex(([y0, y1]) => y > y0 && y <= y1 + 1)
  const rows: Segment[][] = []
  let lastY = Number.NEGATIVE_INFINITY
  const lines = groupByBaseline(segments, (segment) => segment.size)
  const gaps = lines.slice(1).map((line, index) => (line[0]?.y ?? 0) - (lines[index]?.[0]?.y ?? 0))
  const usual = median(gaps)
  for (const line of lines) {
    const y = line[0]?.y ?? 0
    const size = line[0]?.size ?? 10
    const row = rows.at(-1)
    const own = paintedRow(y)
    const samePaint = own >= 0 && own === paintedRow(lastY)
    const continues = row && (samePaint || y - lastY < size * 0.8 || (own === paintedRow(lastY) && line.every((segment) => segment.x0 > firstColumnEnd) && y - lastY < Math.max(size * 1.5, usual * 1.05)))
    if (continues) row.push(...line)
    else rows.push([...line])
    lastY = y
  }
  return rows
}

interface OpenTable {
  table: TableBlock
  /** Filetes que viraram borda. */
  used: Set<Rule>
}

/** Distância do filete à primeira (ou à última) linha de texto da tabela. */
export const EDGE_RULE = 18

/** Tabela sem linhas verticais: as colunas vêm do alinhamento do texto, e os filetes e fundos dão as linhas. */
export function buildOpenTable(band: Band<Flow>, rules: readonly Rule[], pageFills: readonly Fill[], layoutCell: CellLayout<Flow[]>): OpenTable | null {
  const boxes = [...band.left, ...band.right]
  const whole = boxes.flatMap((box) => (box.segment ? [box.segment] : []))
  const { intervals, segments } = band.intervals ? { intervals: band.intervals, segments: splitByColumns(whole, band.intervals) } : tableColumns(whole, median(whole.map((segment) => segment.size)))
  const [firstColumn] = intervals
  if (!firstColumn || intervals.length < 2) return null
  const painted = rowFills(pageFills, boxes)
  const rows = tableRows(segments, firstColumn[1], painted)
  if (rows.length < 2) return null

  // Os limites das colunas ficam um pouco antes do texto delas, como a margem interna das células.
  const gaps = intervals.slice(1).map((interval, index) => interval[0] - (intervals[index]?.[1] ?? 0))
  const padding = Math.min(5.4, Math.min(...gaps) / 2)
  const fills = pageFills.filter((fill) => painted.some(([y0, y1]) => Math.abs(y0 - fill.y0) < 1.5 && Math.abs(y1 - fill.y1) < 1.5) && overlap(fill.x0, fill.x1, firstColumn[0], intervals.at(-1)?.[1] ?? 0) > 0)
  const area = unionOf(fills)
  const x0 = Math.min(firstColumn[0] - padding, area?.x0 ?? Number.POSITIVE_INFINITY)
  const x1 = Math.max((intervals.at(-1)?.[1] ?? x0) + padding, area?.x1 ?? Number.NEGATIVE_INFINITY)
  const xs = [x0, ...intervals.slice(1).map((interval) => interval[0] - padding), x1]
  const extents = rows.map((row) => unionOf(row) ?? { x0, x1, y0: 0, y1: 0 })
  // Entre duas linhas: a borda do fundo pintado, se houver; senão, o meio do vão.
  const traces = rules.filter((rule) => rule.horizontal && overlap(rule.x0, rule.x1, x0, x1) > (x1 - x0) * 0.5)
  const edges = [...traces.map((rule) => rule.y0), ...painted.flatMap((range) => [...range])]
  const between = (top: number, bottom: number) => edges.find((edge) => edge >= top - 1 && edge <= bottom + 1) ?? (top + bottom) / 2
  const ys = extents.map((extent, index) => (index === 0 ? between(extent.y0 - EDGE_RULE, extent.y0) : between(extents[index - 1]?.y1 ?? extent.y0, extent.y0)))
  if (!edges.some((edge) => Math.abs(edge - (ys[0] ?? 0)) < 0.1)) ys[0] = extents[0]?.y0 ?? 0
  const lastBottom = extents.at(-1)?.y1 ?? 0
  ys.push(edges.find((edge) => edge >= lastBottom - 1 && edge <= lastBottom + EDGE_RULE) ?? lastBottom)

  const used = new Set<Rule>()
  const borderNear = (y: number): Border | undefined => {
    const rule = traces.find((item) => Math.abs(item.y0 - y) < 1)
    if (!rule) return undefined
    used.add(rule)
    return { color: rule.color, thickness: rule.thickness }
  }
  const cells: TableCell[] = []
  rows.forEach((row, rowIndex) => {
    const top = ys[rowIndex] ?? 0
    const bottom = ys[rowIndex + 1] ?? top
    for (let column = 0; column < intervals.length; column += 1) {
      const rect = { x0: xs[column] ?? 0, x1: xs[column + 1] ?? 0, y0: top, y1: bottom }
      const own = row.filter((segment) => (segment.x0 + segment.x1) / 2 >= rect.x0 && (segment.x0 + segment.x1) / 2 < rect.x1 + (column === intervals.length - 1 ? 1 : 0))
      const inner = { ...rect, x0: rect.x0 + padding }
      const blocks = layoutCell(own.map((segment) => ({ ...rectOf(segment), segment })), inner)
      const borders: CellBorders = {}
      const topBorder = borderNear(top)
      const bottomBorder = borderNear(bottom)
      if (topBorder) borders.top = topBorder
      if (bottomBorder) borders.bottom = bottomBorder
      const shade = shadeAt({ ...rect, y0: (top + bottom) / 2 - 1, y1: (top + bottom) / 2 + 1 }, pageFills)
      cells.push({ ...rect, row: rowIndex, column, rowSpan: 1, columnSpan: 1, borders, valign: verticalAlign(rect, blocks), blocks, ...(shade !== undefined && { shade }) })
    }
  })
  return { table: alignColumns({ kind: 'table', x0, x1, y0: ys[0] ?? 0, y1: ys.at(-1) ?? 0, xs, ys, cells, padding, paddingRight: 0 }), used }
}

/* Assinaturas */

interface Signature {
  table: TableBlock
  boxes: Flow[]
}

/**
 * Traços lado a lado com nomes embaixo (assinaturas de um contrato): uma tabela de uma linha, sem bordas a não
 * ser o traço, para os nomes ficarem cada um no seu lugar.
 */
export function findSignatures(flow: readonly Flow[], layoutCell: CellLayout<Flow[]>): Signature[] {
  const result: Signature[] = []
  const rules = flow.filter((box) => box.rule && box.x1 - box.x0 >= 50).toSorted((a, b) => a.y0 - b.y0 || a.x0 - b.x0)
  const used = new Set<Flow>()
  for (const rule of rules) {
    if (used.has(rule)) continue
    const row = rules.filter((other) => Math.abs(other.y0 - rule.y0) < 2).toSorted((a, b) => a.x0 - b.x0)
    for (const box of row) used.add(box)
    if (row.length < 2 || row.some((box, index) => index > 0 && box.x0 - (row[index - 1]?.x1 ?? 0) < 6)) continue
    const x0 = row[0]?.x0 ?? 0
    const x1 = row.at(-1)?.x1 ?? 0
    const names: Flow[] = []
    let bottom = rule.y0
    // Os nomes: linhas logo abaixo, cada trecho sob um dos traços.
    for (const box of flow.filter((item) => item.segment && item.y0 > rule.y0 - 2).toSorted((a, b) => a.y0 - b.y0)) {
      const size = box.segment?.size ?? 10
      if (box.y0 - bottom > size * 1.4) break
      if (!row.some((trace) => overlap(box.x0, box.x1, trace.x0, trace.x1) >= (box.x1 - box.x0) * 0.6)) break
      names.push(box)
      bottom = Math.max(bottom, box.y1)
    }
    if (names.length === 0) continue
    const xs = row.flatMap((box) => [box.x0, box.x1])
    const cells = xs.slice(1).map((right, column): TableCell => {
      const trace = column % 2 === 0 ? row[column / 2] : undefined
      const cell = { x0: xs[column] ?? 0, x1: right, y0: rule.y0, y1: bottom }
      const own = trace ? names.filter((box) => overlap(box.x0, box.x1, cell.x0, cell.x1) >= (box.x1 - box.x0) * 0.6) : []
      const blocks = layoutCell([...own], cell)
      const borders: CellBorders = trace?.rule ? { top: { color: trace.rule.color, thickness: trace.rule.thickness } } : {}
      return { ...cell, row: 0, column, rowSpan: 1, columnSpan: 1, borders, valign: 'top', blocks }
    })
    result.push({
      table: { kind: 'table', x0, x1, y0: rule.y0, y1: bottom, xs, ys: [rule.y0, bottom], cells, padding: 0, paddingRight: 0 },
      boxes: [...row, ...names],
    })
  }
  return result
}
