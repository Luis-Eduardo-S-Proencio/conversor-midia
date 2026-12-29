import { Ban, Pipette } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { READY_COLORS, normalizeHex } from '../../core/color'
import { useColorPick } from './color-pick-context'
import { ColorWheel } from './ColorWheel'
import { cx } from './cx'
import { DockOption } from './dock'
import { useDockSlot } from './dock-context'
import { Field } from './Field'
import { Icon } from './Icon'
import { Input } from './Input'

interface ColorFieldProps {
  label: string
  /** "#rrggbb"; `null` sem cor (só com `onClear`). */
  value: string | null
  onChange: (value: string) => void
  /** A cor pode não existir (contorno, sombra): "Nenhuma" vem antes das cores. Só na barra do celular. */
  onClear?: () => void
  /** As prontas desta tela, no lugar das mais comuns. */
  colors?: ReadonlyArray<{ value: string; name: string }>
  hint?: string
  disabled?: boolean
  /** O que se ajusta junto da cor (espessura, suavidade), embaixo dela na barra do celular. */
  children?: ReactNode
}

/** De onde a roda parte quando ainda não há cor. */
const START_COLOR = '#f01414'

/** Cor: as prontas, a roda para uma cor específica e o código HEX. */
export function ColorField(props: ColorFieldProps) {
  return (
    <DockOption label={props.label} swatch={props.value ?? undefined} disabled={props.disabled}>
      <ColorControl {...props} />
    </DockOption>
  )
}

const ColorControl = (props: ColorFieldProps) => (useDockSlot() ? <ColorStrip {...props} /> : <ColorForm {...props} />)

const ROUND = 'pressable grid shrink-0 place-items-center rounded-full aria-checked:ring-2 aria-checked:ring-accent aria-checked:ring-inset aria-pressed:ring-2 aria-pressed:ring-accent aria-pressed:ring-inset aria-expanded:ring-2 aria-expanded:ring-accent aria-expanded:ring-inset disabled:opacity-40'
const DOT = 'grid place-items-center rounded-full ring-1 ring-border-strong ring-inset'

interface ReadyColorsProps {
  label: string
  colors?: ColorFieldProps['colors']
  value: string | null
  disabled?: boolean
  onChange: (value: string) => void
  /** Tamanho do botão e da bolinha. */
  button: string
  dot: string
}

/** As cores prontas: um grupo de rádio, com as setas andando entre elas. */
function ReadyColors({ label, colors = READY_COLORS, value, disabled, onChange, button, dot }: ReadyColorsProps) {
  const group = useRef<HTMLDivElement>(null)
  const current = colors.findIndex((color) => color.value === value)

  function walk(event: KeyboardEvent<HTMLButtonElement>) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    event.stopPropagation()
    const items = [...(group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])]
    const next = items[(items.indexOf(event.currentTarget) + step + items.length) % items.length]
    next?.focus()
    next?.click()
  }

  return (
    <div ref={group} role="radiogroup" aria-label={`${label}: cores prontas`} className="contents">
      {colors.map((color, index) => (
        <button key={color.value} type="button" role="radio" aria-checked={index === current} aria-label={color.name} title={color.name} tabIndex={index === Math.max(0, current) ? 0 : -1} disabled={disabled} onClick={() => onChange(color.value)} onKeyDown={walk} className={cx(ROUND, button)}>
          <span className={cx(DOT, dot)} style={{ backgroundColor: color.value }} />
        </button>
      ))}
    </div>
  )
}

/** Na barra do celular: uma faixa que rola, com a roda embaixo quando pedida. `grid`: em grade, onde há altura para isso. */
export function ColorStrip({ label, colors, value, onChange, onClear, disabled, children, grid = false }: ColorFieldProps & { grid?: boolean }) {
  const [custom, setCustom] = useState(false)
  const pick = useColorPick()
  const choose = (color: string) => {
    setCustom(false)
    onChange(color)
  }
  const color = value === null ? null : (normalizeHex(value) ?? value)
  return (
    <div data-color-strip="" className="grid gap-2">
      <div className={cx(grid ? 'grid grid-cols-6 justify-items-center gap-y-1.5' : '-mr-4 flex items-center overflow-x-auto overscroll-x-contain pr-4 [scrollbar-width:none]', custom && 'short:hidden')}>
        {onClear && (
          <button
            type="button"
            aria-label="Nenhuma"
            title="Nenhuma"
            aria-pressed={!custom && value === null}
            disabled={disabled}
            onClick={() => {
              setCustom(false)
              onClear()
            }}
            className={cx(ROUND, 'size-11')}
          >
            <span className={cx(DOT, 'size-8 bg-surface-3 text-fg-muted')}>
              <Icon icon={Ban} size="sm" />
            </span>
          </button>
        )}
          <button type="button" aria-label="Personalizada" title="Personalizada" aria-expanded={custom} disabled={disabled} onClick={() => setCustom(!custom)} className={cx(ROUND, 'size-11')}>
            <span className={cx(DOT, 'color-ring size-8')} />
          </button>
          {pick && (
            <button type="button" aria-label="Usar uma cor da foto" title="Usar uma cor da foto" disabled={disabled} onClick={() => pick(choose)} className={cx(ROUND, 'size-11')}>
              <span className={cx(DOT, 'size-8 bg-surface-3 text-fg')}>
                <Icon icon={Pipette} size="sm" />
              </span>
            </button>
          )}
          {!grid && <span aria-hidden="true" className="mx-0.5 h-7 w-px shrink-0 bg-border" />}
        <ReadyColors label={label} colors={colors} value={custom ? null : color} disabled={disabled} onChange={choose} button="size-11" dot="size-8" />
      </div>
      {custom ? <ColorWheel label={label} value={color ?? START_COLOR} onChange={onChange} disabled={disabled} code /> : value !== null && children}
    </div>
  )
}

/** Nos painéis: a amostra que abre a roda, o código ao lado e as cores prontas embaixo. */
function ColorForm({ label, colors, value, onChange, hint, disabled }: ColorFieldProps) {
  const [draft, setDraft] = useState<string>()
  const [custom, setCustom] = useState(false)
  const pick = useColorPick()
  const color = normalizeHex(value ?? START_COLOR) ?? START_COLOR
  const change = (next: string) => {
    setDraft(undefined)
    onChange(next)
  }
  return (
    <div className="grid gap-2">
      <Field label={label} hint={hint}>
        {(control) => (
          <div className="flex gap-2">
            <button type="button" aria-label={`${label}: personalizar`} title="Personalizar" aria-expanded={custom} disabled={disabled} onClick={() => setCustom(!custom)} className="pressable grid h-10 w-14 shrink-0 rounded-md border border-stroke bg-bg p-1 aria-expanded:border-accent disabled:opacity-50 pointer-coarse:h-11">
              <span className="rounded-sm" style={{ backgroundColor: color }} />
            </button>
            <div className="min-w-0 flex-1">
              <Input
                {...control}
                value={draft ?? color}
                maxLength={7}
                spellCheck={false}
                autoComplete="off"
                disabled={disabled}
                onChange={(event) => {
                  const text = event.currentTarget.value
                  const typed = normalizeHex(text)
                  setDraft(typed === text ? undefined : text)
                  if (typed) onChange(typed)
                }}
                onBlur={() => setDraft(undefined)}
              />
            </div>
            {pick && (
              <button type="button" aria-label={`${label}: usar uma cor da foto`} title="Usar uma cor da foto" disabled={disabled} onClick={() => pick(change)} className="pressable grid size-10 shrink-0 place-items-center rounded-md border border-stroke text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-50 pointer-coarse:size-11">
                <Icon icon={Pipette} />
              </button>
            )}
          </div>
        )}
      </Field>
      {custom && <ColorWheel label={label} value={color} onChange={change} disabled={disabled} />}
      <div className="flex flex-wrap gap-1 pointer-coarse:flex-nowrap pointer-coarse:gap-0 pointer-coarse:overflow-x-auto pointer-coarse:overscroll-x-contain pointer-coarse:[scrollbar-width:none]">
        <ReadyColors label={label} colors={colors} value={color} disabled={disabled} onChange={change} button="size-7 pointer-coarse:size-11" dot="size-5 pointer-coarse:size-8" />
      </div>
    </div>
  )
}
