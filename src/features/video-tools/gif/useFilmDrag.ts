import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { moveEdge, moveRange, type FilmView } from '../../../core/video/gif-range'
import type { TrimField, TrimRange } from '../../../core/video/trim'
import { keyStep } from '../edit/settings'

/** O que se move: uma ponta, ou o trecho inteiro. */
export type FilmGrip = TrimField | 'move'

interface FilmDragOptions {
  range: TrimRange
  duration: number
  view: FilmView
  /** Moldura parada: o que anda é o filme, no sentido contrário. */
  sliding?: boolean
  onChange: (range: TrimRange) => void
  /** O ponto a mostrar parado durante o arraste; `null` ao soltar. */
  onHold: (time: number | null) => void
  disabled: boolean
}

/** Arrastar (dedo ou mouse) e as teclas do trecho no filme. O elemento que recebe os eventos marca as peças com `data-grip`. */
export function useFilmDrag({ range, duration, view, sliding = false, onChange, onHold, disabled }: FilmDragOptions) {
  const surface = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; grip: FilmGrip; x: number; range: TrimRange; secondsPerPixel: number } | null>(null)

  const moved = (from: TrimRange, grip: FilmGrip, seconds: number) => (grip === 'move' ? moveRange(from, from.start + seconds, duration) : moveEdge(from, grip, from[grip] + seconds, duration))

  // Sem isto, o Chrome do Android engole o toque seguinte a um arraste.
  useEffect(() => {
    const element = surface.current
    if (!element) return
    const hold = (event: TouchEvent) => {
      if (drag.current && event.cancelable) event.preventDefault()
    }
    element.addEventListener('touchmove', hold, { passive: false })
    return () => element.removeEventListener('touchmove', hold)
  }, [])

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || drag.current || event.button !== 0) return
    const element = event.currentTarget
    const box = element.getBoundingClientRect()
    const picked = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-grip]') : null
    const grip = (picked?.dataset.grip as FilmGrip | undefined) ?? 'move'
    let current = range
    // Um toque fora do trecho o traz para baixo do dedo.
    if (!picked && !sliding) {
      const time = view.from + ((event.clientX - box.left) / box.width) * view.span
      current = moveRange(range, time - (range.end - range.start) / 2, duration)
      onChange(current)
    }
    event.preventDefault()
    // Quem continua pelo teclado parte da peça tocada; o meio do trecho não tem controle próprio, e vai ao início.
    const control = picked?.matches('[role="slider"]') ? picked : element.querySelector<HTMLElement>('[role="slider"]')
    control?.focus({ preventScroll: true })
    element.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, grip, x: event.clientX, range: current, secondsPerPixel: ((sliding ? -1 : 1) * view.span) / box.width }
    onHold(grip === 'end' ? current.end : current.start)
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current
    if (!active || active.id !== event.pointerId) return
    const next = moved(active.range, active.grip, (event.clientX - active.x) * active.secondsPerPixel)
    onChange(next)
    onHold(active.grip === 'end' ? next.end : next.start)
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return
    drag.current = null
    onHold(null)
  }

  /** Setas: 0,1 s (com Shift, 1 s); Page Up e Page Down, 10 s; Home e End, as pontas do vídeo. */
  const handleKeyDown = (grip: FilmGrip) => (event: KeyboardEvent<HTMLElement>) => {
    const step = keyStep(event.shiftKey)
    const seconds: Partial<Record<string, number>> = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step, PageDown: -10, PageUp: 10, Home: -duration, End: duration }
    const by = seconds[event.key]
    if (by === undefined || disabled) return
    event.preventDefault()
    onChange(moved(range, grip, by))
  }

  return {
    surface: { ref: surface, onPointerDown: handlePointerDown, onPointerMove: handlePointerMove, onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish },
    handleKeyDown,
  }
}
