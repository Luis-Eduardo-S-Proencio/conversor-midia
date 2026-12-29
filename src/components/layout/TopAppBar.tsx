import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useLocation } from 'react-router'
import { toolByPath } from '../../app/tool-catalog'
import { ToolHelpButton } from '../tool/ToolHelpButton'
import { cx } from '../ui/cx'
import { ToolIcon } from '../ui/ToolIcon'
import { BackButton } from './BackButton'
import { useBack } from './useBack'
import { useScrolled } from './useScrolled'

interface TopAppBarProps {
  title: string
  /** O da função aberta (Juntar PDF, em Organizar páginas); sem ele, o da ferramenta. */
  icon?: LucideIcon
  /** Para onde o voltar leva quem abriu a tela por um link direto (o "pai" lógico). */
  backTo: string
  /** Embaixo do título: o arquivo aberto, nas telas que ocupam a janela inteira (Criar GIF). */
  detail?: string
  /** O que convém saber antes de usar (limites da conversão): no "?", depois da explicação. */
  note?: string
  /** Ações opcionais à direita (ex.: trocar de ferramenta). */
  actions?: ReactNode
  className?: string
}

/**
 * Barra superior das telas internas (ferramentas, Sobre): voltar, o ícone da ferramenta na cor da categoria,
 * o título (o h1 da tela), o "?" que explica a ferramenta e ações à direita. Fixa no alto; ganha fundo translúcido e
 * borda só depois que a página rola.
 */
export function TopAppBar({ title, icon, backTo, detail, note, actions, className }: TopAppBarProps) {
  const back = useBack(backTo)
  const scrolled = useScrolled()
  const tool = toolByPath(useLocation().pathname)

  return (
    <header
      data-scrolled={scrolled || undefined}
      className={cx(
        'sticky top-0 z-20 border-b border-transparent pt-[env(safe-area-inset-top)] transition-[background-color,border-color] duration-(--dur-2)',
        'data-scrolled:glass-header data-scrolled:border-border',
        className,
      )}
    >
      <div className="mx-auto flex h-(--header-h) w-full max-w-editor items-center gap-1 px-(--gutter) max-[22rem]:gap-0">
        {/* O botão (com fundo) alinha com a margem do conteúdo. */}
        <BackButton onClick={back} className="mr-2 max-[22rem]:mr-1.5" />
        {tool && <ToolIcon icon={icon ?? tool.icon} tone={tool.media} size="sm" appOnPhone />}
        {/* Até duas linhas: em tela estreita, um nome longo (Remover linhas duplicadas) não é cortado. */}
        <div className="grid min-w-0 flex-1 pl-1 max-[22rem]:pl-1.5 md:pl-2">
          <h1 className={cx('text-label leading-tight font-semibold text-fg', detail ? 'truncate' : 'line-clamp-2 md:text-lg')}>{title}</h1>
          {detail && (
            <p title={detail} className="truncate text-caption font-normal text-fg-muted">
              {detail}
            </p>
          )}
        </div>
        {(tool || actions) && (
          <div className="-mr-3 flex shrink-0 items-center md:gap-1">
            {tool && <ToolHelpButton tool={tool} title={title} icon={icon} note={note} />}
            {actions}
          </div>
        )}
      </div>
    </header>
  )
}
