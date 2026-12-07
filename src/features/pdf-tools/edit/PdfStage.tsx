import { MessageSquare } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { cx } from '../../../components/ui/cx'
import { Icon } from '../../../components/ui/Icon'
import { lineEnds, type PageElement } from '../../../core/pdf/edit'
import { LINE_HEIGHT } from '../../../core/pdf/elements'
import type { Size } from '../../../core/pdf/stamps'
import { BrokenPage } from '../../kit/PdfPreview'
import { CSS_FONTS, itemName, resizeItem, type Handle } from './page-items'

/** `view`: só mostra (o original); `select`: mexer nos itens; `draw`: desenhar com o dedo ou o mouse. */
export type StageMode = 'view' | 'select' | 'draw'

export interface Pen {
  color: string
  line: number
}

interface PdfStageProps {
  /** "Página 2". */
  label: string
  /** A página como sai (com o giro). */
  size: Size
  /** A página do arquivo como aparece nele, antes do giro a mais. */
  base: Size
  rotation: number
  imageUrl: string | undefined
  blank: boolean
  broken: boolean
  elements: readonly PageElement[]
  imageUrls: ReadonlyMap<Blob, string>
  mode: StageMode
  selectedId: string | null
  pen: Pen
  /** Numeração, cabeçalho e marca d'água, por cima da página. */
  overlay?: ReactNode
  onSelect: (id: string | null) => void
  onElement: (next: PageElement) => void
  onAddInk: (stroke: ReadonlyArray<readonly [number, number]>) => void
  /** Soltou o dedo ou o botão: a próxima mudança é outro passo de desfazer. */
  onGestureEnd: () => void
}

/** Página pequena aparece maior, até aqui. */
const MAX_ZOOM = 3
/** Um tremido do dedo não é arrasto (px da tela). */
const DRAG_THRESHOLD = 4
/** Área de pegar de um item, em px da tela: fina demais, o dedo não acha. */
const MIN_TARGET = 28

const HANDLES: readonly Handle[] = ['nw', 'ne', 'sw', 'se']
// A área de pegar cresce só para fora: num item pequeno (um texto curto), as alças cobririam o meio, e arrastar
// mudaria o tamanho em vez de mover.
const HANDLE_PLACE: Record<Handle, string> = {
  nw: '-top-2 -left-2 cursor-nwse-resize after:-top-3.5 after:-left-3.5 after:right-0 after:bottom-0',
  ne: '-top-2 -right-2 cursor-nesw-resize after:-top-3.5 after:-right-3.5 after:bottom-0 after:left-0',
  sw: '-bottom-2 -left-2 cursor-nesw-resize after:top-0 after:right-0 after:-bottom-3.5 after:-left-3.5',
  se: '-right-2 -bottom-2 cursor-nwse-resize after:top-0 after:-right-3.5 after:-bottom-3.5 after:left-0',
}

type Gesture = { kind: 'move'; origin: PageElement; from: Point } | { kind: 'resize'; origin: PageElement; handle: Handle; from: Point } | { kind: 'stroke' }

type Point = readonly [number, number]

function useRoom() {
  const ref = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState<Size>({ width: 0, height: 0 })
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

interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** Onde o item se pega, em px da tela: a caixa dele, com um mínimo para o dedo. */
function hitBox(element: PageElement, zoom: number): Box {
  const width = Math.max(MIN_TARGET, element.width * zoom)
  const height = Math.max(MIN_TARGET, element.height * zoom)
  return { left: (element.x + element.width / 2) * zoom - width / 2, top: (element.y + element.height / 2) * zoom - height / 2, width, height }
}

/** Formas, traços e destaques desenhados nas medidas da página (pontos). */
function ShapePath({ element }: { element: PageElement }) {
  const opacity = element.opacity ?? 1
  const { x, y, width, height } = element
  switch (element.kind) {
    case 'highlight':
      return <rect x={x} y={y} width={width} height={height} fill={element.color} opacity={opacity} style={{ mixBlendMode: 'multiply' }} />
    case 'cover':
      return <rect x={x} y={y} width={width} height={height} fill={element.color} />
    case 'rect':
    case 'ellipse':
    case 'line':
    case 'arrow':
    case 'ink': {
      const common = { fill: 'none', stroke: element.stroke, strokeWidth: element.line, opacity, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
      if (element.kind === 'rect' || element.kind === 'ellipse') {
        const fill = element.fill ?? 'none'
        return element.kind === 'rect' ? <rect x={x} y={y} width={width} height={height} {...common} fill={fill} /> : <ellipse cx={x + width / 2} cy={y + height / 2} rx={width / 2} ry={height / 2} {...common} fill={fill} />
      }
      if (element.kind === 'ink') return <>{element.points.map((stroke, index) => <polyline key={index} points={stroke.map(([px, py]) => `${x + px * width},${y + py * height}`).join(' ')} {...common} />)}</>
      if (!('flip' in element)) return null
      const [from, to] = lineEnds(element)
      const angle = Math.atan2(to[1] - from[1], to[0] - from[0])
      const head = Math.max(8, element.line * 4)
      const wing = (side: number) => `M${to[0]},${to[1]} L${to[0] + Math.cos(angle + Math.PI + side * 0.45) * head},${to[1] + Math.sin(angle + Math.PI + side * 0.45) * head}`
      return <path d={`M${from[0]},${from[1]} L${to[0]},${to[1]} ${element.kind === 'arrow' ? `${wing(-1)} ${wing(1)}` : ''}`} {...common} />
    }
    default:
      return null
  }
}

/** O item como vai para o arquivo, dentro da área de pegar. */
function ItemContent({ element, zoom, hit, imageUrls }: { element: PageElement; zoom: number; hit: Box; imageUrls: ReadonlyMap<Blob, string> }) {
  const place = { left: element.x * zoom - hit.left, top: element.y * zoom - hit.top, width: element.width * zoom, height: element.height * zoom }
  const opacity = element.opacity ?? 1
  switch (element.kind) {
    case 'text':
      return (
        <div
          className="absolute whitespace-pre"
          style={{ ...place, fontFamily: CSS_FONTS[element.family], fontSize: element.size * zoom, lineHeight: LINE_HEIGHT, fontWeight: element.bold ? 700 : 400, fontStyle: element.italic ? 'italic' : 'normal', color: element.color, opacity }}
        >
          {element.text}
        </div>
      )
    case 'image': {
      const url = imageUrls.get(element.blob)
      return url ? <img src={url} alt="" draggable={false} className="absolute max-w-none" style={{ ...place, opacity }} /> : null
    }
    case 'note':
      return (
        <span className="absolute grid place-items-center rounded-sm bg-warning text-bg" style={place}>
          <Icon icon={MessageSquare} size="sm" />
        </span>
      )
    default:
      return (
        <svg
          aria-hidden="true"
          viewBox={`${hit.left / zoom} ${hit.top / zoom} ${hit.width / zoom} ${hit.height / zoom}`}
          // As pontas da linha e da seta caem nos cantos, nas alças (vazadas para elas): o traço vem por cima, e o toque passa para a alça.
          className={cx('absolute inset-0 size-full overflow-visible', (element.kind === 'line' || element.kind === 'arrow') && 'pointer-events-none z-1')}
        >
          <ShapePath element={element} />
        </svg>
      )
  }
}

/**
 * Uma página do PDF como vai sair: a página (girada, se for o caso), as marcas repetidas e os itens postos nela, nas
 * medidas exatas do arquivo. Mouse e toque aqui; o teclado (setas, Delete) pelo casco do editor, e os controles do
 * painel fazem o mesmo sem arrastar.
 */
export function PdfStage({ label, size, base, rotation, imageUrl, blank, broken, elements, imageUrls, mode, selectedId, pen, overlay, onSelect, onElement, onAddInk, onGestureEnd }: PdfStageProps) {
  const { ref, room } = useRoom()
  const surface = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const pressed = useRef({ x: 0, y: 0, dragging: false })
  const [stroke, setStroke] = useState<Point[]>([])
  const zoom = room.width > 0 ? Math.min(room.width / size.width, room.height / size.height, MAX_ZOOM) : 0
  const shown = { width: Math.floor(size.width * zoom), height: Math.floor(size.height * zoom) }
  const picture = { width: base.width * zoom, height: base.height * zoom }

  // O item focado foi apagado: o foco fica na página, e não no topo da tela.
  useEffect(() => {
    if (selectedId === null && document.activeElement === document.body) surface.current?.focus({ preventScroll: true })
  }, [selectedId])

  function pointOf(event: PointerEvent): Point {
    const rect = surface.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return [0, 0]
    return [((event.clientX - rect.left) / rect.width) * size.width, ((event.clientY - rect.top) / rect.height) * size.height]
  }

  function begin(event: PointerEvent, next: Gesture) {
    if (event.button !== 0 || gesture.current) return
    event.stopPropagation()
    surface.current?.setPointerCapture(event.pointerId)
    pressed.current = { x: event.clientX, y: event.clientY, dragging: next.kind === 'stroke' }
    gesture.current = next
  }

  function handleDown(event: PointerEvent) {
    if (event.button !== 0 || mode === 'view') return
    if (mode === 'select') {
      onSelect(null)
      return
    }
    begin(event, { kind: 'stroke' })
    setStroke([pointOf(event)])
  }

  function handleMove(event: PointerEvent) {
    const current = gesture.current
    if (!current) return
    const start = pressed.current
    if (!start.dragging) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return
      start.dragging = true
    }
    const [x, y] = pointOf(event)
    if (current.kind === 'stroke') setStroke((points) => [...points, [x, y]])
    else if (current.kind === 'move') onElement({ ...current.origin, x: current.origin.x + x - current.from[0], y: current.origin.y + y - current.from[1] })
    else onElement(resizeItem(current.origin, current.handle, x - current.from[0], y - current.from[1]))
  }

  function handleUp() {
    const current = gesture.current
    gesture.current = null
    if (!current) return
    if (current.kind === 'stroke') {
      if (stroke.length > 1) onAddInk(stroke)
      setStroke([])
    }
    onGestureEnd()
  }

  return (
    <div ref={ref} className="grid size-full place-items-center overflow-hidden">
      {zoom > 0 && (
        <div
          ref={surface}
          role="group"
          aria-label={label}
          tabIndex={-1}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className={cx('relative overflow-hidden bg-paper shadow-sm select-none focus:outline-none', mode === 'draw' && 'cursor-crosshair touch-none')}
          style={shown}
        >
          {!blank && imageUrl && (
            <img
              src={imageUrl}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none transition-transform duration-(--dur-2)"
              style={{ left: (shown.width - picture.width) / 2, top: (shown.height - picture.height) / 2, width: picture.width, height: picture.height, rotate: `${rotation}deg` }}
            />
          )}
          {!blank && broken && <BrokenPage />}
          {overlay}
          {elements.map((element) => {
            const hit = hitBox(element, zoom)
            const selected = element.id === selectedId
            return (
              <div
                key={element.id}
                role="button"
                tabIndex={mode === 'select' ? 0 : -1}
                aria-label={itemName(element, elements)}
                aria-pressed={selected}
                onFocus={() => mode === 'select' && onSelect(element.id)}
                onPointerDown={(event) => mode === 'select' && begin(event, { kind: 'move', origin: element, from: pointOf(event) })}
                className={cx(
                  'absolute',
                  mode === 'select' ? 'cursor-move touch-none' : 'pointer-events-none',
                  selected ? 'outline-2 outline-accent' : 'outline-1 outline-transparent outline-dashed hover:pointer-fine:outline-fg/70',
                )}
                style={hit}
              >
                <ItemContent element={element} zoom={zoom} hit={hit} imageUrls={imageUrls} />
                {selected &&
                  mode === 'select' &&
                  element.kind !== 'note' &&
                  HANDLES.map((handle) => (
                    <span
                      key={handle}
                      aria-hidden="true"
                      onPointerDown={(event) => begin(event, { kind: 'resize', origin: element, handle, from: pointOf(event) })}
                      className={cx('absolute size-4 touch-none rounded-full border-2 border-accent after:absolute after:rounded-full', element.kind === 'line' || element.kind === 'arrow' ? 'bg-transparent' : 'bg-bg', HANDLE_PLACE[handle])}
                    />
                  ))}
              </div>
            )
          })}
          {stroke.length > 1 && (
            <svg aria-hidden="true" viewBox={`0 0 ${size.width} ${size.height}`} className="pointer-events-none absolute inset-0 size-full">
              <polyline points={stroke.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke={pen.color} strokeWidth={pen.line} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </div>
      )}
    </div>
  )
}
