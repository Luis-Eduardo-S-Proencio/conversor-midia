/** Marcadores de lista desenhados ou afastados do texto: ficam junto da linha deles. */
import type { Rect } from './geometry'
import { groupByBaseline, segmentText, type Segment, type Span } from './lines'
import { parseMarker } from './markers'

/**
 * Bolinha desenhada à esquerda do começo de uma linha: vira o marcador "•" escrito. As outras (pontos de um
 * gráfico, botões de rádio) ficam de fora.
 */
export function withDrawnBullets(spans: Span[], dots: readonly Rect[]): Span[] {
  const bullets = dots.flatMap((dot): Span[] => {
    const middle = (dot.y0 + dot.y1) / 2
    const line = spans.filter((span) => middle < span.y && middle > span.y - span.style.size * 0.75)
    const first = line.reduce<Span | null>((best, span) => (!best || span.x0 < best.x0 ? span : best), null)
    const next = line.filter((span) => span.x0 > dot.x1).reduce<Span | null>((best, span) => (!best || span.x0 < best.x0 ? span : best), null)
    if (!first || !next || next.x0 - dot.x1 > next.style.size * 3) return []
    // Com texto logo antes, não é o começo da linha (a não ser que esteja em outra coluna).
    if (line.some((span) => span.x1 <= dot.x0 + 1 && dot.x0 - span.x1 < next.style.size * 2)) return []
    return [{ ...next, text: '•', x0: dot.x0, x1: dot.x1, xs: [dot.x0], style: { ...next.style, bold: false, italic: false } }]
  })
  return [...spans, ...bullets]
}

/** "•" ou "1." separado do texto por um vão grande: juntos, para não parecerem uma coluna. */
export function joinMarkers(segments: Segment[]): Segment[] {
  const result: Segment[] = []
  for (const row of groupByBaseline(segments, (segment) => segment.size)) {
    for (let index = 0; index < row.length; index += 1) {
      const segment = row[index]
      const next = row[index + 1]
      if (!segment) continue
      const marker = segment.spans.length === 1 && parseMarker(segmentText(segment))
      if (marker && next && next.x0 - segment.x1 < next.size * 4.5) {
        row[index + 1] = {
          ...next,
          spans: [...segment.spans, ...next.spans],
          x0: segment.x0,
          y0: Math.min(segment.y0, next.y0),
          y1: Math.max(segment.y1, next.y1),
        }
        continue
      }
      result.push(segment)
    }
  }
  return result
}
