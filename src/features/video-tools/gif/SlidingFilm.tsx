import { FRAME_MARGIN, rangeLength, slidingView } from '../../../core/video/gif-range'
import { formatTime } from '../../../core/video/time'
import { cx } from '../../../components/ui/cx'
import { Film } from './Film'
import { Playhead } from './Playhead'
import type { FilmControlProps } from './RangeFilm'
import { useFilmDrag } from './useFilmDrag'

const side = `${FRAME_MARGIN * 100}%`

/** A moldura fica parada, do tamanho da duração escolhida, e o filme corre por baixo dela. */
export function SlidingFilm({ sheet, range, duration, onChange, onHold, held, playhead, disabled, className }: FilmControlProps) {
  const view = slidingView(range)
  const { surface, handleKeyDown } = useFilmDrag({ range, duration, view, sliding: true, onChange, onHold, disabled })
  return (
    <div {...surface} className={cx('relative cursor-grab touch-none overflow-hidden rounded-md select-none active:cursor-grabbing', disabled && 'opacity-60', className)}>
      <Film sheet={sheet} view={view} duration={duration} className="h-full" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 bg-bg/65" style={{ width: side }} />
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 bg-bg/65" style={{ width: side }} />
      <span
        data-grip="move"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Posição do trecho no vídeo"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, duration - rangeLength(range))}
        aria-valuenow={range.start}
        aria-valuetext={`De ${formatTime(range.start)} a ${formatTime(range.end)}`}
        aria-disabled={disabled || undefined}
        onKeyDown={handleKeyDown('move')}
        className="absolute inset-y-0 rounded-md border-3 border-accent -outline-offset-2"
        style={{ insetInline: side }}
      />
      <Playhead ref={playhead} view={view} hidden={held} />
    </div>
  )
}
