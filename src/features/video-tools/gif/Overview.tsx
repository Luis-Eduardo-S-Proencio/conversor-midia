import type { PointerEvent } from 'react'
import { MAX_FILM_SECONDS, moveRange, rangeLength } from '../../../core/video/gif-range'
import type { TrimRange } from '../../../core/video/trim'
import { formatTime } from '../../../core/video/time'

interface OverviewProps {
  range: TrimRange
  duration: number
  onChange: (range: TrimRange) => void
  onHold: (time: number | null) => void
  disabled: boolean
}

/**
 * Só em vídeo longo, em que o filme mostra uma parte: o vídeo inteiro em uma linha fina, para ir direto a outro ponto.
 * Atalho para dedo e mouse; no teclado e no leitor de tela, os controles do filme já alcançam o vídeo todo.
 */
export function Overview({ range, duration, onChange, onHold, disabled }: OverviewProps) {
  if (duration <= MAX_FILM_SECONDS) return null

  function jump(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const time = ((event.clientX - box.left) / box.width) * duration
    const next = moveRange(range, time - rangeLength(range) / 2, duration)
    onChange(next)
    onHold(next.start)
  }
  const pressed = (event: PointerEvent<HTMLDivElement>) => event.currentTarget.hasPointerCapture(event.pointerId)

  return (
    <div className="flex items-center gap-3 text-xs text-fg-muted tabular-nums" aria-hidden="true">
      <span>0:00</span>
      <div
        data-overview=""
        className="relative h-6 flex-1 cursor-pointer touch-none pointer-coarse:h-9"
        onPointerDown={(event) => {
          if (disabled || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          jump(event)
        }}
        onPointerMove={(event) => {
          if (pressed(event)) jump(event)
        }}
        onLostPointerCapture={() => onHold(null)}
      >
        <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-surface-hover" />
        <span
          className="absolute top-1/2 h-3 min-w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
          style={{ left: `${((range.start + range.end) / 2 / duration) * 100}%`, width: `${(rangeLength(range) / duration) * 100}%` }}
        />
      </div>
      <span>{formatTime(duration).split(',')[0]}</span>
    </div>
  )
}
