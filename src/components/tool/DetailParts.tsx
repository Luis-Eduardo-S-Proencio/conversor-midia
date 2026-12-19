import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { PixelArea } from '../../core/image/improve'
import type { Dimensions } from '../../core/image/resize'
import { BusyNote } from '../ui/BusyNote'
import { cx } from '../ui/cx'

/* Antes e depois em tamanho real: a imagem inteira com a marca da parte mostrada e os dois pedaços lado a lado. */

export interface Center {
  x: number
  y: number
}

const percent = (value: number, total: number) => `${(value / total) * 100}%`

const ARROWS: Partial<Record<string, readonly [x: number, y: number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

export interface DetailMapProps {
  src: string
  alt: string
  /** Cor que o resultado terá onde a imagem é transparente. */
  backdrop?: string
  size: Dimensions
  /** A parte mostrada, em pixels de `size`. */
  area: PixelArea
  center: Center
  onMove: (center: Center) => void
}

/** A imagem inteira com a marca da parte mostrada: tocar nela, arrastar a marca ou usar as setas. */
export function DetailMap({ src, alt, backdrop, size, area, center, onMove }: DetailMapProps) {
  const frame = useRef<HTMLDivElement>(null)
  const grab = useRef<Center | null>(null)
  const whole = area.width >= size.width && area.height >= size.height

  function pointAt(event: { clientX: number; clientY: number }): Center | null {
    const rect = frame.current?.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return null
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height }
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    const point = pointAt(event)
    if (!point) return
    event.currentTarget.setPointerCapture(event.pointerId)
    // A marca anda a partir de onde foi pega, sem pular para debaixo do dedo.
    grab.current = { x: point.x - center.x, y: point.y - center.y }
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    const point = pointAt(event)
    if (grab.current && point) onMove({ x: point.x - grab.current.x, y: point.y - grab.current.y })
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const arrow = ARROWS[event.key]
    if (!arrow) return
    event.preventDefault()
    onMove({ x: center.x + (arrow[0] * area.width) / size.width / 2, y: center.y + (arrow[1] * area.height) / size.height / 2 })
  }

  return (
    <div className="grid min-h-40 place-items-center overflow-hidden rounded-lg border border-border bg-bg p-3">
      <div ref={frame} className="relative">
        {/* Tocar na foto é um atalho da marca, que também anda com o teclado. */}
        <img
          src={src}
          alt={alt}
          decoding="async"
          draggable={false}
          onClick={(event) => {
            const point = pointAt(event)
            if (point) onMove(point)
          }}
          className={cx('block max-h-[36dvh] w-auto max-w-full select-none', !whole && 'cursor-crosshair', !backdrop && 'bg-checker')}
          style={backdrop ? { backgroundColor: backdrop } : undefined}
        />
        {!whole && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute border-2 border-accent outline-1 outline-bg"
              style={{ left: percent(area.x, size.width), top: percent(area.y, size.height), width: percent(area.width, size.width), height: percent(area.height, size.height) }}
            />
            <button
              type="button"
              aria-label="Parte mostrada: mova com as setas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={() => {
                grab.current = null
              }}
              onPointerCancel={() => {
                grab.current = null
              }}
              onKeyDown={handleKeyDown}
              // Numa foto grande a marca fica pequena: a área de pegar tem pelo menos 44 px.
              className="absolute min-h-11 min-w-11 -translate-1/2 cursor-move touch-none rounded-sm"
              style={{
                left: percent(area.x + area.width / 2, size.width),
                top: percent(area.y + area.height / 2, size.height),
                width: percent(area.width, size.width),
                height: percent(area.height, size.height),
              }}
            />
          </>
        )}
      </div>
    </div>
  )
}

/** Um dos dois pedaços, em tamanho real (um pixel da imagem por ponto da tela). */
export function DetailTile({ title, label, bitmap, stale }: { title: string; label: string; bitmap: ImageBitmap | undefined; stale: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas || !bitmap || bitmap.width === 0) return
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
  }, [bitmap])
  return (
    <figure className="grid min-w-0 gap-1.5">
      <figcaption className="text-caption text-fg-muted">{title}</figcaption>
      {/* Presos no alto do celular (StickyStage), os pedaços ficam mais baixos: `--tile-h`. */}
      <div className="grid h-[var(--tile-h,11rem)] place-items-center overflow-hidden rounded-md border border-border bg-bg md:h-[var(--tile-h,14rem)]">
        {bitmap ? (
          <canvas ref={ref} role="img" aria-label={label} className={cx('block max-w-full bg-checker transition-opacity duration-(--dur-2)', stale && 'opacity-60')} />
        ) : (
          <BusyNote className="text-caption">Abrindo…</BusyNote>
        )}
      </div>
    </figure>
  )
}
