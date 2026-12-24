import { useId } from 'react'
import type { ToolSection } from '../../app/tool-sections'
import { ToolApps } from './ToolApps'
import { ToolTiles } from './ToolTiles'

interface ToolPairsProps {
  groups: NonNullable<ToolSection['groups']>
  /** No celular, como aplicativos, com o nome do par; no computador e no tablet, uma linha para cada par. */
  apps?: boolean
}

/**
 * Ferramentas em pares com nome (Word: PDF para Word e Word para PDF): as duas de cada par sempre lado a lado, em
 * qualquer largura. No computador, o nome do par é só para o leitor de tela: os das ferramentas já o dizem.
 */
export function ToolPairs({ groups, apps = false }: ToolPairsProps) {
  const baseId = useId()
  if (!apps) {
    return (
      <div className="grid">
        {groups.map(({ title, tools }) => (
          <ToolTiles key={title} tools={tools} label={title} className="grid-cols-2" />
        ))}
      </div>
    )
  }
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-4 max-[22rem]:gap-x-1 sm:grid-cols-4">
      {groups.map(({ title, tools }, index) => {
        const id = `${baseId}-${index}`
        return (
          <div key={title} className="grid min-w-0 content-start gap-1">
            <h3 id={id} className="text-center text-caption text-fg-muted">
              {title}
            </h3>
            <ToolApps tools={tools} labelledBy={id} pair />
          </div>
        )
      })}
    </div>
  )
}
