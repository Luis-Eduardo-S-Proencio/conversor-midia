import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { IconButton } from '../../../components/ui/Button'
import { cx } from '../../../components/ui/cx'
import { Icon } from '../../../components/ui/Icon'
import { peakBars, type Levels } from '../../../core/audio/levels'
import type { TimeRange } from '../../../core/audio/ranges'
import { formatDuration, formatTime } from '../../../core/video/time'

interface SoundStageProps {
  /** Nome do som, para o leitor de tela. */
  label: string
  /** Tempo e trecho marcado, em cima da onda. */
  info: ReactNode
  duration: number
  levels: Levels | null
  /** O que está sendo medido, no lugar da onda que ainda não existe. */
  status: string | null
  /** Tirado pela pessoa. */
  cuts: readonly TimeRange[]
  /** Pausas tiradas. */
  silences: readonly TimeRange[]
  /** Onde o resultado se divide, no tempo deste som. */
  splits: readonly number[]
  selection: TimeRange
  onSelection: (range: TimeRange) => void
  /** Onde está a agulha (o que toca, ou de onde vai tocar), no tempo deste som. */
  cursor: number
  onSeek: (time: number) => void
  /** Tocando: a vista acompanha a agulha. */
  following: boolean
  disabled: boolean
}

/** Largura das alças: a onda começa e termina dentro desta margem, para a alça do começo caber. */
const HANDLE = 24
/** Uma barra da onda a cada tantos pixels. */
const BAR = 3
const MIN_SELECTION = 0.05
/** A régua embaixo da onda, que também é o controle da posição. */
const RULER = 24
const TICK_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]
/** Distância mínima entre dois tempos da régua, em pixels. */
const TICK_GAP = 72
/** Arrastar menos que isso é um toque. */
const DRAG_PX = 4

const keyStep = (shift: boolean) => (shift ? 1 : 0.1)
const inside = (ranges: readonly TimeRange[], time: number) => ranges.some(({ start, end }) => time >= start && time < end)

/** A onda de um som, com o que sai dele, o trecho marcado e a agulha. Tocar leva a agulha; com o mouse, arrastar marca um trecho. */
export function SoundStage({ label, info, duration, levels, status, cuts, silences, splits, selection, onSelection, cursor, onSeek, following, disabled }: SoundStageProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ width: 0, left: 0 })
  const [zoom, setZoom] = useState(1)
  const anchor = useRef<{ time: number; offset: number } | null>(null)
  const press = useRef<{ x: number; time: number; mouse: boolean; dragging: boolean } | null>(null)

  const total = Math.max(duration, 0.01)
  const maxZoom = Math.max(1, 2 ** Math.floor(Math.log2(Math.max(1, total / 2))))
  const width = view.width * zoom
  const track = Math.max(1, width - 2 * HANDLE)
  const pps = track / total
  const x = (time: number) => HANDLE + Math.min(total, Math.max(0, time)) * pps
  const timeAt = (clientX: number) => {
    const box = scroller.current?.getBoundingClientRect()
    return box ? Math.min(total, Math.max(0, (clientX - box.left + view.left - HANDLE) / pps)) : 0
  }

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const measure = () => setView({ width: element.clientWidth, left: element.scrollLeft })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Aproximar ou afastar mantém no mesmo lugar da tela o ponto que se olhava.
  useLayoutEffect(() => {
    const element = scroller.current
    const kept = anchor.current
    if (!element || !kept) return
    anchor.current = null
    element.scrollLeft = HANDLE + (kept.time * (element.clientWidth * zoom - 2 * HANDLE)) / total - kept.offset
    setView({ width: element.clientWidth, left: element.scrollLeft })
  }, [zoom, total])

  // Tocando, a agulha não sai da vista.
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element || !following || zoom === 1) return
    const at = x(cursor)
    if (at < element.scrollLeft || at > element.scrollLeft + element.clientWidth - HANDLE) element.scrollLeft = at - element.clientWidth * 0.1
  })

  function changeZoom(next: number) {
    const element = scroller.current
    if (!element) return
    const visible = cursor >= (element.scrollLeft - HANDLE) / pps && cursor <= (element.scrollLeft + element.clientWidth - HANDLE) / pps
    const time = visible ? cursor : (element.scrollLeft + element.clientWidth / 2 - HANDLE) / pps
    anchor.current = { time, offset: x(time) - element.scrollLeft }
    setZoom(Math.min(maxZoom, Math.max(1, next)))
  }

  /* A onda: só as barras à vista */

  const lastBar = Math.floor(track / BAR)
  const firstShown = Math.max(0, Math.floor((view.left - HANDLE) / BAR))
  const lastShown = Math.min(lastBar, Math.ceil((view.left + view.width - HANDLE) / BAR))
  const count = Math.max(0, lastShown - firstShown)
  const secondsPerBar = BAR / pps
  const bars = levels && count > 0 ? peakBars(levels, firstShown * secondsPerBar, lastShown * secondsPerBar, count) : null

  /* Régua */

  const step = TICK_STEPS.find((value) => value * pps >= TICK_GAP) ?? 3600
  const fromTick = Math.max(0, Math.ceil((view.left - HANDLE) / pps / step))
  const toTick = Math.floor(Math.min(total, (view.left + view.width) / pps) / step)
  const ticks = Array.from({ length: Math.max(0, toTick - fromTick + 1) }, (_, index) => (fromTick + index) * step)

  /* Gestos */

  function handleDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0) return
    const mouse = event.pointerType === 'mouse'
    if (mouse) event.currentTarget.setPointerCapture(event.pointerId)
    press.current = { x: event.clientX, time: timeAt(event.clientX), mouse, dragging: false }
  }

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    const current = press.current
    if (!current?.mouse) return
    if (!current.dragging && Math.abs(event.clientX - current.x) < DRAG_PX) return
    current.dragging = true
    const time = timeAt(event.clientX)
    const start = Math.min(time, current.time)
    const end = Math.max(time, current.time)
    if (end - start >= MIN_SELECTION) onSelection({ start, end })
  }

  function handleUp(event: PointerEvent<HTMLDivElement>) {
    const current = press.current
    press.current = null
    if (current && !current.dragging && Math.abs(event.clientX - current.x) < DRAG_PX * 2) onSeek(timeAt(event.clientX))
  }

  function moveEdge(edge: 'start' | 'end', time: number) {
    if (edge === 'start') onSelection({ start: Math.min(Math.max(0, time), selection.end - MIN_SELECTION), end: selection.end })
    else onSelection({ start: selection.start, end: Math.max(Math.min(total, time), selection.start + MIN_SELECTION) })
  }

  // Sem trecho marcado (o som inteiro), nada fica em destaque: só as alças nas pontas.
  const partial = selection.start > 0.01 || selection.end < total - 0.01
  const areas = [...cuts.map((range) => ({ range, kind: 'cut' as const })), ...silences.map((range) => ({ range, kind: 'silence' as const }))]
  const height = `calc(100% - ${RULER}px)`

  return (
    <div className="flex size-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 items-center gap-2">
        <div className="min-w-0 flex-1">{info}</div>
        <IconButton icon={ZoomOut} label="Afastar" disabled={zoom <= 1} onClick={() => changeZoom(zoom / 2)} />
        <IconButton icon={ZoomIn} label="Aproximar" tooltipAlign="end" disabled={zoom >= maxZoom} onClick={() => changeZoom(zoom * 2)} />
      </div>
      <div role="group" aria-label={label} className="relative min-h-28 flex-1 rounded-lg border border-border bg-bg short:min-h-12">
        <div
          ref={scroller}
          onScroll={(event) => setView({ width: event.currentTarget.clientWidth, left: event.currentTarget.scrollLeft })}
          className="size-full overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-lg [scrollbar-width:thin]"
        >
          <div onPointerDown={handleDown} onPointerMove={handleMove} onPointerUp={handleUp} onPointerCancel={() => (press.current = null)} className="relative h-full touch-pan-x select-none" style={{ width: width || '100%' }}>
            {areas.map(({ range, kind }) => (
              <span key={`${kind}-${range.start}`} aria-hidden="true" className={cx('absolute top-0', kind === 'cut' ? 'bg-danger-subtle' : 'bg-warning-subtle')} style={{ left: x(range.start), width: Math.max(1, x(range.end) - x(range.start)), height }} />
            ))}
            {bars && (
              <svg aria-hidden="true" viewBox={`0 0 ${count * BAR} 100`} preserveAspectRatio="none" className="absolute top-0" style={{ left: HANDLE + firstShown * BAR, width: count * BAR, height }}>
                {Array.from(bars, (peak, index) => {
                  const time = (firstShown + index + 0.5) * secondsPerBar
                  const removed = inside(cuts, time) || inside(silences, time)
                  const marked = partial && time >= selection.start && time <= selection.end
                  const size = Math.max(1.5, Math.min(1, peak) * 94)
                  return <rect key={index} x={index * BAR + 0.5} y={50 - size / 2} width={BAR - 1} height={size} className={removed ? 'fill-surface-3' : marked ? 'fill-accent' : 'fill-fg-subtle'} />
                })}
              </svg>
            )}
            {status && (
              <p className="pointer-events-none absolute inset-x-0 top-0 grid place-items-center px-4 text-center text-caption font-normal text-fg-muted" style={{ height }}>
                {status}
              </p>
            )}
            {splits.map((point) => (
              <span key={point} aria-hidden="true" className="absolute top-0 w-0.5 -translate-x-1/2 bg-warning" style={{ left: x(point), height }} />
            ))}
            {partial && <span aria-hidden="true" className="pointer-events-none absolute top-0 border-y-[3px] border-accent bg-accent/10" style={{ left: x(selection.start), width: Math.max(1, x(selection.end) - x(selection.start)), height }} />}
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 rounded-full bg-fg shadow-[0_0_0_1px_var(--color-bg)] forced-colors:bg-[CanvasText]" style={{ left: x(cursor) }} />
            {(['start', 'end'] as const).map((edge) => (
              <EdgeHandle key={edge} edge={edge} value={selection[edge]} duration={total} left={edge === 'start' ? x(selection.start) - HANDLE : x(selection.end)} height={height} pps={pps} disabled={disabled} onChange={(time) => moveEdge(edge, time)} />
            ))}
            <Ruler value={cursor} duration={total} disabled={disabled} onSeek={onSeek} timeAt={timeAt}>
              {ticks.map((time) => (
                // Por cima da linha de reprodução (z-20, com o fundo): parada num tempo da régua, ela não apaga o número.
                <span key={time} aria-hidden="true" className="absolute top-1.5 z-20 -translate-x-1/2 rounded-sm bg-bg px-0.5 text-[11px] text-fg-subtle tabular-nums" style={{ left: x(time) }}>
                  {step >= 1 ? formatDuration(time) : formatTime(time)}
                </span>
              ))}
            </Ruler>
          </div>
        </div>
      </div>
      <Legend cuts={cuts.length > 0} silences={silences.length > 0} />
    </div>
  )
}

function Legend({ cuts, silences }: { cuts: boolean; silences: boolean }) {
  if (!cuts && !silences) return null
  return (
    <ul className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 text-caption font-normal text-fg-muted">
      {cuts && (
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-sm bg-danger-subtle ring-1 ring-danger" />
          Removido
        </li>
      )}
      {silences && (
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-sm bg-warning-subtle ring-1 ring-warning" />
          Pausa removida
        </li>
      )}
    </ul>
  )
}

interface RulerProps {
  value: number
  duration: number
  disabled: boolean
  onSeek: (time: number) => void
  timeAt: (clientX: number) => number
  children: ReactNode
}

/** A régua é o controle da posição: tocar ou arrastar nela leva a agulha; com o teclado, as setas (0,1 s; com Shift, 1 s). */
function Ruler({ value, duration, disabled, onSeek, timeAt, children }: RulerProps) {
  const dragging = useRef(false)

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = keyStep(event.shiftKey)
    const next = event.key === 'ArrowLeft' ? value - step : event.key === 'ArrowRight' ? value + step : event.key === 'Home' ? 0 : event.key === 'End' ? duration : null
    if (next === null || disabled) return
    event.preventDefault()
    onSeek(Math.min(duration, Math.max(0, next)))
  }

  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Posição"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration * 100) / 100}
      aria-valuenow={Math.round(value * 100) / 100}
      aria-valuetext={formatTime(value)}
      aria-disabled={disabled || undefined}
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0) return
        event.stopPropagation() // não marca trecho
        event.currentTarget.setPointerCapture(event.pointerId)
        dragging.current = true
        onSeek(timeAt(event.clientX))
      }}
      onPointerMove={(event) => {
        if (dragging.current) onSeek(timeAt(event.clientX))
      }}
      onPointerUp={(event) => {
        event.stopPropagation()
        dragging.current = false
      }}
      onPointerCancel={() => (dragging.current = false)}
      className="absolute inset-x-0 bottom-0 cursor-pointer touch-none border-t border-border outline-offset-[-2px]"
      style={{ height: RULER }}
    >
      {children}
    </div>
  )
}

interface EdgeHandleProps {
  edge: 'start' | 'end'
  value: number
  duration: number
  left: number
  height: string
  pps: number
  disabled: boolean
  onChange: (time: number) => void
}

/** Alça de uma ponta do trecho: arrastar ou usar as setas (0,1 s; com Shift, 1 s). */
function EdgeHandle({ edge, value, duration, left, height, pps, disabled, onChange }: EdgeHandleProps) {
  const start = useRef<{ x: number; value: number } | null>(null)
  const follow = (event: PointerEvent<HTMLSpanElement>) => start.current && onChange(start.current.value + (event.clientX - start.current.x) / pps)

  function handleKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    const step = keyStep(event.shiftKey)
    const next = event.key === 'ArrowLeft' ? value - step : event.key === 'ArrowRight' ? value + step : null
    if (next === null || disabled) return
    event.preventDefault()
    onChange(next)
  }

  return (
    <span
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={edge === 'start' ? 'Início do trecho' : 'Fim do trecho'}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration * 100) / 100}
      aria-valuenow={Math.round(value * 100) / 100}
      aria-valuetext={formatTime(value)}
      aria-disabled={disabled || undefined}
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => {
        if (disabled) return
        event.stopPropagation() // não move a agulha
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = { x: event.clientX, value }
      }}
      onPointerMove={follow}
      onPointerUp={(event) => {
        event.stopPropagation()
        follow(event)
        start.current = null
      }}
      onPointerCancel={() => (start.current = null)}
      className={cx(
        // A faixa invisível (before) aumenta a área de toque para os lados, sem aumentar a alça na tela.
        "absolute top-0 z-20 grid cursor-ew-resize touch-none place-items-center bg-accent text-on-accent before:absolute before:inset-y-0 before:-inset-x-2.5 before:content-['']",
        edge === 'start' ? 'rounded-l-md' : 'rounded-r-md',
        disabled && 'opacity-50',
      )}
      style={{ left, width: HANDLE, height }}
    >
      <Icon icon={edge === 'start' ? ChevronLeft : ChevronRight} size="sm" />
    </span>
  )
}
