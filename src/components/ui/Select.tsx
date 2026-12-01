import { ChevronDown } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cx } from './cx'
import { Icon } from './Icon'

interface SelectProps extends Omit<ComponentProps<'select'>, 'onChange'> {
  options: ReadonlyArray<{ value: string; label: string; disabled?: boolean }>
  onChange: (value: string) => void
}

/** Lista de escolha do próprio sistema: no celular, abre o seletor nativo. Texto de 16 px (Safari não dá zoom). */
export function Select({ options, onChange, className, ...rest }: SelectProps) {
  return (
    <div className="relative">
      <select
        {...rest}
        onChange={(event) => onChange(event.currentTarget.value)}
        className={cx(
          'h-10 w-full appearance-none truncate rounded-md border border-stroke bg-bg pr-10 pl-3 text-base text-fg disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:h-11',
          className,
        )}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled} className="bg-surface-2 text-fg">
            {option.label}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-fg-subtle">
        <Icon icon={ChevronDown} size="sm" />
      </span>
    </div>
  )
}
