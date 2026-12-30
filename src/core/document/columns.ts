/** Colunas de texto e tabelas sem bordas: faixas da página em que nada atravessa um vão vertical. */
import { median, overlap, type Rect } from './geometry'
import { groupByBaseline, makeSegment, segmentText, spanRect, type Segment, type Span } from './lines'

/** Algo que ocupa lugar na página: um trecho de texto ou um bloco (tabela, figura). */
export interface FlowBox extends Rect {
  segment?: Segment
}

export interface Band<T extends FlowBox> {
  kind: 'columns' | 'table'
  y0: number
  y1: number
  /** Limites do vão. */
  gapLeft: number
  gapRight: number
  left: T[]
  right: T[]
  above: T[]
  below: T[]
  /** As colunas, quando já se conhecem (tabela sem nenhum vão largo). */
  intervals?: Array<readonly [number, number]>
}

const MAX_CANDIDATES = 80

const textBoxes = (boxes: readonly FlowBox[]) => boxes.flatMap((box) => (box.segment ? [box.segment] : []))

const letters = (segment: Segment) => segment.spans.reduce((sum, span) => sum + span.text.length, 0)

/** Quantas linhas de texto há no lado (linhas de base diferentes). */
function lineCount(segments: readonly Segment[]): number {
  let count = 0
  let last = Number.NEGATIVE_INFINITY
  for (const { y, size } of segments.toSorted((a, b) => a.y - b.y)) {
    if (y - last > size * 0.4) {
      count += 1
      last = y
    }
  }
  return count
}

/** Texto corrido: linhas longas, a maioria quase da mesma largura. */
function isProse(segments: readonly Segment[]): boolean {
  if (segments.length < 3) return false
  const widths = segments.map((segment) => segment.x1 - segment.x0)
  const widest = Math.max(...widths)
  const long = widths.filter((width) => width >= widest * 0.8).length
  const average = segments.reduce((sum, segment) => sum + letters(segment), 0) / segments.length
  return average >= 18 && long >= segments.length * 0.45
}

/** Parte das linhas do lado menor que tem uma linha na mesma altura no outro lado. */
function alignment(left: readonly Segment[], right: readonly Segment[]): number {
  const [fewer, more] = left.length <= right.length ? [left, right] : [right, left]
  if (fewer.length === 0) return 0
  const matched = fewer.filter((segment) => more.some((other) => Math.abs(other.y - segment.y) < Math.min(segment.size, other.size) * 0.3)).length
  return matched / fewer.length
}

/** Só números curtos à direita, um por linha: sumário. As linhas ficam inteiras, com tabulação. */
function isPageNumbers(segments: readonly Segment[]): boolean {
  return segments.length > 0 && segments.every((segment) => /^[\divxlc.\s]{1,7}$/i.test(segmentText(segment)) && segment.spans.length === 1)
}

function describeBand<T extends FlowBox>(gutter: number, inside: readonly T[]): Pick<Band<T>, 'kind' | 'gapLeft' | 'gapRight' | 'left' | 'right'> | null {
  const left = inside.filter((box) => box.x1 <= gutter + 1)
  const right = inside.filter((box) => box.x0 >= gutter - 1)
  if (left.length === 0 || right.length === 0) return null
  const leftText = textBoxes(left)
  const rightText = textBoxes(right)
  const leftLines = lineCount(leftText)
  const rightLines = lineCount(rightText)
  const leftBlocks = left.length - leftText.length
  const rightBlocks = right.length - rightText.length
  // De cada lado, pelo menos duas linhas (ou um bloco), e três de um dos lados.
  if ((leftLines < 2 && leftBlocks === 0) || (rightLines < 2 && rightBlocks === 0)) return null
  if (leftLines < 3 && rightLines < 3) return null

  const gapLeft = Math.max(...left.map((box) => box.x1))
  const gapRight = Math.min(...right.map((box) => box.x0))
  const size = median([...leftText, ...rightText].map((segment) => segment.size))
  if (gapRight - gapLeft < Math.max(7, size * 0.8)) return null

  const extent = (boxes: readonly T[]) => [Math.min(...boxes.map((box) => box.y0)), Math.max(...boxes.map((box) => box.y1))] as const
  const [leftTop, leftBottom] = extent(left)
  const [rightTop, rightBottom] = extent(right)
  if (overlap(leftTop, leftBottom, rightTop, rightBottom) < Math.min(leftBottom - leftTop, rightBottom - rightTop) * 0.5) return null

  const prose = isProse(leftText) && isProse(rightText)
  if (prose || leftBlocks + rightBlocks > 0) return { kind: 'columns', gapLeft, gapRight, left, right }
  if (isPageNumbers(rightText) && alignment(leftText, rightText) > 0.8) return null
  const aligned = alignment(leftText, rightText) >= 0.6
  return { kind: aligned ? 'table' : 'columns', gapLeft, gapRight, left, right }
}

/** Posições onde pode haver um vão: o começo dos trechos que têm outro à esquerda. */
function candidates(boxes: readonly FlowBox[]): number[] {
  const counts = new Map<number, number>()
  for (const box of boxes) {
    const key = Math.round(box.x0 / 2)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const leftmost = Math.min(...boxes.map((box) => box.x0))
  return [...counts]
    .filter(([key]) => key * 2 > leftmost + 12)
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, MAX_CANDIDATES)
    .map(([key]) => key * 2 - 3)
}

/** O que fica entre um obstáculo e o seguinte (antes do primeiro e depois do último, inclusive). */
function bandsBetween<T extends FlowBox>(sorted: readonly T[], blockers: readonly T[], blocking: ReadonlySet<T>): T[][] {
  const bands: T[][] = [[]]
  let next = 0
  let bottom = Number.NEGATIVE_INFINITY
  for (const box of sorted) {
    if (blocking.has(box)) continue
    const center = (box.y0 + box.y1) / 2
    for (let blocker = blockers[next]; blocker && blocker.y0 <= center; blocker = blockers[next]) {
      bottom = Math.max(bottom, blocker.y1)
      bands.push([])
      next += 1
    }
    if (center > bottom) bands.at(-1)?.push(box)
  }
  return bands
}

/**
 * A melhor faixa com duas colunas (ou mais: a divisão continua em cada lado), ou `null`. Uma faixa é o
 * trecho da página entre duas coisas que atravessam o vão, como um título de largura inteira.
 */
export function findBand<T extends FlowBox>(boxes: readonly T[]): Band<T> | null {
  if (boxes.length < 4) return null
  const sorted = boxes.toSorted((a, b) => a.y0 - b.y0)
  let best: (Band<T> & { score: number }) | null = null
  for (const gutter of candidates(sorted)) {
    const blockers = sorted.filter((box) => box.x0 < gutter - 1 && box.x1 > gutter + 1)
    const blocking = new Set(blockers)
    for (const inside of bandsBetween(sorted, blockers, blocking)) {
      if (inside.length < 4) continue
      const band = describeBand(gutter, inside)
      if (!band) continue
      const y0 = Math.min(...inside.map((box) => box.y0))
      const y1 = Math.max(...inside.map((box) => box.y1))
      const score = inside.length * 10 + (band.gapRight - band.gapLeft) / 10
      if (best && best.score >= score) continue
      const chosen = new Set(inside)
      const outside = sorted.filter((box) => !chosen.has(box))
      best = {
        ...band,
        y0,
        y1,
        score,
        above: outside.filter((box) => (box.y0 + box.y1) / 2 < (y0 + y1) / 2),
        below: outside.filter((box) => (box.y0 + box.y1) / 2 >= (y0 + y1) / 2),
      }
    }
  }
  if (!best) return null
  return best.kind === 'table' ? refineTable(best) : refineColumns(best)
}

const bounds = <T extends FlowBox>(band: Pick<Band<T>, 'left' | 'right'>) => {
  const all = [...band.left, ...band.right]
  return { y0: Math.min(...all.map((box) => box.y0)), y1: Math.max(...all.map((box) => box.y1)) }
}

/**
 * Um título curto logo acima ou abaixo das colunas não atravessa o vão e parece da coluna da esquerda. Se fica
 * todo fora da altura da direita e afastado do resto, é de largura inteira.
 */
function refineColumns<T extends FlowBox>(band: Band<T>): Band<T> {
  const top = Math.min(...band.right.map((box) => box.y0))
  const bottom = Math.max(...band.right.map((box) => box.y1))
  const sorted = band.left.toSorted((a, b) => a.y0 - b.y0)
  const size = median(textBoxes(sorted).map((segment) => segment.size))
  const apart = (upper: T | undefined, lower: T | undefined) => upper !== undefined && lower !== undefined && lower.y0 - upper.y1 > size * 0.55
  let start = 0
  for (let index = 0; index + 1 < sorted.length && (sorted[index]?.y1 ?? 0) <= top; index += 1) if (apart(sorted[index], sorted[index + 1])) start = index + 1
  let end = sorted.length
  if (band.below.length > 0) {
    for (let index = sorted.length - 1; index > start && (sorted[index]?.y0 ?? 0) >= bottom - 2; index -= 1) if (apart(sorted[index - 1], sorted[index])) end = index
  }
  if (start === 0 && end === sorted.length) return band
  const left = sorted.slice(start, end)
  if (left.length === 0) return band
  return { ...band, left, above: [...band.above, ...sorted.slice(0, start)], below: [...band.below, ...sorted.slice(end)], ...bounds({ left, right: band.right }) }
}

/** As colunas de dois grupos de linhas começam (ou terminam) nos mesmos lugares? */
function sameIntervals(a: readonly Segment[], b: readonly Segment[], minGap: number): boolean {
  const first = columnIntervals(a, minGap)
  const second = columnIntervals(b, minGap)
  return first.length === second.length && first.every(([x0, x1], index) => Math.abs(x0 - (second[index]?.[0] ?? 0)) < 8 || Math.abs(x1 - (second[index]?.[1] ?? 0)) < 8)
}

/** Algum trecho da linha atravessa o vão entre duas colunas? */
function bridges(table: readonly Segment[], row: readonly Segment[], minGap: number): boolean {
  const intervals = columnIntervals(table, minGap)
  return row.some((segment) => intervals.filter(([x0, x1]) => overlap(segment.x0, segment.x1, x0, x1) > 2).length > 1)
}

/**
 * A faixa pode começar ou acabar com linhas comuns (uma legenda acima da tabela) e até juntar duas tabelas.
 * Fica só a primeira tabela; o resto volta para a página.
 */
function refineTable<T extends FlowBox>(band: Band<T>): Band<T> | null {
  const boxes = [...band.left, ...band.right]
  const rows = groupByBaseline(textBoxes(boxes), (segment) => segment.size)
  const size = median(rows.flat().map((segment) => segment.size))
  const minGap = Math.max(6, size * 0.7)
  const isFull = (row: readonly Segment[] | undefined) => (row?.length ?? 0) > 1
  const start = rows.findIndex(isFull)
  if (start < 0) return null
  const gaps = rows.slice(1).map((row, index) => (row[0]?.y ?? 0) - (rows[index]?.[0]?.y ?? 0))
  const usual = median(gaps)
  let end = start + 1
  while (end < rows.length) {
    const row = rows[end]
    const gap = gaps[end - 1] ?? 0
    if (isFull(row)) {
      // Um trecho que liga duas colunas das linhas de cima: ali começa outra tabela.
      if (end - start >= 2 && bridges(rows.slice(start, end).flat(), row ?? [], minGap)) break
      end += 1
      continue
    }
    // Linha com um trecho só: continuação de uma célula, ou texto comum entre duas tabelas?
    const next = rows.findIndex((item, index) => index > end && isFull(item))
    const inFirstColumn = (row?.[0]?.x0 ?? 0) <= band.gapLeft
    if (next < 0) {
      if ((inFirstColumn && gap > usual * 0.9) || gap > usual * 1.6) break
      end += 1
      continue
    }
    const following: Segment[][] = []
    for (let index = next; index < rows.length && isFull(rows[index]); index += 1) following.push(rows[index] ?? [])
    if (inFirstColumn && (gap > usual * 1.6 || !sameIntervals(rows.slice(start, end).flat(), following.flat(), minGap))) break
    end += 1
  }
  if (end - start < 2) return null
  const kept = new Set(rows.slice(start, end).flat())
  const isKept = (box: T) => box.segment === undefined || kept.has(box.segment)
  const left = band.left.filter(isKept)
  const right = band.right.filter(isKept)
  if (left.length === 0 || right.length === 0) return null
  const before = new Set(rows.slice(0, start).flat())
  const dropped = boxes.filter((box) => !isKept(box))
  const isBefore = (box: T) => box.segment !== undefined && before.has(box.segment)
  return {
    ...band,
    left,
    right,
    above: [...band.above, ...dropped.filter(isBefore)],
    below: [...band.below, ...dropped.filter((box) => !isBefore(box))],
    ...bounds({ left, right }),
  }
}

/** Colunas de uma tabela sem bordas: intervalos de x que nenhum trecho atravessa. */
export function columnIntervals(boxes: readonly FlowBox[], minGap: number): Array<readonly [number, number]> {
  const intervals: Array<[number, number]> = []
  for (const box of boxes.toSorted((a, b) => a.x0 - b.x0)) {
    const last = intervals.at(-1)
    if (last && box.x0 - last[1] < minGap) last[1] = Math.max(last[1], box.x1)
    else intervals.push([box.x0, box.x1])
  }
  return intervals
}

/** Pedaços que acompanham o vizinho e não são coluna: a moeda antes do valor, o "%" depois, a numeração de uma lista. */
const ATTACHED = /^(?:[A-Z]{0,3}\$|[€£%*•–-]|[a-z\d]{1,4}[.)])$/i

/** Número, data, hora, preço ou porcentagem: o que enche as células de uma planilha. */
const VALUE = /^[-+(]?\s?(?:[A-Z]{0,3}\$|[€£])?\s?[-+]?\d[\d.,/:-]*\s?%?\)?$/i

const isValue = (spans: readonly Span[]) => VALUE.test(spans.map((span) => span.text).join('').trim())

/**
 * Os dois lados de um vão estreito são colunas? A maioria das linhas tem os dois, cada um no seu alinhamento. Com o vão
 * variando, ou com valores dos dois lados, é certo; com o vão sempre igual, podem ser só palavras alinhadas por acaso.
 */
function areColumns(rows: ReadonlyArray<readonly Span[]>, left: readonly [number, number], right: readonly [number, number], size: number): 'yes' | 'maybe' | 'no' {
  const sides = rows.map((row) => [left, right].map(([x0, x1]) => row.filter((span) => span.x0 >= x0 - 0.01 && span.x1 <= x1 + 0.01)))
  const filled = sides.filter((pair) => pair.some((side) => side.length > 0))
  const both = filled.flatMap(([a = [], b = []]) => (a.length > 0 && b.length > 0 ? [[a, b] as const] : []))
  const most = (count: number) => count >= both.length * 0.6
  if (both.length < 3 || both.length < filled.length * 0.6) return 'no'
  const edges = [0, 1].map((side) => both.map((pair) => [Math.min(...(pair[side] ?? []).map((span) => span.x0)), Math.max(...(pair[side] ?? []).map((span) => span.x1))] as const))
  if ([0, 1].some((side) => most(both.filter((pair) => ATTACHED.test((pair[side] ?? []).map((span) => span.text).join('').trim())).length))) return 'no'
  const steady = (values: readonly number[]) => {
    const middle = median(values)
    return most(values.filter((value) => Math.abs(value - middle) < 1.5).length)
  }
  if (!edges.every((side) => steady(side.map(([x0]) => x0)) || steady(side.map(([, x1]) => x1)) || steady(side.map(([x0, x1]) => (x0 + x1) / 2)))) return 'no'
  // Espaço entre palavras é sempre igual; entre colunas, muda com o tamanho do que está escrito.
  const varies = both.some((_, row) => (edges[1]?.[row]?.[0] ?? 0) - (edges[0]?.[row]?.[1] ?? 0) >= size * 0.7)
  return varies || most(both.filter(([a, b]) => isValue(a) && isValue(b)).length) ? 'yes' : 'maybe'
}

/** Vão estreito que ainda pode separar colunas, em frações do tamanho da letra: maior que o espaço entre palavras. */
const TIGHT_GAP = 0.3

/** Pontilhado de sumário. */
const LEADER = /[.…_]{4,}/

/** As células de uma linha: o que está separado por um vão que pode ser entre colunas. */
function cellsOf(row: readonly Segment[], size: number): Array<{ range: readonly [number, number]; spans: Span[] }> {
  const spans = row.flatMap((segment) => segment.spans)
  return columnIntervals(spans.map(spanRect), size * TIGHT_GAP).map((range) => ({ range, spans: spans.filter((span) => span.x0 >= range[0] - 0.01 && span.x1 <= range[1] + 0.01) }))
}

/** Linha de planilha: dois valores ou mais, ou um que não seja um número solto. A numeração do começo não conta. */
function isValueRow(cells: ReadonlyArray<{ spans: readonly Span[] }>): boolean {
  if (cells.length < 2) return false
  const texts = cells.map(({ spans }) => spans.map((span) => span.text).join('').trim())
  const values = texts.filter((text, index) => VALUE.test(text) && !(index === 0 && /^\d{1,2}(?:\.\d{1,2})*\.?$/.test(text)))
  return !texts.some((text) => LEADER.test(text)) && (values.length > 1 || values.some((text) => /\D/.test(text)))
}

/** As colunas com mais uma linha, ou `null` se ela não cabe nelas: liga duas, ou tem algo fora de todas. */
function withRow(columns: ReadonlyArray<readonly [number, number]>, cells: ReadonlyArray<{ range: readonly [number, number] }>, size: number): Array<readonly [number, number]> | null {
  const next = columns.map(([x0, x1]): [number, number] => [x0, x1])
  for (const [index, { range }] of cells.entries()) {
    const touched = columns.flatMap(([x0, x1], column) => (overlap(range[0], range[1], x0, x1) > 0 ? [column] : []))
    const column = cells.length === columns.length ? index : touched.length === 1 ? touched[0] : undefined
    const own = column === undefined ? undefined : next[column]
    if (!own) return null
    own[0] = Math.min(own[0], range[0])
    own[1] = Math.max(own[1], range[1])
  }
  return next.every(([x0], index) => index === 0 || x0 - (next[index - 1]?.[1] ?? 0) >= size * TIGHT_GAP) ? next : null
}

/**
 * Tabela sem nenhum vão largo: os números enchem todas as colunas em todas as linhas, como na planilha com a largura
 * ajustada. Aqui o vão sozinho não prova nada, então as linhas seguidas precisam ter valores, no mesmo alinhamento. Vão
 * largo nem é olhado: `findBand` já o julgou, e decidiu que ali não há tabela (um sumário, por exemplo).
 */
export function findTightTable<T extends FlowBox>(boxes: readonly T[]): Band<T> | null {
  const sorted = boxes.toSorted((a, b) => a.y0 - b.y0)
  const rows = groupByBaseline(textBoxes(sorted), (segment) => segment.size)
  if (rows.length < 3) return null
  const size = median(rows.flat().map((segment) => segment.size))
  const cells = rows.map((row) => cellsOf(row, size))
  const near = (upper: number, lower: number) => (rows[lower]?.[0]?.y ?? Number.POSITIVE_INFINITY) - (rows[upper]?.[0]?.y ?? 0) <= size * 2.5
  for (let first = 0; first + 2 < rows.length; first += 1) {
    const seed = cells[first] ?? []
    if (!isValueRow(seed)) continue
    let intervals: Array<readonly [number, number]> = seed.map(({ range }) => range)
    const grow = (index: number) => {
      const row = cells[index] ?? []
      const grown = row.length > 1 && row.length <= intervals.length ? withRow(intervals, row, size) : null
      if (grown) intervals = grown
      return grown !== null
    }
    let end = first + 1
    while (end < rows.length && near(end - 1, end) && grow(end)) end += 1
    // Os títulos das colunas ficam em cima e não têm valores.
    let start = first
    while (start > 0 && near(start - 1, start) && grow(start - 1)) start -= 1
    const full = cells.slice(start, end).filter((row) => row.length === intervals.length && isValueRow(row))
    if (full.length < 3) continue
    const spans = rows.slice(start, end).map((row) => row.flatMap((segment) => segment.spans))
    const pairs = intervals.slice(1).map((right, index) => ({ left: intervals[index] ?? right, right }))
    const kinds = pairs.map(({ left, right }) => (right[0] - left[1] < Math.max(7, size * 0.8) ? areColumns(spans, left, right, size) : 'no'))
    if (kinds.includes('no') || !kinds.includes('yes')) continue
    const kept = new Set(rows.slice(start, end).flat())
    const inside = sorted.filter((box) => box.segment && kept.has(box.segment))
    const { y0, y1 } = bounds({ left: inside, right: [] })
    const outside = sorted.filter((box) => !inside.includes(box))
    const isAbove = (box: T) => (box.y0 + box.y1) / 2 < (y0 + y1) / 2
    return { kind: 'table', y0, y1, gapLeft: intervals[0]?.[1] ?? 0, gapRight: intervals[1]?.[0] ?? 0, left: inside, right: [], above: outside.filter(isAbove), below: outside.filter((box) => !isAbove(box)), intervals }
  }
  return null
}

/**
 * As colunas de uma tabela sem bordas e os trechos dela, um por coluna. Além dos vãos largos, entram os estreitos que se
 * repetem linha a linha: com a largura ajustada pelo Excel, as colunas ficam a menos de 4 pontos uma da outra, e o que
 * está em duas delas chega aqui como um trecho só.
 */
export function tableColumns(segments: readonly Segment[], size: number): { intervals: Array<readonly [number, number]>; segments: Segment[] } {
  const wide = columnIntervals(segments, Math.max(6, size * 0.7))
  const spans = segments.flatMap((segment) => segment.spans)
  const rows = groupByBaseline(spans, (span) => span.style.size)
  const isWide = (start: number) => wide.some(([x0]) => Math.abs(x0 - start) < 0.01)
  const inside = (row: readonly Span[], [x0, x1]: readonly [number, number]) => row.some((span) => span.x0 >= x0 - 0.01 && span.x1 <= x1 + 0.01)
  const parts: Array<readonly [number, number]> = []
  for (const part of columnIntervals(spans.map(spanRect), size * TIGHT_GAP)) {
    const last = parts.at(-1)
    // O título à esquerda e os números à direita da mesma coluna: nunca estão os dois na mesma linha.
    if (last && !isWide(part[0]) && !rows.some((row) => inside(row, last) && inside(row, part))) parts[parts.length - 1] = [last[0], part[1]]
    else parts.push(part)
  }
  const intervals: Array<[number, number]> = []
  parts.forEach((part, index) => {
    const before = parts[index - 1]
    const last = intervals.at(-1)
    const starts = !before || !last || isWide(part[0]) || areColumns(rows, before, part, size) === 'yes'
    if (starts) intervals.push([...part])
    else last[1] = Math.max(last[1], part[1])
  })
  return { intervals, segments: splitByColumns(segments, intervals) }
}

/** Cada trecho dividido nas colunas por que passa. */
export function splitByColumns(segments: readonly Segment[], intervals: ReadonlyArray<readonly [number, number]>): Segment[] {
  const columnOf = (span: Span) => intervals.findLastIndex(([x0]) => x0 <= (span.x0 + span.x1) / 2)
  return segments.flatMap((segment) =>
    intervals.flatMap((_, column) => {
      const own = segment.spans.filter((span) => columnOf(span) === column)
      return own.length === 0 ? [] : [own.length === segment.spans.length ? segment : makeSegment(own)]
    }),
  )
}
