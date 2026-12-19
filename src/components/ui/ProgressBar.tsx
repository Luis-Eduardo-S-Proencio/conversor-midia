import { useId } from 'react'
import { cx } from './cx'
import { ProgressTrack } from './ProgressTrack'

interface ProgressBarProps {
  label: string
  /** De 0 a 100. Sem valor, a barra fica indeterminada. */
  value?: number
  hideLabel?: boolean
  /** Linha curta embaixo. Texto comum, sem anúncio a cada mudança. */
  hint?: string
  className?: string
}

/** Barra simples, para dentro de uma linha ou de um painel. A operação principal de uma tela usa o `OperationPanel`. */
export function ProgressBar({ label, value, hideLabel = false, hint, className }: ProgressBarProps) {
  const labelId = useId()
  const percent = value === undefined ? undefined : Math.floor(Math.min(100, Math.max(0, value)))
  return (
    <div className={cx('grid gap-1.5', className)}>
      {!hideLabel && (
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span id={labelId} className="text-fg-muted">
            {label}
          </span>
          {percent !== undefined && <span className="text-xs tabular-nums text-fg-muted">{percent}%</span>}
        </div>
      )}
      <ProgressTrack label={label} labelledBy={hideLabel ? undefined : labelId} value={value} />
      {hint && <p className="text-caption font-normal text-fg-subtle tabular-nums">{hint}</p>}
    </div>
  )
}
