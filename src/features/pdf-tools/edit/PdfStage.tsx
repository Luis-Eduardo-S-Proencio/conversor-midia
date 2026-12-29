import { MessageSquare } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { cx } from '../../../components/ui/cx'
import { Icon } from '../../../components/ui/Icon'
import { lineEnds, moveElement, moveLineEnd, type PageElement } from '../../../core/pdf/edit'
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
/** Ponta da seta: o comprimento das abas (pontos) e a abertura de cada uma (radianos), iguais no arquivo (`draw.ts`). */
const arrowHead = (line: number) => Math.max(8, line * 4)
const WING = 0.45

const HANDLES: readonly Handle[] = ['nw', 'ne', 'sw', 'se']
/**
 * Na assinatura, também o meio de cada lado, para esticar. São menores que as dos cantos: cabem entre elas até no
 * menor lado (`MIN_TARGET`), e um nome digitado é sempre baixo.
 */
const SIGNATURE_HANDLES: readonly Handle[] = [...HANDLES, 'n', 'e', 's', 'w']

// A área de pegar cresce só para fora: num item pequeno (um texto curto), as alças cobririam o meio, e arrastar
// mudaria o tamanho em vez de mover.
const HANDLE_PLACE: Record<Handle, string> = {
  nw: 'size-4 -top-2 -left-2 cursor-nwse-resize after:-top-3.5 after:-left-3.5 after:right-0 after:bottom-0',
  ne: 'size-4 -top-2 -right-2 cursor-nesw-resize after:-top-3.5 after:-right-3.5 after:bottom-0 after:left-0',
  sw: 'size-4 -bottom-2 -left-2 cursor-nesw-resize after:top-0 after:right-0 after:-bottom-3.5 after:-left-3.5',
  se: 'size-4 -right-2 -bottom-2 cursor-nwse-resize after:top-0 after:-right-3.5 after:-bottom-3.5 after:left-0',
  n: 'size-3 -top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize after:-inset-x-1 after:-top-4 after:bottom-0',
  s: 'size-3 -bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize after:-inset-x-1 after:top-0 after:-bottom-4',
  e: 'size-3 top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize after:-inset-y-1 after:-right-4 after:left-0',
  w: 'size-3 top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize after:-inset-y-1 after:right-0 after:-left-4',
}
/** As pontas da linha e da seta: a de onde sai fica à esquerda da faixa girada, a da seta à direita. */
const END_PLACE = { 0: '-left-2', 1: '-right-2' } as const

type LineItem = Extract<PageElement, { kind: 'line' | 'arrow' }>

const isLine = (element: PageElement): element is LineItem => element.kind === 'line' || element.kind === 'arrow'

type Gesture =
  | { kind: 'move'; origin: PageElement; from: Point }
  | { kind: 'resize'; origin: PageElement; handle: Handle; from: Point }
  /** Uma ponta da linha ou da seta: anda o que o ponteiro andou (pega fora do centro, não pula para baixo dele). */
  | { kind: 'end'; origin: LineItem; end: 0 | 1; from: Point }
  | { kind: 'stroke' }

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

/**
 * Onde a linha ou a seta se pega, em px da tela: uma faixa ao longo do traço, girada com ele (a caixa inteira, na
 * diagonal, cobriria espaço vazio e o que está embaixo), com a largura das abas da seta e um mínimo para o dedo.
 */
function lineHit(element: LineItem, zoom: number): Box & { rotation: number } {
  const [from, to] = lineEnds(element)
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const thickness = element.kind === 'arrow' ? arrowHead(element.line) * Math.sin(WING) * 2 + element.line : element.line
  const width = Math.max(MIN_TARGET, length * zoom)
  const height = Math.max(MIN_TARGET, thickness * zoom)
  const middle = [((from[0] + to[0]) / 2) * zoom, ((from[1] + to[1]) / 2) * zoom] as const
  const rotation = length > 0 ? (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI : 0
  return { left: middle[0] - width / 2, top: middle[1] - height / 2, width, height, rotation }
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
      if (!isLine(element)) return null
      const [from, to] = lineEnds(element)
      const angle = Math.atan2(to[1] - from[1], to[0] - from[0])
      const head = arrowHead(element.line)
      const wing = (side: number) => `M${to[0]},${to[1]} L${to[0] + Math.cos(angle + Math.PI + side * WING) * head},${to[1] + Math.sin(angle + Math.PI + side * WING) * head}`
      return <path d={`M${from[0]},${from[1]} L${to[0]},${to[1]} ${element.kind === 'arrow' ? `${wing(-1)} ${wing(1)}` : ''}`} {...common} />
    }
    default:
      return null
  }
}

/**
 * A linha ou a seta dentro da faixa girada: o desenho continua nas medidas da página (o mesmo `ShapePath`), num SVG
 * que gira de volta em torno do meio do traço. A área nunca tem lado zero (o SVG não desenha com o `viewBox` vazio).
 */
function LineContent({ element, zoom, rotation }: { element: LineItem; zoom: number; rotation: number }) {
  const [from, to] = lineEnds(element)
  const half = { x: Math.max(Math.abs(to[0] - from[0]) / 2, 1), y: Math.max(Math.abs(to[1] - from[1]) / 2, 1) }
  const middle = { x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2 }
  return (
    <svg
      aria-hidden="true"
      viewBox={`${middle.x - half.x} ${middle.y - half.y} ${half.x * 2} ${half.y * 2}`}
      // Por cima das alças das pontas, que são vazadas: o traço fica à vista, e o toque passa para a alça.
      className="pointer-events-none absolute top-1/2 left-1/2 z-1 overflow-visible"
      style={{ width: half.x * 2 * zoom, height: half.y * 2 * zoom, translate: '-50% -50%', rotate: `${-rotation}deg` }}
    >
      <ShapePath element={element} />
    </svg>
  )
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
        <svg aria-hidden="true" viewBox={`${hit.left / zoom} ${hit.top / zoom} ${hit.width / zoom} ${hit.height / zoom}`} className="absolute inset-0 size-full overflow-visible">
          <ShapePath element={element} />
        </svg>
      )
  }
}

const HANDLE = 'absolute touch-none rounded-full border-2 border-accent after:absolute after:rounded-full'

/**
 * Uma página do PDF como vai sair: a página (girada, se for o caso), as marcas repetidas e os itens postos nela, nas
 * medidas exatas do arquivo. Mouse e toque aqui; o teclado (setas, Delete) pelo casco do editor, e os controles do
 * painel fazem o mesmo sem arrastar. Um gesto é do ponteiro que o começou (um segundo dedo não mexe nele), e cada
 * mudança vai ao editor no máximo uma vez por quadro da tela.
 */
export function PdfStage({ label, size, base, rotation, imageUrl, blank, broken, elements, imageUrls, mode, selectedId, pen, overlay, onSelect, onElement, onAddInk, onGestureEnd }: PdfStageProps) {
  const { ref, room } = useRoom()
  const surface = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const pressed = useRef({ id: -1, x: 0, y: 0, dragging: false })
  const frame = useRef(0)
  const pending = useRef<(() => void) | null>(null)
  const [stroke, setStroke] = useState<Point[]>([])
  const zoom = room.width > 0 ? Math.min(room.width / size.width, room.height / size.height, MAX_ZOOM) : 0
  const shown = { width: Math.floor(size.width * zoom), height: Math.floor(size.height * zoom) }
  const picture = { width: base.width * zoom, height: base.height * zoom }

  // O item focado foi apagado: o foco fica na página, e não no topo da tela.
  useEffect(() => {
    if (selectedId === null && document.activeElement === document.body) surface.current?.focus({ preventScroll: true })
  }, [selectedId])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function pointOf(event: PointerEvent): Point {
    const rect = surface.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return [0, 0]
    return [((event.clientX - rect.left) / rect.width) * size.width, ((event.clientY - rect.top) / rect.height) * size.height]
  }

  /** A última mudança espera o próximo quadro da tela: o ponteiro manda mais eventos do que a tela mostra. */
  function schedule(apply: () => void) {
    pending.current = apply
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const run = pending.current
      pending.current = null
      run?.()
    })
  }

  function flush() {
    cancelAnimationFrame(frame.current)
    frame.current = 0
    const run = pending.current
    pending.current = null
    run?.()
  }

  function begin(event: PointerEvent, next: Gesture) {
    if (event.button !== 0 || gesture.current) return
    event.stopPropagation()
    // Um texto do painel que ficou selecionado seria o copiado pelo Ctrl+C, no lugar do item.
    getSelection()?.removeAllRanges()
    surface.current?.setPointerCapture(event.pointerId)
    pressed.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: next.kind === 'stroke' }
    gesture.current = next
  }

  function handleDown(event: PointerEvent) {
    // Outro dedo com um gesto em andamento: nada muda (nem a escolha).
    if (event.button !== 0 || mode === 'view' || gesture.current) return
    if (mode === 'select') {
      onSelect(null)
      return
    }
    begin(event, { kind: 'stroke' })
    setStroke([pointOf(event)])
  }

  function handleMove(event: PointerEvent) {
    const current = gesture.current
    const start = pressed.current
    if (!current || event.pointerId !== start.id) return
    if (!start.dragging) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return
      start.dragging = true
    }
    const [x, y] = pointOf(event)
    const [dx, dy] = current.kind === 'stroke' ? [0, 0] : [x - current.from[0], y - current.from[1]]
    switch (current.kind) {
      case 'stroke':
        setStroke((points) => [...points, [x, y]])
        break
      case 'move':
        schedule(() => onElement(moveElement(current.origin, dx, dy, size)))
        break
      case 'resize': {
        // Com Shift, o canto da assinatura também estica.
        const free = event.shiftKey && current.origin.signature === true
        schedule(() => onElement(resizeItem(current.origin, current.handle, dx, dy, free)))
        break
      }
      case 'end': {
        const [endX, endY] = lineEnds(current.origin)[current.end]
        schedule(() => onElement(moveLineEnd(current.origin, current.end, [endX + dx, endY + dy], size)))
        break
      }
    }
  }

  function handleUp(event: PointerEvent) {
    const current = gesture.current
    if (!current || event.pointerId !== pressed.current.id) return
    gesture.current = null
    flush()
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
            const line = isLine(element) ? lineHit(element, zoom) : null
            const hit = line ?? hitBox(element, zoom)
            const selected = element.id === selectedId
            const handles = selected && mode === 'select' && element.kind !== 'note'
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
                style={line ? { left: line.left, top: line.top, width: line.width, height: line.height, rotate: `${line.rotation}deg` } : hit}
              >
                {line && isLine(element) ? <LineContent element={element} zoom={zoom} rotation={line.rotation} /> : <ItemContent element={element} zoom={zoom} hit={hit} imageUrls={imageUrls} />}
                {handles &&
                  isLine(element) &&
                  ([0, 1] as const).map((end) => (
                    <span
                      key={end}
                      aria-hidden="true"
                      onPointerDown={(event) => begin(event, { kind: 'end', origin: element, end, from: pointOf(event) })}
                      className={cx(HANDLE, 'size-4 top-1/2 -translate-y-1/2 cursor-crosshair bg-transparent after:-inset-3.5', END_PLACE[end])}
                    />
                  ))}
                {handles &&
                  !isLine(element) &&
                  (element.signature ? SIGNATURE_HANDLES : HANDLES).map((handle) => (
                    <span key={handle} aria-hidden="true" onPointerDown={(event) => begin(event, { kind: 'resize', origin: element, handle, from: pointOf(event) })} className={cx(HANDLE, 'bg-bg', HANDLE_PLACE[handle])} />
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
