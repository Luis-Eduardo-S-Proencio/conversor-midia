/** Trechos de tempo, em segundos. Funções puras: cada uma devolve uma lista nova, em ordem e sem sobras. */

export interface TimeRange {
  start: number
  end: number
}

/** Um trecho menor que isto não se ouve: é sobra de arredondamento. */
export const MIN_RANGE = 0.005

const length = ({ start, end }: TimeRange) => end - start

export const totalLength = (ranges: readonly TimeRange[]): number => ranges.reduce((sum, range) => sum + length(range), 0)

/** Em ordem, dentro de 0 e `duration`, com os encostados e os sobrepostos juntos. */
export function tidyRanges(ranges: readonly TimeRange[], duration: number): TimeRange[] {
  const result: TimeRange[] = []
  const inside = ranges.map(({ start, end }) => ({ start: Math.max(0, start), end: Math.min(duration, end) })).filter((range) => length(range) >= MIN_RANGE)
  for (const range of inside.toSorted((a, b) => a.start - b.start)) {
    const last = result.at(-1)
    if (last && range.start - last.end < MIN_RANGE) last.end = Math.max(last.end, range.end)
    else result.push({ ...range })
  }
  return result
}

/** O que sobra de 0 a `duration` fora dos trechos. */
export function outside(ranges: readonly TimeRange[], duration: number): TimeRange[] {
  const result: TimeRange[] = []
  let from = 0
  for (const { start, end } of tidyRanges(ranges, duration)) {
    result.push({ start: from, end: start })
    from = end
  }
  result.push({ start: from, end: duration })
  return result.filter((range) => length(range) >= MIN_RANGE)
}

/** A parte dos trechos que fica entre `start` e `end`. */
export function within(ranges: readonly TimeRange[], { start, end }: TimeRange): TimeRange[] {
  return ranges.map((range) => ({ start: Math.max(range.start, start), end: Math.min(range.end, end) })).filter((range) => length(range) >= MIN_RANGE)
}

export const addRange = (ranges: readonly TimeRange[], range: TimeRange, duration: number): TimeRange[] => tidyRanges([...ranges, range], duration)

/** Tira o trecho da lista, partindo o que ele atravessa. */
export function takeRange(ranges: readonly TimeRange[], { start, end }: TimeRange, duration: number): TimeRange[] {
  const parts = ranges.flatMap((range) => [
    { start: range.start, end: Math.min(range.end, start) },
    { start: Math.max(range.start, end), end: range.end },
  ])
  return tidyRanges(parts, duration)
}

/**
 * Os trechos em fila viram um som só; devolve a parte deles que fica entre `from` e `to` desse som. As posições
 * devolvidas são as de antes da fila.
 */
export function slice(pieces: readonly TimeRange[], from: number, to: number): TimeRange[] {
  const result: TimeRange[] = []
  let at = 0
  for (const piece of pieces) {
    const size = length(piece)
    const start = piece.start + Math.max(0, from - at)
    const end = piece.start + Math.min(size, to - at)
    if (end - start >= MIN_RANGE) result.push({ start, end })
    at += size
  }
  return result
}

/** Em que ponto dos trechos em fila cai uma posição de antes da fila; fora deles, o começo do próximo. */
export function queuedAt(pieces: readonly TimeRange[], time: number): number {
  let at = 0
  for (const piece of pieces) {
    if (time < piece.start) return at
    if (time <= piece.end) return at + time - piece.start
    at += length(piece)
  }
  return at
}

/** O contrário: a posição de antes da fila, para um ponto dela. */
export function unqueuedAt(pieces: readonly TimeRange[], queued: number): number {
  let at = 0
  for (const piece of pieces) {
    if (queued < at + length(piece)) return piece.start + Math.max(0, queued - at)
    at += length(piece)
  }
  return pieces.at(-1)?.end ?? 0
}
