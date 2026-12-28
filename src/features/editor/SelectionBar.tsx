import { ChevronLeft, type LucideIcon } from 'lucide-react'
import { cx } from '../../components/ui/cx'
import { Icon } from '../../components/ui/Icon'
import { SIDE } from './EditorTabs'

export interface SelectionAction {
  label: string
  icon: LucideIcon
  onClick: () => void
  disabled?: boolean
  danger?: boolean
}

export interface SelectionBarProps {
  /** O que está selecionado ("Retângulo"), para o leitor de tela. */
  name: string
  actions: readonly SelectionAction[]
  /** Volta à barra de grupos. */
  onBack: () => void
}

/** No celular, no lugar dos grupos: o que dá para fazer com o que está selecionado, sem abrir nada por cima da foto. */
export function SelectionBar({ name, actions, onBack }: SelectionBarProps) {
  return (
    <div
      role="group"
      data-editor-bar=""
      aria-label={`Ações: ${name}`}
      // Escrevendo num texto, tocar aqui não tira o foco dele: o teclado sairia e a barra mudaria de lugar sob o dedo.
      onMouseDown={(event) => event.preventDefault()}
      className={cx('flex border-t border-border px-1 pb-[env(safe-area-inset-bottom)]', SIDE)}
    >
      <button type="button" aria-label="Voltar aos grupos" onClick={onBack} className="pressable grid min-h-14 w-11 shrink-0 place-items-center rounded-md text-fg-muted focus-visible:-outline-offset-2 short:min-h-11 short:w-full">
        <Icon icon={ChevronLeft} />
      </button>
      {actions.map(({ label, icon, onClick, disabled, danger }) => (
        <button
          key={label}
          type="button"
          disabled={disabled}
          onClick={onClick}
          className={cx(
            'pressable flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-1 rounded-md px-0.5 py-2 text-center text-xs leading-tight font-medium focus-visible:-outline-offset-2 disabled:opacity-40 short:min-h-12 short:w-full short:shrink-0 short:gap-0.5 short:py-1 short:text-[11px]',
            danger ? 'text-danger' : 'text-fg-muted',
          )}
        >
          <Icon icon={icon} />
          {label}
        </button>
      ))}
    </div>
  )
}
