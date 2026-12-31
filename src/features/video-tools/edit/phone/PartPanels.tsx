import { Plus, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Button } from '../../../../components/ui/Button'
import { ChoiceGrid } from '../../../../components/ui/ChoiceGrid'
import { cx } from '../../../../components/ui/cx'
import { Icon } from '../../../../components/ui/Icon'
import { Slider } from '../../../../components/ui/Slider'
import type { TimeRange } from '../../../../core/audio/ranges'
import { SPEEDS, speedLabel } from '../../../../core/video/effects'
import type { VideoText } from '../../../../core/video/text'
import { textPart } from '../../../../core/video/text-parts'
import { formatTime } from '../../../../core/video/time'
import { HOLD_LIMITS, MIN_PART_SECONDS, isFreeze, pieceLength, pieceOffsets, sourceAt, visibleTiles, type Edge, type Piece } from '../../../../core/video/timeline'
import { CHIP } from '../EditPanels'
import { firstSheet, keyStep, thumbnailAt, type ThumbnailSet } from '../settings'
import { PieceTiles } from '../TimelineParts'
import { StepButton } from './controls'
import { buzz, seconds } from './lanes'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const Note = ({ children }: { children: ReactNode }) => <p className="text-center text-sm text-fg-muted">{children}</p>

/* Cortar o vídeo */

interface CutPanelProps {
  pieces: readonly Piece[]
  thumbnails?: ThumbnailSet
  total: number
  time: number
  mark: TimeRange
  onMark: (mark: TimeRange, edge: Edge) => void
  onCut: (keep: boolean) => void
  disabled: boolean
}

const STRIP = 50
const HANDLE = 24
const FINE = 0.1

/** O vídeo inteiro numa tira: as duas pontas marcam uma parte, que sai ou é a única que fica. */
export function CutPanel({ pieces, thumbnails, total, time, mark, onMark, onCut, disabled }: CutPanelProps) {
  const strip = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const drag = useRef<{ edge: Edge; pointer: number; x: number; from: number } | null>(null)
  useLayoutEffect(() => {
    const element = strip.current
    if (!element) return
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    setWidth(element.clientWidth)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const least = Math.min(MIN_PART_SECONDS, total)
  const limits = { start: { min: 0, max: mark.end - least }, end: { min: mark.start + least, max: total } }
  const move = (edge: Edge, to: number) => onMark({ ...mark, [edge]: clamp(to, limits[edge].min, limits[edge].max) }, edge)

  const scale = total > 0 ? width / total : 0
  const offsets = pieceOffsets(pieces)
  const sample = firstSheet(thumbnails)
  const tileWidth = sample ? Math.max(8, Math.round((STRIP * sample.width) / sample.height)) : 0
  const tiles = sample && scale > 0 ? visibleTiles(pieces, scale, tileWidth, 0, width) : []
  const at = { start: mark.start * scale, end: mark.end * scale }

  const names = { start: 'Início', end: 'Fim' } as const
  return (
    <>
      <div
        ref={strip}
        className="relative mx-6 h-[50px] touch-none"
        onPointerMove={(event) => {
          const now = drag.current
          if (now?.pointer === event.pointerId && scale > 0) move(now.edge, now.from + (event.clientX - now.x) / scale)
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <div aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-md bg-surface-3">
          {thumbnails &&
            pieces.map((piece, index) => (
              <div key={piece.id} className="absolute inset-y-0 overflow-hidden" style={{ left: (offsets[index] ?? 0) * scale, width: pieceLength(piece) * scale }}>
                <PieceTiles tiles={tiles.filter((tile) => tile.piece === index)} thumbnails={thumbnails} tileWidth={tileWidth} height={STRIP} />
              </div>
            ))}
          <span className="absolute inset-y-0 left-0 bg-bg/70" style={{ width: at.start }} />
          <span className="absolute inset-y-0 right-0 bg-bg/70" style={{ left: at.end }} />
        </div>
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 border-y-3 border-accent" style={{ left: at.start, width: Math.max(0, at.end - at.start) }} />
        <span aria-hidden="true" className="pointer-events-none absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-fg shadow-[0_0_0_1px_var(--color-bg)]" style={{ left: time * scale }} />
        {(['start', 'end'] as const).map((edge) => (
          <span
            key={edge}
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label={`${names[edge]} da parte marcada`}
            aria-valuemin={limits[edge].min}
            aria-valuemax={limits[edge].max}
            aria-valuenow={mark[edge]}
            aria-valuetext={formatTime(mark[edge])}
            onPointerDown={(event) => {
              if (disabled || event.button !== 0 || drag.current) return
              strip.current?.setPointerCapture(event.pointerId)
              drag.current = { edge, pointer: event.pointerId, x: event.clientX, from: mark[edge] }
            }}
            onKeyDown={(event) => {
              const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
              if (direction === 0 || disabled) return
              event.preventDefault()
              move(edge, mark[edge] + direction * keyStep(event.shiftKey))
            }}
            className={cx(
              "absolute inset-y-0 z-10 grid cursor-ew-resize touch-none place-items-center bg-accent text-on-accent before:absolute before:-inset-y-2 before:content-['']",
              edge === 'start' ? '-translate-x-full rounded-l-md before:-right-1.5 before:-left-5' : 'rounded-r-md before:-right-5 before:-left-1.5',
            )}
            style={{ left: at[edge], width: HANDLE }}
          >
            <span aria-hidden="true" className="h-4 w-[3px] rounded-full bg-current" />
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        {(['start', 'end'] as const).map((edge) => (
          <div key={edge} role="group" aria-label={names[edge]} className="flex flex-1 items-center rounded-md border border-border bg-surface-2">
            <StepButton bare label={`${names[edge]}: um pouco antes`} sign="−" disabled={disabled} onClick={() => move(edge, mark[edge] - FINE)} />
            <output className="flex-1 text-center text-sm leading-tight font-semibold text-fg tabular-nums">
              <span className="block text-xs font-medium text-fg-muted">{names[edge]}</span>
              {formatTime(mark[edge])}
            </output>
            <StepButton bare label={`${names[edge]}: um pouco depois`} sign="+" disabled={disabled} onClick={() => move(edge, mark[edge] + FINE)} />
          </div>
        ))}
      </div>
      {/* Pela largura do painel, e não da tela: com o celular deitado, ele ocupa só uma parte dela. */}
      <div className="@container flex gap-2">
        <Button variant="danger" icon={Trash2} className="flex-1 border-danger! px-2 @max-[20.25rem]:gap-1 @max-[20.25rem]:px-1 @max-[20.25rem]:text-[13px]" disabled={disabled} onClick={() => onCut(false)}>
          Remover parte
        </Button>
        <Button className="flex-1 px-2 @max-[20.25rem]:px-1 @max-[20.25rem]:text-[13px]" disabled={disabled} onClick={() => onCut(true)}>
          Ficar só com ela
        </Button>
      </div>
    </>
  )
}

/* Velocidade desta parte e tempo parado */

export function PartSpeed({ piece, onSpeed }: { piece: Piece; onSpeed: (speed: number) => void }) {
  const kind = piece.speed < 1 ? 'Câmera lenta' : piece.speed > 1 ? 'Acelerado' : 'Normal'
  return (
    <>
      <ChoiceGrid
        label="Velocidade"
        className="[&>span]:sr-only"
        columns={4}
        value={String(piece.speed)}
        onChange={(value) => onSpeed(Number(value))}
        optionClassName={CHIP}
        options={SPEEDS.map((option) => ({ value: String(option), name: speedLabel(option), content: () => speedLabel(option) }))}
      />
      <Note>{`${kind}: a parte dura ${seconds(pieceLength(piece))}`}</Note>
    </>
  )
}

export function PartHold({ piece, onHold, disabled }: { piece: Piece; onHold: (hold: number) => void; disabled: boolean }) {
  return (
    <>
      <Slider label="Tempo parado" min={HOLD_LIMITS.min} max={HOLD_LIMITS.max} step={HOLD_LIMITS.step} value={piece.hold ?? HOLD_LIMITS.initial} resetTo={HOLD_LIMITS.initial} formatValue={(value) => `${value.toLocaleString('pt-BR')} s`} disabled={disabled} onChange={onHold} />
      <Note>A imagem fica parada, sem o áudio do vídeo.</Note>
    </>
  )
}

/* Ordem dos vídeos */

interface OrderPanelProps {
  pieces: readonly Piece[]
  texts: readonly VideoText[]
  thumbnails?: ThumbnailSet
  selectedId?: number
  onPick: (id: number) => void
  onMove: (id: number, to: number) => void
  /** O botão de adicionar vídeo, para quando há uma parte só. */
  add: ReactNode
  disabled: boolean
}

const CARD = { width: 76, least: 44, height: 84, gap: 8 }
const TAP = 6

/** Um quadro por parte, na ordem em que passam: arrastar troca de lugar; no teclado, as setas. */
export function OrderPanel({ pieces, texts, thumbnails, selectedId, onPick, onMove, add, disabled }: OrderPanelProps) {
  const root = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  /** O quadro no dedo: onde ele está (px) e em que posição cairia. */
  const [held, setHeld] = useState<{ id: number; x: number; to: number } | null>(null)
  const drag = useRef<{ id: number; pointer: number; x: number; from: number; index: number; moved: boolean; hold: number } | null>(null)
  const swallow = useRef(false)
  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    const observer = new ResizeObserver(() => setRoom(element.clientWidth))
    setRoom(element.clientWidth)
    observer.observe(element)
    return () => {
      observer.disconnect()
      window.clearTimeout(drag.current?.hold)
    }
  }, [])

  if (pieces.length < 2) {
    return (
      <>
        <Note>Seu vídeo tem uma parte só. Adicione outro vídeo para escolher a ordem.</Note>
        <div className="flex justify-center">{add}</div>
      </>
    )
  }

  const width = clamp((room + CARD.gap) / pieces.length - CARD.gap, CARD.least, CARD.width)
  const pitch = width + CARD.gap
  const row = pieces.length * pitch - CARD.gap
  // Quando não cabem todos, a fila rola: arrastar passa a fila, e segurar solta o quadro.
  const scrolls = row > room + 1
  const start = scrolls ? 0 : (room - row) / 2
  const from = held ? pieces.findIndex((piece) => piece.id === held.id) : -1
  /** A posição de cada quadro, com o que está no dedo já no lugar em que cairia. */
  const slot = (index: number) => {
    if (!held || index === from) return index
    if (from < index && index <= held.to) return index - 1
    return held.to <= index && index < from ? index + 1 : index
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>, id: number, index: number) {
    swallow.current = false
    if (disabled || event.button !== 0 || drag.current) return
    const button = event.currentTarget
    const { pointerId, clientX } = event
    const lift = () => {
      const now = drag.current
      if (!now) return
      now.moved = true
      button.setPointerCapture(pointerId)
      buzz()
      setHeld({ id, x: now.from, to: index })
    }
    drag.current = { id, pointer: pointerId, x: clientX, from: start + index * pitch, index, moved: false, hold: scrolls ? window.setTimeout(lift, 380) : 0 }
  }
  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    const now = drag.current
    if (!now || now.pointer !== event.pointerId) return
    const dx = event.clientX - now.x
    if (!now.moved) {
      if (Math.abs(dx) <= TAP) return
      if (scrolls) return
      now.moved = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const x = clamp(now.from + dx, start - 12, start + row - width + 12)
    const to = clamp(Math.round((x - start) / pitch), 0, pieces.length - 1)
    if (held && held.to !== to) buzz()
    setHeld({ id: now.id, x, to })
  }
  function handlePointerEnd(event: PointerEvent<HTMLButtonElement>) {
    const now = drag.current
    if (!now || now.pointer !== event.pointerId) return
    window.clearTimeout(now.hold)
    drag.current = null
    setHeld(null)
    if (!now.moved) return
    swallow.current = true
    if (event.type === 'pointerup' && held && held.to !== now.index) onMove(now.id, held.to)
  }
  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: number, index: number) {
    const to = event.key === 'ArrowLeft' ? index - 1 : event.key === 'ArrowRight' ? index + 1 : event.key === 'Home' ? 0 : event.key === 'End' ? pieces.length - 1 : null
    if (to === null || disabled) return
    event.preventDefault()
    if (to >= 0 && to < pieces.length && to !== index) onMove(id, to)
  }

  const labelOf = (index: number): string | null => {
    const own = texts.filter((text) => textPart(pieces, text) === index)
    return own.length > 1 ? `${own.length} textos` : (own[0]?.text.trim() ?? null)
  }

  return (
    <>
      <Note>{scrolls ? 'Segure um quadro e arraste. O 1 passa primeiro.' : 'Arraste os quadros. O 1 passa primeiro.'}</Note>
      <div className={cx('-mx-3.5 px-3.5 py-2', scrolls && !held ? 'overflow-x-auto [scrollbar-width:none]' : 'overflow-hidden')}>
        <div ref={root}>
          <div role="list" aria-label="Partes do vídeo, em ordem" className="relative h-[84px]" style={{ width: scrolls ? row : undefined }}>
            {/* Sempre na mesma ordem na página: trocar o lugar só muda a posição, e o quadro no dedo não é recriado. */}
            {pieces
              .map((piece, index) => ({ piece, index }))
              .toSorted((a, b) => a.piece.id - b.piece.id)
              .map(({ piece, index }) => {
                const lifted = held?.id === piece.id
                const label = labelOf(index)
                const length = seconds(pieceLength(piece))
                return (
                  <div key={piece.id} role="listitem" aria-posinset={index + 1} aria-setsize={pieces.length} className={cx('absolute top-0', lifted ? 'z-10' : held && 'transition-[left] duration-(--dur-2) motion-reduce:transition-none')} style={{ left: lifted ? held.x : start + slot(index) * pitch }}>
                    <button
                      type="button"
                      aria-pressed={piece.id === selectedId}
                      disabled={disabled}
                      onPointerDown={(event) => handlePointerDown(event, piece.id, index)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerEnd}
                      onPointerCancel={handlePointerEnd}
                      onContextMenu={(event) => event.preventDefault()}
                      onKeyDown={(event) => handleKeyDown(event, piece.id, index)}
                      onClick={() => {
                        if (swallow.current) swallow.current = false
                        else onPick(piece.id)
                      }}
                      className={cx(
                        'relative block h-[84px] cursor-grab overflow-hidden rounded-[10px] bg-surface-3 bg-no-repeat outline-offset-2 select-none [-webkit-touch-callout:none]',
                        scrolls && !lifted ? 'touch-pan-x' : 'touch-none',
                        piece.id === selectedId ? 'ring-3 ring-accent' : 'ring-1 ring-border-strong',
                        lifted && 'scale-108 cursor-grabbing shadow-2',
                      )}
                      style={{ width, ...cover(thumbnails, piece, width) }}
                    >
                      <span className="sr-only">Parte </span>
                      <span className="absolute top-1.5 left-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-primary px-1 text-sm font-semibold text-on-primary tabular-nums">{index + 1}</span>
                      <span className="sr-only">{` de ${pieces.length}, `}</span>
                      {label && <span className="absolute inset-x-1 bottom-[27px] truncate rounded-[5px] bg-accent px-1 text-center text-[11px] leading-[18px] font-semibold text-on-accent">{label}</span>}
                      <span className="absolute right-1 bottom-1 rounded-[5px] bg-bg/80 px-1 text-[11px] leading-[17px] font-semibold text-fg tabular-nums">{length}</span>
                      <span className="sr-only">. As setas mudam a ordem.</span>
                    </button>
                  </div>
                )
              })}
          </div>
        </div>
      </div>
    </>
  )
}

/** A miniatura do meio da parte, cobrindo o quadro. */
function cover(thumbnails: ThumbnailSet | undefined, piece: Piece, width: number) {
  const found = thumbnails && thumbnailAt(thumbnails, isFreeze(piece) ? piece.start : sourceAt(piece, pieceLength(piece) / 2))
  if (!found) return undefined
  const { sheet, cell } = found
  const scale = Math.max(width / sheet.width, CARD.height / sheet.height)
  const tile = sheet.width * scale
  return { backgroundImage: `url(${sheet.url})`, backgroundSize: `${tile * sheet.count}px ${sheet.height * scale}px`, backgroundPosition: `${-cell * tile - (tile - width) / 2}px center` }
}

/* Adicionar, no fim da barra e nas linhas vazias */

export function GhostButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="pressable flex h-11 items-center rounded-[7px] text-xs font-medium text-fg-muted">
      <span className="flex h-[34px] items-center gap-1.5 rounded-[7px] border border-border bg-surface-2 px-2.5">
        <Icon icon={Plus} size="sm" />
        {label}
      </span>
    </button>
  )
}
