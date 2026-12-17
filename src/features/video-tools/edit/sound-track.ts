/** Editar vídeo: as medidas e o conteúdo das faixas de áudio da linha do tempo (o desenho fica em SoundTrack). */
import type { TimeRange } from '../../../core/audio/ranges'
import { musicRows, originalSoundSpans, type OriginalSoundSpan, type OriginalSoundState, type VideoMusic } from '../../../core/video/music'

/** A faixa "Áudio do vídeo": uma barra fina numa linha de 24 px. */
export const ORIGINAL_ROW = 24
export const ORIGINAL_BAR = 8

/** Cada linha da faixa dos áudios (o bloco tem 44 px, o alvo de toque do projeto), como a dos textos. */
export const MUSIC_ROW = 48
export const MUSIC_BLOCK = 44

const STATE_WORDS: Record<OriginalSoundState, string> = {
  removed: 'removido',
  silenced: 'silenciado',
  replaced: 'substituído',
  mixed: 'misturado com outro áudio',
}

/** O que a faixa mostra, já arrumado: os trechos do áudio do vídeo, os blocos dos áudios e a altura de tudo. */
export interface SoundTrackLayout {
  spans: OriginalSoundSpan[]
  blocks: { music: VideoMusic; start: number; end: number; row: number }[]
  height: number
}

/**
 * Arruma a faixa de um vídeo editado de `total` segundos. `silenced` são os trechos mudos já no vídeo editado.
 * Sem nada para mostrar (o áudio do vídeo como está e nenhum áudio adicionado), a faixa não ocupa espaço.
 */
export function soundTrackLayout(keep: boolean, silenced: readonly TimeRange[], music: readonly VideoMusic[], total: number): SoundTrackLayout {
  const spans = originalSoundSpans(keep, silenced, music, total)
  // Áudio que cai todo depois do fim do vídeo (cortado depois) não aparece: fica apenas no painel.
  const shown = music.map((item) => ({ music: item, start: item.start, end: Math.min(item.end, total) })).filter((block) => block.end - block.start > 0.01)
  const rows = musicRows(shown)
  const blocks = shown.map((block, index) => ({ ...block, row: rows[index] ?? 0 }))
  if (spans.length === 0 && blocks.length === 0) return { spans, blocks, height: 0 }
  const musicHeight = blocks.length > 0 ? (Math.max(...blocks.map((block) => block.row)) + 1) * MUSIC_ROW : 0
  return { spans, blocks, height: ORIGINAL_ROW + musicHeight + 4 }
}

/** "Áudio do vídeo: substituído em 1 trecho e silenciado em 2 trechos". */
export function originalLabel(spans: readonly OriginalSoundSpan[]): string {
  if (spans.some((span) => span.state === 'removed')) return 'Áudio do vídeo: removido'
  const parts = (['silenced', 'replaced', 'mixed'] as const).flatMap((state) => {
    const count = spans.filter((span) => span.state === state).length
    return count === 0 ? [] : [`${STATE_WORDS[state]} em ${count} ${count === 1 ? 'trecho' : 'trechos'}`]
  })
  if (parts.length === 0) return 'Áudio do vídeo: original em todo o vídeo'
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}`
  return `Áudio do vídeo: ${list}`
}
