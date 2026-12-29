import { Music, Type } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { cx } from '../../../../components/ui/cx'
import { Icon } from '../../../../components/ui/Icon'
import type { TimeRange } from '../../../../core/audio/ranges'
import { formatTime } from '../../../../core/video/time'
import { editedDuration, editedSpans, isFreeze, pieceLength, pieceOffsets, trimLimits, trimPiece, visibleTiles, type Edge, type Edit, type Piece } from '../../../../core/video/timeline'
import { firstSheet, keyStep, rulerStep, type ThumbnailSet } from '../settings'
import { pieceLabel, tickLabel } from '../timeline-labels'
import { PieceBadge, PieceTiles } from '../TimelineParts'
import { LANE_HEIGHT, PHONE_ZOOM, buzz, type LaneBlock, type Picked } from './lanes'

/* As medidas da barra, em px: a régua no alto, o vídeo e, embaixo, as linhas de textos e de músicas. */
const TRACK_TOP = 19
const TRACK_HEIGHT = 50
const LANES_TOP = 76
const BLOCK_HEIGHT = 34
/** A folga do bloco dentro da linha dele. */
const BLOCK_TOP = (LANE_HEIGHT - BLOCK_HEIGHT) / 2
const HANDLE = 24

/** O dedo precisa andar isto (px) para virar um arraste. */
const TAP = 6
/** Segurar um bloco por este tempo (ms) já o deixa solto para mover. */
const HOLD = 380
/** A linha gruda nos cortes, e as pontas dos blocos umas nas outras, a esta distância (px). */
const STICK = 5
const SNAP = 7

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Passar o vídeo (ou as linhas): começa como um toque e vira arraste quando o dedo anda. */
interface Slide {
  kind: 'wait' | 'pan' | 'lanes'
  x: number
  y: number
  time: number
  lane: number
  speed: number
  lastX: number
  lastAt: number
  block?: LaneBlock
  hold: number
  inLanes: boolean
}

type Gesture =
  | Slide
  | { kind: 'pinch'; distance: number; zoom: number }
  | { kind: 'trim'; x: number; time: number; side: Edge; edit: Edit; id: number; last: Edit }
  | { kind: 'move' | Edge; x: number; block: LaneBlock }

interface PhoneTimelineProps {
  edit: Edit
  /** Onde cada vídeo aberto começa, no original, e o fim. */
  edges: readonly number[]
  thumbnails?: ThumbnailSet
  videoOf?: (piece: Piece) => string | undefined
  isMuted: (piece: Piece) => boolean
  zoom: number
  zoomMin: number
  onZoom: (zoom: number) => void
  time: number
  onScrub: (time: number, keyboard?: boolean) => void
  /** O dedo encostou: o vídeo para. */
  onTouch: () => void
  picked: Picked | null
  onPick: (picked: Picked | null) => void
  /** As pontas da parte: o vídeo como fica. */
  onTrim: (edit: Edit, id: number, side: Edge) => void
  blocks: readonly LaneBlock[]
  /** Um bloco mudou de lugar (`move`) ou uma ponta dele andou, em tempo do vídeo editado. */
  onBlock: (block: LaneBlock, span: TimeRange, mode: 'move' | Edge) => void
  /** Fim de um gesto: a próxima mudança é outro passo de desfazer. */
  onRelease: () => void
  silences: readonly TimeRange[]
  zooms: readonly TimeRange[]
  splits: readonly number[]
  /** O original à vista: só mostra. */
  readOnly?: boolean
  label: string
  hintId: string
  /** O botão no fim do vídeo e os convites das linhas vazias, cada um na linha dele. */
  add?: ReactNode
  invites?: readonly { row: number; button: ReactNode }[]
}

/**
 * A barra do vídeo no celular: o vídeo passa por baixo de uma linha parada no meio, e tudo é feito com o dedo em cima
 * dela. Tocar escolhe; arrastar passa o vídeo (com embalo, grudando nos cortes); com algo escolhido, as pontas mudam o
 * começo e o fim; segurar um texto ou uma música o solta para mover; dois dedos aproximam. As setas do teclado andam
 * como na barra do computador.
 */
export function PhoneTimeline(props: PhoneTimelineProps) {
  const { edit, edges, thumbnails, videoOf, isMuted, zoom, zoomMin, onZoom, time, onScrub, onTouch, picked, onPick, onTrim, blocks, onBlock, onRelease, silences, zooms, splits, readOnly = false, label, hintId, add, invites = [] } = props
  const root = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [lane, setLane] = useState(0)
  /** Puxando uma ponta do vídeo, a barra fica parada onde estava, com o que saiu do começo descontado. */
  const [held, setHeld] = useState<{ time: number; shift: number } | null>(null)
  const [lifted, setLifted] = useState<string | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const pointers = useRef(new Map<number, number>())
  const glide = useRef(0)
  const stuck = useRef<number | null>(null)
  /** O clique que o navegador manda no fim de um arraste não é um toque. */
  const swallow = useRef(false)

  const { pieces } = edit
  const total = editedDuration(pieces)
  const offsets = pieceOffsets(pieces)
  const pickedPiece = picked?.kind === 'video' ? pieces.find((piece) => piece.id === picked.id) : undefined
  const pickedBlock = picked && picked.kind !== 'video' ? blocks.find((block) => block.kind === picked.kind && block.id === picked.id) : undefined
  const rows = Math.max(0, ...blocks.map((block) => block.row + 1), ...invites.map((invite) => invite.row + 1))
  const lanesHeight = Math.max(0, size.height - LANES_TOP)
  const laneMax = Math.max(0, rows * LANE_HEIGHT - lanesHeight)
  const laneAt = Math.min(lane, laneMax)

  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(
    () => () => {
      cancelAnimationFrame(glide.current)
      if (gesture.current && 'hold' in gesture.current) window.clearTimeout(gesture.current.hold)
    },
    [],
  )

  // O bloco escolhido rola para a vista quando está numa linha escondida.
  const pickedRow = pickedBlock?.row
  const [seenRow, setSeenRow] = useState(pickedRow)
  if (pickedRow !== seenRow) {
    setSeenRow(pickedRow)
    if (pickedRow !== undefined && lanesHeight > 0) setLane(clamp(laneAt, (pickedRow + 1) * LANE_HEIGHT - lanesHeight, pickedRow * LANE_HEIGHT))
  }

  /** Leva a linha a um ponto, grudando nos cortes e nas pontas do vídeo. */
  function go(to: number) {
    let next = clamp(to, 0, total)
    const hit = [...offsets, total].find((point) => Math.abs(point - next) * zoom < STICK) ?? null
    if (hit !== null) {
      if (stuck.current !== hit) buzz()
      next = hit
    }
    stuck.current = hit
    onScrub(next)
  }

  /** O ponto mais perto a que uma ponta gruda: a linha, os cortes e as pontas dos outros blocos. */
  function snap(value: number, own: LaneBlock): number {
    const points = [0, total, time, ...offsets, ...blocks.filter((block) => block !== own && (block.id !== own.id || block.kind !== own.kind)).flatMap((block) => [block.start, block.end])]
    return points.find((point) => Math.abs(point - value) * zoom < SNAP) ?? value
  }

  function dragBlock(block: LaneBlock, mode: 'move' | Edge, delta: number) {
    if (mode !== 'move') {
      const at = snap(block[mode] + delta, block)
      onBlock(block, mode === 'start' ? { start: clamp(at, 0, block.end - 0.3), end: block.end } : { start: block.start, end: clamp(at, block.start + 0.3, total) }, mode)
      return
    }
    const length = block.end - block.start
    const from = block.start + delta
    const [first, last] = [snap(from, block), snap(from + length, block)]
    const start = clamp(first === from ? last - length : first, 0, Math.max(0, total - length))
    onBlock(block, { start, end: start + length }, 'move')
  }

  const keyOf = (block: LaneBlock) => `${block.kind}-${block.id}`
  function lift(block: LaneBlock, x: number, pointerId: number) {
    buzz()
    root.current?.setPointerCapture(pointerId)
    if (picked?.kind !== block.kind || picked.id !== block.id) onPick({ kind: block.kind, id: block.id })
    gesture.current = { kind: 'move', x, block }
    setLifted(keyOf(block))
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    cancelAnimationFrame(glide.current)
    swallow.current = false
    onTouch()
    pointers.current.set(event.pointerId, event.clientX)
    if (pointers.current.size > 1) {
      if (gesture.current && 'hold' in gesture.current) window.clearTimeout(gesture.current.hold)
      // Só passar o vídeo vira pinça: com um bloco ou uma ponta no dedo, o segundo dedo não muda nada.
      if (pointers.current.size > 2 || (gesture.current && !('hold' in gesture.current))) return
      const [a = 0, b = 0] = [...pointers.current.values()]
      root.current?.setPointerCapture(event.pointerId)
      gesture.current = { kind: 'pinch', distance: Math.max(20, Math.abs(a - b)), zoom }
      return
    }
    const target = event.target as HTMLElement
    const handle = readOnly ? undefined : (target.closest<HTMLElement>('[data-handle]')?.dataset.handle as Edge | undefined)
    if (handle && (pickedPiece || pickedBlock)) {
      event.currentTarget.setPointerCapture(event.pointerId)
      if (pickedPiece) gesture.current = { kind: 'trim', x: event.clientX, time, side: handle, edit, id: pickedPiece.id, last: edit }
      else if (pickedBlock) gesture.current = { kind: handle, x: event.clientX, block: pickedBlock }
      return
    }
    const key = target.closest<HTMLElement>('[data-block]')?.dataset.block
    const block = readOnly ? undefined : blocks.find((item) => keyOf(item) === key)
    const { clientX: x, clientY: y, pointerId } = event
    gesture.current = {
      kind: 'wait',
      x,
      y,
      time,
      lane: laneAt,
      speed: 0,
      lastX: x,
      lastAt: event.timeStamp,
      block,
      inLanes: target.closest('[data-lanes]') !== null,
      hold: block ? window.setTimeout(() => lift(block, x, pointerId), HOLD) : 0,
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, event.clientX)
    const now = gesture.current
    if (!now) return
    if (now.kind === 'pinch') {
      if (pointers.current.size < 2) return
      const [a = 0, b = 0] = [...pointers.current.values()]
      onZoom(clamp((now.zoom * Math.abs(a - b)) / now.distance, zoomMin, PHONE_ZOOM.max))
      return
    }
    if (!('hold' in now)) return dragPicked(now, (event.clientX - now.x) / zoom)
    slide(now, event)
  }

  /** Um bloco ou uma ponta no dedo, a `delta` segundos de onde começou. */
  function dragPicked(now: Exclude<Gesture, Slide | { kind: 'pinch' }>, delta: number) {
    if (now.kind === 'trim') {
      const next = trimPiece(now.edit, edges, now.id, now.side, delta)
      now.last = next
      const length = (of: Edit) => pieceLength(of.pieces.find((piece) => piece.id === now.id) as Piece)
      setHeld({ time: now.time, shift: now.side === 'start' ? (length(now.edit) - length(next)) * zoom : 0 })
      onTrim(next, now.id, now.side)
      return
    }
    dragBlock(now.block, now.kind, delta)
  }

  function slide(now: Slide, event: PointerEvent<HTMLDivElement>) {
    const dx = event.clientX - now.x
    const dy = event.clientY - now.y
    if (now.kind === 'wait') {
      if (Math.hypot(dx, dy) <= TAP) return
      window.clearTimeout(now.hold)
      const across = Math.abs(dx) >= Math.abs(dy)
      // O bloco já escolhido anda sem precisar segurar.
      if (now.block && across && picked?.kind === now.block.kind && picked.id === now.block.id) return lift(now.block, now.x, event.pointerId)
      event.currentTarget.setPointerCapture(event.pointerId)
      now.kind = !across && now.inLanes && laneMax > 0 ? 'lanes' : 'pan'
    }
    if (now.kind === 'lanes') {
      setLane(clamp(now.lane - dy, 0, laneMax))
      return
    }
    now.speed = 0.7 * now.speed + (0.3 * (event.clientX - now.lastX)) / Math.max(1, event.timeStamp - now.lastAt)
    now.lastX = event.clientX
    now.lastAt = event.timeStamp
    go(now.time - dx / zoom)
  }

  function handlePointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId) || pointers.current.size > 0) return
    const done = gesture.current
    gesture.current = null
    if (!done) return
    if ('hold' in done) window.clearTimeout(done.hold)
    if (done.kind === 'wait') return // um toque: quem responde é o clique do que está embaixo
    swallow.current = true
    if (done.kind === 'trim') {
      const index = done.last.pieces.findIndex((piece) => piece.id === done.id)
      const from = pieceOffsets(done.last.pieces)[index] ?? 0
      const length = pieceLength(done.last.pieces[index] as Piece)
      setHeld(null)
      onScrub(clamp(done.time - (held?.shift ?? 0) / zoom, from, from + length - 0.04))
      onRelease()
    } else if (done.kind === 'move' || done.kind === 'start' || done.kind === 'end') {
      setLifted(null)
      onRelease()
    } else if (done.kind === 'pan' && event.timeStamp - done.lastAt < 60) {
      let { speed } = done
      let at = time
      const run = () => {
        speed *= 0.94
        at -= (speed * 16) / zoom
        if (Math.abs(speed) < 0.03 || at <= 0 || at >= total) return
        go(at)
        glide.current = requestAnimationFrame(run)
      }
      run()
    }
  }

  function tap(event: MouseEvent, next: Picked | null) {
    event.stopPropagation()
    if (swallow.current) {
      swallow.current = false
      return
    }
    if (!readOnly) onPick(next && picked?.kind === next.kind && picked.id === next.id ? null : next)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return
    const step = keyStep(event.shiftKey)
    const next = event.key === 'ArrowLeft' ? time - step : event.key === 'ArrowRight' ? time + step : event.key === 'Home' ? 0 : event.key === 'End' ? total : null
    if (next === null) return
    event.preventDefault()
    onScrub(clamp(next, 0, total), true)
  }

  // Sem isto, soltar o dedo em movimento faz o navegador engolir o toque seguinte; e a roda do mouse passa o vídeo.
  const wheel = useRef<(event: WheelEvent) => void>(() => {})
  useLayoutEffect(() => {
    wheel.current = (event) => {
      event.preventDefault()
      if (event.ctrlKey || event.metaKey) onZoom(clamp(zoom * (event.deltaY < 0 ? 1.12 : 0.89), zoomMin, PHONE_ZOOM.max))
      else go(time + (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) / zoom)
    }
  })
  useEffect(() => {
    const element = root.current
    if (!element) return
    const hold = (event: TouchEvent) => event.cancelable && event.preventDefault()
    const turn = (event: WheelEvent) => wheel.current(event)
    element.addEventListener('touchmove', hold, { passive: false })
    element.addEventListener('wheel', turn, { passive: false })
    return () => {
      element.removeEventListener('touchmove', hold)
      element.removeEventListener('wheel', turn)
    }
  }, [])

  const at = held ? held.time : Math.min(time, total)
  const x = size.width / 2 - at * zoom + (held?.shift ?? 0)
  const sample = firstSheet(thumbnails)
  const tileWidth = sample ? Math.max(8, Math.round((TRACK_HEIGHT * sample.width) / sample.height)) : 0
  const viewStart = -x - size.width
  const viewEnd = -x + 2 * size.width
  const tiles = sample ? visibleTiles(pieces, zoom, tileWidth, viewStart, viewEnd) : []
  const step = rulerStep(zoom)
  const ticks: number[] = []
  for (let tick = Math.max(0, Math.floor(viewStart / zoom / step) * step); tick <= total + 0.01 && tick * zoom <= viewEnd; tick += step) ticks.push(tick)
  const mutedSpans = silences.flatMap((range) => editedSpans(pieces, range))

  return (
    <div
      ref={root}
      role="group"
      aria-label={label}
      aria-describedby={hintId}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => tap(event, null)}
      className="relative h-[164px] min-w-0 shrink-0 cursor-grab touch-none overflow-clip bg-bg select-none [-webkit-touch-callout:none] focus-visible:-outline-offset-2 short:h-auto short:min-h-24 short:flex-1"
    >
      <div className="absolute top-0 left-0" style={{ transform: `translateX(${x}px)` }}>
        {ticks.map((tick) => (
          <span key={tick} aria-hidden="true" className="pointer-events-none absolute top-px -translate-x-1/2 text-[11px] leading-[15px] text-fg-subtle tabular-nums" style={{ left: tick * zoom }}>
            {tickLabel(tick)}
          </span>
        ))}
        {pieces.map((piece, index) => (
          <button
            key={piece.id}
            type="button"
            aria-pressed={piece.id === pickedPiece?.id}
            aria-label={pieceLabel(piece, index, pieces.length, videoOf?.(piece))}
            aria-disabled={readOnly || undefined}
            onClick={(event) => tap(event, { kind: 'video', id: piece.id })}
            className="absolute overflow-hidden rounded-[7px] border-x border-bg bg-surface-3 focus-visible:z-10 focus-visible:-outline-offset-2"
            style={{ left: (offsets[index] ?? 0) * zoom, width: Math.max(2, pieceLength(piece) * zoom), top: TRACK_TOP, height: TRACK_HEIGHT }}
          >
            {thumbnails && <PieceTiles tiles={tiles.filter((tile) => tile.piece === index)} thumbnails={thumbnails} tileWidth={tileWidth} height={TRACK_HEIGHT} />}
            <PieceBadge piece={piece} muted={isMuted(piece)} bottom />
          </button>
        ))}
        {mutedSpans.map((range) => (
          <Mark key={`mudo-${range.start}`} color="bg-warning" left={range.start * zoom} width={(range.end - range.start) * zoom} top={TRACK_TOP + TRACK_HEIGHT - 5} />
        ))}
        {zooms
          .flatMap((range) => editedSpans(pieces, range))
          .map((range) => (
            <Mark key={`zoom-${range.start}`} color="bg-accent" left={range.start * zoom} width={(range.end - range.start) * zoom} top={TRACK_TOP + 1} />
          ))}
        {splits.map((point) => (
          <span key={point} aria-hidden="true" className="pointer-events-none absolute z-10 w-0.5 -translate-x-1/2 bg-warning" style={{ left: point * zoom, top: TRACK_TOP, height: TRACK_HEIGHT }} />
        ))}
        {pickedPiece &&
          !readOnly &&
          (() => {
            const left = (offsets[pieces.indexOf(pickedPiece)] ?? 0) * zoom
            const width = pieceLength(pickedPiece) * zoom
            const keys = (side: Edge) => (delta: number) => {
              onTrim(trimPiece(edit, edges, pickedPiece.id, side, delta), pickedPiece.id, side)
              onRelease()
            }
            const valueText = `${isFreeze(pickedPiece) ? 'O quadro fica parado por' : 'A parte dura'} ${formatTime(pieceLength(pickedPiece))}`
            return (
              <>
                <Outline left={left} width={width} top={TRACK_TOP} height={TRACK_HEIGHT} />
                {(['start', 'end'] as const).map((side) => (
                  <Handle key={side} side={side} label={`${side === 'start' ? 'Início' : 'Fim'} da parte selecionada`} color="bg-fg text-bg" left={side === 'start' ? left : left + width} top={TRACK_TOP} height={TRACK_HEIGHT} value={pieceLength(pickedPiece)} valueText={valueText} limits={trimLimits(pickedPiece, edges, side)} onStep={keys(side)} />
                ))}
              </>
            )
          })()}
        {add && (
          <div className="absolute" onClick={(event) => event.stopPropagation()} style={{ left: total * zoom + (pickedPiece ? HANDLE + 8 : 10), top: TRACK_TOP + 3 }}>
            {add}
          </div>
        )}
      </div>

      <div data-lanes="" className="absolute inset-x-0 bottom-0 overflow-clip" style={{ top: LANES_TOP }}>
        <div className="absolute top-0 left-0" style={{ transform: `translate(${x}px, ${-laneAt}px)` }}>
          {blocks.map((block) => {
            const own = keyOf(block)
            const selected = block === pickedBlock
            const left = block.start * zoom
            const width = Math.max(30, (block.end - block.start) * zoom)
            const top = block.row * LANE_HEIGHT + BLOCK_TOP
            const color = block.kind === 'text' ? 'bg-accent text-on-accent' : 'bg-tone-audio text-on-accent'
            return (
              <div key={own}>
                {block.others.map((range) => (
                  <span key={range.start} aria-hidden="true" className={cx('pointer-events-none absolute rounded-[7px] opacity-45', color)} style={{ left: range.start * zoom, width: Math.max(4, (range.end - range.start) * zoom), top, height: BLOCK_HEIGHT }} />
                ))}
                <button
                  type="button"
                  data-block={own}
                  aria-pressed={selected}
                  aria-label={block.label}
                  onClick={(event) => tap(event, { kind: block.kind, id: block.id })}
                  className={cx(
                    // A linha inteira é a área de tocar; a cor fica só no bloco.
                    'absolute isolate flex items-center gap-1.5 px-2.5 text-xs font-semibold text-on-accent focus-visible:-outline-offset-2',
                    lifted === own && 'z-10 brightness-115',
                  )}
                  style={{ left, width, top: block.row * LANE_HEIGHT, height: LANE_HEIGHT }}
                >
                  <span aria-hidden="true" className={cx('absolute inset-x-0 -z-1 rounded-[7px]', color, lifted === own && 'shadow-2')} style={{ top: BLOCK_TOP, height: BLOCK_HEIGHT }} />
                  <Icon icon={block.kind === 'text' ? Type : Music} size="sm" className="shrink-0" />
                  <span className="min-w-0 truncate">{block.name}</span>
                </button>
                {selected && (
                  <>
                    <Outline left={left} width={width} top={top} height={BLOCK_HEIGHT} />
                    {(['start', 'end'] as const).map((side) => (
                      <Handle
                        key={side}
                        side={side}
                        label={`${side === 'start' ? 'Início' : 'Fim'} do ${block.kind === 'text' ? 'texto' : 'áudio'}`}
                        color={color}
                        left={side === 'start' ? left : left + width}
                        top={top}
                        height={BLOCK_HEIGHT}
                        value={block[side]}
                        valueText={`${formatTime(block[side])} do vídeo editado`}
                        limits={side === 'start' ? { min: 0, max: block.end - 0.3 } : { min: block.start + 0.3, max: total }}
                        onStep={(delta) => {
                          const moved = block[side] + delta
                          onBlock(block, side === 'start' ? { start: clamp(moved, 0, block.end - 0.3), end: block.end } : { start: block.start, end: clamp(moved, block.start + 0.3, total) }, side)
                          onRelease()
                        }}
                      />
                    ))}
                  </>
                )}
              </div>
            )
          })}
        </div>
        {invites.map(({ row, button }) => (
          <div key={row} className="absolute" onClick={(event) => event.stopPropagation()} style={{ left: Math.max(8, x), top: row * LANE_HEIGHT - laneAt }}>
            {button}
          </div>
        ))}
      </div>

      <span aria-hidden="true" className="pointer-events-none absolute top-3.5 bottom-0 left-1/2 z-20 w-0.5 -translate-x-1/2 rounded-full bg-fg shadow-[0_0_0_1px_var(--color-bg)] forced-colors:bg-[CanvasText]" />
    </div>
  )
}

/** Um traço sobre o vídeo: trecho mudo ou com zoom. */
const Mark = ({ color, left, width, top }: { color: string; left: number; width: number; top: number }) => (
  <span aria-hidden="true" className={cx('pointer-events-none absolute z-10 rounded-full', color)} style={{ left, width: Math.max(2, width), top, height: 4 }} />
)

/** A moldura do que está escolhido. */
const Outline = ({ left, width, top, height }: { left: number; width: number; top: number; height: number }) => (
  <span aria-hidden="true" className="pointer-events-none absolute z-10 rounded-[5px] border-[2.5px] border-fg" style={{ left, width, top, height }} />
)

interface HandleProps {
  side: Edge
  label: string
  color: string
  left: number
  top: number
  height: number
  value: number
  valueText: string
  limits: { min: number; max: number }
  /** Setas: segundos para a direita (ou, negativo, para a esquerda). */
  onStep: (delta: number) => void
}

/** A ponta do que está escolhido, do lado de fora dele. O arraste é da barra; aqui ficam as setas e o leitor de tela. */
function Handle({ side, label, color, left, top, height, value, valueText, limits, onStep }: HandleProps) {
  const start = side === 'start'
  return (
    <span
      role="slider"
      data-handle={side}
      tabIndex={0}
      aria-label={label}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      aria-valuenow={value}
      aria-valuetext={valueText}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
        if (direction === 0) return
        event.preventDefault()
        event.stopPropagation()
        onStep(direction * keyStep(event.shiftKey))
      }}
      className={cx(
        // A área de pegar cresce para fora: para dentro, ela tomaria o toque de um bloco curto.
        "absolute z-10 grid cursor-ew-resize touch-none place-items-center before:absolute before:-inset-y-1.5 before:content-['']",
        start ? '-translate-x-full rounded-l-[7px] before:-right-1 before:-left-5' : 'rounded-r-[7px] before:-right-5 before:-left-1',
        color,
      )}
      style={{ left, top, width: HANDLE, height }}
    >
      <span aria-hidden="true" className="h-4 w-[3px] rounded-full bg-current" />
    </span>
  )
}
