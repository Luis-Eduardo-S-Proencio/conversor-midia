import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { formatTime } from '../../core/video/time'
import { runMedia } from '../../workers/media-tools-client'

export interface Range {
  start: number
  end: number
}

interface WaveformProps {
  file: File
  duration: number
  /** Trecho marcado, com alças para mudar. */
  range?: Range
  onRange?: (range: Range) => void
  /** Pontos de corte (dividir). */
  points?: readonly number[]
  /** O trecho marcado sai, em vez de ficar. */
  removing?: boolean
  busy: boolean
}

const BARS = 240
const MIN_LENGTH = 0.05

/** Desenho da onda, calculado no Worker. */
function usePeaks(file: File): Float32Array | null {
  const [peaks, setPeaks] = useState<{ file: File; data: Float32Array } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    runMedia('peaks', { file, count: BARS }, { signal: controller.signal }).then(
      (data) => setPeaks({ file, data }),
      (error: unknown) => {
        // Sem o desenho, o trecho continua ajustável pelas alças e pelos campos.
        if (!controller.signal.aborted && import.meta.env.DEV) console.warn(error)
      },
    )
    return () => controller.abort()
  }, [file])
  return peaks?.file === file ? peaks.data : null
}

/** Onda do som com o trecho marcado: arrastar as alças (ou usar as setas) muda o começo e o fim. */
export function Waveform({ file, duration, range, onRange, points = [], removing = false, busy }: WaveformProps) {
  const peaks = usePeaks(file)
  const box = useRef<HTMLDivElement>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const dragging = useRef<'start' | 'end' | null>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)

  // A URL é ligada direto no elemento e liberada ao trocar de arquivo ou sair.
  useEffect(() => {
    const element = audio.current
    const url = URL.createObjectURL(file)
    if (element) element.src = url
    return () => {
      element?.removeAttribute('src')
      element?.load()
      URL.revokeObjectURL(url)
    }
  }, [file])

  const place = (seconds: number) => `${(Math.min(duration, Math.max(0, seconds)) / Math.max(0.01, duration)) * 100}%`
  const secondsAt = (event: PointerEvent) => {
    const rect = box.current?.getBoundingClientRect()
    return rect && rect.width > 0 ? Math.min(duration, Math.max(0, ((event.clientX - rect.left) / rect.width) * duration)) : 0
  }
  const round = (value: number) => Math.round(value * 100) / 100

  function move(edge: 'start' | 'end', value: number) {
    if (!range || !onRange) return
    if (edge === 'start') onRange({ ...range, start: round(Math.min(Math.max(0, value), range.end - MIN_LENGTH)) })
    else onRange({ ...range, end: round(Math.max(Math.min(duration, value), range.start + MIN_LENGTH)) })
  }

  function handleKey(event: KeyboardEvent, edge: 'start' | 'end') {
    const step = event.shiftKey ? 1 : 0.1
    const direction = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : 0
    if (direction === 0 || !range) return
    event.preventDefault()
    move(edge, range[edge] + direction * step)
  }

  function togglePlay() {
    const element = audio.current
    if (!element) return
    if (playing) {
      element.pause()
      return
    }
    if (range && !removing) element.currentTime = element.currentTime < range.start || element.currentTime >= range.end - 0.05 ? range.start : element.currentTime
    void element.play().catch((error: unknown) => import.meta.env.DEV && console.warn(error))
  }

  return (
    <div className="grid gap-3 rounded-lg border border-border bg-bg p-4">
      <div
        ref={box}
        onPointerDown={(event) => {
          if (audio.current) audio.current.currentTime = secondsAt(event)
        }}
        className="relative h-32 touch-pan-y select-none"
      >
        <svg viewBox={`0 0 ${BARS} 100`} preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full text-fg-subtle">
          {Array.from({ length: BARS }, (_, index) => {
            const height = Math.max(1.5, (peaks?.[index] ?? 0) * 96)
            const time = (index / BARS) * duration
            const inside = !range || (time >= range.start && time <= range.end)
            return <rect key={index} x={index + 0.15} y={50 - height / 2} width={0.7} height={height} className={cx(inside !== removing ? 'fill-accent' : 'fill-surface-hover')} />
          })}
        </svg>
        {points.map((point) => (
          <span key={point} aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-warning" style={{ left: place(point) }} />
        ))}
        <span aria-hidden="true" className="absolute inset-y-0 w-px bg-fg" style={{ left: place(position) }} />
        {range &&
          onRange &&
          (['start', 'end'] as const).map((edge) => (
            <div
              key={edge}
              role="slider"
              tabIndex={busy ? -1 : 0}
              aria-label={edge === 'start' ? 'Começo do trecho' : 'Fim do trecho'}
              aria-valuemin={0}
              aria-valuemax={Math.round(duration * 100) / 100}
              aria-valuenow={range[edge]}
              aria-valuetext={formatTime(range[edge])}
              onKeyDown={(event) => handleKey(event, edge)}
              onPointerDown={(event) => {
                if (busy) return
                event.stopPropagation()
                event.currentTarget.setPointerCapture(event.pointerId)
                dragging.current = edge
              }}
              onPointerMove={(event) => {
                if (dragging.current === edge) move(edge, secondsAt(event))
              }}
              onPointerUp={() => {
                dragging.current = null
              }}
              onPointerCancel={() => {
                dragging.current = null
              }}
              className="absolute inset-y-0 grid w-11 -translate-x-1/2 cursor-ew-resize touch-none place-items-center"
              style={{ left: place(range[edge]) }}
            >
              <span aria-hidden="true" className="h-full w-1.5 rounded-full bg-fg" />
            </div>
          ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button icon={playing ? Pause : Play} onClick={togglePlay}>
          {playing ? 'Pausar' : range && !removing ? 'Ouvir o trecho' : 'Ouvir'}
        </Button>
        <p className="text-sm text-fg-muted tabular-nums">{range ? `${formatTime(range.start)} a ${formatTime(range.end)}, ${formatTime(range.end - range.start)}` : `${formatTime(position)} de ${formatTime(duration)}`}</p>
      </div>
      {/* Som do próprio arquivo da pessoa: não há legenda a oferecer. */}
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={audio}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(event) => {
          const time = event.currentTarget.currentTime
          setPosition(time)
          if (range && !removing && time >= range.end) event.currentTarget.pause()
        }}
        className="hidden"
      />
    </div>
  )
}
