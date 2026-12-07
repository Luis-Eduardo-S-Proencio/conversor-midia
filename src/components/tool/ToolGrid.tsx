import type { ToolEntry } from '../../app/tool-catalog'
import { TransitionLink } from '../layout/TransitionLink'
import { cx } from '../ui/cx'
import { ToolIcon } from '../ui/ToolIcon'

interface ToolGridProps {
  tools: readonly ToolEntry[]
  label?: string
  labelledBy?: string
  className?: string
}

/** Ferramentas em cartões baixos: o ícone, o nome e uma linha do que faz. De 1 a 4 colunas, conforme a largura. */
export function ToolGrid({ tools, label, labelledBy, className }: ToolGridProps) {
  return (
    <ul aria-label={label} aria-labelledby={labelledBy} className={cx('grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3', className)}>
      {tools.map((tool) => (
        <li key={tool.id} className="min-w-0">
          <TransitionLink
            to={tool.to}
            className="pressable group flex h-full min-h-18 items-center gap-3.5 rounded-lg border border-border bg-surface-1 px-4 py-3.5 hover:pointer-fine:border-border-strong hover:pointer-fine:bg-surface-2 active:bg-surface-3"
          >
            <ToolIcon icon={tool.icon} className="transition-colors duration-(--dur-1) group-hover:pointer-fine:bg-surface-hover" />
            <span className="grid min-w-0 gap-0.5">
              <span className="text-label text-fg">{tool.title}</span>
              <span className="text-secondary text-fg-muted">{tool.description}</span>
            </span>
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}
