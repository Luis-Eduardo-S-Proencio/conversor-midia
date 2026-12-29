import { useState, type Ref } from 'react'
import { rangeLength, steadyView, type FilmView } from '../../../core/video/gif-range'
import { MAX_GIF_SECONDS } from '../../../core/video/gif'
import { formatTime } from '../../../core/video/time'
import { MIN_TRIM_SECONDS, type TrimField, type TrimRange } from '../../../core/video/trim'
import { cx } from '../../../components/ui/cx'
import type { Thumbnails } from '../edit/settings'
import { Film } from './Film'
import { Playhead } from './Playhead'
import { useFilmDrag } from './useFilmDrag'

export interface FilmControlProps {
  sheet?: Thumbnails
  range: TrimRange
  duration: number
  onChange: (range: TrimRange) => void
  onHold: (time: number | null) => void
  /** O ponto mostrado parado: a linha do tempo some enquanto a pessoa arrasta. */
  held: boolean
  playhead: Ref<HTMLSpanElement>
  disabled: boolean
  className?: string
}

const EDGE_LABELS: Record<TrimField, string> = { start: 'Início do trecho', end: 'Fim do trecho' }

/** O filme com as duas pontas para puxar; o meio leva o trecho inteiro. */
export function RangeFilm({ sheet, range, duration, onChange, onHold, held, playhead, disabled, className }: FilmControlProps) {
  // Começa com o trecho no meio; depois, só anda quando ele sairia da vista.
  const [from, setFrom] = useState(() => steadyView(-duration, range, duration).from)
  const view: FilmView = steadyView(from, range, duration)
  if (view.from !== from) setFrom(view.from)

  const { surface, handleKeyDown } = useFilmDrag({ range, duration, view, onChange, onHold, disabled })
  const share = (time: number) => `${(time / view.span) * 100}%`
  const limits: Record<TrimField, [number, number]> = {
    start: [Math.max(0, range.end - MAX_GIF_SECONDS), Math.max(0, range.end - MIN_TRIM_SECONDS)],
    end: [range.start + MIN_TRIM_SECONDS, Math.min(duration, range.start + MAX_GIF_SECONDS)],
  }

  return (
    // As pontas ficam para fora do trecho: a sobra dos lados é o lugar delas quando ele encosta na borda.
    <div className={cx('px-5', className)}>
      <div {...surface} className={cx('relative h-full cursor-pointer touch-none select-none', disabled && 'opacity-60')}>
        <Film sheet={sheet} view={view} duration={duration} className="h-full" />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 bg-bg/70" style={{ width: share(range.start - view.from) }} />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 bg-bg/70" style={{ width: share(view.from + view.span - range.end) }} />
        <span data-grip="move" className="absolute -inset-y-0.75 cursor-grab border-y-3 border-accent active:cursor-grabbing" style={{ left: share(range.start - view.from), width: share(rangeLength(range)) }}>
          {(['start', 'end'] as const).map((edge) => (
            <span
              key={edge}
              data-grip={edge}
              role="slider"
              tabIndex={disabled ? -1 : 0}
              aria-label={EDGE_LABELS[edge]}
              aria-valuemin={limits[edge][0]}
              aria-valuemax={limits[edge][1]}
              aria-valuenow={range[edge]}
              aria-valuetext={formatTime(range[edge])}
              aria-disabled={disabled || undefined}
              onKeyDown={handleKeyDown(edge)}
              className={cx(
                // A área de toque passa da alça para o lado de fora, sem cobrir o meio de um trecho curto.
                "absolute -inset-y-0.75 grid w-5 cursor-ew-resize place-items-center bg-accent before:absolute before:-inset-y-1.5 before:content-['']",
                edge === 'start' ? 'right-full rounded-l-md before:-right-1 before:-left-5' : 'left-full rounded-r-md before:-right-5 before:-left-1',
              )}
            >
              <span className="h-5 w-0.75 rounded-full bg-on-accent" />
            </span>
          ))}
        </span>
        <Playhead ref={playhead} view={view} hidden={held} />
      </div>
    </div>
  )
}
