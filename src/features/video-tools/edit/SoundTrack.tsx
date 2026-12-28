import { Music } from 'lucide-react'
import { Icon } from '../../../components/ui/Icon'
import { cx } from '../../../components/ui/cx'
import { musicEdgeLimits, type OriginalSoundState } from '../../../core/video/music'
import { formatTime } from '../../../core/video/time'
import { EdgeHandle, HANDLE_WIDTH } from './EdgeHandle'
import { MUSIC_BLOCK, MUSIC_ROW, ORIGINAL_BAR, ORIGINAL_ROW, originalLabel, type SoundTrackLayout } from './sound-track'

const STATE_COLORS: Record<OriginalSoundState, string> = {
  removed: 'bg-danger',
  silenced: 'bg-warning',
  replaced: 'bg-accent',
  mixed: 'bg-accent/45',
}

interface SoundTrackProps {
  layout: SoundTrackLayout
  /** Onde a faixa começa, na altura. */
  top: number
  /** Espaço antes do começo do vídeo (metade da largura da barra). */
  pad: number
  pixelsPerSecond: number
  /** Duração do vídeo editado. */
  total: number
  selectedId?: number
  onSelect: (id: number) => void
  onEdge: (id: number, edge: 'start' | 'end', value: number) => void
  /** Verdadeiro quando o clique fecha um arraste da barra com o mouse (não é um toque no bloco). */
  dragClick: () => boolean
  disabled: boolean
}

/**
 * As faixas de áudio embaixo da barra do vídeo: "Áudio do vídeo", onde o áudio original foi removido,
 * silenciado, substituído ou misturado, e "Áudios", um bloco por áudio adicionado (os que se sobrepõem ficam em
 * linhas diferentes). Tocar em um bloco abre o painel dele; as alças das pontas mudam o início e o fim.
 */
export function SoundTrack({ layout, top, pad, pixelsPerSecond, total, selectedId, onSelect, onEdge, dragClick, disabled }: SoundTrackProps) {
  if (layout.height === 0) return null
  const x = (time: number) => pad + time * pixelsPerSecond
  const musicTop = top + ORIGINAL_ROW
  const laneLabel = 'pointer-events-none absolute pr-5 text-right text-[11px] whitespace-nowrap text-fg-subtle'
  return (
    <>
      {/* Os nomes das faixas, no espaço antes do começo do vídeo (afastados para a alça do início não os cobrir). */}
      <span aria-hidden="true" className={laneLabel} style={{ right: `calc(100% - ${pad}px)`, top, lineHeight: `${ORIGINAL_ROW}px` }}>
        Áudio do vídeo
      </span>
      <div role="img" aria-label={originalLabel(layout.spans)} className="absolute overflow-hidden rounded-full bg-surface-3" style={{ left: pad, width: Math.max(2, total * pixelsPerSecond), top: top + (ORIGINAL_ROW - ORIGINAL_BAR) / 2, height: ORIGINAL_BAR }}>
        {layout.spans.map((span) => (
          <span
            key={`${span.state}-${span.start}`}
            data-state={span.state}
            className={cx('absolute inset-y-0 forced-colors:bg-[Highlight]', STATE_COLORS[span.state])}
            style={{ left: span.start * pixelsPerSecond, width: Math.max(2, (span.end - span.start) * pixelsPerSecond) }}
          />
        ))}
      </div>

      {layout.blocks.length > 0 && (
        <span aria-hidden="true" className={laneLabel} style={{ right: `calc(100% - ${pad}px)`, top: musicTop, lineHeight: `${MUSIC_BLOCK}px` }}>
          Áudios
        </span>
      )}
      {layout.blocks.map(({ music, start, end, row }) => {
        const selected = music.id === selectedId
        const blockTop = musicTop + row * MUSIC_ROW
        const width = Math.max(MUSIC_BLOCK, (end - start) * pixelsPerSecond)
        return (
          <div key={music.id}>
            <button
              type="button"
              aria-pressed={selected}
              // O nome começa pelo que está escrito no bloco (WCAG 2.5.3); o tempo vem depois.
              aria-label={`${music.name}, áudio de ${formatTime(music.start)} a ${formatTime(music.end)} do vídeo editado`}
              disabled={disabled}
              onClick={() => {
                if (!dragClick()) onSelect(music.id)
              }}
              className={cx(
                'absolute flex items-center gap-1.5 overflow-hidden rounded-md border px-2.5 text-left text-xs font-medium whitespace-nowrap outline-offset-[-2px] transition-colors duration-(--dur-2)',
                selected ? 'z-10 border-accent bg-accent-soft text-accent' : 'border-border-strong bg-surface-3 text-fg hover:pointer-fine:bg-surface-hover',
              )}
              style={{ left: x(start), top: blockTop, width, height: MUSIC_BLOCK }}
            >
              <Icon icon={Music} size="sm" />
              <span className="min-w-0 truncate">{music.name}</span>
            </button>
            {selected &&
              (['start', 'end'] as const).map((edge) => {
                const value = music[edge]
                return (
                  <EdgeHandle
                    key={edge}
                    side={edge === 'start' ? 'left' : 'right'}
                    label={`${edge === 'start' ? 'Início' : 'Fim'} do áudio`}
                    value={value}
                    valueText={`${formatTime(value)} do vídeo editado`}
                    limits={musicEdgeLimits(music, edge, total)}
                    left={x(start) + (edge === 'start' ? 0 : width) - HANDLE_WIDTH / 2}
                    top={blockTop}
                    height={MUSIC_BLOCK}
                    shape="pill"
                    pixelsPerSecond={pixelsPerSecond}
                    onChange={(next) => onEdge(music.id, edge, next)}
                    disabled={disabled}
                  />
                )
              })}
          </div>
        )
      })}
    </>
  )
}
