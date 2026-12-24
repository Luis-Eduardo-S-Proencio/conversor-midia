import { toneOf, type ToolEntry } from '../../app/tool-catalog'
import { TransitionLink } from '../layout/TransitionLink'
import { cx } from '../ui/cx'
import { ToolIcon } from '../ui/ToolIcon'

interface ToolTilesProps {
  tools: readonly ToolEntry[]
  labelledBy?: string
  label?: string
  /** As colunas. Sem isso, uma embaixo da outra. */
  className?: string
}

/** Ferramentas só com o ícone (na cor da categoria) e o nome, sem moldura, para dentro de um painel de vidro. */
export function ToolTiles({ tools, labelledBy, label, className }: ToolTilesProps) {
  return (
    <ul aria-label={label} aria-labelledby={labelledBy} className={cx('grid', className)}>
      {tools.map((tool) => (
        <li key={tool.id} className="min-w-0">
          <TransitionLink to={tool.to} data-tone={toneOf(tool)} className="group flex h-full min-h-13 items-center gap-2.5 rounded-[20px] px-2 py-2 transition-colors duration-(--dur-2) hover:bg-(--ambient-tile) xl:gap-3 xl:px-2.5">
            <ToolIcon icon={tool.icon} tone={toneOf(tool)} size="sm" />
            <span className="min-w-0 text-sm leading-tight font-medium text-fg">{tool.title}</span>
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}
