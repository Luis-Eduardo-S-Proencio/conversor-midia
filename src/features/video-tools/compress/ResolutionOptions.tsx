import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import type { Dimensions } from '../../../core/image/resize'
import { describeSizeChange, formatBytes, formatDimensions } from '../../../core/format'
import { resolutionChoices, resolutionLabel, type Resolution } from '../../../core/video/resize'
import { ONLY_DOWNSCALE } from './settings'
import type { CompressionPlan } from './plan'

interface ResolutionOptionsProps {
  /** Tamanho do vídeo original, para a variação do tamanho estimado. */
  originalBytes: number
  /** Medidas do vídeo como ele aparece. */
  current: Dimensions
  plan: CompressionPlan
  onResolutionChange: (resolution: Resolution) => void
  disabled?: boolean
}

/** Modo Resolução (era Mudar resolução): só menores que a do vídeo, com as medidas de antes e de depois. */
export function ResolutionOptions({ originalBytes, current, plan, onResolutionChange, disabled = false }: ResolutionOptionsProps) {
  const choices = resolutionChoices(current)
  // O controle trabalha com texto; a resolução volta a ser número pela própria lista.
  const options = choices.map(({ resolution, available }) => ({ value: String(resolution), label: resolutionLabel(resolution), disabled: !available }))
  const select = (value: string) => {
    const choice = choices.find((item) => String(item.resolution) === value)
    if (choice) onResolutionChange(choice.resolution)
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <SegmentedControl label="Resolução" options={options} value={String(plan.resolution)} onChange={select} disabled={disabled} />
        <p className="text-xs text-fg-muted">{ONLY_DOWNSCALE}</p>
        <p className="text-xs text-fg-muted">A resolução se refere ao lado menor: em um vídeo vertical, 720p corresponde a 720 pixels de largura.</p>
      </div>

      <dl className="grid gap-2 border-t border-border pt-4 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-fg-muted">Atual</dt>
          <dd className="tabular-nums text-fg">{formatDimensions(current.width, current.height)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-fg-muted">Resolução final</dt>
          <dd className="tabular-nums text-fg">{formatDimensions(plan.size.width, plan.size.height)}</dd>
        </div>
        {plan.estimate && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-fg-muted">Tamanho estimado</dt>
            <dd className="whitespace-nowrap tabular-nums text-fg">{`≈ ${formatBytes(plan.estimate.bytes)} · ${describeSizeChange(originalBytes, plan.estimate.bytes).value}`}</dd>
          </div>
        )}
      </dl>
    </div>
  )
}
