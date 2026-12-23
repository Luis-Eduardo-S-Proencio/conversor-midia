import { ChevronRight, Download, Moon, RefreshCw, Share2, Sun, X, type LucideIcon } from 'lucide-react'
import type { CSSProperties, ReactNode, RefObject } from 'react'
import type { Theme } from '../../app/theme'
import { Logo } from '../brand/Logo'
import { Button, IconButton } from '../ui/Button'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { SegmentedControl } from '../ui/SegmentedControl'
import { TransitionLink } from './TransitionLink'

const THEMES: ReadonlyArray<{ value: Theme; label: ReactNode }> = [
  { value: 'dark', label: <span className="flex items-center justify-center gap-2"><Icon icon={Moon} />Escuro</span> },
  { value: 'light', label: <span className="flex items-center justify-center gap-2"><Icon icon={Sun} />Claro</span> },
]

/** Na linha cabe só a palavra principal; o nome inteiro, que a contém, vai para o leitor de tela. */
const LINKS = [
  { to: '/sobre', label: 'Sobre', name: 'Sobre o Moldak' },
  { to: '/termos', label: 'Termos', name: 'Termos de uso' },
  { to: '/privacidade', label: 'Privacidade', name: 'Política de privacidade' },
] as const

interface ActionProps {
  icon: LucideIcon
  /** De qual aba da barra de vidro vem o degradê do desenho. */
  paint: 'video' | 'all'
  title: string
  detail: string
  busy?: boolean
  onClick: () => void
}

function Action({ icon: Glyph, paint, title, detail, busy = false, onClick }: ActionProps) {
  const gradient = `menu-${paint}`
  return (
    <button
      type="button"
      onClick={onClick}
      aria-busy={busy || undefined}
      className="flex min-h-17 w-full items-center gap-3.5 rounded-[26px] py-2 pr-4 pl-3 text-left transition-colors duration-(--dur-1) hover:pointer-fine:bg-(--ambient-tile) focus-visible:-outline-offset-2 active:bg-(--ambient-tile)"
    >
      <span aria-hidden="true" className="grid size-9.5 shrink-0 place-items-center rounded-md bg-(--ambient-emblem) shadow-icon">
        <svg width="0" height="0" focusable="false" className="absolute" style={{ '--bar-start': `var(--bar-${paint}-start)`, '--bar-end': `var(--bar-${paint}-end)` } as CSSProperties}>
          <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21">
            <stop offset="0.1" className="[stop-color:var(--bar-start)] forced-colors:[stop-color:ButtonText]" />
            <stop offset="0.9" className="[stop-color:var(--bar-end)] forced-colors:[stop-color:ButtonText]" />
          </linearGradient>
        </svg>
        <Glyph size={20} color={`url(#${gradient})`} strokeWidth={1.9} absoluteStrokeWidth focusable="false" className={cx(busy && 'animate-spin')} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-label text-fg">{title}</span>
        <span className="block text-secondary text-fg-muted">{detail}</span>
      </span>
      <Icon icon={ChevronRight} size="sm" className="text-fg-subtle" />
    </button>
  )
}

interface MenuContentProps {
  titleId: string
  /** Falso com o app já instalado: o botão some. */
  installable: boolean
  installButton: RefObject<HTMLButtonElement | null>
  updating: boolean
  theme: Theme
  themeRow: RefObject<HTMLDivElement | null>
  onInstall: () => void
  onUpdate: () => void
  onShare: () => void
  onTheme: (theme: Theme) => void
  onClose: () => void
}

/**
 * O conteúdo do menu (☰), nos painéis do Início do celular (23/12/2026, escolhido pelo usuário em quatro rodadas; no
 * mesmo dia, a pedido, também na gaveta do computador e do tablet): a marca no meio, as ações, o tema em uma pílula e,
 * no fim, Sobre, Termos e Privacidade em uma linha. Os links deixam o passo do menu no histórico: voltar o reabre.
 */
export function MenuContent({ titleId, installable, installButton, updating, theme, themeRow, onInstall, onUpdate, onShare, onTheme, onClose }: MenuContentProps) {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-md flex-col gap-5.5 px-4 pt-1.5 pb-6">
      <h2 id={titleId} className="sr-only">
        Menu
      </h2>
      <IconButton icon={X} label="Fechar menu" tooltipAlign="end" onClick={onClose} className="ml-auto shrink-0 rounded-full! bg-(--ambient-tile)! text-fg! shadow-icon" />
      <div className="-mt-3 mb-1.5 flex shrink-0 justify-center">
        <Logo size="lg" />
      </div>
      {installable && (
        <Button ref={installButton} variant="primary" size="lg" block icon={Download} onClick={onInstall} className="shrink-0 rounded-full!">
          Instalar app
        </Button>
      )}
      <ul className="tone-panel shrink-0 p-1">
        <li>
          <Action icon={RefreshCw} paint="video" title="Atualizar app" detail={updating ? 'Verificando atualização...' : 'Buscar nova versão'} busy={updating} onClick={onUpdate} />
        </li>
        <li className="relative before:absolute before:top-0 before:right-4 before:left-16 before:h-px before:bg-border-strong">
          <Action icon={Share2} paint="all" title="Compartilhar app" detail="Enviar o link do Moldak" onClick={onShare} />
        </li>
      </ul>
      <div ref={themeRow} className="shrink-0">
        <SegmentedControl glass label="Tema" options={THEMES} value={theme} onChange={onTheme} />
      </div>
      <nav aria-label="Sobre e documentos" className="mt-auto shrink-0">
        <ul className="tone-panel flex rounded-full! px-1 py-1.5">
          {LINKS.map((link) => (
            <li key={link.to} className="flex-1 border-border-strong not-first:border-l">
              <TransitionLink
                to={link.to}
                aria-label={link.name}
                className="flex min-h-11.5 items-center justify-center rounded-full text-sm font-medium text-fg transition-colors duration-(--dur-1) hover:pointer-fine:bg-(--ambient-tile) focus-visible:-outline-offset-2 active:bg-(--ambient-tile)"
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
