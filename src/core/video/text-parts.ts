/**
 * Os textos e as partes do vídeo: cada texto é guardado no tempo do original, então ele acompanha sozinho a parte em
 * que foi colocado quando a ordem muda. Aqui fica de que parte ele é e a outra escolha da pessoa: deixá-lo no mesmo
 * momento do vídeo editado, sobre a parte que passar a tocar ali.
 */
import type { VideoText } from './text'
import { editedDuration, editedSpans, pieceLength, pieceOffsets, sourceSpan, type Piece } from './timeline'

/** Um texto em quase todo o vídeo não é de nenhuma parte. */
const EVERYWHERE = 0.9

/** Onde o texto aparece no vídeo editado: o maior dos trechos dele, ou `null` se nenhuma parte o mostra. */
export function textSpan(pieces: readonly Piece[], text: Pick<VideoText, 'start' | 'end'>): { start: number; end: number } | null {
  const spans = editedSpans(pieces, text)
  return spans.length === 0 ? null : spans.reduce((a, b) => (b.end - b.start - (a.end - a.start) > 1e-6 ? b : a))
}

/** A posição da parte de que o texto é (a que mais o mostra), ou `null`: fora do vídeo ou em quase todo ele. */
export function textPart(pieces: readonly Piece[], text: Pick<VideoText, 'start' | 'end'>): number | null {
  const spans = editedSpans(pieces, text)
  const shown = spans.reduce((sum, span) => sum + span.end - span.start, 0)
  if (shown <= 0 || shown > editedDuration(pieces) * EVERYWHERE) return null
  const offsets = pieceOffsets(pieces)
  let best = { index: 0, seconds: 0 }
  for (const [index, piece] of pieces.entries()) {
    const from = offsets[index] ?? 0
    const to = from + pieceLength(piece)
    const seconds = spans.reduce((sum, span) => sum + Math.max(0, Math.min(to, span.end) - Math.max(from, span.start)), 0)
    if (seconds > best.seconds + 1e-6) best = { index, seconds }
  }
  return best.index
}

/** Os textos que a ordem nova muda de momento: é sobre eles que se pergunta. */
export function movedTexts(texts: readonly VideoText[], before: readonly Piece[], after: readonly Piece[]): VideoText[] {
  return texts.filter((text) => {
    if (textPart(before, text) === null) return false
    const from = textSpan(before, text)
    const to = textSpan(after, text)
    return from !== null && to !== null && (Math.abs(from.start - to.start) > 0.01 || Math.abs(from.end - to.end) > 0.01)
  })
}

/** "Não levar": os mesmos momentos do vídeo editado, sobre as partes que agora tocam ali. */
export function keepTextTimes(texts: readonly VideoText[], before: readonly Piece[], after: readonly Piece[]): VideoText[] {
  const moved = new Set(movedTexts(texts, before, after).map((text) => text.id))
  return texts.map((text) => {
    const span = moved.has(text.id) ? textSpan(before, text) : null
    return span ? { ...text, ...sourceSpan(after, span.start, span.end, true) } : text
  })
}
