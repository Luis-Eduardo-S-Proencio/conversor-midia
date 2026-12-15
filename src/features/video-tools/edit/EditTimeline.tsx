import { ChevronLeft, ChevronRight, Rewind, Snowflake, Type } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Icon } from '../../../components/ui/Icon'
import { cx } from '../../../components/ui/cx'
import type { TimeRange } from '../../../core/audio/ranges'
import { speedLabel } from '../../../core/video/effects'
import { formatDuration, formatTime } from '../../../core/video/time'
import { laneRows, textEdgeLimits, type VideoText } from '../../../core/video/text'
import {
  editedDuration,
  editedSpans,
  editedTimeAt,
  isFreeze,
  offsetIn,
  pieceLength,
  pieceOffsets,
  selectionLimits,
  sourceAt,
  sourceTimeAt,
  visibleTiles,
  type Edge,
  type Edit,
  type Piece,
  type Selection,
} from '../../../core/video/timeline'
import { STRIP_HEIGHT, firstSheet, keyStep, rulerStep, thumbnailAt, type ThumbnailSet } from './settings'

/** Largura visível das alças das pontas (o mínimo da WCAG 2.2); a área de toque se estende além dela. */
const HANDLE_WIDTH = 24

/** Altura de cada linha da faixa de textos (o bloco tem 44 px, o alvo de toque do projeto). */
const LANE_ROW = 48
const LANE_BLOCK = 44

/** Onde a faixa de textos começa: embaixo das miniaturas e da régua. */
const LANE_TOP = STRIP_HEIGHT + 28

/** Marca da régua: segundos inteiros como "0:04"; meios segundos, "0:04,5". */
const tickLabel = (tick: number) => (Number.isInteger(tick) ? formatDuration(tick) : formatTime(tick).replace(/0$/, ''))

/** Movimento do ponteiro, em pixels, a partir do qual arrastar a barra deixa de ser um toque num pedaço. */
const DRAG_THRESHOLD = 4

/** Foco até este tempo (ms) depois de tocar a barra conta como foco por toque. */
const TAP_FOCUS_WINDOW = 800

/** Rolagem até este tempo (ms) depois de um foco por toque é a do navegador mostrando o pedaço. */
const TAP_SCROLL_WINDOW = 200

/** "Segmento 2 de 3: de 0:01,00 a 0:02,00 do vídeo original, a 2×, ao contrário" (com vários vídeos, o nome do vídeo dele). */
function pieceLabel(piece: Piece, index: number, count: number, video?: string): string {
  const name = `Segmento ${index + 1} de ${count}${video ? `, de ${video}` : ''}`
  if (isFreeze(piece)) return `${name}: quadro parado de ${formatTime(piece.start)} do vídeo original, por ${String(piece.hold).replace('.', ',')} s`
  const extras = [piece.speed !== 1 ? `a ${speedLabel(piece.speed)}` : '', piece.reverse ? 'ao contrário' : ''].filter(Boolean)
  return [`${name}: de ${formatTime(piece.start)} a ${formatTime(piece.end)} do vídeo original`, ...extras].join(', ')
}

interface EditTimelineProps {
  edit: Edit
  /** Duração do vídeo original, em segundos. */
  duration: number
  /** A parte marcada para sair (dentro de um pedaço). */
  selection?: Selection
  thumbnails?: ThumbnailSet
  /** O nome do vídeo de um pedaço, quando há mais de um vídeo. */
  videoOf?: (piece: Piece) => string | undefined
  pixelsPerSecond: number
  /** Ponto atual no vídeo editado (a linha do meio). */
  time: number
  /** A pessoa moveu a barra (arrastando, rolando ou pelas setas, `keyboard`). */
  onScrub: (time: number, keyboard?: boolean) => void
  onSelect: (id: number) => void
  onSelectionEdge: (edge: Edge, sourceTime: number) => void
  disabled?: boolean
  /** Explica como usar a barra (leitores de tela). */
  hintId: string
  /** "Linha do tempo do vídeo editado". */
  label: string
  /** Trechos mudos, em tempo do original: uma faixa embaixo das miniaturas. */
  silences?: readonly TimeRange[]
  /** Onde o vídeo editado se divide em arquivos. */
  splits?: readonly number[]
  /** Textos sobre o vídeo, como blocos numa faixa embaixo da barra. */
  texts: readonly VideoText[]
  selectedTextId?: number
  onSelectText: (id: number) => void
  onTextEdge: (id: number, edge: Edge, sourceTime: number) => void
}

/**
 * A barra do vídeo editado: os pedaços encostados um no outro, com miniaturas, sob uma linha fixa no meio
 * que marca o ponto atual. Arrastar (ou rolar, ou as setas) move o vídeo por baixo da linha. Tocar num
 * pedaço marca ele inteiro; as alças encolhem a marca até cobrir só a parte que deve sair.
 */
export function EditTimeline({
  edit,
  duration,
  selection,
  thumbnails,
  videoOf,
  pixelsPerSecond,
  time,
  onScrub,
  onSelect,
  onSelectionEdge,
  disabled = false,
  hintId,
  label,
  silences = [],
  splits = [],
  texts,
  selectedTextId,
  onSelectText,
  onTextEdge,
}: EditTimelineProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [scrollLeft, setScrollLeft] = useState(0)
  /** Posição que o próprio componente pôs na barra: o evento de rolagem dela não é um movimento da pessoa. */
  const programmatic = useRef<number | null>(null)
  const drag = useRef<{ x: number; scrollLeft: number; moved: boolean } | null>(null)
  /** O clique que vem logo depois de arrastar a barra com o mouse não seleciona o pedaço embaixo. */
  const swallowClick = useRef(false)
  /**
   * Tocar num pedaço o foca, e o navegador rola a barra para mostrá-lo inteiro: essa rolagem não é a pessoa
   * movendo a linha. Guarda quando o último toque e o último foco por toque aconteceram.
   */
  const pointerAt = useRef(-Infinity)
  const tapFocusAt = useRef(-Infinity)
  const { pieces } = edit
  const total = editedDuration(pieces)
  const offsets = pieceOffsets(pieces)
  const pad = width / 2

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    setWidth(element.clientWidth)
    return () => observer.disconnect()
  }, [])

  // O ponto atual (tocando, depois de excluir, mudando o zoom) leva a barra junto.
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const target = Math.round(Math.min(time, total) * pixelsPerSecond)
    if (Math.abs(element.scrollLeft - target) < 1) return
    programmatic.current = target
    element.scrollLeft = target
    setScrollLeft(element.scrollLeft)
  }, [time, total, pixelsPerSecond, width])

  useEffect(() => {
    const end = () => {
      if (drag.current?.moved) swallowClick.current = true
      drag.current = null
    }
    window.addEventListener('pointerup', end)
    return () => window.removeEventListener('pointerup', end)
  }, [])

  function handleScroll() {
    const element = scroller.current
    if (!element) return
    const expected = programmatic.current
    programmatic.current = null
    if (expected !== null && Math.abs(element.scrollLeft - expected) <= 1) {
      setScrollLeft(element.scrollLeft)
      return
    }
    // Rolagem logo depois de um toque que focou um pedaço: volta a barra para o ponto da linha.
    if (performance.now() - tapFocusAt.current < TAP_SCROLL_WINDOW && !drag.current?.moved) {
      const target = Math.round(Math.min(time, total) * pixelsPerSecond)
      programmatic.current = target
      element.scrollLeft = target
      return
    }
    setScrollLeft(element.scrollLeft)
    onScrub(Math.min(total, element.scrollLeft / pixelsPerSecond))
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return // setas nas alças e nos pedaços são deles
    const step = keyStep(event.shiftKey)
    const next =
      event.key === 'ArrowLeft' ? time - step : event.key === 'ArrowRight' ? time + step : event.key === 'Home' ? 0 : event.key === 'End' ? total : null
    if (next === null) return
    event.preventDefault()
    onScrub(Math.min(total, Math.max(0, next)), true)
  }

  // Com o mouse, arrastar a barra a move (no toque, a rolagem do próprio navegador já faz isso).
  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    swallowClick.current = false
    if (event.pointerType !== 'mouse' || event.button !== 0 || !scroller.current) return
    drag.current = { x: event.clientX, scrollLeft: scroller.current.scrollLeft, moved: false }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current
    const element = scroller.current
    if (!current || !element) return
    const dx = event.clientX - current.x
    if (Math.abs(dx) > DRAG_THRESHOLD) current.moved = true
    if (current.moved) element.scrollLeft = current.scrollLeft - dx
  }

  // As miniaturas têm a largura das do primeiro vídeo pronto; as de um vídeo de outra proporção ficam centradas nela.
  const sample = firstSheet(thumbnails)
  const tileWidth = sample ? Math.max(8, Math.round((STRIP_HEIGHT * sample.width) / sample.height)) : 0
  const viewStart = scrollLeft - pad - width
  const viewEnd = scrollLeft - pad + 2 * width
  const tiles = sample ? visibleTiles(pieces, pixelsPerSecond, tileWidth, viewStart, viewEnd) : []
  const step = rulerStep(pixelsPerSecond)
  const firstTick = Math.max(0, Math.floor(viewStart / pixelsPerSecond / step) * step)
  const ticks: number[] = []
  for (let tick = firstTick; tick <= total && tick * pixelsPerSecond <= viewEnd; tick += step) ticks.push(tick)
  const selectedIndex = selection ? pieces.findIndex((piece) => piece.id === selection.id) : -1
  const selectedPiece = pieces[selectedIndex]
  // Blocos dos textos no vídeo editado, em ordem; texto que cai todo numa parte excluída não aparece.
  const spans = texts
    .flatMap((text) => {
      const shown = editedSpans(pieces, text)
      const first = shown[0]
      const last = shown.at(-1)
      return first && last ? [{ text, start: first.start, end: last.end }] : []
    })
    .filter((span) => span.end - span.start > 0.01)
    .sort((a, b) => a.start - b.start)
  const muted = silences.flatMap((range) => editedSpans(pieces, range))
  const rows = laneRows(spans)
  const laneHeight = spans.length > 0 ? (Math.max(...rows) + 1) * LANE_ROW + 4 : 0

  return (
    // A largura vem do espaço disponível, nunca do conteúdo (que é a barra inteira): sem isso, medir a barra
    // e alargar o conteúdo se alimentariam sem fim.
    <div className="relative min-w-0 [contain:inline-size]">
      <div
        ref={scroller}
        role="group"
        aria-label={label}
        aria-describedby={hintId}
        tabIndex={0}
        onScroll={handleScroll}
        onKeyDown={handleKeyDown}
        onPointerDownCapture={() => {
          pointerAt.current = performance.now()
        }}
        onFocusCapture={() => {
          // Foco vindo de toque ou clique (não do Tab, em que acompanhar o pedaço focado ajuda quem vê a tela).
          if (performance.now() - pointerAt.current < TAP_FOCUS_WINDOW) tapFocusAt.current = performance.now()
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        className="overflow-x-auto overflow-y-hidden rounded-md bg-bg [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="relative" style={{ width: total * pixelsPerSecond + width, height: LANE_TOP + laneHeight }}>
          {pieces.map((piece, index) => {
            const left = pad + (offsets[index] ?? 0) * pixelsPerSecond
            const pieceWidth = pieceLength(piece) * pixelsPerSecond
            const isSelected = piece.id === selection?.id
            const marked = isSelected && selection ? markedPart(piece, selection) : null
            return (
              <button
                key={piece.id}
                type="button"
                aria-pressed={isSelected}
                aria-label={pieceLabel(piece, index, pieces.length, videoOf?.(piece))}
                disabled={disabled}
                onClick={() => {
                  // Fim de um arraste com o mouse: não é um toque no pedaço.
                  if (swallowClick.current) {
                    swallowClick.current = false
                    return
                  }
                  onSelect(piece.id)
                }}
                className={cx('absolute top-0 overflow-hidden border-x border-bg bg-surface-2 outline-offset-[-2px]', isSelected && 'z-10')}
                style={{ left, width: Math.max(2, pieceWidth), height: STRIP_HEIGHT }}
              >
                {thumbnails &&
                  tiles
                    .filter((tile) => tile.piece === index)
                    .map((tile) => {
                      const shown = thumbnailAt(thumbnails, tile.source)
                      if (!shown) return null
                      const { sheet, cell } = shown
                      return (
                        <span
                          key={tile.left}
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 bg-no-repeat"
                          style={{
                            left: tile.left,
                            width: tileWidth,
                            height: STRIP_HEIGHT,
                            backgroundImage: `url(${sheet.url})`,
                            backgroundSize: `${tileWidth * sheet.count}px ${(tileWidth * sheet.height) / sheet.width}px`,
                            backgroundPosition: `${-cell * tileWidth}px center`,
                          }}
                        />
                      )
                    })}
                <PieceBadge piece={piece} />
                {/* A parte marcada, por cima das miniaturas: moldura e um véu no acento. */}
                {marked && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 border-y-[3px] border-accent bg-accent/30"
                    style={{ left: marked.from * pixelsPerSecond, width: Math.max(2, (marked.to - marked.from) * pixelsPerSecond) }}
                  />
                )}
              </button>
            )
          })}

          {selection &&
            selectedPiece &&
            !isFreeze(selectedPiece) &&
            (['left', 'right'] as const).map((side) => {
              const piece = selectedPiece
              const offset = offsets[selectedIndex] ?? 0
              // Ao contrário, a ponta da esquerda (a primeira a tocar) é o fim da parte no original.
              const edge: Edge = (side === 'left') !== piece.reverse ? 'start' : 'end'
              const at = (source: number) => offset + offsetIn(piece, source)
              const limits = selectionLimits(edit, selection, edge)
              const [min, max] = [at(limits.min), at(limits.max)].toSorted((a, b) => a - b) as [number, number]
              const value = at(selection[edge])
              const x = pad + value * pixelsPerSecond
              return (
                <EdgeHandle
                  key={side}
                  side={side}
                  label={`${side === 'left' ? 'Início' : 'Fim'} da parte selecionada`}
                  value={value}
                  valueText={`${formatTime(selection[edge])} do vídeo original`}
                  limits={{ min, max }}
                  left={side === 'left' ? x - HANDLE_WIDTH : x}
                  pixelsPerSecond={pixelsPerSecond}
                  onChange={(edited) => onSelectionEdge(edge, sourceAt(piece, edited - offset))}
                  disabled={disabled}
                />
              )
            })}

          {muted.map((range) => (
            <span
              key={range.start}
              aria-hidden="true"
              className="pointer-events-none absolute z-10 rounded-full bg-warning"
              style={{ left: pad + range.start * pixelsPerSecond, width: Math.max(2, (range.end - range.start) * pixelsPerSecond), top: STRIP_HEIGHT - 6, height: 4 }}
            />
          ))}

          {splits.map((point) => (
            <span
              key={point}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 z-10 w-0.5 -translate-x-1/2 bg-warning"
              style={{ left: pad + point * pixelsPerSecond, height: STRIP_HEIGHT }}
            />
          ))}

          {spans.map((span, index) => {
            const { text } = span
            const selected = text.id === selectedTextId
            const written = text.text.trim() || 'sem texto'
            // Cada ponta onde o tempo dela aparece no vídeo editado, sem sair do bloco.
            const handleAt = (edge: Edge) => Math.min(span.end, Math.max(span.start, editedTimeAt(pieces, text[edge])))
            const left = pad + span.start * pixelsPerSecond
            const blockWidth = Math.max(LANE_BLOCK, (span.end - span.start) * pixelsPerSecond)
            const top = LANE_TOP + (rows[index] ?? 0) * LANE_ROW
            return (
              <div key={text.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  // O nome começa pelo que está escrito no bloco (WCAG 2.5.3); o tempo vem depois.
                  aria-label={`${written}, texto de ${formatTime(text.start)} a ${formatTime(text.end)} do vídeo original`}
                  disabled={disabled}
                  onClick={() => {
                    if (swallowClick.current) {
                      swallowClick.current = false
                      return
                    }
                    onSelectText(text.id)
                  }}
                  className={cx(
                    'absolute flex items-center gap-1.5 overflow-hidden rounded-md border px-2.5 text-left text-xs font-medium whitespace-nowrap outline-offset-[-2px] transition-colors duration-(--dur-2)',
                    selected ? 'z-10 border-accent bg-accent-soft text-accent' : 'border-border-strong bg-surface-3 text-fg hover:pointer-fine:bg-surface-hover',
                  )}
                  style={{ left, top, width: blockWidth, height: LANE_BLOCK }}
                >
                  <Icon icon={Type} size="sm" />
                  <span className="min-w-0 truncate">{written}</span>
                </button>
                {selected &&
                  (['start', 'end'] as const).map((edge) => (
                    <TextEdgeHandle
                      key={edge}
                      edge={edge}
                      text={text}
                      editedValue={handleAt(edge)}
                      left={pad + handleAt(edge) * pixelsPerSecond - HANDLE_WIDTH / 2}
                      top={top}
                      pieces={pieces}
                      total={total}
                      duration={duration}
                      pixelsPerSecond={pixelsPerSecond}
                      onChange={(value) => onTextEdge(text.id, edge, value)}
                      disabled={disabled}
                    />
                  ))}
              </div>
            )
          })}

          <div aria-hidden="true" className="absolute inset-x-0" style={{ top: STRIP_HEIGHT + 6 }}>
            {ticks.map((tick) => (
              <span
                key={tick}
                className="absolute -translate-x-1/2 text-[11px] tabular-nums text-fg-subtle"
                style={{ left: pad + tick * pixelsPerSecond }}
              >
                {tickLabel(tick)}
              </span>
            ))}
          </div>
        </div>
      </div>
      {/* A linha do ponto atual fica parada no meio; o vídeo passa por baixo dela. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 z-20 w-0.5 -translate-x-1/2 rounded-full bg-fg shadow-[0_0_0_1px_var(--color-bg)] forced-colors:bg-[CanvasText]"
        style={{ height: STRIP_HEIGHT }}
      />
    </div>
  )
}

/** A parte marcada dentro do pedaço, em segundos do vídeo editado a partir do começo dele. Quadro parado: ele todo. */
function markedPart(piece: Piece, selection: Selection): { from: number; to: number } {
  if (isFreeze(piece)) return { from: 0, to: pieceLength(piece) }
  const [from, to] = [offsetIn(piece, selection.start), offsetIn(piece, selection.end)].toSorted((a, b) => a - b) as [number, number]
  return { from, to }
}

/** O que o pedaço tem de diferente, à vista no canto dele: velocidade, ao contrário, quadro parado. */
function PieceBadge({ piece }: { piece: Piece }) {
  const frozen = isFreeze(piece)
  if (!frozen && piece.speed === 1 && !piece.reverse) return null
  return (
    <span aria-hidden="true" className="pointer-events-none absolute top-1 left-1 z-10 flex items-center gap-0.5 rounded-sm bg-bg/80 px-1 text-[11px] leading-4 font-medium tabular-nums text-fg">
      {frozen ? <Icon icon={Snowflake} size="sm" className="size-3" /> : piece.reverse && <Icon icon={Rewind} size="sm" className="size-3" />}
      {!frozen && piece.speed !== 1 && speedLabel(piece.speed)}
    </span>
  )
}

interface TextEdgeHandleProps {
  edge: Edge
  text: VideoText
  /** Onde a ponta está no vídeo editado (o arraste parte dela). */
  editedValue: number
  left: number
  top: number
  pieces: readonly Piece[]
  total: number
  duration: number
  pixelsPerSecond: number
  onChange: (sourceTime: number) => void
  disabled: boolean
}

/**
 * Alça de uma ponta do bloco de um texto: arrastar muda quando ele começa ou termina; as setas também
 * (0,1 s; com Shift, 1 s). O arraste anda no vídeo editado, e o tempo guardado é o do original.
 */
function TextEdgeHandle({ edge, text, editedValue, left, top, pieces, total, duration, pixelsPerSecond, onChange, disabled }: TextEdgeHandleProps) {
  const start = useRef<{ x: number; edited: number } | null>(null)
  const value = text[edge]
  const limits = textEdgeLimits(text, edge, duration)
  const toSource = (edited: number) => sourceTimeAt(pieces, Math.min(total, Math.max(0, edited))).time

  function handleKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    const step = keyStep(event.shiftKey)
    const next = event.key === 'ArrowLeft' ? value - step : event.key === 'ArrowRight' ? value + step : null
    if (next === null || disabled) return
    event.preventDefault()
    onChange(Math.min(limits.max, Math.max(limits.min, next)))
  }

  return (
    <span
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={`${edge === 'start' ? 'Início' : 'Fim'} do texto`}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      aria-valuenow={value}
      aria-valuetext={`${formatTime(value)} do vídeo original`}
      aria-disabled={disabled || undefined}
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => {
        if (disabled) return
        event.stopPropagation() // não arrasta a barra
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = { x: event.clientX, edited: editedValue }
      }}
      onPointerMove={(event) => {
        if (!start.current) return
        onChange(toSource(start.current.edited + (event.clientX - start.current.x) / pixelsPerSecond))
      }}
      onPointerUp={(event) => {
        if (!start.current) return
        onChange(toSource(start.current.edited + (event.clientX - start.current.x) / pixelsPerSecond))
        start.current = null
      }}
      className={cx(
        "absolute z-20 grid cursor-ew-resize touch-none place-items-center rounded-full bg-accent text-on-accent shadow-2 before:absolute before:inset-y-0 before:-inset-x-2.5 before:content-['']",
        disabled && 'opacity-50',
      )}
      style={{ left, top: top + (LANE_BLOCK - 32) / 2, width: HANDLE_WIDTH, height: 32 }}
    >
      <Icon icon={edge === 'start' ? ChevronLeft : ChevronRight} size="sm" />
    </span>
  )
}

interface EdgeHandleProps {
  side: 'left' | 'right'
  label: string
  /** Onde a ponta está no vídeo editado. */
  value: number
  /** O tempo do original, que é o que o leitor de tela fala. */
  valueText: string
  limits: { min: number; max: number }
  left: number
  pixelsPerSecond: number
  onChange: (value: number) => void
  disabled: boolean
}

/**
 * Alça de uma ponta da parte marcada: arrastar ou usar as setas (0,1 s do vídeo editado; com Shift, 1 s). Um
 * controle deslizante para o leitor de tela, que fala o tempo do original.
 */
function EdgeHandle({ side, label, value, valueText, limits, left, pixelsPerSecond, onChange, disabled }: EdgeHandleProps) {
  const start = useRef<{ x: number; value: number } | null>(null)
  const clamp = (next: number) => Math.min(limits.max, Math.max(limits.min, next))

  function handleKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    const step = keyStep(event.shiftKey)
    const next = event.key === 'ArrowLeft' ? value - step : event.key === 'ArrowRight' ? value + step : null
    if (next === null || disabled) return
    event.preventDefault()
    onChange(clamp(next))
  }

  return (
    <span
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      aria-valuenow={value}
      aria-valuetext={valueText}
      aria-disabled={disabled || undefined}
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => {
        if (disabled) return
        event.stopPropagation() // não arrasta a barra
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = { x: event.clientX, value }
      }}
      onPointerMove={(event) => {
        if (!start.current) return
        onChange(clamp(start.current.value + (event.clientX - start.current.x) / pixelsPerSecond))
      }}
      onPointerUp={(event) => {
        if (!start.current) return
        onChange(clamp(start.current.value + (event.clientX - start.current.x) / pixelsPerSecond))
        start.current = null
      }}
      className={cx(
        // A faixa invisível (before) aumenta a área de toque para os lados, sem aumentar a alça na tela.
        "absolute top-0 z-20 grid cursor-ew-resize touch-none place-items-center bg-accent text-on-accent before:absolute before:inset-y-0 before:-inset-x-2.5 before:content-['']",
        side === 'left' ? 'rounded-l-md' : 'rounded-r-md',
        disabled && 'opacity-50',
      )}
      style={{ left, width: HANDLE_WIDTH, height: STRIP_HEIGHT }}
    >
      <Icon icon={side === 'left' ? ChevronLeft : ChevronRight} size="sm" />
    </span>
  )
}
