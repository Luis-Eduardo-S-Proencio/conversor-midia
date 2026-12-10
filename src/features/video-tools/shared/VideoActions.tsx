import type { LucideIcon } from 'lucide-react'
import { DownloadActions } from '../../../components/tool/DownloadActions'
import { Button } from '../../../components/ui/Button'
import { ProgressBar } from '../../../components/ui/ProgressBar'
import { ReuseResultButton } from '../../open/ReuseResultButton'
import { outputTexts, type VideoToolLabels, type VideoToolState } from './useVideoTool'

interface VideoActionsProps {
  state: VideoToolState
  labels: VideoToolLabels
  icon: LucideIcon
  size: 'md' | 'lg'
  /** A ferramenta consegue processar este vídeo neste navegador. */
  canStart: boolean
  onStart: () => void
  onCancel: () => void
  getFile: () => File | null
  /** Tempo que falta, pelo ritmo do progresso ("cerca de 30 s"). */
  remaining?: string
  /** O resultado foi baixado ou compartilhado (`useUnsavedResult`). */
  onSaved?: () => void
}

/**
 * Ação principal de cada fase: começar, acompanhar e cancelar, ou baixar. Usada no painel e na barra do celular (`lg`),
 * onde o resultado fica só com Baixar e o ícone de compartilhar, numa linha: o resto vai para o cartão (`VideoFollowUps`).
 */
export function VideoActions({ state, labels, icon, size, canStart, onStart, onCancel, getFile, remaining, onSaved }: VideoActionsProps) {
  const texts = outputTexts(labels)
  if (state.phase === 'processing') {
    return (
      <div className="grid gap-3">
        {/* O leitor de tela recebe só o início e o fim, pela região de status da página. */}
        <ProgressBar
          label={`${labels.progress} ${texts.object}`}
          value={state.progress * 100}
          hint={remaining ? `Faltam ${remaining.replace('quase pronto', 'poucos segundos')}` : undefined}
        />
        <Button size={size} block onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    )
  }

  if (state.phase === 'done') {
    return <DownloadActions getFiles={() => filesOf(getFile)} downloadLabel={texts.download} size={size} stacked={size === 'md'} inline={size === 'lg'} onSaved={onSaved} />
  }

  const ready = state.phase === 'ready' || state.phase === 'failed'
  return (
    <Button variant="primary" size={size} block icon={icon} disabled={!ready || !canStart} onClick={onStart}>
      {state.phase === 'opening' ? 'Abrindo…' : labels.action}
    </Button>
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
