import type { ToolEntry } from '../../app/tool-catalog'
import { TransitionLink } from '../layout/TransitionLink'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'

interface ToolTilesProps {
  tools: readonly ToolEntry[]
  labelledBy?: string
  className?: string
}

/** Ferramentas só com o ícone e o nome, lado a lado: cabem duas por linha no celular. Para listas secundárias. */
export function ToolTiles({ tools, labelledBy, className }: ToolTilesProps) {
  return (
    <ul aria-labelledby={labelledBy} className={cx('grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]', className)}>
      {tools.map((tool) => (
        <li key={tool.id} className="min-w-0">
          <TransitionLink
            to={tool.to}
            className="pressable flex h-full min-h-13 items-center gap-2.5 rounded-md border border-border bg-surface-1 px-3 py-2 hover:pointer-fine:border-border-strong hover:pointer-fine:bg-surface-2 active:bg-surface-3"
          >
            <Icon icon={tool.icon} className="text-fg-muted" />
            <span className="min-w-0 text-sm leading-tight font-medium text-fg">{tool.title}</span>
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}
