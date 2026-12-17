import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useRef, type KeyboardEvent } from 'react'
import { Icon } from '../../../components/ui/Icon'
import { cx } from '../../../components/ui/cx'
import { STRIP_HEIGHT, keyStep } from './settings'

/** Largura visível das alças das pontas (o mínimo da WCAG 2.2); a área de toque se estende além dela. */
export const HANDLE_WIDTH = 24

interface EdgeHandleProps {
  side: 'left' | 'right'
  label: string
  /** Onde a ponta está no vídeo editado. */
  value: number
  /** O que o leitor de tela fala como valor. */
  valueText: string
  limits: { min: number; max: number }
  left: number
  /** Onde a alça fica na altura (padrão: no alto, com a altura da barra de miniaturas). */
  top?: number
  height?: number
  /** `side`: colada na ponta da marca, arredondada para fora; `pill`: solta sobre um bloco. */
  shape?: 'side' | 'pill'
  pixelsPerSecond: number
  onChange: (value: number) => void
  disabled: boolean
}

/**
 * Alça de uma ponta, no vídeo editado: arrastar ou usar as setas (0,1 s; com Shift, 1 s). Um controle deslizante
 * para o leitor de tela.
 */
export function EdgeHandle({ side, label, value, valueText, limits, left, top = 0, height = STRIP_HEIGHT, shape = 'side', pixelsPerSecond, onChange, disabled }: EdgeHandleProps) {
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
        "absolute z-20 grid cursor-ew-resize touch-none place-items-center bg-accent text-on-accent before:absolute before:inset-y-0 before:-inset-x-2.5 before:content-['']",
        shape === 'pill' ? 'rounded-full shadow-2' : side === 'left' ? 'rounded-l-md' : 'rounded-r-md',
        disabled && 'opacity-50',
      )}
      style={{ left, top, width: HANDLE_WIDTH, height }}
    >
      <Icon icon={side === 'left' ? ChevronLeft : ChevronRight} size="sm" />
    </span>
  )
}
