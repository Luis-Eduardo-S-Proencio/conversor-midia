import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './cx'
import { DockOption } from './dock'
import { useDock } from './dock-context'

interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface Thumb extends Box {
  /** Só quando a escolha muda. Na primeira medida e quando só a largura muda, o indicador vai direto para o lugar. */
  animate: boolean
}

const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  disabled?: boolean
}

interface SegmentedControlProps<T extends string> {
  label: string
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
  /**
   * Muitas opções ou nomes longos: quebra em linhas de duas, três ou quatro, ocupando a largura toda. Sem isso, uma linha só.
   * `auto`: uma linha na largura toda, com cada opção do tamanho do nome dela (um nome longo ao lado de um curto).
   */
  columns?: 2 | 3 | 4 | 'auto'
  /** Rótulo só para o leitor de tela (quando o título ao lado já diz o que é, como um filtro). */
  hideLabel?: boolean
  /** Opções estreitas (só o texto e pouca margem), para caber ao lado de um título. */
  compact?: boolean
  /**
   * Pílula na largura toda, com a marca neutra: `glass`, de vidro, só sobre o fundo colorido do celular (`tone-panel`);
   * `solid`, sobre uma superfície comum.
   */
  pill?: 'glass' | 'solid'
  className?: string
}

const ARROW_STEP: Partial<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/**
 * Escolha única entre poucas opções (ex.: formato de saída).
 * Padrão de grupo de rádio: Tab entra no item marcado e as setas mudam a seleção.
 */
export function SegmentedControl<T extends string>(props: SegmentedControlProps<T>) {
  // Na barra do celular, o nome já está no botão que a abriu, e várias linhas viram uma faixa que rola: tomariam a altura da foto.
  const inDock = useDock() !== null
  const strip = inDock && typeof props.columns === 'number' && props.options.length > props.columns
  return (
    <DockOption label={props.label} disabled={props.disabled}>
      <Segments {...props} hideLabel={props.hideLabel || inDock} strip={strip} />
    </DockOption>
  )
}

function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  columns,
  hideLabel = false,
  compact = false,
  pill,
  strip = false,
  className,
}: SegmentedControlProps<T> & { strip?: boolean }) {
  const labelId = useId()
  const group = useRef<HTMLDivElement>(null)
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const [thumb, setThumb] = useState<Thumb | null>(null)
  const measuredIndex = useRef<number | null>(null)

  const enabledIndexes = options.flatMap((option, index) => (disabled || option.disabled ? [] : [index]))
  const selectedIndex = options.findIndex((option) => option.value === value)
  const tabbableIndex = enabledIndexes.includes(selectedIndex) ? selectedIndex : (enabledIndexes[0] ?? -1)

  // Mede a opção marcada e leva o indicador até ela. Desliza só quando a escolha muda; na primeira
  // medida e quando só a largura muda (fonte, giro da tela, janela), vai direto para o lugar: deslizando,
  // passava da borda por um instante a cada mudança de tamanho.
  useLayoutEffect(() => {
    const container = group.current
    if (!container) return
    const measure = (animate: boolean) => {
      const button = buttons.current[selectedIndex]
      if (!button) {
        setThumb(null)
        return
      }
      const box = { x: button.offsetLeft, y: button.offsetTop, width: button.offsetWidth, height: button.offsetHeight }
      // A primeira chamada do observador repete a medida já feita: sem mudar nada, a animação em curso continua.
      setThumb((previous) => (previous && sameBox(previous, box) ? previous : { ...box, animate: animate && previous !== null }))
    }
    const choiceChanged = measuredIndex.current !== null && measuredIndex.current !== selectedIndex
    measuredIndex.current = selectedIndex
    measure(choiceChanged)
    const observer = new ResizeObserver(() => measure(false))
    observer.observe(container)
    return () => observer.disconnect()
  }, [selectedIndex, options.length])

  function select(index: number) {
    const option = options[index]
    if (!option) return
    // Como no rádio nativo, a opção já marcada não gera mudança (evita refazer resultados à toa).
    if (option.value !== value) onChange(option.value)
    buttons.current[index]?.focus()
  }

  function targetFor(key: string, currentIndex: number): number | undefined {
    if (key === 'Home') return enabledIndexes[0]
    if (key === 'End') return enabledIndexes.at(-1)
    const step = ARROW_STEP[key]
    if (step === undefined) return undefined
    const position = enabledIndexes.indexOf(currentIndex)
    return enabledIndexes[(position + step + enabledIndexes.length) % enabledIndexes.length]
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const target = targetFor(event.key, index)
    if (target === undefined) return
    event.preventDefault()
    select(target)
  }

  return (
    <div className={cx('grid gap-2', className)}>
      <span id={labelId} className={hideLabel ? 'sr-only' : pill ? 'ml-4 text-sm font-semibold text-fg-muted' : 'text-sm font-medium text-fg'}>
        {label}
      </span>
      <div
        ref={group}
        role="radiogroup"
        aria-labelledby={labelId}
        aria-disabled={disabled || undefined}
        className={cx(
          'relative grid',
          pill === 'glass' ? 'tone-panel rounded-full! p-1.25' : pill ? 'rounded-full border border-border bg-bg-subtle p-1' : 'gap-1 rounded-md border border-border bg-surface-1 p-1',
          pill
            ? 'w-full auto-cols-fr grid-flow-col'
            : strip
              ? 'w-full auto-cols-[minmax(max-content,1fr)] grid-flow-col overflow-x-auto overscroll-contain [scrollbar-width:none]'
            : columns === 4
            ? 'w-full grid-cols-4'
            : columns === 3
              ? 'w-full grid-cols-3'
              : columns === 2
                ? 'w-full grid-cols-2'
                : columns === 'auto'
                  ? 'w-full auto-cols-auto grid-flow-col'
                  : compact
                    ? 'w-auto auto-cols-auto grid-flow-col justify-self-start'
                    : 'w-full auto-cols-fr grid-flow-col sm:w-auto sm:justify-self-start',
        )}
      >
        {/* Indicador que desliza até a opção marcada (só visual: o estado está no aria-checked). */}
        <span
          aria-hidden="true"
          className={cx(
            'pointer-events-none absolute top-0 left-0',
            pill ? 'rounded-full border border-border-strong bg-(--pill-thumb) shadow-1' : 'rounded-sm border border-accent/35 bg-accent-soft shadow-1',
            thumb ? 'opacity-100' : 'opacity-0',
            thumb?.animate && 'transition-[translate,width,height] duration-(--dur-3) ease-out',
          )}
          style={thumb ? { width: thumb.width, height: thumb.height, translate: `${thumb.x}px ${thumb.y}px` } : undefined}
        />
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
              tabIndex={index === tabbableIndex ? 0 : -1}
              disabled={disabled || option.disabled}
              onClick={() => select(index)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cx(
                // Altura mínima, e não fixa: um nome que quebra em duas linhas aumenta o botão em vez de ficar cortado.
                'relative py-1 font-semibold tabular-nums transition-colors duration-(--dur-2)',
                pill === 'glass' ? 'min-h-11.5 rounded-full text-[0.9375rem]' : pill ? 'min-h-9.5 rounded-full text-sm pointer-coarse:min-h-11' : 'min-h-9 rounded-sm text-sm pointer-coarse:min-h-11',
                // Em colunas, as opções encolhem para caber em telas de 320 px.
                strip ? 'min-w-16 px-3 whitespace-nowrap' : columns ? 'min-w-0 px-1' : compact ? 'min-w-0 px-2.5' : 'min-w-16 px-2 sm:px-3',
                'disabled:cursor-not-allowed disabled:opacity-40',
                // No alto contraste do Windows o indicador some; o sublinhado mantém a seleção visível.
                checked
                  ? cx(pill ? 'text-fg' : 'text-accent', 'forced-colors:underline forced-colors:underline-offset-4')
                  : 'text-fg-muted hover:pointer-fine:not-disabled:text-fg',
              )}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
