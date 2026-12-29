import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { DockOption } from './dock'
import { useDockSlot } from './dock-context'

export interface Choice<T extends string> {
  value: T
  /** Nome para o leitor de tela (e a dica ao passar o mouse). */
  name: string
  content: (checked: boolean) => ReactNode
}

interface ChoiceGridProps<T extends string> {
  label: string
  options: readonly Choice<T>[]
  value: T | undefined
  onChange: (value: T) => void
  columns: number
  /** Classes de cada opção; a marcada tem `aria-checked`, para estilizar por ele. */
  optionClassName?: string
  /** Item extra no fim da grade, fora do grupo de rádio (ex.: escolher outra cor). */
  trailing?: ReactNode
  className?: string
  /** Uma faixa que rola para o lado, como na barra do celular. */
  row?: boolean
}

/**
 * Escolha única em grade (modelos de layout, cores): grupo de rádio em que as setas andam também
 * para cima e para baixo, como numa grade de verdade.
 */
export function ChoiceGrid<T extends string>(props: ChoiceGridProps<T>) {
  return (
    <DockOption label={props.label}>
      <Choices {...props} />
    </DockOption>
  )
}

/** A faixa abre com o escolhido à vista, mesmo que ele esteja lá na frente. */
const showChosen = (strip: HTMLDivElement | null) => strip?.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' })

function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
  columns,
  optionClassName,
  trailing,
  className,
  row = false,
}: ChoiceGridProps<T>) {
  const labelId = useId()
  // Na barra do celular, uma faixa que rola para o lado: a grade tomaria a altura da foto.
  const docked = useDockSlot()
  const strip = docked || row
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const selectedIndex = options.findIndex((option) => option.value === value)
  const tabbable = selectedIndex >= 0 ? selectedIndex : 0

  function select(index: number) {
    const option = options[index]
    if (!option) return
    if (option.value !== value) onChange(option.value)
    buttons.current[index]?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const steps: Partial<Record<string, number>> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }
    let target: number | undefined
    if (event.key === 'Home') target = 0
    else if (event.key === 'End') target = options.length - 1
    else if (steps[event.key] !== undefined) target = Math.min(options.length - 1, Math.max(0, index + (steps[event.key] ?? 0)))
    if (target === undefined) return
    event.preventDefault()
    select(target)
  }

  return (
    <div className={className ? `grid gap-2.5 ${className}` : 'grid gap-2.5'}>
      <span id={labelId} className={strip ? 'sr-only' : 'text-sm font-medium text-fg'}>
        {label}
      </span>
      <div ref={strip ? showChosen : undefined} className={strip ? `flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] *:*:shrink-0 ${columns < 5 ? '*:*:w-17' : ''}` : 'grid gap-2'} style={strip ? undefined : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        <div role="radiogroup" aria-labelledby={labelId} className="contents">
          {options.map((option, index) => {
            const checked = index === selectedIndex
            return (
              <button
                key={option.value}
                ref={(element) => {
                  buttons.current[index] = element
                }}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={option.name}
                title={option.name}
                tabIndex={index === tabbable ? 0 : -1}
                onClick={() => select(index)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                className={optionClassName}
              >
                {option.content(checked)}
              </button>
            )
          })}
        </div>
        {trailing}
      </div>
    </div>
  )
}
