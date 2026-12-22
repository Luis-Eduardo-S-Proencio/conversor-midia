import { toneOf, type ToolEntry } from '../../app/tool-catalog'
import { TransitionLink } from '../layout/TransitionLink'
import { cx } from '../ui/cx'

interface ToolAppsProps {
  tools: readonly ToolEntry[]
  labelledBy?: string
  /** Um par: sempre duas colunas. */
  pair?: boolean
  className?: string
}

/**
 * Ferramentas como aplicativos, para o Início: o ícone cheio na cor da categoria e o nome embaixo. Quatro por linha
 * no celular; no computador, quantas couberem. O desenho do ícone tem traço de 2 px em qualquer tamanho (o 1,75
 * das outras telas some no branco sobre a cor). O nome tem largura máxima: os longos quebram em duas linhas, com espaço
 * entre os vizinhos, em vez de encostar neles.
 */
export function ToolApps({ tools, labelledBy, pair = false, className }: ToolAppsProps) {
  return (
    <ul aria-labelledby={labelledBy} className={cx('grid gap-x-2 gap-y-4 max-[22rem]:gap-x-0.5', pair ? 'grid-cols-2' : 'grid-cols-4 sm:grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] lg:grid-cols-[repeat(auto-fill,minmax(5rem,1fr))]', className)}>
      {tools.map(({ id, to, title, icon: Glyph, ...tool }) => (
        <li key={id} className="min-w-0">
          <TransitionLink to={to} data-tone={toneOf(tool)} className="group flex h-full flex-col items-center gap-2 rounded-md pt-1.5 pb-1 text-center">
            <span aria-hidden="true" className="app-icon size-14 rounded-lg sm:size-16">
              <Glyph size={28} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" focusable="false" className="size-6.5 sm:size-7" />
            </span>
            <span className="max-w-20 text-xs font-medium text-balance text-fg-muted transition-colors duration-(--dur-2) group-hover:text-fg sm:text-caption">{title}</span>
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}
