import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { cx } from '../../../components/ui/cx'

/** Uma área sobre a imagem, em frações dela. */
export interface StageBox {
  id: string
  x: number
  y: number
  width: number
  height: number
}

type Corner = 'nw' | 'ne' | 'sw' | 'se'

const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se']
const CORNER_PLACE: Record<Corner, string> = { nw: '-top-2 -left-2 cursor-nwse-resize', ne: '-top-2 -right-2 cursor-nesw-resize', sw: '-bottom-2 -left-2 cursor-nesw-resize', se: '-right-2 -bottom-2 cursor-nwse-resize' }
const MIN_SIDE = 0.01

interface BoxStageProps<B extends StageBox> {
  url: string | null
  alt: string
  boxes: readonly B[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  onChange: (id: string, changes: Partial<StageBox>) => void
  onRemove: (id: string) => void
  /** Arrastar numa parte vazia cria uma área. */
  onDraw?: (area: Omit<StageBox, 'id'>) => void
  nameOf: (box: B) => string
  render?: (box: B, scale: { width: number; height: number }) => ReactNode
  /** As alças de mudar o tamanho (o texto muda pelo controle de tamanho). */
  resizable: boolean
  round?: (box: B) => boolean
  busy: boolean
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Imagem com áreas por cima: mouse, toque e teclado (setas movem, Delete apaga). */
export function BoxStage<B extends StageBox>({ url, alt, boxes, selectedId, onSelect, onChange, onRemove, onDraw, nameOf, render, resizable, round, busy }: BoxStageProps<B>) {
  const stage = useRef<HTMLDivElement>(null)
  const gesture = useRef<{ kind: 'move' | Corner | 'draw'; id: string; x: number; y: number; origin: StageBox } | null>(null)
  const [draft, setDraft] = useState<Omit<StageBox, 'id'> | null>(null)
  const [scale, setScale] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const element = stage.current
    if (!element) return
    const observer = new ResizeObserver(() => setScale({ width: element.clientWidth, height: element.clientHeight }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  function pointOf(event: PointerEvent): [number, number] {
    const rect = stage.current?.getBoundingClientRect()
    return rect && rect.width > 0 ? [(event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height] : [0, 0]
  }

  function start(event: PointerEvent, box: StageBox, kind: 'move' | Corner) {
    if (busy || event.button !== 0) return
    event.stopPropagation()
    stage.current?.setPointerCapture(event.pointerId)
    onSelect(box.id)
    const [x, y] = pointOf(event)
    gesture.current = { kind, id: box.id, x, y, origin: box }
  }

  function handleDown(event: PointerEvent) {
    if (busy || event.button !== 0) return
    onSelect(null)
    if (!onDraw) return
    stage.current?.setPointerCapture(event.pointerId)
    const [x, y] = pointOf(event)
    gesture.current = { kind: 'draw', id: '', x, y, origin: { id: '', x, y, width: 0, height: 0 } }
  }

  function handleMove(event: PointerEvent) {
    const current = gesture.current
    if (!current) return
    const [x, y] = pointOf(event)
    const { origin } = current
    if (current.kind === 'draw') {
      const x0 = clamp(Math.min(x, current.x), 0, 1)
      const y0 = clamp(Math.min(y, current.y), 0, 1)
      setDraft({ x: x0, y: y0, width: clamp(Math.max(x, current.x), 0, 1) - x0, height: clamp(Math.max(y, current.y), 0, 1) - y0 })
      return
    }
    const dx = x - current.x
    const dy = y - current.y
    if (current.kind === 'move') {
      onChange(current.id, { x: clamp(origin.x + dx, -origin.width / 2, 1 - origin.width / 2), y: clamp(origin.y + dy, -origin.height / 2, 1 - origin.height / 2) })
      return
    }
    const left = current.kind.endsWith('w')
    const top = current.kind.startsWith('n')
    const width = Math.max(MIN_SIDE, origin.width + (left ? -dx : dx))
    const height = Math.max(MIN_SIDE, origin.height + (top ? -dy : dy))
    onChange(current.id, { width, height, x: left ? origin.x + origin.width - width : origin.x, y: top ? origin.y + origin.height - height : origin.y })
  }

  function handleUp() {
    const current = gesture.current
    gesture.current = null
    if (current?.kind === 'draw' && draft && draft.width > MIN_SIDE && draft.height > MIN_SIDE) onDraw?.(draft)
    setDraft(null)
  }

  function handleKey(event: KeyboardEvent, box: StageBox) {
    const step = event.shiftKey ? 0.05 : 0.01
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const move = moves[event.key]
    if (move) {
      event.preventDefault()
      onChange(box.id, { x: box.x + move[0], y: box.y + move[1] })
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      onRemove(box.id)
    }
  }

  const percent = (value: number) => `${value * 100}%`
  return (
    <div className="grid min-h-64 place-items-center overflow-hidden rounded-lg border border-border bg-bg p-3">
      {url ? (
        <div
          ref={stage}
          role="group"
          aria-label={alt}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className={cx('relative max-w-full select-none', onDraw && 'cursor-crosshair touch-none')}
        >
          <img src={url} alt="" draggable={false} className="max-h-[55dvh] max-w-full bg-checker object-contain" />
          {boxes.map((box) => (
            <div
              key={box.id}
              role="button"
              tabIndex={busy ? -1 : 0}
              aria-label={nameOf(box)}
              aria-pressed={box.id === selectedId}
              onFocus={() => onSelect(box.id)}
              onKeyDown={(event) => handleKey(event, box)}
              onPointerDown={(event) => start(event, box, 'move')}
              className={cx('absolute cursor-move touch-none', box.id === selectedId ? 'outline-2 outline-accent' : 'outline-1 outline-fg/70 outline-dashed', round?.(box) && 'rounded-[50%]')}
              style={{ left: percent(box.x), top: percent(box.y), width: percent(box.width), height: percent(box.height) }}
            >
              {render?.(box, scale)}
              {resizable && box.id === selectedId && CORNERS.map((corner) => <span key={corner} aria-hidden="true" onPointerDown={(event) => start(event, box, corner)} className={cx('absolute size-4 touch-none rounded-full border-2 border-accent bg-bg', CORNER_PLACE[corner])} />)}
            </div>
          ))}
          {draft && <div className="pointer-events-none absolute border-2 border-accent bg-accent-soft" style={{ left: percent(draft.x), top: percent(draft.y), width: percent(draft.width), height: percent(draft.height) }} />}
        </div>
      ) : (
        <p className="text-sm text-fg-muted">Abrindo a imagem…</p>
      )}
    </div>
  )
}
