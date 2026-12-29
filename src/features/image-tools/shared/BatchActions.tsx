import type { LucideIcon } from 'lucide-react'
import { DownloadActions } from '../../../components/tool/DownloadActions'
import { OperationSlot } from '../../../components/tool/OperationPanel'
import { Button } from '../../../components/ui/Button'
import type { Operation } from '../../../core/operation'
import { ReuseResultButton } from '../../open/ReuseResultButton'
import type { BatchSummary } from './batch-state'
import type { BatchLabels } from './constants'

interface BatchActionsProps {
  summary: BatchSummary
  /** O processamento em andamento; `null`, nenhum. */
  operation: Operation | null
  labels: BatchLabels
  icon: LucideIcon
  size: 'md' | 'lg'
  /** O que falta nas opções para começar. */
  problem?: string
  onStart: () => void
  onCancel: () => void
  getFiles: () => File[]
  bundle: () => Promise<{ blob: Blob; name: string }>
  /** O resultado foi baixado ou compartilhado (`useUnsavedResult`). */
  onSaved?: () => void
}

/**
 * Ação principal de cada fase: começar, cancelar ou baixar. Usada no painel e na barra do celular (`lg`), onde o
 * resultado fica só com Baixar e o ícone de compartilhar, numa linha: o resto vai para o cartão (`BatchFollowUps`).
 */
export function BatchActions({ summary, operation, labels, icon, size, problem, onStart, onCancel, getFiles, bundle, onSaved }: BatchActionsProps) {
  if (summary.hasResults) {
    const many = summary.done > 1
    return (
      <div className="grid gap-2">
        <DownloadActions
          getFiles={getFiles}
          bundle={many ? bundle : undefined}
          downloadLabel={many ? `Baixar ${summary.done} imagens em ZIP` : 'Baixar imagem'}
          size={size}
          stacked={size === 'md'}
          inline={size === 'lg'}
          onSaved={onSaved}
        />
      </div>
    )
  }

  return (
    <OperationSlot onStage operation={operation} onCancel={onCancel} size={size}>
      {(starting) => {
        const waiting = starting && operation?.parts ? operation.parts.total : summary.ready + summary.failed
        return (
          <div className="grid gap-2">
            <Button variant="primary" size={size} block icon={icon} loading={starting} disabled={!starting && (!summary.canStart || problem !== undefined)} onClick={onStart}>
              {summary.inspecting > 0 ? 'Preparando…' : waiting > 1 ? `${labels.action} ${waiting} imagens` : labels.action}
            </Button>
            {problem && <p className="text-xs text-fg-subtle">{problem}</p>}
          </div>
        )
      }}
    </OperationSlot>
  )
}

interface BatchFollowUpsProps {
  /** Quantas imagens ficaram prontas. */
  done: number
  getFiles: () => File[]
  /** Os resultados são fotos que as ferramentas abrem: oferece "Usar em outra ferramenta". */
  reusable: boolean
  onReset: () => void
}

/** O que fazer depois de baixar, no cartão do resultado (em toda largura): usar em outra ferramenta ou recomeçar. */
export function BatchFollowUps({ done, getFiles, reusable, onReset }: BatchFollowUpsProps) {
  return (
    <div className="grid gap-2">
      {reusable && <ReuseResultButton kind="image" getFiles={getFiles} size="md" />}
      <Button variant="ghost" block onClick={onReset}>
        {done > 1 ? 'Escolher outras imagens' : 'Escolher outra imagem'}
      </Button>
    </div>
  )
}
