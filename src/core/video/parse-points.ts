/** Tempos escritos pela pessoa ("1:05", "90", "1:02:03,5"), em segundos. */

export function parseSeconds(text: string): number | null {
  const match = /^(?:(?:(\d+):)?(\d{1,2}):)?(\d+(?:[.,]\d+)?)$/.exec(text.trim())
  if (!match) return null
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number((match[3] ?? '0').replace(',', '.'))
}

export type PointsResult = { ok: true; points: number[] } | { ok: false; message: string }

/** Vários tempos, separados por ponto e vírgula, espaço ou linha, dentro da duração. */
export function parsePoints(text: string, duration: number): PointsResult {
  const points: number[] = []
  for (const part of text.split(/[;\s]+/)) {
    if (part === '') continue
    const seconds = parseSeconds(part)
    if (seconds === null) return { ok: false, message: `"${part}" não é um tempo. Use como 1:30 ou 90.` }
    if (seconds <= 0 || seconds >= duration) return { ok: false, message: `${part} fica fora da duração do arquivo.` }
    points.push(seconds)
  }
  return points.length === 0 ? { ok: false, message: 'Escreva pelo menos um tempo, como 1:30.' } : { ok: true, points: [...new Set(points)].toSorted((a, b) => a - b) }
}

export type RangesResult = { ok: true; ranges: Array<{ start: number; end: number }> } | { ok: false; message: string }

/** Vários trechos ("0:10-0:15; 1:00-1:02"), dentro da duração. */
export function parseTimeRanges(text: string, duration: number): RangesResult {
  const ranges: Array<{ start: number; end: number }> = []
  for (const part of text.split(/[;\n]+/)) {
    if (part.trim() === '') continue
    const [from = '', to = ''] = part.split(/-|–|\ba\b|até/)
    const start = parseSeconds(from)
    const end = parseSeconds(to)
    if (start === null || end === null) return { ok: false, message: `"${part.trim()}" não é um trecho. Use como 0:10-0:15.` }
    if (end <= start || start >= duration) return { ok: false, message: `O trecho ${part.trim()} não está dentro do arquivo.` }
    ranges.push({ start, end: Math.min(end, duration) })
  }
  return ranges.length === 0 ? { ok: false, message: 'Escreva pelo menos um trecho, como 0:10-0:15.' } : { ok: true, ranges: ranges.toSorted((a, b) => a.start - b.start) }
}

/** Partes iguais de `every` segundos. */
export function everySeconds(duration: number, every: number): number[] {
  const points: number[] = []
  for (let at = every; at < duration - 0.05; at += every) points.push(Math.round(at * 1000) / 1000)
  return points
}
