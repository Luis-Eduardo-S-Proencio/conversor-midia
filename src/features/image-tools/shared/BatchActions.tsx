import type { LucideIcon } from 'lucide-react'
import { DownloadActions } from '../../../components/tool/DownloadActions'
import { Button } from '../../../components/ui/Button'
import { ProgressBar } from '../../../components/ui/ProgressBar'
import { ReuseResultButton } from '../../open/ReuseResultButton'
import type { BatchState, BatchSummary } from './batch-state'
import type { BatchLabels } from './constants'

interface BatchActionsProps {
  summary: BatchSummary
  progress: BatchState['run']
  labels: BatchLabels
  icon: LucideIcon
  size: 'md' | 'lg'
  /** O que falta nas opções para começar. */
  problem?: string
  onStart: () => void
  onCancel: () => void
  getFiles: () => File[]
  bundle: () => Promise<{ blob: Blob; name: string }>
  /** Tempo que falta, pelo ritmo do lote ("cerca de 30 s"). */
  remaining?: string
  /** O resultado foi baixado ou compartilhado (`useUnsavedResult`). */
  onSaved?: () => void
}

/**
 * Ação principal de cada fase: começar, cancelar ou baixar. Usada no painel e na barra do celular (`lg`), onde o
 * resultado fica só com Baixar e o ícone de compartilhar, numa linha: o resto vai para o cartão (`BatchFollowUps`).
 */
export function BatchActions({ summary, progress, labels, icon, size, problem, onStart, onCancel, getFiles, bundle, remaining, onSaved }: BatchActionsProps) {
  if (summary.isProcessing) {
    return (
      <div className="grid gap-2">
        {progress && (
          // Progresso do lote; o leitor de tela recebe o início e o fim pela região de status da página. Com uma imagem só
          // não há número de verdade até ela acabar ("1 de 1, 0%" parecia travado): a barra fica indeterminada, menos
          // quando a ferramenta diz quanto da imagem já foi feito (a IA leva minutos por foto).
          <ProgressBar
            label={progress.stage ?? (progress.total > 1 ? `${labels.progress} ${Math.min(progress.completed + 1, progress.total)} de ${progress.total}` : labels.progress)}
            value={progress.total > 1 || progress.partial !== undefined ? ((progress.completed + (progress.partial ?? 0)) / progress.total) * 100 : undefined}
            hint={remaining ? `Faltam ${remaining.replace('quase pronto', 'poucos segundos')}` : undefined}
          />
        )}
        <Button size={size} block onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    )
  }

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

  const label =
    summary.inspecting > 0 ? 'Preparando…' : summary.ready > 1 ? `${labels.action} ${summary.ready} imagens` : labels.action
  return (
    <>
      <Button variant="primary" size={size} block icon={icon} disabled={!summary.canStart || problem !== undefined} onClick={onStart}>
        {label}
      </Button>
      {problem && <p className="text-xs text-fg-subtle">{problem}</p>}
    </>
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
