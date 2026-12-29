import { Copy, PenLine, RotateCw, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cx } from '../../../../components/ui/cx'
import { Icon } from '../../../../components/ui/Icon'
import { TEXT_LIMITS, type VideoText } from '../../../../core/video/text'
import type { StageRect } from '../FrameStage'
import { useTextCanvas } from '../useTextCanvas'
import { buzz } from './lanes'

/** O dedo precisa andar isto (px) para virar um arraste. */
const TAP = 6
/** O texto gruda no meio do quadro a esta distância (fração da largura e da altura). */
const CENTER = { x: 0.025, y: 0.018 }
/** O giro gruda nos ângulos retos a tantos graus deles. */
const UPRIGHT = 5
/** Área mínima de pegar um texto; escolhido, a moldura tem lugar para os quatro botões. */
const TARGET = 44
const FRAME = { width: 96, height: 62, pad: 12 }

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
/** De −180 a 180, grudando nos ângulos retos. */
function settleAngle(angle: number): number {
  const turned = ((((angle + 180) % 360) + 360) % 360) - 180
  const right = Math.round(turned / 90) * 90
  return Math.round(Math.abs(turned - right) < UPRIGHT ? right : turned)
}

/** Um toque no texto, que vira arraste quando o dedo anda. */
interface Drag {
  kind: 'wait' | 'move'
  id: number
  x: number
  y: number
  from: { x: number; y: number }
  guided: boolean
}

type Gesture =
  | Drag
  | { kind: 'corner' | 'pinch'; id: number; distance: number; angle: number; size: number; turn: number; center: { x: number; y: number } }

interface PhoneTextLayerProps {
  rect: StageRect
  texts: readonly VideoText[]
  sourceTime: number
  selectedId?: number
  onSelect: (id: number) => void
  onChange: (id: number, change: (text: VideoText) => VideoText) => void
  /** Fim de um gesto: a próxima mudança é outro passo de desfazer. */
  onRelease: () => void
  onWrite: (id: number) => void
  onDuplicate: (id: number) => void
  onDelete: (id: number) => void
  /** Um toque onde não há texto. */
  onEmpty: () => void
  disabled: boolean
}

/**
 * Os textos sobre o vídeo no celular: tocar escolhe, tocar de novo escreve; arrastar muda o lugar, com linhas no meio
 * do quadro; dois dedos aumentam e giram. O escolhido ganha uma moldura com excluir, escrever, duplicar e, no canto
 * roxo, aumentar e girar com um dedo só.
 */
export function PhoneTextLayer({ rect, texts, sourceTime, selectedId, onSelect, onChange, onRelease, onWrite, onDuplicate, onDelete, onEmpty, disabled }: PhoneTextLayerProps) {
  const { canvas, visible, layouts, ratio } = useTextCanvas(rect, texts, sourceTime)
  const root = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<Gesture | null>(null)
  const swallow = useRef(false)
  const [guides, setGuides] = useState({ x: false, y: false })
  const selected = visible.find((text) => text.id === selectedId)

  // Sem isto, o navegador engole o toque que vem logo depois de um arraste.
  useEffect(() => {
    const element = root.current
    const hold = (event: TouchEvent) => event.cancelable && event.preventDefault()
    element?.addEventListener('touchmove', hold, { passive: false })
    return () => element?.removeEventListener('touchmove', hold)
  }, [])

  /** Dois pontos (os dois dedos, ou o meio do texto e o canto): a distância e o ângulo entre eles. */
  const between = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ distance: Math.max(20, Math.hypot(b.x - a.x, b.y - a.y)), angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI })

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0) return
    swallow.current = false
    const point = { x: event.clientX, y: event.clientY }
    pointers.current.set(event.pointerId, point)
    if (pointers.current.size === 2 && selected) {
      const [a, b] = [...pointers.current.values()] as [typeof point, typeof point]
      root.current?.setPointerCapture(event.pointerId)
      gesture.current = { kind: 'pinch', id: selected.id, ...between(a, b), size: selected.size, turn: selected.angle ?? 0, center: a }
      return
    }
    if (pointers.current.size > 1) return
    const target = event.target as HTMLElement
    if (selected && target.closest('[data-corner]')) {
      const box = root.current?.getBoundingClientRect()
      const center = { x: (box?.left ?? 0) + rect.left + selected.x * rect.width, y: (box?.top ?? 0) + rect.top + selected.y * rect.height }
      event.currentTarget.setPointerCapture(event.pointerId)
      gesture.current = { kind: 'corner', id: selected.id, ...between(center, point), size: selected.size, turn: selected.angle ?? 0, center }
      return
    }
    const id = target.closest<HTMLElement>('[data-text]')?.dataset.text
    const text = visible.find((item) => String(item.id) === id)
    if (text) gesture.current = { kind: 'wait', id: text.id, x: point.x, y: point.y, from: { x: text.x, y: text.y }, guided: false }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return
    const point = { x: event.clientX, y: event.clientY }
    pointers.current.set(event.pointerId, point)
    const now = gesture.current
    if (!now) return
    if (!('from' in now)) {
      const [a, b] = now.kind === 'corner' ? [now.center, point] : ([...pointers.current.values()] as [typeof point, typeof point])
      if (!a || !b) return
      const next = between(a, b)
      const size = clamp((now.size * next.distance) / now.distance, TEXT_LIMITS.minSize, TEXT_LIMITS.maxSize)
      const angle = settleAngle(now.turn + next.angle - now.angle)
      onChange(now.id, (text) => ({ ...text, size, angle: angle || undefined }))
      return
    }
    drag(now, event)
  }

  function drag(now: Drag, event: PointerEvent<HTMLDivElement>) {
    const [dx, dy] = [event.clientX - now.x, event.clientY - now.y]
    if (now.kind === 'wait') {
      if (Math.hypot(dx, dy) <= TAP) return
      event.currentTarget.setPointerCapture(event.pointerId)
      now.kind = 'move'
      if (now.id !== selectedId) onSelect(now.id)
    }
    let x = clamp(now.from.x + dx / rect.width, 0, 1)
    let y = clamp(now.from.y + dy / rect.height, 0, 1)
    const at = { x: Math.abs(x - 0.5) < CENTER.x, y: Math.abs(y - 0.5) < CENTER.y }
    if (at.x) x = 0.5
    if (at.y) y = 0.5
    if ((at.x || at.y) && !now.guided) buzz()
    now.guided = at.x || at.y
    setGuides(at)
    onChange(now.id, (text) => ({ ...text, x, y }))
  }

  function handlePointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId) || !gesture.current) return
    const { kind } = gesture.current
    gesture.current = null
    setGuides({ x: false, y: false })
    if (kind === 'wait') return // um toque: quem responde é o clique
    swallow.current = true
    onRelease()
  }

  const tap = (action: () => void) => () => {
    if (swallow.current) {
      swallow.current = false
      return
    }
    if (!disabled) action()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, text: VideoText) {
    const step = event.shiftKey ? 0.05 : 0.01
    const moves: Partial<Record<string, [number, number]>> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const move = moves[event.key]
    if (!move || disabled) return
    event.preventDefault()
    onChange(text.id, (current) => ({ ...current, x: clamp(current.x + move[0], 0, 1), y: clamp(current.y + move[1], 0, 1) }))
  }

  return (
    <div ref={root} className="absolute inset-0 touch-none select-none" onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerEnd} onPointerCancel={handlePointerEnd} onClick={tap(onEmpty)}>
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }} />
      {(guides.x || guides.y) && (
        <span aria-hidden="true" className="pointer-events-none absolute" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}>
          {guides.x && <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-accent" />}
          {guides.y && <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-accent" />}
        </span>
      )}
      {visible.map((text) => {
        const bounds = layouts.get(text.id)?.bounds
        if (!bounds) return null
        const framed = text.id === selectedId
        const width = framed ? Math.max(FRAME.width, bounds.width / ratio + FRAME.pad) : Math.max(TARGET, bounds.width / ratio)
        const height = framed ? Math.max(FRAME.height, bounds.height / ratio + FRAME.pad) : Math.max(TARGET, bounds.height / ratio)
        const left = rect.left + (bounds.x + bounds.width / 2) / ratio - width / 2
        const top = rect.top + (bounds.y + bounds.height / 2) / ratio - height / 2
        return (
          <div key={text.id} role={framed ? 'group' : undefined} aria-label={framed ? 'Texto selecionado' : undefined} className={cx('absolute', framed && 'z-10')} style={{ left, top, width, height, rotate: text.angle ? `${text.angle}deg` : undefined }}>
            <button
              type="button"
              data-text={text.id}
              aria-label={`Texto: ${text.text || 'sem texto'}`}
              aria-pressed={framed}
              disabled={disabled}
              onClick={(event) => {
                event.stopPropagation()
                tap(() => (framed ? onWrite(text.id) : onSelect(text.id)))()
              }}
              onKeyDown={(event) => handleKeyDown(event, text)}
              className={cx('absolute inset-0 cursor-grab touch-none rounded-md', framed && 'border-2 border-paper shadow-[0_0_0_1px_rgb(0_0_0/0.35)]')}
            />
            {framed && (
              <>
                <Corner place="-top-[23px] -left-[23px]" label="Excluir o texto" icon={X} onClick={tap(() => onDelete(text.id))} />
                <Corner place="-top-[23px] -right-[23px]" label="Escrever" icon={PenLine} onClick={tap(() => onWrite(text.id))} />
                <Corner place="-bottom-[23px] -left-[23px]" label="Duplicar o texto" icon={Copy} onClick={tap(() => onDuplicate(text.id))} />
                {/* Só para o dedo: o tamanho e o giro têm controles próprios em Lugar. */}
                <span data-corner="" aria-hidden="true" onClick={(event) => event.stopPropagation()} className={cx(CORNER, '-right-[23px] -bottom-[23px] cursor-nwse-resize')}>
                  <span className={cx(DOT, 'bg-accent text-on-accent')}>
                    <Icon icon={RotateCw} size="sm" />
                  </span>
                </span>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Um botão da moldura: 46 px para o dedo e 28 px à vista. */
const CORNER = 'absolute grid size-[46px] touch-none place-items-center rounded-full'
const DOT = 'grid size-7 place-items-center rounded-full shadow-1'

function Corner({ place, label, icon, onClick }: { place: string; label: string; icon: typeof X; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      className={cx(CORNER, place)}
    >
      <span className={cx(DOT, 'bg-paper text-[black]')}>
        <Icon icon={icon} size="sm" />
      </span>
    </button>
  )
}
