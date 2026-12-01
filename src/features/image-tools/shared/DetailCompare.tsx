import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { cx } from '../../../components/ui/cx'
import { DETAIL_CENTER, clampCenter, detailArea, type DetailView } from '../../../core/image/detail'
import type { PixelArea } from '../../../core/image/improve'
import type { Dimensions } from '../../../core/image/resize'
import { useDetail, type DetailRecipe, type DetailState } from './useDetail'

interface Center {
  x: number
  y: number
}

const percent = (value: number, total: number) => `${(value / total) * 100}%`

const ARROWS: Partial<Record<string, readonly [x: number, y: number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

interface DetailMapProps {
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

/** A foto inteira com a marca da parte mostrada: tocar na foto, arrastar a marca ou usar as setas. */
function DetailMap({ src, alt, backdrop, size, area, center, onMove }: DetailMapProps) {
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
function Tile({ title, label, bitmap, stale }: { title: string; label: string; bitmap: ImageBitmap | undefined; stale: boolean }) {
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
      <div className="grid h-44 place-items-center overflow-hidden rounded-md border border-border bg-bg md:h-56">
        {bitmap ? (
          <canvas ref={ref} role="img" aria-label={label} className={cx('block max-w-full bg-checker transition-opacity duration-(--dur-2)', stale && 'opacity-60')} />
        ) : (
          <span className="text-caption text-fg-subtle">Abrindo…</span>
        )}
      </div>
    </figure>
  )
}

/** Largura de cada pedaço: metade do espaço, menos o vão. */
function useTileSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [tile, setTile] = useState<Dimensions | null>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => {
      const box = element.querySelector('figure > div')
      if (!box || box.clientWidth === 0) return
      const next = { width: box.clientWidth, height: box.clientHeight }
      setTile((current) => (current?.width === next.width && current.height === next.height ? current : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { ref, tile }
}

interface DetailCompareProps {
  /** Identifica a foto; trocar de foto volta ao centro (use como `key` também). */
  photo: string
  name: string
  file: File | undefined
  previewUrl: string
  backdrop?: string
  /** Medidas do resultado. */
  size: Dimensions
  recipe: DetailRecipe
  /** O que dizer do resultado inteiro (ex.: o tamanho do arquivo). */
  summary?: (state: DetailState) => ReactNode
}

/**
 * Antes e depois em tamanho real, antes de processar: a foto inteira mostra de onde vem o pedaço, e os dois pedaços
 * saem do mesmo caminho do arquivo final. Reduzida para caber na tela, a diferença de nitidez ou de compressão não
 * apareceria.
 */
export function DetailCompare({ photo, name, file, previewUrl, backdrop, size, recipe, summary }: DetailCompareProps) {
  const [center, setCenter] = useState<Center>(DETAIL_CENTER)
  const { ref, tile } = useTileSize()
  const view: DetailView | null = tile && { ...center, ...tile }
  const state = useDetail(photo, file, recipe, view)
  const { detail, stale, busy, error } = state
  const area = view ? detailArea(size, view) : { x: 0, y: 0, ...size }

  return (
    <div className="grid min-w-0 gap-3">
      <DetailMap
        src={previewUrl}
        alt={`Pré-visualização de ${name}`}
        backdrop={backdrop}
        size={size}
        area={area}
        center={center}
        onMove={(next) => setCenter(clampCenter(next, size, area))}
      />
      {summary?.(state)}
      <div ref={ref} role="group" aria-label="Antes e depois em tamanho real" aria-busy={busy} className="grid grid-cols-2 gap-2">
        <Tile title="Antes" label={`Antes: detalhe de ${name}`} bitmap={detail?.before} stale={false} />
        <Tile title={stale && detail ? 'Depois (atualizando…)' : 'Depois'} label={`Depois: detalhe de ${name}`} bitmap={detail?.after} stale={stale} />
      </div>
      {error && !stale ? (
        <p className="text-sm text-danger">{error}</p>
      ) : (
        <p className="text-xs text-fg-subtle">Em tamanho real. Toque na foto ou arraste a marca para ver outra parte.</p>
      )}
    </div>
  )
}
