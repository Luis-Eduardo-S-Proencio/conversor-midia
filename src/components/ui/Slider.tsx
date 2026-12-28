import { useId, useRef, useState, type ComponentProps, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { DockOption } from './dock'
import { Field } from './Field'

type NativeRangeProps = Omit<
  ComponentProps<'input'>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step' | 'id'
>

interface SliderProps extends NativeRangeProps {
  label: ReactNode
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  /** Texto do valor, exibido e anunciado pelo leitor de tela (ex.: "82%"). */
  formatValue?: (value: number) => string
  /** Valor padrão: toque duplo (ou clique duplo) na trilha volta a ele. */
  resetTo?: number
  hint?: ReactNode
}

/** Intervalo máximo entre dois toques para contar como toque duplo. */
const DOUBLE_TAP_MS = 300
/** O dedo precisa andar isto para o lado (px) para o controle começar a mexer. */
const TOUCH_START = 8
/** Largura da alça (px): o centro dela anda na trilha menos isto. */
const THUMB = 20

/** O valor mais perto que o controle aceita, sem restos da conta (0,30000000000000004). */
function snapValue(value: number, min: number, max: number, step: number): number {
  const decimals = (String(step).split('.')[1] ?? '').length
  return Math.min(max, Math.max(min, Number((Math.round((value - min) / step) * step + min).toFixed(decimals))))
}

export function Slider(props: SliderProps) {
  return (
    <DockOption label={props.label} disabled={props.disabled}>
      <SliderControl {...props} />
    </DockOption>
  )
}

function SliderControl({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  formatValue = String,
  resetTo,
  hint,
  className,
  style,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  ...rest
}: SliderProps) {
  const id = useId()
  const [dragging, setDragging] = useState(false)
  const lastTap = useRef(0)
  const touch = useRef<{ id: number; x: number; y: number; from: number; active: boolean; last: number } | null>(null)
  const valueText = formatValue(value)
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0

  /** Encostar guarda o ponto; só um arraste para o lado, de propósito, passa a mexer (a partir do valor de agora). */
  function handleTouchDown(event: PointerEvent<HTMLElement>) {
    if (rest.disabled || event.button !== 0) return
    touch.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: value, active: false, last: value }
  }

  function handleTouchMove(event: PointerEvent<HTMLElement>) {
    const start = touch.current
    if (!start || start.id !== event.pointerId) return
    const [dx, dy] = [event.clientX - start.x, event.clientY - start.y]
    if (!start.active) {
      if (Math.abs(dx) < TOUCH_START || Math.abs(dx) < Math.abs(dy) * 1.5) return
      start.active = true
      // O valor não pula o tanto que o dedo andou até aqui.
      start.x = event.clientX
      event.currentTarget.setPointerCapture(event.pointerId)
      setDragging(true)
      onPointerDown?.(event as PointerEvent<HTMLInputElement>)
      return
    }
    const track = event.currentTarget.clientWidth - THUMB
    const next = snapValue(start.from + (track > 0 ? (dx / track) * (max - min) : 0), min, max, step)
    if (next === start.last) return
    start.last = next
    onChange(next)
  }

  function handleTouchEnd(event: PointerEvent<HTMLElement>) {
    const start = touch.current
    touch.current = null
    if (!start?.active) return
    setDragging(false)
    onPointerUp?.(event as PointerEvent<HTMLInputElement>)
  }

  function handleTouchUp(event: PointerEvent<HTMLElement>) {
    const start = touch.current
    if (start && !start.active && Math.hypot(event.clientX - start.x, event.clientY - start.y) < TOUCH_START) noteTap(event.timeStamp)
    handleTouchEnd(event)
  }

  function noteTap(now: number) {
    // Toque duplo detectado à mão: o dblclick não é confiável com toque nos celulares.
    if (resetTo !== undefined && now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0
      if (resetTo !== value) onChange(resetTo)
    } else {
      lastTap.current = now
    }
  }

  function handlePointerDown(event: PointerEvent<HTMLInputElement>) {
    setDragging(true)
    onPointerDown?.(event)
  }

  function handlePointerUp(event: PointerEvent<HTMLInputElement>) {
    setDragging(false)
    noteTap(event.timeStamp)
    onPointerUp?.(event)
  }

  function handlePointerCancel(event: PointerEvent<HTMLInputElement>) {
    setDragging(false)
    onPointerCancel?.(event)
  }

  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      className={className}
      trailing={
        // Só visual: o leitor de tela já ouve o valor pelo aria-valuetext do slider.
        // (Um <output> seria região de status e anunciaria cada mudança duas vezes.)
        <span aria-hidden="true" className="text-sm font-semibold tabular-nums text-fg">
          {valueText}
        </span>
      }
    >
      {(control) => (
        <div className="relative" style={{ '--fill': `${fill}%` } as CSSProperties}>
          <input
            {...rest}
            {...control}
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            aria-valuetext={valueText}
            onChange={(event) => onChange(Number(event.currentTarget.value))}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            className="slider"
            style={{ ...style, '--fill': `${fill}%` } as CSSProperties}
          />
          {/*
            No toque, é esta camada que recebe o dedo (a da mídia `pointer: coarse`): o controle do navegador pulava para
            baixo dele já no encostar, e rolar as opções mudava os ajustes. Aqui, só um arraste para o lado mexe.
          */}
          <span
            aria-hidden="true"
            className="absolute inset-0 hidden touch-pan-y pointer-coarse:block"
            onPointerDown={handleTouchDown}
            onPointerMove={handleTouchMove}
            onPointerUp={handleTouchUp}
            onPointerCancel={handleTouchEnd}
          />
          {dragging && (
            // Balão sobre a alça (que tem 20 px: o centro anda de 10 px a 100% − 10 px).
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-full mb-1 -translate-x-1/2 animate-enter rounded-sm bg-fg px-2 py-0.5 text-caption font-semibold text-bg tabular-nums shadow-2"
              style={{ left: `calc(${fill}% + ${10 - fill * 0.2}px)` }}
            >
              {valueText}
            </span>
          )}
        </div>
      )}
    </Field>
  )
}
