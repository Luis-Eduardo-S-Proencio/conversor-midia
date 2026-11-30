/** Contas de retângulos e de listas usadas na análise da página. Medidas em pontos (1/72 pol), y para baixo. */

export interface Rect {
  x0: number
  y0: number
  x1: number
  y1: number
}

export const widthOf = (rect: Rect) => rect.x1 - rect.x0
export const heightOf = (rect: Rect) => rect.y1 - rect.y0
export const areaOf = (rect: Rect) => Math.max(0, widthOf(rect)) * Math.max(0, heightOf(rect))

/** Quanto dois intervalos têm em comum (0 quando não se tocam). */
export const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))

export const intersectionArea = (a: Rect, b: Rect) => overlap(a.x0, a.x1, b.x0, b.x1) * overlap(a.y0, a.y1, b.y0, b.y1)

/** O ponto central de `inner` está dentro de `outer` (com folga)? */
export function centerInside(inner: Rect, outer: Rect, margin = 0): boolean {
  const x = (inner.x0 + inner.x1) / 2
  const y = (inner.y0 + inner.y1) / 2
  return x >= outer.x0 - margin && x <= outer.x1 + margin && y >= outer.y0 - margin && y <= outer.y1 + margin
}

/** Retângulo que cobre todos; `null` para lista vazia. */
export function unionOf(rects: readonly Rect[]): Rect | null {
  const [first, ...rest] = rects
  if (!first) return null
  const union = { x0: first.x0, y0: first.y0, x1: first.x1, y1: first.y1 }
  for (const rect of rest) {
    union.x0 = Math.min(union.x0, rect.x0)
    union.y0 = Math.min(union.y0, rect.y0)
    union.x1 = Math.max(union.x1, rect.x1)
    union.y1 = Math.max(union.y1, rect.y1)
  }
  return union
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0
}

/** A chave de maior peso; `fallback` para lista vazia. */
export function heaviest<K>(entries: Iterable<readonly [key: K, weight: number]>, fallback: K): K {
  const totals = new Map<K, number>()
  for (const [key, weight] of entries) totals.set(key, (totals.get(key) ?? 0) + weight)
  let best = fallback
  let bestWeight = 0
  for (const [key, weight] of totals) {
    if (weight > bestWeight) {
      best = key
      bestWeight = weight
    }
  }
  return best
}

/** O valor mais frequente, arredondado a `step`, com peso. */
export function weightedMode(entries: ReadonlyArray<readonly [value: number, weight: number]>, step: number, fallback: number): number {
  const key = heaviest(entries.map(([value, weight]) => [Math.round(value / step), weight] as const), Number.NaN)
  return Number.isNaN(key) ? fallback : key * step
}

/** Agrupa valores próximos (distância até `tolerance` do último do grupo) e devolve a média de cada grupo, em ordem. */
export function clusterValues(values: readonly number[], tolerance: number): number[] {
  const clusters: number[][] = []
  for (const value of values.toSorted((a, b) => a - b)) {
    const last = clusters.at(-1)
    const previous = last?.at(-1)
    if (last && previous !== undefined && value - previous <= tolerance) last.push(value)
    else clusters.push([value])
  }
  return clusters.map((cluster) => cluster.reduce((sum, value) => sum + value, 0) / cluster.length)
}

/* Matrizes do PDF: [a, b, c, d, e, f]. */

export type Matrix = readonly [number, number, number, number, number, number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** Aplica `second` dentro do sistema de `first` (como o operador cm do PDF). */
export function multiply(first: Matrix, second: Matrix): Matrix {
  return [
    first[0] * second[0] + first[2] * second[1],
    first[1] * second[0] + first[3] * second[1],
    first[0] * second[2] + first[2] * second[3],
    first[1] * second[2] + first[3] * second[3],
    first[0] * second[4] + first[2] * second[5] + first[4],
    first[1] * second[4] + first[3] * second[5] + first[5],
  ]
}

export function applyMatrix(matrix: Matrix, x: number, y: number): [number, number] {
  return [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]]
}

/** Retângulo alinhado aos eixos que cobre a imagem de `rect` pela matriz. */
export function transformRect(matrix: Matrix, rect: Rect): Rect {
  const points = [
    applyMatrix(matrix, rect.x0, rect.y0),
    applyMatrix(matrix, rect.x1, rect.y0),
    applyMatrix(matrix, rect.x0, rect.y1),
    applyMatrix(matrix, rect.x1, rect.y1),
  ]
  const xs = points.map((point) => point[0])
  const ys = points.map((point) => point[1])
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
}
