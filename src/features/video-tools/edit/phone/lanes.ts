import type { TimeRange } from '../../../../core/audio/ranges'
import { musicRows, type VideoMusic } from '../../../../core/video/music'
import { laneRows, type VideoText } from '../../../../core/video/text'
import { textSpan } from '../../../../core/video/text-parts'
import { formatTime } from '../../../../core/video/time'
import { editedDuration, editedSpans, type Piece } from '../../../../core/video/timeline'

/** Cada linha de textos e de músicas da barra do celular, em px: a altura inteira é a área de tocar; o bloco que se vê tem 34. */
export const LANE_HEIGHT = 44

/** O que está escolhido no celular: sempre uma coisa só. */
export interface Picked {
  kind: 'video' | 'text' | 'music'
  id: number
}

/** Um texto ou uma música na barra, em tempo do vídeo editado. */
export interface LaneBlock extends TimeRange {
  kind: 'text' | 'music'
  id: number
  name: string
  /** Para o leitor de tela: o nome e quando aparece. */
  label: string
  row: number
  /** Os outros momentos em que o mesmo texto aparece (as partes trocaram de ordem no meio dele). */
  others: readonly TimeRange[]
}

/** Os blocos da barra: primeiro as linhas dos textos, depois as das músicas, sem um por cima do outro. */
export function laneBlocks(pieces: readonly Piece[], texts: readonly VideoText[], music: readonly VideoMusic[]): LaneBlock[] {
  const total = editedDuration(pieces)
  const shown = texts
    .flatMap((text) => {
      const main = textSpan(pieces, text)
      const spans = editedSpans(pieces, text)
      const [first, last] = [spans[0], spans.at(-1)]
      return main && first && last && main.end - main.start > 0.01 ? [{ text, main, start: first.start, end: last.end, others: spans.filter((span) => Math.abs(span.start - main.start) > 1e-6) }] : []
    })
    .toSorted((a, b) => a.start - b.start)
  const rows = laneRows(shown)
  const textBlocks = shown.map(({ text, main, others }, index): LaneBlock => {
    const name = text.text.trim() || 'sem texto'
    return { kind: 'text', id: text.id, name, label: `${name}, texto de ${formatTime(text.start)} a ${formatTime(text.end)} do vídeo original`, row: rows[index] ?? 0, others, ...main }
  })
  const firstMusicRow = Math.max(1, ...textBlocks.map((block) => block.row + 1))
  const heard = music.filter((item) => item.start < total - 0.01).map((item) => ({ item, start: item.start, end: Math.min(item.end, total) }))
  const heardRows = musicRows(heard)
  return [
    ...textBlocks,
    ...heard.map(({ item, start, end }, index): LaneBlock => ({ kind: 'music', id: item.id, name: item.name, label: `${item.name}, áudio de ${formatTime(item.start)} a ${formatTime(item.end)} do vídeo editado`, row: firstMusicRow + (heardRows[index] ?? 0), others: [], start, end })),
  ]
}

/** Um toque curto da vibração, onde o aparelho tem. */
export const buzz = () => void navigator.vibrate?.(12)

/** "2,5 s": quanto dura, com uma casa. */
export const seconds = (value: number) => `${(Math.round(value * 10) / 10).toLocaleString('pt-BR')} s`

/** Os níveis de zoom da barra, em px por segundo. */
export const PHONE_ZOOM = { min: 12, max: 140, step: 1.4 } as const
