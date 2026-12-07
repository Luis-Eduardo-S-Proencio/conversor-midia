import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { cx } from '../../../components/ui/cx'
import { lengthInContent, pointFromOutput, type FramePlan, type HideRegion, type PhotoElement } from '../../../core/image/photo-edit'
import { CORNERS, elementBox, elementName, moveElementTo, moveEnd, moveRegionTo, regionBox, regionFromBox, resizeBox, scaleText, shapeFromBox, type Box, type Corner, type Point } from '../../../core/image/photo-elements'
import type { Dimensions } from '../../../core/image/resize'

/** `view`: só mostra; `select`: mexer nos elementos; `hide`: marcar áreas; `draw`: desenhar; `crop`: recortar. */
export type StageMode = 'view' | 'select' | 'hide' | 'draw' | 'crop'

export interface Pen {
  color: string
  thickness: number
  opacity: number
}

interface PhotoStageProps {
  bitmap: ImageBitmap | null
  error: string
  /** "Prévia de foto.jpg". */
  label: string
  plan: FramePlan
  mode: StageMode
  elements: readonly PhotoElement[]
  regions: readonly HideRegion[]
  selectedId: string | null
  pen: Pen
  onSelect: (id: string | null) => void
  onElement: (element: PhotoElement) => void
  onRegion: (region: HideRegion) => void
  onAddRegion: (area: Pick<HideRegion, 'x' | 'y' | 'width' | 'height'>) => void
  onAddStroke: (points: number[]) => void
  /** Soltou o dedo ou o botão: a próxima mudança é outro passo de desfazer. */
  onGestureEnd: () => void
  /** A área de recorte em volta da foto, no modo de recortar. */
  renderCrop: (picture: ReactNode) => ReactNode
}

/** Foto pequena aparece maior, mas não a ponto de virar um borrão. */
const MAX_ZOOM = 8
/** Um tremido do dedo não é arrasto (px da tela). */
const DRAG_THRESHOLD = 4

function fitInside(content: Dimensions, room: Dimensions): Dimensions {
  const scale = Math.min(room.width / content.width, room.height / content.height, MAX_ZOOM)
  return { width: Math.max(1, Math.floor(content.width * scale)), height: Math.max(1, Math.floor(content.height * scale)) }
}

function useRoom() {
  const ref = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState<Dimensions>({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => setRoom({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { ref, room }
}

/** A prévia num canvas: sem passar por um arquivo, acompanha o controle deslizante. */
function Picture({ bitmap, label, size }: { bitmap: ImageBitmap; label: string; size: Dimensions }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas || bitmap.width === 0) return
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
  }, [bitmap])
  return <canvas ref={ref} role="img" aria-label={label} className="block bg-checker" style={size} />
}

type Gesture =
  | { kind: 'move'; element: PhotoElement; box: Box; from: Point }
  | { kind: 'resize'; element: PhotoElement; box: Box; corner: Corner; from: Point }
  | { kind: 'end'; element: PhotoElement; end: 1 | 2 }
  | { kind: 'move-region'; region: HideRegion; box: Box; from: Point }
  | { kind: 'resize-region'; region: HideRegion; box: Box; corner: Corner }
  | { kind: 'area'; from: Point }
  | { kind: 'stroke' }

const HANDLE = 'absolute size-4 touch-none rounded-full border-2 border-accent bg-bg after:absolute after:-inset-3.5 after:rounded-full'
const CORNER_PLACE: Record<Corner, string> = { nw: '-top-2 -left-2 cursor-nwse-resize', ne: '-top-2 -right-2 cursor-nesw-resize', se: '-right-2 -bottom-2 cursor-nwse-resize', sw: '-bottom-2 -left-2 cursor-nesw-resize' }
/** Área de pegar de um elemento, em px da tela: fina demais, o dedo não acha. (A de uma área escondida é ela mesma: mostra o que tapa.) */
const MIN_TARGET = 28

function boxStyle({ x, y, width: boxWidth, height: boxHeight, rotation }: Box, zoom: number, least = 0) {
  const width = Math.max(least, boxWidth * zoom)
  const height = Math.max(least, boxHeight * zoom)
  return { left: x * zoom - width / 2, top: y * zoom - height / 2, width, height, rotate: `${rotation}deg` }
}

interface ItemProps {
  name: string
  plan: FramePlan
  zoom: number
  selected: boolean
  onSelect: (id: string) => void
  /** Começa um gesto; a função recebe onde a pessoa tocou. */
  onBegin: (event: PointerEvent, gesture: (from: Point) => Gesture) => void
}

interface StageItemProps extends Pick<ItemProps, 'name' | 'zoom' | 'selected'> {
  box: Box
  onFocus: () => void
  onPointerDown: (event: PointerEvent) => void
  round?: boolean
  /** Contorno sempre à vista (áreas escondidas); sem isso, só ao passar o mouse. */
  marked?: boolean
  children: ReactNode
}

function StageItem({ name, zoom, selected, box, onFocus, onPointerDown, round = false, marked = false, children }: StageItemProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={name}
      aria-pressed={selected}
      onFocus={onFocus}
      onPointerDown={onPointerDown}
      className={cx(
        'absolute cursor-move touch-none',
        round && 'rounded-[50%]',
        selected ? 'outline-2 outline-accent' : marked ? 'outline-1 outline-fg/70 outline-dashed' : 'outline-1 outline-transparent outline-dashed hover:pointer-fine:outline-fg/70',
      )}
      style={boxStyle(box, zoom, marked ? 0 : MIN_TARGET)}
    >
      {selected && children}
    </div>
  )
}

const END_PLACE = { 1: '-left-2', 2: '-right-2' } as const

function ElementItem({ element, plan, onSelect, onBegin, ...item }: ItemProps & { element: PhotoElement }) {
  const box = elementBox(plan, element)
  const corners: readonly Corner[] = element.kind === 'text' ? ['se'] : element.kind === 'rect' || element.kind === 'ellipse' ? CORNERS : []
  const ends: ReadonlyArray<1 | 2> = element.kind === 'line' || element.kind === 'arrow' ? [1, 2] : []
  return (
    <StageItem {...item} box={box} onFocus={() => onSelect(element.id)} onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'move', element, box, from }))}>
      {corners.map((corner) => (
        <span key={corner} aria-hidden="true" onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'resize', element, box, corner, from }))} className={cx(HANDLE, CORNER_PLACE[corner])} />
      ))}
      {ends.map((end) => (
        <span key={end} aria-hidden="true" onPointerDown={(event) => onBegin(event, () => ({ kind: 'end', element, end }))} className={cx(HANDLE, 'top-1/2 -translate-y-1/2 cursor-crosshair', END_PLACE[end])} />
      ))}
    </StageItem>
  )
}

function RegionItem({ region, plan, onSelect, onBegin, ...item }: ItemProps & { region: HideRegion }) {
  const box = regionBox(plan, region)
  return (
    <StageItem {...item} box={box} round={region.ellipse} marked onFocus={() => onSelect(region.id)} onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'move-region', region, box, from }))}>
      {CORNERS.map((corner) => (
        <span key={corner} aria-hidden="true" onPointerDown={(event) => onBegin(event, () => ({ kind: 'resize-region', region, box, corner }))} className={cx(HANDLE, CORNER_PLACE[corner])} />
      ))}
    </StageItem>
  )
}

/**
 * A foto editada e, por cima dela, o que se pode pegar: elementos, áreas escondidas, desenho e recorte. Mouse e
 * toque aqui; teclado (setas, Delete) pelo casco do editor, e os controles do painel fazem o mesmo sem arrastar.
 */
export function PhotoStage({ bitmap, error, label, plan, mode, elements, regions, selectedId, pen, onSelect, onElement, onRegion, onAddRegion, onAddStroke, onGestureEnd, renderCrop }: PhotoStageProps) {
  const { ref, room } = useRoom()
  const stage = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const pressed = useRef<{ x: number; y: number; dragging: boolean }>({ x: 0, y: 0, dragging: false })
  const [draft, setDraft] = useState<{ area?: Box; stroke?: readonly Point[] }>({})
  const size = fitInside(plan.output, room)
  const zoom = size.width / plan.output.width

  // O que tinha o foco foi apagado: o foco fica na prévia, e não no topo da página.
  useEffect(() => {
    if (selectedId === null && document.activeElement === document.body) stage.current?.focus({ preventScroll: true })
  }, [selectedId])

  const placeholder = error ? <p className="max-w-text text-center text-secondary text-danger">{error}</p> : <p className="text-secondary text-fg-muted">Abrindo a prévia…</p>
  const picture = bitmap && room.width > 0 ? <Picture bitmap={bitmap} label={label} size={size} /> : null

  function pointOf(event: PointerEvent): Point {
    const rect = stage.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return { x: 0, y: 0 }
    return { x: ((event.clientX - rect.left) / rect.width) * plan.output.width, y: ((event.clientY - rect.top) / rect.height) * plan.output.height }
  }

  function begin(event: PointerEvent, next: Gesture | ((from: Point) => Gesture)) {
    if (event.button !== 0 || gesture.current) return
    event.stopPropagation()
    stage.current?.setPointerCapture(event.pointerId)
    pressed.current = { x: event.clientX, y: event.clientY, dragging: mode === 'draw' }
    gesture.current = typeof next === 'function' ? next(pointOf(event)) : next
  }

  function handleDown(event: PointerEvent) {
    if (event.button !== 0) return
    if (mode === 'select' || mode === 'hide') onSelect(null)
    const from = pointOf(event)
    if (mode === 'hide') begin(event, { kind: 'area', from })
    else if (mode === 'draw') {
      begin(event, { kind: 'stroke' })
      setDraft({ stroke: [from] })
    }
  }

  function handleMove(event: PointerEvent) {
    const current = gesture.current
    if (!current) return
    const start = pressed.current
    if (!start.dragging) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return
      start.dragging = true
    }
    const to = pointOf(event)
    switch (current.kind) {
      case 'move':
        onElement(moveElementTo(plan, current.element, { x: current.box.x + to.x - current.from.x, y: current.box.y + to.y - current.from.y }))
        break
      case 'resize':
        if (current.element.kind === 'text') onElement(scaleText(plan, current.element, current.from, to))
        else if (current.element.kind === 'rect' || current.element.kind === 'ellipse') onElement(shapeFromBox(plan, current.element, resizeBox(current.box, current.corner, to)))
        break
      case 'end':
        if (current.element.kind === 'line' || current.element.kind === 'arrow') onElement(moveEnd(plan, current.element, current.end, to))
        break
      case 'move-region':
        onRegion(moveRegionTo(plan, current.region, { x: current.box.x + to.x - current.from.x, y: current.box.y + to.y - current.from.y }))
        break
      case 'resize-region':
        onRegion({ ...current.region, ...regionFromBox(plan, resizeBox(current.box, current.corner, to)) })
        break
      case 'area': {
        const end = { x: Math.min(plan.output.width, Math.max(0, to.x)), y: Math.min(plan.output.height, Math.max(0, to.y)) }
        setDraft({ area: { x: (current.from.x + end.x) / 2, y: (current.from.y + end.y) / 2, width: Math.abs(end.x - current.from.x), height: Math.abs(end.y - current.from.y), rotation: 0 } })
        break
      }
      case 'stroke':
        setDraft(({ stroke = [] }) => ({ stroke: [...stroke, to] }))
        break
    }
  }

  function handleUp() {
    const current = gesture.current
    gesture.current = null
    if (!current) return
    if (current.kind === 'area' && draft.area && draft.area.width > 2 && draft.area.height > 2) onAddRegion(regionFromBox(plan, draft.area))
    if (current.kind === 'stroke' && draft.stroke) {
      onAddStroke(
        draft.stroke.flatMap((point) => {
          const { x, y } = pointFromOutput(plan, point.x, point.y)
          return [x, y]
        }),
      )
    }
    setDraft({})
    onGestureEnd()
  }

  return (
    <div ref={ref} className="relative grid size-full place-items-center">
      {!picture ? (
        placeholder
      ) : mode === 'crop' ? (
        renderCrop(picture)
      ) : (
        <div
          ref={stage}
          role="group"
          aria-label={mode === 'hide' ? 'Foto com as áreas escondidas' : 'Foto editada'}
          tabIndex={-1}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className={cx('relative select-none focus:outline-none', (mode === 'hide' || mode === 'draw') && 'cursor-crosshair touch-none')}
          style={size}
        >
          {picture}
          {mode === 'select' && elements.map((element) => <ElementItem key={element.id} element={element} name={elementName(element, elements)} plan={plan} zoom={zoom} selected={element.id === selectedId} onSelect={onSelect} onBegin={begin} />)}
          {mode === 'hide' && regions.map((region, index) => <RegionItem key={region.id} region={region} name={`Área ${index + 1}`} plan={plan} zoom={zoom} selected={region.id === selectedId} onSelect={onSelect} onBegin={begin} />)}
          {draft.area && <div className="pointer-events-none absolute border-2 border-accent bg-accent-soft" style={boxStyle(draft.area, zoom)} />}
          {draft.stroke && (
            <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" viewBox={`0 0 ${plan.output.width} ${plan.output.height}`}>
              <polyline points={draft.stroke.map(({ x, y }) => `${x},${y}`).join(' ')} fill="none" stroke={pen.color} strokeOpacity={pen.opacity} strokeWidth={Math.max(1, lengthInContent(plan, pen.thickness))} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </div>
      )}
      {picture && error && (
        <p role="alert" className="absolute inset-x-0 bottom-0 rounded-md bg-danger-subtle px-3 py-2 text-center text-secondary text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
