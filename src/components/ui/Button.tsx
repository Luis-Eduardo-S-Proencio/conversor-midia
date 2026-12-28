import type { LucideIcon } from 'lucide-react'
import type { ComponentProps, MouseEvent } from 'react'
import { buttonClasses, type ButtonStyleOptions } from './button-classes'
import { cx } from './cx'
import { DockChip } from './dock'
import { useDock } from './dock-context'
import { Icon } from './Icon'
import { Shutter } from './Shutter'
import { BUSY_DELAY, useDelayedFlag } from './useDelayedFlag'

interface ButtonProps extends ComponentProps<'button'>, Omit<ButtonStyleOptions, 'iconOnly'> {
  icon?: LucideIcon
  /** Mantém o botão focável e anuncia "ocupado", mas ignora cliques. */
  loading?: boolean
}

export function Button({
  variant = 'secondary',
  size = 'md',
  block,
  icon,
  loading = false,
  className,
  type = 'button',
  onClick,
  children,
  ...rest
}: ButtonProps) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (loading) {
      event.preventDefault()
      return
    }
    onClick?.(event)
  }

  // Carregando: o obturador ocupa o lugar do ícone. Sem ícone, ele fica por cima do texto
  // (que só fica invisível), para o botão não mudar de largura. O que termina num instante não pisca:
  // o botão já ignora cliques e se anuncia ocupado, mas a aparência só muda se durar.
  const working = useDelayedFlag(loading, BUSY_DELAY)
  const spinnerOverText = working && !icon
  const dock = useDock()
  if (dock) {
    return (
      <DockChip {...rest} label={typeof children === 'string' ? children : ''} icon={icon} danger={variant === 'danger'} aria-busy={loading || undefined} aria-disabled={loading || undefined} onClick={handleClick}>
        {working ? <Shutter className="size-5" /> : undefined}
      </DockChip>
    )
  }
  return (
    <button
      {...rest}
      type={type}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={handleClick}
      className={buttonClasses({ variant, size, block, className })}
    >
      {icon && (working ? <Shutter className="size-5" /> : <Icon icon={icon} />)}
      {spinnerOverText ? (
        <>
          {/* opacity (não visibility): o texto continua sendo o nome do botão para o leitor de tela */}
          <span className="opacity-0">{children}</span>
          <span className="absolute inset-0 grid place-items-center">
            <Shutter className="size-5" />
          </span>
        </>
      ) : (
        children
      )}
    </button>
  )
}

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children' | 'aria-label'> {
  icon: LucideIcon
  /** Nome acessível e dica visual: o botão não tem texto. */
  label: string
  /** Atalho de teclado mostrado na dica (ex.: "S"); só informativo. */
  shortcut?: string
  variant?: ButtonStyleOptions['variant']
  /** sm = 36 px (só com mouse), md = 44 px. */
  size?: ButtonStyleOptions['size']
  /** Alinhamento da dica com o botão: nas bordas da tela, `start` ou `end` evitam que ela saia da página. */
  tooltipAlign?: 'start' | 'center' | 'end'
  /** Lado da dica: `above` quando embaixo do botão há conteúdo que ela cobriria (o ✕ dos painéis, focado ao abrir). */
  tooltipSide?: 'below' | 'above'
}

const TOOLTIP_ALIGN = {
  start: 'left-0',
  center: 'left-1/2 -translate-x-1/2',
  end: 'right-0',
} as const

/**
 * Botão só com ícone. Com mouse, a dica aparece ao passar o ponteiro ou ao focar pelo teclado;
 * o nome acessível vem de `label` (aria-label), então a dica é só visual.
 */
export function IconButton({
  icon,
  label,
  shortcut,
  variant = 'ghost',
  size = 'md',
  tooltipAlign = 'center',
  tooltipSide = 'below',
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const dock = useDock()
  if (dock) return <DockChip {...rest} label={label} icon={icon} danger={variant === 'danger'} />
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      aria-keyshortcuts={shortcut?.replace('Ctrl', 'Control').replace('⌃', 'Control').replace('⌘', 'Meta').replace('Espaço', 'Space')}
      className={buttonClasses({
        variant,
        size,
        iconOnly: true,
        className: cx(
          'group/tip aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent',
          className,
        ),
      })}
    >
      <Icon icon={icon} />
      <span
        aria-hidden="true"
        className={cx(
          // Fora da tela até aparecer (display: none): invisível, mas existindo, ela alargaria a página perto das bordas.
          'pointer-events-none absolute z-40 hidden items-center gap-1.5 rounded-sm border border-border-strong',
          tooltipSide === 'above' ? 'bottom-full mb-2' : 'top-full mt-2',
          TOOLTIP_ALIGN[tooltipAlign],
          'bg-surface-3 px-2 py-1 text-caption font-medium whitespace-nowrap text-fg shadow-2',
          'pointer-fine:group-hover/tip:flex pointer-fine:group-focus-visible/tip:flex tooltip-in',
        )}
      >
        {label}
        {shortcut && <kbd className="rounded-sm bg-surface-hover px-1 font-sans text-xs text-fg-muted">{shortcut}</kbd>}
      </span>
    </button>
  )
}
