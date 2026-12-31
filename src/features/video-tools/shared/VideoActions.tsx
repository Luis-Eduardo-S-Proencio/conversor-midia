import type { LucideIcon } from 'lucide-react'
import { DownloadActions } from '../../../components/tool/DownloadActions'
import { OperationSlot } from '../../../components/tool/OperationPanel'
import { Button } from '../../../components/ui/Button'
import type { Operation } from '../../../core/operation'
import { ReuseResultButton } from '../../open/ReuseResultButton'
import { outputTexts, type VideoToolLabels, type VideoToolState } from './useVideoTool'

interface VideoActionsProps {
  state: VideoToolState
  labels: VideoToolLabels
  icon: LucideIcon
  size: 'md' | 'lg'
  /** Na barra do alto (celular deitado): só a largura do nome. */
  inBar?: boolean
  /** A ferramenta consegue processar este vídeo neste navegador. */
  canStart: boolean
  onStart: () => void
  onCancel: () => void
  getFile: () => File | null
  /** O processamento em andamento; `null`, nenhum. */
  operation: Operation | null
  /** O resultado foi baixado ou compartilhado (`useUnsavedResult`). */
  onSaved?: () => void
}

/**
 * Ação principal de cada fase: começar, acompanhar e cancelar, ou baixar. Usada no painel e na barra do celular (`lg`),
 * onde o resultado fica só com Baixar e o ícone de compartilhar, numa linha: o resto vai para o cartão (`VideoFollowUps`).
 */
export function VideoActions({ state, labels, icon, size, inBar = false, canStart, onStart, onCancel, getFile, operation, onSaved }: VideoActionsProps) {
  const texts = outputTexts(labels)
  if (state.phase === 'done') {
    return <DownloadActions getFiles={() => filesOf(getFile)} downloadLabel={texts.download} size={size} stacked={size === 'md'} inline={size === 'lg'} onSaved={onSaved} />
  }

  const ready = state.phase === 'ready' || state.phase === 'failed'
  return (
    <OperationSlot onStage operation={operation} onCancel={onCancel} size={size}>
      {(starting) => (
        <Button variant="primary" size={size} block={!inBar} icon={icon} loading={starting} disabled={!starting && (!ready || !canStart)} onClick={onStart}>
          {state.phase === 'opening' ? 'Abrindo…' : labels.action}
        </Button>
      )}
    </OperationSlot>
  )
}

function filesOf(getFile: () => File | null): File[] {
  const file = getFile()
  return file ? [file] : []
}

interface VideoFollowUpsProps {
  labels: VideoToolLabels
  getFile: () => File | null
  onReset: () => void
}

/** O que fazer depois de baixar, no cartão do resultado (em toda largura): usar em outra ferramenta ou recomeçar. */
export function VideoFollowUps({ labels, getFile, onReset }: VideoFollowUpsProps) {
  return (
    <div className="grid gap-2">
      {(labels.output ?? 'video') === 'video' && <ReuseResultButton kind="video" getFiles={() => filesOf(getFile)} size="md" />}
      <Button variant="ghost" block onClick={onReset}>
        Escolher outro vídeo
      </Button>
    </div>
  )
}
