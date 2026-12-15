import { ArrowRight } from 'lucide-react'
import { toneOf, type ToolEntry } from '../../app/tool-catalog'
import { TransitionLink } from '../layout/TransitionLink'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { riseIndex } from '../ui/rise-index'
import { ToolIcon } from '../ui/ToolIcon'

interface ToolGridProps {
  tools: readonly ToolEntry[]
  label?: string
  labelledBy?: string
  className?: string
}

/**
 * Ferramentas em cartões: o ícone na cor da categoria, o nome, uma linha do que faz e a seta. De 1 a 3 colunas,
 * conforme a largura. Sob o ponteiro, o cartão sobe e ganha a cor da categoria na borda.
 */
export function ToolGrid({ tools, label, labelledBy, className }: ToolGridProps) {
  return (
    <ul aria-label={label} aria-labelledby={labelledBy} className={cx('grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3', className)}>
      {tools.map((tool, index) => (
        <li key={tool.id} className="rise-in min-w-0" style={riseIndex(index)}>
          <TransitionLink to={tool.to} data-tone={toneOf(tool)} className="card-tone group flex h-full min-h-19 items-center gap-3.5 rounded-lg px-4 py-3.5">
            <ToolIcon icon={tool.icon} tone={toneOf(tool)} size="lg" />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="text-label text-fg">{tool.title}</span>
              <span className="text-secondary text-fg-muted">{tool.description}</span>
            </span>
            <Icon icon={ArrowRight} size="sm" className="nudge-arrow text-fg-subtle max-sm:hidden" />
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}
