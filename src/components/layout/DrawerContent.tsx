import { Download, RefreshCw, Share2, X, type LucideIcon } from 'lucide-react'
import type { ReactNode, Ref } from 'react'
import { Logo } from '../brand/Logo'
import { IconButton } from '../ui/Button'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { SegmentedControl } from '../ui/SegmentedControl'
import type { MenuContentProps } from './MenuContent'
import { MENU_LINKS } from './menu-links'
import { THEME_OPTIONS } from './theme-options'
import { TransitionLink } from './TransitionLink'

interface RowProps {
  icon: LucideIcon
  busy?: boolean
  onClick: () => void
  ref?: Ref<HTMLButtonElement>
  children: ReactNode
}

function Row({ icon, busy = false, onClick, ref, children }: RowProps) {
  return (
    <li className="relative not-first:before:absolute not-first:before:top-0 not-first:before:right-0 not-first:before:left-12 not-first:before:h-px not-first:before:bg-border">
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        aria-busy={busy || undefined}
        className="flex min-h-12.5 w-full items-center gap-3.5 px-4 text-left text-[0.9375rem] font-medium text-fg transition-colors duration-(--dur-1) hover:pointer-fine:bg-surface-3 focus-visible:-outline-offset-2 active:bg-surface-hover"
      >
        <Icon icon={icon} className={cx('text-fg-muted', busy && 'animate-spin')} />
        {children}
      </button>
    </li>
  )
}

/**
 * O conteúdo do menu (☰) no computador e no tablet: um cartão solto das bordas, neutro (23/12/2026, escolhido pelo
 * usuário em rodadas, porque o do celular, na gaveta, tinha "cara de mobile"). As ações são as mesmas do `MenuContent`.
 */
export function DrawerContent({ titleId, installable, installButton, updating, theme, themeRow, onInstall, onUpdate, onShare, onTheme, onClose }: MenuContentProps) {
  return (
    <div className="flex min-h-full flex-col px-4 pb-3">
      <h2 id={titleId} className="sr-only">
        Menu
      </h2>
      <div className="flex h-(--header-h) shrink-0 items-center justify-between pl-1">
        <Logo />
        <IconButton icon={X} label="Fechar menu" tooltipAlign="end" onClick={onClose} className="-mr-1.5" />
      </div>
      <ul className="mt-2 shrink-0 overflow-hidden rounded-lg bg-surface-2">
        {installable && (
          <Row ref={installButton} icon={Download} onClick={onInstall}>
            Instalar app
          </Row>
        )}
        <Row icon={RefreshCw} busy={updating} onClick={onUpdate}>
          {updating ? 'Verificando atualização...' : 'Atualizar app'}
        </Row>
        <Row icon={Share2} onClick={onShare}>
          Compartilhar app
        </Row>
      </ul>
      <div ref={themeRow} className="mt-4 shrink-0">
        <SegmentedControl pill="solid" label="Tema" hideLabel options={THEME_OPTIONS} value={theme} onChange={onTheme} />
      </div>
      <nav aria-label="Sobre e documentos" className="mt-auto shrink-0 pt-6">
        <ul className="flex justify-between">
          {MENU_LINKS.map((link) => (
            <li key={link.to}>
              <TransitionLink
                to={link.to}
                aria-label={link.name}
                className="flex min-h-11 items-center rounded-sm px-2 text-sm font-medium text-fg-muted transition-colors duration-(--dur-1) hover:text-fg active:text-fg"
              >
                {link.label}
              </TransitionLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
