import { toneOf, type ToolEntry } from '../../app/tool-catalog'
import { TransitionLink } from '../layout/TransitionLink'
import { cx } from '../ui/cx'
import { ToolIcon } from '../ui/ToolIcon'
import { riseIndex } from '../ui/rise-index'

interface ToolTilesProps {
  tools: readonly ToolEntry[]
  labelledBy?: string
  /** Um par: sempre duas colunas. */
  pair?: boolean
  className?: string
}

/** Ferramentas só com o ícone (na cor da categoria) e o nome, lado a lado: cabem duas por linha no celular. Para listas secundárias. */
export function ToolTiles({ tools, labelledBy, pair = false, className }: ToolTilesProps) {
  return (
    <ul aria-labelledby={labelledBy} className={cx('grid gap-2', pair ? 'grid-cols-2' : 'grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]', className)}>
      {tools.map((tool, index) => (
        <li key={tool.id} className="rise-in min-w-0" style={riseIndex(index)}>
          <TransitionLink to={tool.to} data-tone={toneOf(tool)} className="card-tone group flex h-full min-h-14 items-center gap-3 rounded-md px-3 py-2">
            <ToolIcon icon={tool.icon} tone={toneOf(tool)} size="sm" />
            <span className="min-w-0 text-sm leading-tight font-medium text-fg">{tool.title}</span>
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}
