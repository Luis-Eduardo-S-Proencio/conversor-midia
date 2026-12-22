import { useId } from 'react'
import type { ToolSection } from '../../app/tool-sections'
import { cx } from '../ui/cx'
import { ToolApps } from './ToolApps'
import { ToolTiles } from './ToolTiles'

interface ToolPairsProps {
  groups: NonNullable<ToolSection['groups']>
  /** No celular, como aplicativos; no computador e no tablet, em cartões compactos. */
  apps?: boolean
}

/**
 * Ferramentas em pares com nome (Word: PDF para Word e Word para PDF): as duas de cada par sempre lado a lado, em
 * qualquer largura, e os pares em duas colunas quando cabem.
 */
export function ToolPairs({ groups, apps = false }: ToolPairsProps) {
  const baseId = useId()
  return (
    <div className={cx('grid', apps ? 'grid-cols-2 gap-x-2 gap-y-4 max-[22rem]:gap-x-1 sm:grid-cols-4' : 'gap-x-6 gap-y-5 lg:grid-cols-2')}>
      {groups.map(({ title, tools }, index) => {
        const id = `${baseId}-${index}`
        return (
          <div key={title} className={cx('grid min-w-0 content-start', apps ? 'gap-1' : 'gap-2')}>
            <h3 id={id} className={cx('text-caption text-fg-muted', apps && 'text-center')}>
              {title}
            </h3>
            {apps ? <ToolApps tools={tools} labelledBy={id} pair /> : <ToolTiles tools={tools} labelledBy={id} pair />}
          </div>
        )
      })}
    </div>
  )
}
