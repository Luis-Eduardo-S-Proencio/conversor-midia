import { toneOf, type ToolEntry } from '../../app/tool-catalog'
import { TransitionLink } from '../layout/TransitionLink'
import { cx } from '../ui/cx'
import { riseIndex } from '../ui/rise-index'
import { ToolIcon } from '../ui/ToolIcon'

interface ToolGridProps {
  tools: readonly ToolEntry[]
  label?: string
  labelledBy?: string
  /** As colunas de cada largura. */
  columns?: string
  /** Cartão alto: o ícone em cima e o texto embaixo. */
  tall?: boolean
}

/**
 * Ferramentas em cartões de vidro: o ícone na cor da categoria, o nome e uma linha do que faz. De 1 a 3 colunas,
 * conforme a largura; com duas, a última sozinha ocupa a linha toda. Sob o ponteiro, sobe e ganha a cor da categoria.
 */
export function ToolGrid({ tools, label, labelledBy, columns = 'sm:grid-cols-2 sm:max-lg:*:last:odd:col-span-2 lg:grid-cols-3', tall = false }: ToolGridProps) {
  return (
    <ul aria-label={label} aria-labelledby={labelledBy} className={cx('grid gap-3', columns)}>
      {tools.map((tool, index) => (
        <li key={tool.id} className="rise-in min-w-0" style={riseIndex(index)}>
          <TransitionLink
            to={tool.to}
            data-tone={toneOf(tool)}
            className={cx('tone-panel panel-link group flex h-full [--panel-r:22px]', tall ? 'min-h-37 flex-col justify-between gap-4.5 p-4.5' : 'min-h-20 items-center gap-3 px-3.5 py-3 xl:gap-3.5 xl:px-4')}
          >
            <ToolIcon icon={tool.icon} tone={toneOf(tool)} size="lg" />
            <span className="grid min-w-0 gap-0.5">
              <span className={cx('leading-tight font-semibold text-fg', !tall && 'text-[0.9375rem]')}>{tool.title}</span>
              <span className="text-caption font-normal text-fg-muted">{tool.description}</span>
            </span>
          </TransitionLink>
        </li>
      ))}
    </ul>
  )
}
