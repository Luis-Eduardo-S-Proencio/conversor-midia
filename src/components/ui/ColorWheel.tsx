import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { hexToHsv, hsvToHex, normalizeHex, type Hsv } from '../../core/color'
import { cx } from './cx'
import { Input } from './Input'

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const percent = (value: number) => `${Math.round(value * 100)}%`

/** Quanto uma seta do teclado anda: graus na volta da roda, parte no resto. */
const HUE_STEP = 3
const PART_STEP = 0.03

interface DragAreaProps {
  label: string
  now: number
  max: number
  text: string
  disabled?: boolean
  className: string
  style?: CSSProperties
  /** Onde está o ponteiro, de 0 a 1 na largura e na altura. */
  onPoint: (x: number, y: number) => void
  /** Setas: −1 ou 1 na horizontal ou na vertical (para cima é 1). */
  onStep: (across: number, up: number) => void
  children: ReactNode
}

const STEPS: Partial<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }

function DragArea({ label, now, max, text, disabled, className, style, onPoint, onStep, children }: DragAreaProps) {
  const pointer = useRef<number | null>(null)
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    onPoint((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
  }
  const end = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId === pointer.current) pointer.current = null
  }
  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(now)}
      aria-valuetext={text}
      aria-disabled={disabled || undefined}
      onPointerDown={(event) => {
        if (disabled || pointer.current !== null || event.button !== 0) return
        pointer.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
        point(event)
      }}
      onPointerMove={(event) => {
        if (event.pointerId === pointer.current) point(event)
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(event: KeyboardEvent) => {
        const step = STEPS[event.key]
        if (disabled || !step) return
        event.preventDefault()
        // Nos editores, as setas também movem o que está selecionado.
        event.stopPropagation()
        onStep(...step)
      }}
      className={cx('relative shrink-0 cursor-crosshair touch-none select-none aria-disabled:cursor-not-allowed aria-disabled:opacity-50', className)}
      style={style}
    >
      {children}
    </div>
  )
}

const KNOB = 'pointer-events-none absolute -translate-1/2 border-3 border-white shadow-[0_0_0_1px_#0009,inset_0_0_0_1px_#0006]'

interface ColorWheelProps {
  /** Nome do que está sendo colorido, para o leitor de tela. */
  label: string
  /** "#rrggbb". */
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  /** Com o código da cor ao lado (onde ele já aparece fora daqui, sem). */
  code?: boolean
}

/** A roda (escolhida pelo usuário em 28/12/2026): a cor na volta, a força do meio para a beirada e o brilho ao lado. */
export function ColorWheel({ label, value, onChange, disabled, code = false }: ColorWheelProps) {
  const color = normalizeHex(value) ?? '#000000'
  // A posição fica guardada aqui: o código de um cinza ou do preto não diz em que ponto da roda a pessoa estava.
  const [spot, setSpot] = useState(() => hexToHsv(color))
  if (hsvToHex(spot) !== color) setSpot(hexToHsv(color))
  const { hue, saturation, brightness } = spot
  const [draft, setDraft] = useState<string>()

  function move(changes: Partial<Hsv>) {
    const next = { ...spot, ...changes }
    setSpot(next)
    setDraft(undefined)
    const hex = hsvToHex(next)
    if (hex !== color) onChange(hex)
  }
  // Do preto, qualquer ponto da roda continuaria preto: o brilho volta inteiro.
  const lit = brightness < 0.05 ? 1 : brightness
  const angle = (hue * Math.PI) / 180

  return (
    <div role="group" aria-label={`${label}: cor personalizada`} className="flex items-center gap-3">
      <DragArea
        label="Roda de cores"
        now={hue}
        max={360}
        text={`${color}, matiz ${Math.round(hue)}°, saturação ${percent(saturation)}`}
        disabled={disabled}
        onPoint={(x, y) => move({ hue: ((Math.atan2(y * 2 - 1, x * 2 - 1) * 180) / Math.PI + 360) % 360, saturation: clamp(Math.hypot(x * 2 - 1, y * 2 - 1)), brightness: lit })}
        onStep={(across, up) => move({ hue: (hue + across * HUE_STEP + 360) % 360, saturation: clamp(saturation + up * PART_STEP), brightness: lit })}
        className="color-wheel size-33 rounded-full short:size-26 tall:size-39"
      >
        <span aria-hidden="true" className="pointer-events-none absolute -inset-px rounded-full bg-black" style={{ opacity: (1 - brightness) * 0.85 }} />
        <span aria-hidden="true" className={cx(KNOB, 'size-5.5 rounded-full')} style={{ left: `${50 + 50 * saturation * Math.cos(angle)}%`, top: `${50 + 50 * saturation * Math.sin(angle)}%`, backgroundColor: color }} />
      </DragArea>
      <div className="grid min-w-0 flex-1 gap-2.5 short:grid-cols-2 short:items-end">
        <div className="grid gap-1">
          <span aria-hidden="true" className="text-caption font-normal text-fg-muted">
            Brilho
          </span>
          <DragArea
            label="Brilho da cor"
            now={brightness * 100}
            max={100}
            text={percent(brightness)}
            disabled={disabled}
            onPoint={(x) => move({ brightness: clamp(x) })}
            onStep={(across, up) => move({ brightness: clamp(brightness + (across + up) * PART_STEP) })}
            className="grid h-11 items-center"
          >
            <span aria-hidden="true" className="h-8 rounded-md" style={{ backgroundImage: `linear-gradient(to right, #000, ${hsvToHex({ hue, saturation, brightness: 1 })})` }} />
            <span aria-hidden="true" className={cx(KNOB, 'top-1/2 h-9.5 w-3.5 rounded-sm')} style={{ left: `${brightness * 100}%`, backgroundColor: color }} />
          </DragArea>
        </div>
        {code && (
          <div className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-11 w-6 shrink-0 rounded-md border border-stroke" style={{ backgroundColor: color }} />
            <Input
              aria-label="Código da cor"
              value={draft ?? color}
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              disabled={disabled}
              className="px-1.5!"
              onChange={(event) => {
                const text = event.currentTarget.value
                const typed = normalizeHex(text)
                setDraft(typed === text ? undefined : text)
                if (typed) onChange(typed)
              }}
              onBlur={() => setDraft(undefined)}
            />
          </div>
        )}
      </div>
    </div>
  )
}
