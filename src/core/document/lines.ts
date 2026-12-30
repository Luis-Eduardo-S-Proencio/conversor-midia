/** Dos pedaços de texto às linhas: sobrescritos, sublinhados, links, trechos (segmentos) e linhas. */
import { heaviest, overlap, type Rect } from './geometry'
import type { LinkArea, Rule, TextRun } from './page-content'
import { WORD_GAP } from './read-page'

/** Pedaço de texto com o que se descobre em volta dele. */
export interface Span extends TextRun {
  underline?: boolean
  strike?: boolean
  vertical?: 'super' | 'sub'
  link?: string
  /** Fundo do texto (tarja), em "RRGGBB". */
  shade?: string
  /** A faixa pintada que dá esse fundo: de margem a margem, o fundo é do parágrafo inteiro. */
  band?: Rect
}

/** Trecho sem vãos grandes: palavras seguidas na mesma linha de base. */
export interface Segment extends Rect {
  y: number
  size: number
  spans: Span[]
}

/** Linha de texto: um ou mais trechos na mesma altura; entre trechos, uma tabulação. */
export interface Line extends Rect {
  y: number
  size: number
  segments: Segment[]
}

/** Vão que separa trechos, em frações do tamanho da letra (menor que o vão entre colunas). */
const SEGMENT_GAP = 1

const ASCENT = 0.78
const DESCENT = 0.22

export const spanRect = (span: TextRun): Rect => ({ x0: span.x0, x1: span.x1, y0: span.y - span.style.size * ASCENT, y1: span.y + span.style.size * DESCENT })

/** Divide o pedaço no caractere `index`, sem deixar espaços nas pontas. */
export function splitSpan(span: Span, index: number): [Span | null, Span | null] {
  const left = span.text.slice(0, index).trimEnd()
  const rest = span.text.slice(index)
  const right = rest.trimStart()
  const rightStart = index + (rest.length - right.length)
  const leftEnd = span.xs[left.length] ?? span.x1
  return [
    left === '' ? null : { ...span, text: left, xs: span.xs.slice(0, left.length), x1: leftEnd },
    right === '' ? null : { ...span, text: right, xs: span.xs.slice(rightStart), x0: span.xs[rightStart] ?? span.x0 },
  ]
}

/** Divide o pedaço em cada limite vertical que ele atravessa (bordas de células). */
export function splitSpanAt(span: Span, limits: readonly number[]): Span[] {
  const pieces: Span[] = []
  let rest: Span | null = span
  for (const limit of limits) {
    if (!rest || limit <= rest.x0 + 1 || limit >= rest.x1 - 1) continue
    // O caractere pertence ao lado em que está o centro dele.
    const current: Span = rest
    const index = current.xs.findIndex((x, at) => (x + (current.xs[at + 1] ?? current.x1)) / 2 > limit)
    if (index <= 0) continue
    const [left, right] = splitSpan(current, index)
    if (left) pieces.push(left)
    rest = right
  }
  if (rest) pieces.push(rest)
  return pieces
}

/**
 * Letra menor, encostada numa maior e um pouco acima (ou abaixo): sobrescrito (ou subscrito). Passa a
 * ter a linha de base da vizinha.
 */
export function attachScripts(spans: Span[]): Span[] {
  const sorted = spans.toSorted((a, b) => a.x0 - b.x0)
  return sorted.map((span) => {
    const base = sorted.find((other) => {
      if (other === span || other.style.size * 0.87 < span.style.size) return false
      const rise = (other.y - span.y) / other.style.size
      if (!((rise > 0.12 && rise < 0.7) || (rise < -0.06 && rise > -0.4))) return false
      const gap = span.x0 >= other.x1 - other.style.size * 0.3 ? span.x0 - other.x1 : other.x0 - span.x1
      return gap < other.style.size * 0.3 && gap > -other.style.size * 0.35
    })
    if (!base) return span
    const vertical = base.y > span.y ? ('super' as const) : ('sub' as const)
    // O Word já reduz o sobrescrito: o tamanho guardado é o da linha.
    return { ...span, y: base.y, vertical, style: { ...span.style, size: base.style.size } }
  })
}

/** Linha de base que o filete acompanha, e se ele sublinha ou risca o texto. */
function ruleRole(rule: Rule, span: Span): 'underline' | 'strike' | null {
  const offset = (rule.y0 - span.y) / span.style.size
  if (rule.thickness > span.style.size * 0.18) return null
  if (offset > -0.02 && offset < 0.32) return 'underline'
  if (offset < -0.14 && offset > -0.5) return 'strike'
  return null
}

/** Aplica a marca só na parte do pedaço que está sobre o filete. */
function markUnder(span: Span, rule: Rule, role: 'underline' | 'strike'): Span[] {
  const marked = { ...span, [role]: true }
  // O filete cobre tudo, com a folga do arredondamento: nada a dividir.
  if (rule.x0 <= span.x0 + 0.5 && rule.x1 >= span.x1 - 0.5) return [marked]
  const result: Span[] = []
  for (const piece of splitSpanAt(span, [rule.x0, rule.x1])) {
    const inside = overlap(piece.x0, piece.x1, rule.x0, rule.x1) >= (piece.x1 - piece.x0) * 0.6
    result.push(inside ? { ...piece, [role]: true } : piece)
  }
  return result
}

/**
 * Filetes sob (ou sobre) o texto viram sublinhado (ou tachado), e deixam de ser linhas soltas. O filete
 * precisa estar quase todo coberto por texto: um traço longo com um nome em cima é linha de assinatura.
 */
export function applyUnderlines(spans: Span[], rules: readonly Rule[]): { spans: Span[]; rules: Rule[] } {
  let current = spans
  const left: Rule[] = []
  for (const rule of rules) {
    if (!rule.horizontal) {
      left.push(rule)
      continue
    }
    const touched = current.filter((span) => ruleRole(rule, span) !== null && overlap(span.x0, span.x1, rule.x0, rule.x1) > span.style.size * 0.2)
    const covered = touched.reduce((sum, span) => sum + overlap(span.x0, span.x1, rule.x0, rule.x1), 0)
    // Espaços entre pedaços contam como cobertos: por isso 70%, e não 100%.
    if (touched.length === 0 || covered < (rule.x1 - rule.x0) * 0.7) {
      left.push(rule)
      continue
    }
    const set = new Set(touched)
    current = current.flatMap((span) => {
      const role = set.has(span) ? ruleRole(rule, span) : null
      return role ? markUnder(span, rule, role) : [span]
    })
  }
  return { spans: current, rules: left }
}

/** Pedaços da mesma linha reta, um depois do outro (borda desenhada célula por célula): um filete só. */
export function mergeRules(rules: readonly Rule[]): Rule[] {
  const result: Rule[] = []
  for (const rule of rules.toSorted((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) {
    const last = result.findLast((other) => other.horizontal && rule.horizontal && Math.abs(other.y0 - rule.y0) < 0.8 && other.color === rule.color && rule.x0 - other.x1 < 2.5 && rule.x1 > other.x1 - 0.1 && rule.x0 >= other.x0)
    if (last) last.x1 = Math.max(last.x1, rule.x1)
    else result.push({ ...rule })
  }
  return result
}

/** Áreas de link do PDF: o texto embaixo delas ganha o endereço. */
export function applyLinks(spans: Span[], links: readonly LinkArea[]): Span[] {
  if (links.length === 0) return spans
  return spans.flatMap((span) => {
    const link = links.find((area) => span.y >= area.y0 && span.y - span.style.size * 0.3 <= area.y1 && overlap(span.x0, span.x1, area.x0, area.x1) > span.style.size * 0.3)
    if (!link) return [span]
    return splitSpanAt(span, [link.x0, link.x1]).map((piece) =>
      overlap(piece.x0, piece.x1, link.x0, link.x1) >= (piece.x1 - piece.x0) * 0.6 ? { ...piece, link: link.url } : piece,
    )
  })
}

const dominantSize = (spans: readonly Span[]) => heaviest(spans.filter((span) => !span.vertical).map((span) => [span.style.size, span.text.length] as const), spans[0]?.style.size ?? 10)

export function makeSegment(spans: Span[]): Segment {
  const size = dominantSize(spans)
  const y = spans.find((span) => span.style.size === size)?.y ?? spans[0]?.y ?? 0
  return {
    spans,
    size,
    y,
    x0: Math.min(...spans.map((span) => span.x0)),
    x1: Math.max(...spans.map((span) => span.x1)),
    y0: Math.min(...spans.map((span) => span.y - span.style.size * ASCENT)),
    y1: Math.max(...spans.map((span) => span.y + span.style.size * DESCENT)),
  }
}

/** Agrupa pelo que está na mesma linha de base (tolerância proporcional à letra menor). */
export function groupByBaseline<T extends { y: number; x0: number }>(items: readonly T[], sizeOf: (item: T) => number): T[][] {
  const rows: Array<{ y: number; size: number; items: T[] }> = []
  for (const item of items.toSorted((a, b) => a.y - b.y)) {
    const row = rows.at(-1)
    const size = sizeOf(item)
    if (row && item.y - row.y <= Math.max(1, Math.min(row.size, size) * 0.28)) {
      row.items.push(item)
      row.size = Math.max(row.size, size)
    } else rows.push({ y: item.y, size, items: [item] })
  }
  return rows.map((row) => row.items.toSorted((a, b) => a.x0 - b.x0))
}

/** Junta pedaços vizinhos em trechos: só um vão grande separa. */
export function buildSegments(spans: readonly Span[]): Segment[] {
  const segments: Segment[] = []
  for (const row of groupByBaseline(spans, (span) => span.style.size)) {
    let current: Span[] = []
    let right = 0
    for (const span of row) {
      const size = Math.max(span.style.size, current.at(-1)?.style.size ?? 0)
      if (current.length > 0 && span.x0 - right > size * SEGMENT_GAP) {
        segments.push(makeSegment(current))
        current = []
      }
      right = current.length === 0 ? span.x1 : Math.max(right, span.x1)
      current.push(span)
    }
    if (current.length > 0) segments.push(makeSegment(current))
  }
  return segments
}

export function makeLine(segments: Segment[]): Line {
  const main = segments.reduce((best, segment) => (segment.x1 - segment.x0 > best.x1 - best.x0 ? segment : best))
  return {
    segments,
    y: main.y,
    size: main.size,
    x0: Math.min(...segments.map((segment) => segment.x0)),
    x1: Math.max(...segments.map((segment) => segment.x1)),
    y0: Math.min(...segments.map((segment) => segment.y0)),
    y1: Math.max(...segments.map((segment) => segment.y1)),
  }
}

export const buildLines = (segments: readonly Segment[]): Line[] => groupByBaseline(segments, (segment) => segment.size).map(makeLine)

export const lineSpans = (line: Line): Span[] => line.segments.flatMap((segment) => segment.spans)

/** Precisa de espaço entre dois pedaços vizinhos? */
export function needsSpace(left: Span, right: Span): boolean {
  const size = Math.min(left.style.size, right.style.size)
  // O número que abre a nota é só um pouco afastado do texto dela.
  if (left.note?.self) return right.x0 - left.x1 > size * 0.1
  return right.x0 - left.x1 > size * (right.vertical || left.vertical ? 0.22 : WORD_GAP * 0.8)
}

/** Texto do trecho, com espaços onde há vão. */
export function segmentText(segment: Segment): string {
  let text = ''
  let previous: Span | undefined
  for (const span of segment.spans) {
    text += previous && needsSpace(previous, span) ? ` ${span.text}` : span.text
    previous = span
  }
  return text
}

export const lineText = (line: Line): string => line.segments.map(segmentText).join('\t')

/** Largura da primeira palavra da linha. */
export function firstWordWidth(line: Line): number {
  const [segment] = line.segments
  if (!segment) return 0
  let end = segment.x0
  let previous: Span | undefined
  for (const span of segment.spans) {
    if (previous && needsSpace(previous, span)) break
    const space = span.text.indexOf(' ')
    if (space >= 0) return (span.xs[space] ?? span.x1) - segment.x0
    end = span.x1
    previous = span
  }
  return end - segment.x0
}
