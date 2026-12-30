import { ZoomIn, ZoomOut } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { BusyNote } from '../../../components/ui/BusyNote'
import { IconButton } from '../../../components/ui/Button'
import { cx } from '../../../components/ui/cx'
import { dragInFrame, lengthInContent, pointFromOutput, watermarkApplies, type FramePlan, type Framing, type HideRegion, type LineElement, type PhotoElement, type ShapeElement, type TextElement, type WatermarkEdit } from '../../../core/image/photo-edit'
import { CORNERS, boxCorner, elementBox, elementName, guidesFor, lineEnd, moveElementTo, moveElementsBy, moveEnd, moveRegionTo, regionBox, regionFromBox, resizeBox, scaleText, shapeFromBox, snapToGuides, turnBy, type Box, type Corner, type Guides, type Point } from '../../../core/image/photo-elements'
import type { Dimensions } from '../../../core/image/resize'
import { placeFromCenter, stampCenter, stampSize, type Stamp } from '../../../core/image/watermark'
import { ColorPickArea, ColorPickNote } from './ColorPicker'
import { ElementLayer, type LayerArea } from './ElementLayer'
import { TextOnPhoto } from './TextOnPhoto'
import type { WatermarkArt } from './useWatermarkArt'

/** `view`: só mostra; `select`: mexer nos elementos; `hide`: marcar áreas; `draw`: desenhar; `crop`: recortar. */
export type StageMode = 'view' | 'select' | 'hide' | 'draw' | 'crop'

/** A marca d'água, quando escolhida na prévia (não é um elemento: vale para todas as fotos). */
export const WATERMARK_ID = 'marca-dagua'

export interface Pen {
  color: string
  thickness: number
  opacity: number
}

/** O que a camada desenha por cima da foto (pode ser outra receita que a dos elementos que se pegam: o original). */
export interface StageLayer {
  elements: readonly PhotoElement[]
  watermark: WatermarkEdit
  art: WatermarkArt
}

interface PhotoStageProps {
  bitmap: ImageBitmap | null
  error: string
  /** "Prévia de foto.jpg". */
  label: string
  plan: FramePlan
  mode: StageMode
  layer: StageLayer
  elements: readonly PhotoElement[]
  regions: readonly HideRegion[]
  selectedId: string | null
  /** Todos os escolhidos (o `selectedId` e os que vieram junto): arrastar um deles leva todos. */
  selectedIds: readonly string[]
  /** "Escolher vários" ligado: tocar num elemento junta ou tira da escolha, como com Shift, Ctrl ou ⌘. */
  picking: boolean
  pen: Pen
  onSelect: (id: string | null) => void
  /** Junta à escolha ou tira dela. */
  onToggle: (id: string) => void
  onElement: (element: PhotoElement) => void
  /** Vários elementos mudados de uma vez (arrastar o grupo): um passo só de desfazer. */
  onElements: (elements: PhotoElement[]) => void
  onWatermark: (watermark: WatermarkEdit) => void
  onRegion: (region: HideRegion) => void
  onAddRegion: (area: Pick<HideRegion, 'x' | 'y' | 'width' | 'height'>) => void
  onAddStroke: (points: number[]) => void
  /** Soltou o dedo ou o botão: a próxima mudança é outro passo de desfazer. */
  onGestureEnd: () => void
  /** O texto que está sendo escrito na própria foto. */
  writingId?: string | null
  /** O que se faz com o selecionado, num canto da foto (no celular). */
  overlay?: ReactNode
  /** Conta-gotas ligado: o próximo toque na foto entrega a cor daquele ponto. */
  picker?: (color: string) => void
  onPicked?: () => void
  onWrite?: (id: string) => void
  onWriteEnd?: () => void
  /** Com a moldura aberta: arrastar o fundo move a foto dentro dela, e a pinça a amplia (no lugar do zoom da tela). */
  framing?: Framing
  onFraming?: (framing: Framing) => void
  /** A área de recorte em volta da foto, no modo de recortar. */
  renderCrop: (picture: ReactNode) => ReactNode
  /** Maior lado em que a foto aparece, em px do aparelho: com zoom, a prévia precisa de mais detalhe. */
  onDetail?: (side: number) => void
}

/** Foto pequena aparece maior, mas não a ponto de virar um borrão. */
const MAX_ZOOM = 8
/** Um tremido do dedo não é arrasto (px da tela). */
const DRAG_THRESHOLD = 4
/** Distância (px da tela) em que o centro gruda numa guia. */
const SNAP_DISTANCE = 6
/** Paradas do zoom pelos botões, em px da tela por px do arquivo; 400% é o máximo. */
const ZOOM_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]
const MAX_REAL_ZOOM = 4
/** Dois toques (ou clique duplo) contam como um gesto só até este tempo (ms) e esta distância (px da tela). */
const DOUBLE_TAP_MS = 350
const DOUBLE_TAP_DISTANCE = 24
/** Folga da camada dos elementos além da área à mostra, em parte do lado dela (com zoom). */
const AREA_SLACK = 0.125

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName))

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

/** A foto (do Worker) num canvas e, por cima, a camada dos elementos e da marca (desenhada aqui, na hora). */
function Picture({ bitmap, label, size, plan, layer, area }: { bitmap: ImageBitmap; label: string; size: Dimensions; plan: FramePlan; layer: StageLayer; area?: LayerArea }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const draw = () => {
      if (bitmap.width === 0) return
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    }
    draw()
    // Em segundo plano, o celular apaga o canvas para liberar memória: ao voltar, só o texto por cima era redesenhado.
    const back = () => {
      if (document.visibilityState === 'visible') draw()
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('pageshow', back)
    canvas.addEventListener('contextrestored', draw)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('pageshow', back)
      canvas.removeEventListener('contextrestored', draw)
    }
  }, [bitmap])
  return (
    <div className="relative" style={size}>
      <canvas ref={ref} role="img" aria-label={label} className="block bg-checker" style={size} />
      <ElementLayer plan={plan} size={size} area={area} elements={layer.elements} watermark={layer.watermark} art={layer.art} />
    </div>
  )
}

/**
 * Alças: a área de toque (44 px) é maior que o círculo, e o dedo raramente pega o meio. `grip` é a distância do ponto
 * pego até o ponto da alça (o canto, a ponta), somada ao ponteiro a cada movimento; no giro, conta o quanto o ponteiro
 * girou desde `from`. Assim nada pula para baixo do dedo no primeiro movimento.
 */
type Gesture =
  /** `toggle`: escolhendo vários, um toque sem arrastar põe ou tira o elemento da escolha. */
  | { kind: 'move'; element: PhotoElement; box: Box; from: Point; guides: Guides; group: readonly PhotoElement[]; toggle: boolean; write: boolean }
  | { kind: 'resize'; element: PhotoElement; box: Box; corner: Corner; from: Point; grip: Point }
  | { kind: 'rotate'; element: TextElement | ShapeElement; box: Box; from: Point }
  | { kind: 'end'; element: LineElement; end: 1 | 2; grip: Point }
  | { kind: 'mark-move'; mark: WatermarkEdit; stamp: Stamp; box: Box; from: Point; guides: Guides }
  | { kind: 'mark-resize'; mark: WatermarkEdit; stamp: Stamp; box: Box; from: Point; proportion: number; grip: Point }
  | { kind: 'mark-rotate'; mark: WatermarkEdit; box: Box; from: Point }
  | { kind: 'move-region'; region: HideRegion; box: Box; from: Point }
  | { kind: 'resize-region'; region: HideRegion; box: Box; corner: Corner; grip: Point }
  | { kind: 'frame'; framing: Framing; from: Point }
  | { kind: 'area'; from: Point }
  | { kind: 'stroke' }

/** Do ponto pego até o ponto da alça. */
const gripOf = (handle: Point, from: Point): Point => ({ x: handle.x - from.x, y: handle.y - from.y })
const plus = (point: Point, grip: Point): Point => ({ x: point.x + grip.x, y: point.y + grip.y })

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
  /** Alças de mudar o tamanho e de girar: só no principal dos escolhidos. */
  handles?: boolean
  onFocus: () => void
  onPointerDown: (event: PointerEvent) => void
  round?: boolean
  /** Do tamanho exato do que tapa (áreas escondidas); sem isso, a área de pegar tem um mínimo. */
  marked?: boolean
  locked?: boolean
  children: ReactNode
}

function StageItem({ name, zoom, selected, box, handles = selected, onFocus, onPointerDown, round = false, marked = false, locked = false, children }: StageItemProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={locked ? `${name} (travado)` : name}
      aria-pressed={selected}
      onFocus={onFocus}
      onPointerDown={onPointerDown}
      className={cx(
        'absolute touch-none',
        locked ? 'cursor-default' : 'cursor-move',
        round && 'rounded-[50%]',
        selected ? (locked ? 'outline-2 outline-accent outline-dashed' : 'outline-2 outline-accent') : 'outline-1 outline-transparent outline-dashed hover:pointer-fine:outline-fg/70',
      )}
      style={boxStyle(box, zoom, marked ? 0 : MIN_TARGET)}
    >
      {handles && !locked && children}
    </div>
  )
}

/** Alça de girar, acima do meio da caixa, com a haste até ela. */
function RotateHandle({ onPointerDown }: { onPointerDown: (event: PointerEvent) => void }) {
  return (
    <>
      <span aria-hidden="true" className="pointer-events-none absolute -top-6 left-1/2 h-6 w-px -translate-x-1/2 bg-accent" />
      <span aria-hidden="true" onPointerDown={onPointerDown} className={cx(HANDLE, '-top-8 left-1/2 -translate-x-1/2 cursor-grab')} />
    </>
  )
}

const END_PLACE = { 1: '-left-2', 2: '-right-2' } as const

interface ElementItemProps extends ItemProps {
  element: PhotoElement
  guides: () => Guides
  /** Escolhido sozinho: tem as alças (com vários, arrastar move todos). */
  primary: boolean
  /** Os outros escolhidos que andam junto, lidos ao começar a arrastar. */
  group: () => readonly PhotoElement[]
  picking: boolean
  onToggle: (id: string) => void
  /** O texto dele está sendo escrito. */
  writing: boolean
}

function ElementItem({ element, plan, onSelect, onBegin, guides, primary, group, picking, onToggle, writing, ...item }: ElementItemProps) {
  // Enquanto se escreve, o texto curvo aparece reto (`shownLayer`): a moldura acompanha.
  const box = elementBox(plan, writing && element.kind === 'text' ? { ...element, curve: 0 } : element)
  const corners: readonly Corner[] = element.kind === 'text' ? ['se'] : element.kind === 'rect' || element.kind === 'ellipse' ? CORNERS : []
  const line = element.kind === 'line' || element.kind === 'arrow' ? element : null
  const turnable = element.kind === 'text' || element.kind === 'rect' || element.kind === 'ellipse' ? element : null
  function handleDown(event: PointerEvent) {
    if (event.button !== 0) return
    // Sem o foco, que escolheria só este.
    if (picking) event.preventDefault()
    if (event.shiftKey || event.ctrlKey || event.metaKey || (picking && element.locked)) {
      event.preventDefault()
      // O toque não chega à foto, que tiraria a escolha.
      event.stopPropagation()
      onToggle(element.id)
      return
    }
    // Escolhendo vários, arrastar ainda move (o grupo, se ele está nele); só o toque parado escolhe.
    if (!element.locked) return onBegin(event, (from) => ({ kind: 'move', element, box, from, guides: guides(), group: group(), toggle: picking, write: primary && element.kind === 'text' && !picking }))
    // Travado: só escolhe (e o toque não chega à foto, que tiraria a escolha).
    event.stopPropagation()
    onSelect(element.id)
  }
  return (
    <StageItem {...item} box={box} handles={primary} locked={element.locked} onFocus={() => onSelect(element.id)} onPointerDown={handleDown}>
      {corners.map((corner) => (
        <span key={corner} aria-hidden="true" onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'resize', element, box, corner, from, grip: gripOf(boxCorner(box, corner), from) }))} className={cx(HANDLE, CORNER_PLACE[corner])} />
      ))}
      {line &&
        ([1, 2] as const).map((end) => (
          <span key={end} aria-hidden="true" onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'end', element: line, end, grip: gripOf(lineEnd(plan, line, end), from) }))} className={cx(HANDLE, 'top-1/2 -translate-y-1/2 cursor-crosshair', END_PLACE[end])} />
        ))}
      {turnable && <RotateHandle onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'rotate', element: turnable, box, from }))} />}
    </StageItem>
  )
}

/** Onde a marca (posta uma vez) está, em pixels do arquivo. */
function markGeometry(plan: FramePlan, mark: WatermarkEdit, proportion: number): { stamp: Stamp; box: Box } {
  const stamp = stampSize(plan.content, mark, proportion)
  const center = stampCenter(plan.content, mark, stamp)
  return { stamp, box: { x: center.x + (plan.border?.x ?? 0), y: center.y + (plan.border?.y ?? 0), width: stamp.width, height: stamp.height, rotation: -mark.rotation } }
}

function WatermarkItem({ mark, proportion, plan, onSelect, onBegin, guides, ...item }: Omit<ItemProps, 'name'> & { mark: WatermarkEdit; proportion: number; guides: () => Guides }) {
  const { stamp, box } = markGeometry(plan, mark, proportion)
  return (
    <StageItem {...item} name="Marca d’água" box={box} onFocus={() => onSelect(WATERMARK_ID)} onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'mark-move', mark, stamp, box, from, guides: guides() }))}>
      <span aria-hidden="true" onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'mark-resize', mark, stamp, box, from, proportion, grip: gripOf(boxCorner(box, 'se'), from) }))} className={cx(HANDLE, CORNER_PLACE.se)} />
      <RotateHandle onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'mark-rotate', mark, box, from }))} />
    </StageItem>
  )
}

function RegionItem({ region, plan, onSelect, onBegin, ...item }: ItemProps & { region: HideRegion }) {
  const box = regionBox(plan, region)
  return (
    <StageItem {...item} box={box} round={region.ellipse} marked onFocus={() => onSelect(region.id)} onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'move-region', region, box, from }))}>
      {CORNERS.map((corner) => (
        <span key={corner} aria-hidden="true" onPointerDown={(event) => onBegin(event, (from) => ({ kind: 'resize-region', region, box, corner, grip: gripOf(boxCorner(box, corner), from) }))} className={cx(HANDLE, CORNER_PLACE[corner])} />
      ))}
    </StageItem>
  )
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** A marca puxada pela alça do canto: proporção mantida, cresce com a distância ao centro; livre, cada lado anda. */
function resizeMark(plan: FramePlan, { mark, stamp, box, from, proportion }: Extract<Gesture, { kind: 'mark-resize' }>, to: Point): WatermarkEdit {
  if (mark.keepRatio) {
    const before = Math.hypot(from.x - box.x, from.y - box.y)
    if (before < 1) return mark
    const factor = Math.hypot(to.x - box.x, to.y - box.y) / before
    return { ...mark, scale: Math.round(clamp(mark.scale * factor, 5, 100) * 10) / 10 }
  }
  // No giro da marca: quanto o ponto se afasta do centro em cada direção dela.
  const angle = (box.rotation * Math.PI) / 180
  const [dx, dy] = [to.x - box.x, to.y - box.y]
  const width = clamp(Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle)) * 2, 1, plan.content.width)
  const height = Math.max(1, Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle)) * 2)
  const scale = clamp((width / plan.content.width) * 100, 5, 100)
  const natural = ((scale / 100) * plan.content.width * proportion) || stamp.height
  return { ...mark, scale: Math.round(scale * 10) / 10, stretch: Math.round(clamp((height / natural) * 100, 20, 400)) }
}

/**
 * A foto editada e, por cima dela, o que se pode pegar: elementos, marca d'água, áreas escondidas, desenho e recorte.
 * Mouse e toque aqui; teclado (setas, Delete) pelo casco do editor, e os controles do painel fazem o mesmo sem
 * arrastar. Elementos e marca são desenhados na hora pela camada (`ElementLayer`): arrastar não espera o Worker, e cada
 * mudança vai ao estado no máximo uma vez por quadro da tela.
 */
export function PhotoStage({ bitmap, error, label, plan, mode, layer, elements, regions, selectedId, selectedIds, picking, pen, onSelect, onToggle, onElement, onElements, onWatermark, onRegion, onAddRegion, onAddStroke, onGestureEnd, renderCrop, onDetail, writingId = null, overlay, picker, onPicked, onWrite, onWriteEnd, framing, onFraming }: PhotoStageProps) {
  const { ref, room } = useRoom()
  const stage = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  // Zoom: 1 é a foto inteira à vista. Ao mudar, o ponto que estava sob o ponteiro (ou no meio) fica onde estava.
  const [magnify, setMagnify] = useState(1)
  const anchor = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null)
  const panning = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  // Toque: os dedos na área e, com dois, a pinça (distância e zoom do começo e o ponto da foto entre os dedos).
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ distance: number; view: number; fx: number; fy: number; middle: Point; framing?: Framing } | null>(null)
  // O texto tocado sem arrastar: o clique que vem em seguida abre a escrita (só nele o iPhone sobe o teclado).
  const tappedText = useRef<string | null>(null)
  const hovering = useRef(false)
  const [spaceDown, setSpaceDown] = useState(false)
  const [panActive, setPanActive] = useState(false)
  const wheel = useRef<(event: WheelEvent) => void>(() => {})
  const gesture = useRef<Gesture | null>(null)
  // `id`: o ponteiro dono do gesto. Outro (a palma com a caneta, o mouse com o toque) não mexe nele nem o termina.
  const pressed = useRef<{ id: number; x: number; y: number; dragging: boolean }>({ id: -1, x: 0, y: 0, dragging: false })
  // A foto que prendeu o ponteiro do gesto (o mover e o soltar vão para ela).
  const owner = useRef<Element | null>(null)
  // Dois toques: onde o primeiro começou e onde ele terminou (só um toque limpo: sem arrastar, sem pinça).
  const tapStart = useRef<{ id: number; x: number; y: number } | null>(null)
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null)
  const frame = useRef(0)
  const pending = useRef<(() => void) | null>(null)
  const [draft, setDraft] = useState<{ area?: Box; stroke?: readonly Point[] }>({})
  const [snapped, setSnapped] = useState<{ x: number | null; y: number | null }>({ x: null, y: null })
  // Com zoom, a camada dos elementos cobre só esta parte da foto (px do CSS).
  const [shownArea, setShownArea] = useState<LayerArea | null>(null)
  const fit = fitInside(plan.output, room)
  const fitScale = fit.width / plan.output.width
  const maxMagnify = Math.max(1, MAX_REAL_ZOOM / fitScale)
  const view = mode === 'crop' ? 1 : Math.min(magnify, maxMagnify)
  const size = { width: Math.round(fit.width * view), height: Math.round(fit.height * view) }
  const zoom = size.width / plan.output.width
  const mark = layer.watermark
  const markShown = mode === 'select' && watermarkApplies(mark) && mark.layout === 'single' && layer.art.proportion !== null

  // O que tinha o foco foi apagado: o foco fica na prévia, e não no topo da página.
  useEffect(() => {
    if (selectedId === null && document.activeElement === document.body) stage.current?.focus({ preventScroll: true })
  }, [selectedId])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function zoomTo(next: number, at?: { x: number; y: number }) {
    const box = stage.current?.getBoundingClientRect()
    const area = scroller.current?.getBoundingClientRect()
    if (box && area && box.width > 0) {
      const point = at ?? { x: area.left + area.width / 2, y: area.top + area.height / 2 }
      anchor.current = { fx: (point.x - box.left) / box.width, fy: (point.y - box.top) / box.height, x: point.x, y: point.y }
    }
    setMagnify(clamp(next, 1, maxMagnify))
  }

  function zoomStep(direction: 1 | -1) {
    const stop = direction > 0 ? ZOOM_STEPS.find((value) => value > zoom * 1.01) : ZOOM_STEPS.findLast((value) => value < zoom / 1.01)
    zoomTo(stop === undefined ? (direction > 0 ? maxMagnify : 1) : stop / fitScale)
  }

  /** Rola a área até o ponto guardado da foto (`fx`, `fy`) ficar na tela onde estava o ponteiro ou o meio dos dedos. */
  function applyAnchor() {
    const target = anchor.current
    const box = stage.current?.getBoundingClientRect()
    const area = scroller.current
    anchor.current = null
    if (!target || !box || !area) return
    area.scrollLeft += box.left + target.fx * box.width - target.x
    area.scrollTop += box.top + target.fy * box.height - target.y
  }

  useLayoutEffect(applyAnchor, [size.width, size.height])

  /**
   * A parte da foto à mostra na área, com uma folga em volta. Ao rolar (`keep`), a camada só é refeita quando a parte à
   * mostra sai da que já está desenhada: rolar pouco não redesenha nada, e rolar não mostra a beirada vazia.
   */
  function measureArea(keep = false) {
    const box = stage.current?.getBoundingClientRect()
    const area = scroller.current
    if (!box || !area || box.width === 0) return
    const outer = area.getBoundingClientRect()
    const [left, top] = [outer.left + area.clientLeft - box.left, outer.top + area.clientTop - box.top]
    const part = (slack: number) => {
      const [slackX, slackY] = [area.clientWidth * slack, area.clientHeight * slack]
      const x0 = Math.floor(clamp(left - slackX, 0, box.width))
      const y0 = Math.floor(clamp(top - slackY, 0, box.height))
      const x1 = Math.ceil(clamp(left + area.clientWidth + slackX, 0, box.width))
      const y1 = Math.ceil(clamp(top + area.clientHeight + slackY, 0, box.height))
      return { left: x0, top: y0, width: x1 - x0, height: y1 - y0 }
    }
    const shown = part(0)
    const next = part(AREA_SLACK)
    setShownArea((current) => {
      if (!current) return next
      const covers =
        current.left <= shown.left && current.top <= shown.top && current.left + current.width >= shown.left + shown.width && current.top + current.height >= shown.top + shown.height
      if (keep && covers) return current
      return current.left === next.left && current.top === next.top && current.width === next.width && current.height === next.height ? current : next
    })
  }

  // Depois de o zoom rolar a área até o ponto guardado (o efeito de cima).
  useLayoutEffect(() => measureArea(), [size.width, size.height, room.width, room.height])

  useEffect(() => {
    onDetail?.(Math.round(Math.max(size.width, size.height) * (window.devicePixelRatio || 1)))
  }, [size.width, size.height, onDetail])

  // Ctrl (ou ⌘) com a roda ou a pinça do touchpad: zoom no ponto do ponteiro. Precisa de ouvinte não passivo.
  useEffect(() => {
    wheel.current = (event) => {
      if ((!event.ctrlKey && !event.metaKey) || mode === 'crop') return
      event.preventDefault()
      zoomTo(view * Math.exp(-event.deltaY * 0.0025), { x: event.clientX, y: event.clientY })
    }
  })
  useEffect(() => {
    const area = scroller.current
    if (!area) return
    const listen = (event: WheelEvent) => wheel.current(event)
    area.addEventListener('wheel', listen, { passive: false })
    return () => area.removeEventListener('wheel', listen)
  }, [])

  // Espaço segurado com o ponteiro sobre a foto: arrastar move a área, como nos programas de imagem.
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || !hovering.current || isTyping(event.target)) return
      event.preventDefault()
      setSpaceDown(true)
    }
    const up = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpaceDown(false)
    }
    const reset = () => setSpaceDown(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', reset)
    }
  }, [])

  const fingers = () => [...touches.current.values()]
  const middleOf = ([a, b]: Array<{ x: number; y: number }>) => ({ x: ((a?.x ?? 0) + (b?.x ?? 0)) / 2, y: ((a?.y ?? 0) + (b?.y ?? 0)) / 2 })
  const spread = ([a, b]: Array<{ x: number; y: number }>) => Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0))

  /** Dois dedos: o gesto do primeiro (mover um elemento, desenhar) termina onde estava, e começa a pinça. */
  function startPinch() {
    const area = scroller.current
    const box = stage.current?.getBoundingClientRect()
    if (!area || !box || box.width === 0) return
    handleUp()
    panning.current = null
    tapStart.current = null
    for (const id of touches.current.keys()) if (!area.hasPointerCapture(id)) area.setPointerCapture(id)
    const points = fingers()
    const middle = middleOf(points)
    pinch.current = { distance: Math.max(1, spread(points)), view, fx: (middle.x - box.left) / box.width, fy: (middle.y - box.top) / box.height, middle, framing }
  }

  /** A foto cresce com a distância entre os dedos, e o ponto que estava entre eles segue o meio deles (também move). */
  function movePinch(start: NonNullable<typeof pinch.current>) {
    const points = fingers()
    const middle = middleOf(points)
    if (start.framing) {
      const from = start.framing
      schedule(() => onFraming?.(dragInFrame(plan, from, (middle.x - start.middle.x) / zoom, (middle.y - start.middle.y) / zoom, spread(points) / start.distance)))
      return
    }
    const next = clamp((start.view * spread(points)) / start.distance, 1, maxMagnify)
    anchor.current = { fx: start.fx, fy: start.fy, x: middle.x, y: middle.y }
    if (Math.round(fit.width * next) === size.width) applyAnchor()
    else setMagnify(next)
  }

  /** Botão do meio, ou Espaço e o botão principal: mover a área de trabalho (antes de qualquer gesto da foto). */
  function handlePanDown(event: PointerEvent<HTMLDivElement>) {
    const area = scroller.current
    if (event.pointerType === 'touch') {
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (touches.current.size === 2 && mode !== 'crop') {
        event.stopPropagation()
        startPinch()
        return
      }
    }
    if (!area || !(event.button === 1 || (event.button === 0 && spaceDown))) return
    event.preventDefault()
    event.stopPropagation()
    area.setPointerCapture(event.pointerId)
    panning.current = { x: event.clientX, y: event.clientY, left: area.scrollLeft, top: area.scrollTop }
    setPanActive(true)
  }

  /** Um dedo no fundo da foto ampliada (nenhum elemento pegou o toque): move a área, como rolar. */
  function handleTouchPan(event: PointerEvent<HTMLDivElement>) {
    const area = scroller.current
    if (event.pointerType !== 'touch' || !area || view <= 1 || gesture.current || pinch.current || touches.current.size !== 1) return
    area.setPointerCapture(event.pointerId)
    panning.current = { x: event.clientX, y: event.clientY, left: area.scrollLeft, top: area.scrollTop }
  }

  function handlePanMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch' && touches.current.has(event.pointerId)) touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinch.current) {
      event.stopPropagation()
      movePinch(pinch.current)
      return
    }
    const start = panning.current
    const area = scroller.current
    if (!start || !area) return
    event.stopPropagation()
    area.scrollLeft = start.left - (event.clientX - start.x)
    area.scrollTop = start.top - (event.clientY - start.y)
  }

  function handlePanUp(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch') touches.current.delete(event.pointerId)
    noteTap(event)
    if (pinch.current) {
      event.stopPropagation()
      if (touches.current.size < 2) {
        if (pinch.current.framing) {
          flush()
          onGestureEnd()
        }
        pinch.current = null
      }
      return
    }
    if (!panning.current) return
    event.stopPropagation()
    panning.current = null
    setPanActive(false)
  }

  const placeholder = error ? <p className="max-w-text text-center text-secondary text-danger">{error}</p> : <BusyNote>Abrindo a prévia…</BusyNote>
  // Escrevendo num texto curvo, ele fica reto: o cursor não acompanha um arco.
  const bent = mode === 'select' && layer.elements.some((element) => element.id === writingId && element.kind === 'text' && element.curve)
  const shownLayer = useMemo(() => (bent ? { ...layer, elements: layer.elements.map((element) => (element.id === writingId ? { ...element, curve: 0 } : element)) } : layer), [bent, layer, writingId])
  const picture = bitmap && room.width > 0 ? <Picture bitmap={bitmap} label={label} size={size} plan={plan} layer={shownLayer} area={view > 1 ? (shownArea ?? undefined) : undefined} /> : null

  function pointOf(event: PointerEvent): Point {
    const rect = stage.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return { x: 0, y: 0 }
    return { x: ((event.clientX - rect.left) / rect.width) * plan.output.width, y: ((event.clientY - rect.top) / rect.height) * plan.output.height }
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

  /**
   * Há um gesto, e a foto que prendeu o ponteiro dele ainda está na tela. Se ela saiu no meio do gesto (o recorte
   * aberto pelo teclado, por exemplo), o soltar não chega: sem isso, a foto nova ficaria surda aos próximos toques.
   */
  function busy(): boolean {
    if (!gesture.current) return false
    if (owner.current?.isConnected && owner.current === stage.current) return true
    gesture.current = null
    return false
  }

  function begin(event: PointerEvent, next: Gesture | ((from: Point) => Gesture)) {
    if (event.button !== 0 || busy()) return
    event.stopPropagation()
    owner.current = stage.current
    stage.current?.setPointerCapture(event.pointerId)
    pressed.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: mode === 'draw' }
    gesture.current = typeof next === 'function' ? next(pointOf(event)) : next
  }

  /** Soltou perto de onde apertou o fundo, sem pinça no meio: vale como o primeiro de dois toques. */
  function noteTap(event: PointerEvent) {
    const start = tapStart.current
    tapStart.current = null
    if (event.type !== 'pointerup' || !start || start.id !== event.pointerId) return
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DOUBLE_TAP_DISTANCE) lastTap.current = { time: event.timeStamp, x: event.clientX, y: event.clientY }
  }

  /** O segundo toque (ou clique) no fundo da foto, logo depois do primeiro e no mesmo lugar, com um dedo só. */
  function isSecondTap(event: PointerEvent): boolean {
    const last = lastTap.current
    lastTap.current = null
    return last !== null && touches.current.size <= 1 && event.timeStamp - last.time < DOUBLE_TAP_MS && Math.hypot(event.clientX - last.x, event.clientY - last.y) < DOUBLE_TAP_DISTANCE
  }

  /** Dois toques: a foto em tamanho real (ou o dobro, se ela já aparece quase assim) no ponto tocado; de novo, inteira. */
  function toggleZoom(at: { x: number; y: number }) {
    zoomTo(view > 1 ? 1 : Math.max(2, 1 / fitScale), at)
  }

  /**
   * Outro ponteiro com um gesto em andamento (a palma com a caneta, o mouse com o toque) não chega a nada da foto: nem
   * aos elementos (um travado seria escolhido), nem ao foco (que também escolhe). A pinça com dois dedos é tratada
   * antes, pela área.
   */
  function guardDown(event: PointerEvent) {
    if (event.pointerId === pressed.current.id || !busy()) return
    event.preventDefault()
    event.stopPropagation()
  }

  function handleDown(event: PointerEvent) {
    if (event.button !== 0 || busy()) return
    if (mode === 'select' && framing) {
      onSelect(null)
      begin(event, (from) => ({ kind: 'frame', framing, from }))
      return
    }
    if (mode === 'select' && isSecondTap(event)) {
      event.stopPropagation()
      toggleZoom({ x: event.clientX, y: event.clientY })
      return
    }
    if (mode === 'select') tapStart.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
    if (mode === 'select' || mode === 'hide') onSelect(null)
    const from = pointOf(event)
    if (mode === 'hide') begin(event, { kind: 'area', from })
    else if (mode === 'draw') {
      begin(event, { kind: 'stroke' })
      setDraft({ stroke: [from] })
    }
  }

  /** O centro levado pelo arraste, grudando nas guias (Alt solta). */
  function snap(target: Point, guides: Guides, free: boolean): Point {
    if (free) {
      setSnapped({ x: null, y: null })
      return target
    }
    const found = snapToGuides(target, guides, SNAP_DISTANCE / zoom)
    setSnapped((current) => (current.x === found.x && current.y === found.y ? current : { x: found.x, y: found.y }))
    return found.point
  }

  function handleMove(event: PointerEvent) {
    const current = gesture.current
    const start = pressed.current
    if (!current || event.pointerId !== start.id) return
    if (!start.dragging) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return
      start.dragging = true
    }
    const to = pointOf(event)
    const { shiftKey, altKey } = event
    switch (current.kind) {
      case 'move': {
        const target = { x: current.box.x + to.x - current.from.x, y: current.box.y + to.y - current.from.y }
        const place = snap(target, current.guides, altKey)
        const { element, box, group } = current
        if (group.length === 0) schedule(() => onElement(moveElementTo(plan, element, place)))
        else schedule(() => onElements([moveElementTo(plan, element, place), ...moveElementsBy(plan, group, place.x - box.x, place.y - box.y)]))
        break
      }
      case 'resize':
        if (current.element.kind === 'text') {
          const text = current.element
          schedule(() => onElement(scaleText(plan, text, current.from, to)))
        } else if (current.element.kind === 'rect' || current.element.kind === 'ellipse') {
          const shape = current.element
          schedule(() => onElement(shapeFromBox(plan, shape, resizeBox(current.box, current.corner, plus(to, current.grip)))))
        }
        break
      case 'rotate':
        schedule(() => onElement({ ...current.element, rotation: turnBy(current.box, current.from, to, current.box.rotation, shiftKey) }))
        break
      case 'end':
        schedule(() => onElement(moveEnd(plan, current.element, current.end, plus(to, current.grip))))
        break
      case 'mark-move': {
        const target = { x: current.box.x + to.x - current.from.x, y: current.box.y + to.y - current.from.y }
        schedule(() => {
          const center = snap(target, current.guides, altKey)
          const place = placeFromCenter(plan.content, current.stamp, { x: center.x - (plan.border?.x ?? 0), y: center.y - (plan.border?.y ?? 0) })
          onWatermark({ ...current.mark, x: Math.round(place.x * 10) / 10, y: Math.round(place.y * 10) / 10 })
        })
        break
      }
      case 'mark-resize':
        schedule(() => onWatermark(resizeMark(plan, { ...current, from: plus(current.from, current.grip) }, plus(to, current.grip))))
        break
      case 'mark-rotate':
        // A caixa gira no sentido do relógio; a marca guarda a inclinação ao contrário (positiva sobe).
        schedule(() => onWatermark({ ...current.mark, rotation: -turnBy(current.box, current.from, to, current.box.rotation, shiftKey) || 0 }))
        break
      case 'move-region':
        schedule(() => onRegion(moveRegionTo(plan, current.region, { x: current.box.x + to.x - current.from.x, y: current.box.y + to.y - current.from.y })))
        break
      case 'resize-region':
        schedule(() => onRegion({ ...current.region, ...regionFromBox(plan, resizeBox(current.box, current.corner, plus(to, current.grip))) }))
        break
      case 'frame':
        schedule(() => onFraming?.(dragInFrame(plan, current.framing, to.x - current.from.x, to.y - current.from.y)))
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

  /** Soltou (ou o navegador cancelou) o ponteiro do gesto; sem evento, a pinça começou e o gesto acaba onde estava. */
  function handleUp(event?: PointerEvent) {
    const current = gesture.current
    if (!current || (event && event.pointerId !== pressed.current.id)) return
    gesture.current = null
    flush()
    setSnapped({ x: null, y: null })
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
    if (current.kind === 'move' && current.toggle && !pressed.current.dragging) onToggle(current.element.id)
    if (current.kind === 'move' && current.write && !pressed.current.dragging && event?.type === 'pointerup') tappedText.current = current.element.id
    onGestureEnd()
  }

  // Lidas só ao começar a arrastar: as posições dos outros não mudam no meio do gesto.
  // Arrastando um grupo, as guias são só as dos que ficam parados.
  const guidesOf = (except: string | null) => () => guidesFor(plan, except !== null && selectedIds.includes(except) ? elements.filter(({ id }) => id === except || !selectedIds.includes(id)) : elements, except)
  const groupOf = (id: string) => () => (selectedIds.includes(id) ? elements.filter((element) => element.id !== id && selectedIds.includes(element.id) && !element.locked) : [])

  const percent = Math.round(zoom * 100)
  const writing = elements.find((element) => element.id === writingId)
  const endPick = useCallback(() => onPicked?.(), [onPicked])

  return (
    <div ref={ref} className="relative size-full">
      <div
        ref={scroller}
        onScroll={() => measureArea(true)}
        onPointerEnter={() => (hovering.current = true)}
        onPointerLeave={() => (hovering.current = false)}
        onPointerDownCapture={handlePanDown}
        onPointerDown={handleTouchPan}
        onPointerMoveCapture={handlePanMove}
        onPointerUpCapture={handlePanUp}
        onPointerCancelCapture={handlePanUp}
        // Sem zoom, nada corta as alças que passam da foto (como antes); com zoom, a área rola, com folga para elas.
        // Toque: a pinça e o arraste com um dedo são do palco (o navegador não amplia a página inteira por cima).
        className={cx('absolute inset-0', view > 1 ? 'overflow-auto overscroll-contain' : 'overflow-visible', mode !== 'crop' && 'touch-none', panActive ? 'cursor-grabbing' : spaceDown && 'cursor-grab')}
      >
        <div className={cx('grid min-h-full w-max min-w-full place-items-center', view > 1 && 'p-8')}>
          {!picture ? (
            placeholder
          ) : mode === 'crop' ? (
            renderCrop(picture)
          ) : (
            <div
              ref={stage}
              role="group"
              aria-label={mode === 'hide' ? 'Foto com as áreas ocultas' : 'Foto editada'}
              tabIndex={-1}
              onPointerDownCapture={guardDown}
              onPointerDown={handleDown}
              onPointerMove={handleMove}
              onPointerUp={handleUp}
              onPointerCancel={handleUp}
              onClick={() => {
                const id = tappedText.current
                tappedText.current = null
                if (id !== null) onWrite?.(id)
              }}
              className={cx('relative select-none focus:outline-none', (mode === 'hide' || mode === 'draw') && 'cursor-crosshair touch-none', mode === 'select' && framing && 'cursor-grab')}
              style={size}
            >
              {picture}
              {mode === 'select' && elements.map((element) => <ElementItem key={element.id} element={element} name={elementName(element, elements)} plan={plan} zoom={zoom} selected={selectedIds.includes(element.id)} primary={element.id === selectedId && selectedIds.length < 2} group={groupOf(element.id)} picking={picking} onToggle={onToggle} writing={element.id === writingId} onSelect={onSelect} onBegin={begin} guides={guidesOf(element.id)} />)}
              {markShown && layer.art.proportion !== null && <WatermarkItem mark={mark} proportion={layer.art.proportion} plan={plan} zoom={zoom} selected={selectedId === WATERMARK_ID} onSelect={onSelect} onBegin={begin} guides={guidesOf(null)} />}
              {mode === 'hide' && regions.map((region, index) => <RegionItem key={region.id} region={region} name={`Área ${index + 1}`} plan={plan} zoom={zoom} selected={region.id === selectedId} onSelect={onSelect} onBegin={begin} />)}
              {mode === 'select' && writing?.kind === 'text' && <TextOnPhoto key={writing.id} element={writing} plan={plan} zoom={zoom} onChange={onElement} onEnd={() => onWriteEnd?.()} />}
              {bitmap && picker && <ColorPickArea bitmap={bitmap} onPick={picker} onEnd={endPick} />}
              {snapped.x !== null && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-accent" style={{ left: snapped.x * zoom }} />}
              {snapped.y !== null && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 h-px bg-accent" style={{ top: snapped.y * zoom }} />}
              {draft.area && <div className="pointer-events-none absolute border-2 border-accent bg-accent-soft" style={boxStyle(draft.area, zoom)} />}
              {draft.stroke && (
                <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" viewBox={`0 0 ${plan.output.width} ${plan.output.height}`}>
                  <polyline points={draft.stroke.map(({ x, y }) => `${x},${y}`).join(' ')} fill="none" stroke={pen.color} strokeOpacity={pen.opacity} strokeWidth={Math.max(1, lengthInContent(plan, pen.thickness))} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
          )}
        </div>
      </div>
      {picture && !picker && overlay}
      {picture && picker && <ColorPickNote onEnd={endPick} />}
      {picture && mode !== 'crop' && (
        <div role="group" aria-label="Zoom" className="absolute right-2 bottom-2 z-10 max-[22rem]:right-0 flex items-center gap-0.5 rounded-full border border-border bg-surface-1 p-0.5 shadow-sm">
          <IconButton icon={ZoomOut} label="Diminuir zoom" tooltipSide="above" disabled={view <= 1} onClick={() => zoomStep(-1)} className="rounded-full" />
          <button type="button" aria-label={`Zoom de ${percent}%. Ajustar à tela`} disabled={view <= 1} onClick={() => zoomTo(1)} className="pressable h-11 min-w-14 rounded-full px-2 text-secondary font-medium tabular-nums text-fg hover:bg-surface-hover disabled:text-fg-muted disabled:hover:bg-transparent">
            {percent}%
          </button>
          <IconButton icon={ZoomIn} label="Aumentar zoom" tooltipSide="above" tooltipAlign="end" disabled={view >= maxMagnify} onClick={() => zoomStep(1)} className="rounded-full" />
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
