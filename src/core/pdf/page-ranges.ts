/** Páginas escritas pela pessoa: "1-3, 5, 8-" (a partir de 1; "8-" vai até o fim). */

export type RangesResult = { ok: true; ranges: number[][] } | { ok: false; message: string }

const EXAMPLE = 'Use números e intervalos, como 1-3, 5, 8-.'

/** Cada trecho separado por vírgula vira uma lista de páginas. */
export function parseRanges(text: string, total: number): RangesResult {
  const ranges: number[][] = []
  for (const part of text.split(/[,;]/)) {
    const trimmed = part.trim()
    if (trimmed === '') continue
    const match = /^(\d+)?\s*(-|–|a|até)?\s*(\d+)?$/i.exec(trimmed)
    if (!match || (match[1] === undefined && match[3] === undefined)) return { ok: false, message: `"${trimmed}" não é uma página nem um intervalo. ${EXAMPLE}` }
    const dash = match[2] !== undefined
    const start = match[1] === undefined ? 1 : Number(match[1])
    const end = match[3] !== undefined ? Number(match[3]) : dash ? total : start
    if (start < 1 || end < 1 || start > total || end > total) return { ok: false, message: `Este PDF tem páginas de 1 a ${total}: "${trimmed}" está fora desse intervalo.` }
    const step = start <= end ? 1 : -1
    ranges.push(Array.from({ length: Math.abs(end - start) + 1 }, (_, index) => start + index * step))
  }
  return ranges.length === 0 ? { ok: false, message: `Informe as páginas. ${EXAMPLE}` } : { ok: true, ranges }
}

/** Todas as páginas pedidas, sem repetir, na ordem escrita. Vazio = todas. */
export function parsePages(text: string, total: number): { ok: true; pages: number[] } | { ok: false; message: string } {
  if (text.trim() === '') return { ok: true, pages: Array.from({ length: total }, (_, index) => index + 1) }
  const result = parseRanges(text, total)
  return result.ok ? { ok: true, pages: [...new Set(result.ranges.flat())] } : result
}

/** De volta a texto: [1,2,3,5] → "1-3, 5". */
export function formatPages(pages: readonly number[]): string {
  const sorted = [...new Set(pages)].toSorted((a, b) => a - b)
  const parts: string[] = []
  for (let index = 0; index < sorted.length; index += 1) {
    const start = sorted[index] ?? 0
    let end = start
    while (sorted[index + 1] === end + 1) {
      end += 1
      index += 1
    }
    parts.push(start === end ? `${start}` : `${start}-${end}`)
  }
  return parts.join(', ')
}

/** "páginas 1 a 3", "página 5", "páginas 1, 3 e 4": as posições de um arquivo da divisão. */
export function positionsText(positions: readonly number[]): string {
  const parts = formatPages(positions).split(', ').map((part) => part.replace('-', ' a '))
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}` : (parts[0] ?? '')
  return `${positions.length === 1 ? 'página' : 'páginas'} ${text}`
}
