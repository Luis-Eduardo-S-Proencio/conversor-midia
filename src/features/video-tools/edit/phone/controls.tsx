import { Check, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import { Button, IconButton } from '../../../../components/ui/Button'
import { cx } from '../../../../components/ui/cx'
import { Icon } from '../../../../components/ui/Icon'
import { formatTime } from '../../../../core/video/time'

interface BarButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  icon: LucideIcon
  label: string
  danger?: boolean
}

/** Um botão da linha de baixo: desenho em cima, nome embaixo. */
export function BarButton({ icon, label, danger = false, className, ...rest }: BarButtonProps) {
  return (
    <button
      {...rest}
      type="button"
      className={cx(
        // Em 320 px, os sete botões do começo ainda cabem na largura.
        'pressable flex min-w-12 flex-[1_0_auto] max-[22rem]:min-w-11 max-[22rem]:text-[10.5px] flex-col items-center justify-center gap-1.5 rounded-md px-px text-[11.5px] leading-none font-medium whitespace-nowrap focus-visible:-outline-offset-2 disabled:opacity-40',
        danger ? 'text-danger' : 'text-fg',
        className,
      )}
    >
      <Icon icon={icon} />
      {label}
    </button>
  )
}

/** Pronto: larga o que está escolhido e volta às opções do vídeo. */
export function DoneButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="pressable flex w-13 shrink-0 flex-col items-center justify-center gap-1 border-r border-border text-[11.5px] leading-none font-medium text-fg focus-visible:-outline-offset-2">
      <span className="grid h-6 w-7 place-items-center rounded-md bg-primary text-on-primary">
        <Icon icon={Check} size="sm" />
      </span>
      Pronto
    </button>
  )
}

interface PanelFrameProps {
  title: string
  tabs?: { items: readonly { id: string; title: string }[]; active: string; onSelect: (id: string) => void }
  onClose: () => void
  children: ReactNode
}

/** Um painel aberto: toma o lugar da barra e dos botões, com o vídeo parado em cima e o Pronto sempre à vista. */
export function PanelFrame({ title, tabs, onClose, children }: PanelFrameProps) {
  const root = useRef<HTMLElement>(null)
  // O painel cobre o botão que o abriu: o foco entra nele, e não se perde no que ficou parado embaixo.
  useEffect(() => {
    if (!root.current?.contains(document.activeElement)) root.current?.focus({ preventScroll: true })
  }, [])
  const strip = useRef<HTMLDivElement>(null)
  const active = tabs?.active
  useEffect(() => {
    strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])

  return (
    <section ref={root} tabIndex={-1} aria-label={title} data-phone-panel="" className="absolute inset-0 flex animate-enter flex-col bg-surface-1 outline-none">
      <div className="flex h-13 shrink-0 items-center gap-2 border-b border-border pr-2">
        {tabs ? (
          <div ref={strip} role="tablist" aria-label="Opções do texto" className="flex h-full min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
            {tabs.items.map((tab, index) => {
              const on = tab.id === tabs.active
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  tabIndex={on ? 0 : -1}
                  onClick={() => tabs.onSelect(tab.id)}
                  onKeyDown={(event) => {
                    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
                    const next = tabs.items[(index + step + tabs.items.length) % tabs.items.length]
                    if (step === 0 || !next) return
                    event.preventDefault()
                    tabs.onSelect(next.id)
                    ;(event.currentTarget.parentElement?.children[tabs.items.indexOf(next)] as HTMLElement | undefined)?.focus()
                  }}
                  className={cx('min-w-11 flex-[1_0_auto] border-b-2 px-1 text-[13px] font-medium focus-visible:-outline-offset-2', on ? 'border-accent text-fg' : 'border-transparent text-fg-muted')}
                >
                  {tab.title}
                </button>
              )
            })}
          </div>
        ) : (
          <h2 className="min-w-0 flex-1 truncate pl-4 text-label font-semibold text-fg">{title}</h2>
        )}
        {tabs ? <IconButton icon={Check} label="Pronto" variant="primary" tooltipAlign="end" onClick={onClose} /> : <Button variant="primary" onClick={onClose}>Pronto</Button>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] tiny:pt-1.5 tiny:pb-[calc(0.375rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto grid min-h-full max-w-xl grid-cols-[minmax(0,1fr)] content-center gap-3 tiny:gap-2">{children}</div>
      </div>
    </section>
  )
}

interface StepperProps {
  label: string
  value: number
  step: number
  onChange: (value: number) => void
  disabled?: boolean
}

/** Um tempo com os botões de menos e mais. */
export function Stepper({ label, value, step, onChange, disabled = false }: StepperProps) {
  const amount = `${step.toLocaleString('pt-BR')} segundo`
  return (
    <div role="group" aria-label={label} className="grid grid-cols-[minmax(0,1fr)_2.875rem_4.5rem_2.875rem] items-center gap-1">
      <span className="text-sm font-medium text-fg">{label}</span>
      <StepButton label={`${label}: ${amount} antes`} sign="−" disabled={disabled} onClick={() => onChange(value - step)} />
      <output className="text-center text-sm font-semibold text-fg tabular-nums">{formatTime(value)}</output>
      <StepButton label={`${label}: ${amount} depois`} sign="+" disabled={disabled} onClick={() => onChange(value + step)} />
    </div>
  )
}

export function StepButton({ label, sign, onClick, disabled, bare = false }: { label: string; sign: '−' | '+'; onClick: () => void; disabled?: boolean; bare?: boolean }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={cx('pressable grid h-11 min-w-11 place-items-center rounded-md text-xl leading-none text-fg disabled:opacity-40', !bare && 'border border-border bg-surface-2')}>
      {sign}
    </button>
  )
}

/** Uma escolha ligada ou desligada, num botão largo. */
export function PressButton({ icon, label, pressed, onClick, disabled }: { icon?: LucideIcon; label: string; pressed: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className="pressable flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-border bg-surface-2 px-3 text-sm font-semibold text-fg disabled:opacity-40 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent forced-colors:aria-pressed:outline"
    >
      {icon && <Icon icon={icon} size="sm" />}
      {label}
    </button>
  )
}
