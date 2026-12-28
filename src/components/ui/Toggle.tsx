import { useId, type ReactNode } from 'react'
import { DockSwitch } from './dock'
import { useDock } from './dock-context'

interface ToggleProps {
  label: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  hint?: ReactNode
  disabled?: boolean
}

/** Liga e desliga, como nos ajustes do sistema. A linha inteira é o alvo do toque. */
export function Toggle({ label, checked, onChange, hint, disabled = false }: ToggleProps) {
  const hintId = useId()
  const dock = useDock()
  if (dock) return <DockSwitch label={typeof label === 'string' ? label : 'Opção'} checked={checked} disabled={disabled} hint={hint} onChange={onChange} />
  return (
    <div className="grid gap-1">
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-sm font-medium text-fg has-disabled:cursor-not-allowed has-disabled:opacity-50">
        <span>{label}</span>
        <span className="relative inline-flex h-7 w-12 shrink-0">
          <input
            type="checkbox"
            role="switch"
            checked={checked}
            disabled={disabled}
            aria-describedby={hint ? hintId : undefined}
            onChange={(event) => onChange(event.currentTarget.checked)}
            className="peer absolute inset-0 m-0 size-full cursor-[inherit] appearance-none rounded-full border border-stroke bg-surface-3 transition-colors duration-(--dur-2) checked:border-transparent checked:bg-accent-solid"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 left-1 size-5 rounded-full bg-fg transition-transform duration-(--dur-2) peer-checked:translate-x-5 forced-colors:bg-[CanvasText]"
          />
        </span>
      </label>
      {hint && (
        <p id={hintId} className="text-xs text-fg-subtle">
          {hint}
        </p>
      )}
    </div>
  )
}
