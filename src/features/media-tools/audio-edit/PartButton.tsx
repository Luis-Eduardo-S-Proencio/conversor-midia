import type { LucideIcon } from 'lucide-react'
import { Button } from '../../../components/ui/Button'

interface PartButtonProps {
  icon: LucideIcon
  /** "Remover", o que fica no celular pequeno. */
  name: string
  /** "o trecho". */
  rest: string
  disabled: boolean
  onClick: () => void
}

/** Ação do trecho marcado. No celular pequeno, só a primeira palavra aparece; o leitor de tela ouve o nome inteiro. */
export function PartButton({ icon, name, rest, disabled, onClick }: PartButtonProps) {
  return (
    <Button icon={icon} disabled={disabled} onClick={onClick} aria-label={`${name} ${rest}`} className="cramped:gap-1.5 cramped:px-2 cramped:text-sm cramped:short:justify-start cramped:short:px-3">
      <span>
        {name}
        <span className="cramped:hidden"> {rest}</span>
      </span>
    </Button>
  )
}
