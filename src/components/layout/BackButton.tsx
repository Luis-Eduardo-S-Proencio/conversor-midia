import { ArrowLeft } from 'lucide-react'
import { IconButton } from '../ui/Button'
import { cx } from '../ui/cx'

/**
 * Voltar das telas internas e dos editores: redondo, com fundo e contorno discretos (não se perde no canto),
 * a seta recua 2 px sob o ponteiro e o botão afunda ao toque. Sempre o primeiro item da barra, no mesmo lugar.
 */
export function BackButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <IconButton
      icon={ArrowLeft}
      label="Voltar"
      variant="secondary"
      tooltipAlign="start"
      onClick={onClick}
      className={cx(
        'size-10 shrink-0 rounded-full border-border-strong bg-surface-2 shadow-none pointer-coarse:size-11 not-disabled:hover:border-stroke not-disabled:hover:bg-surface-3',
        '[&>svg]:transition-transform [&>svg]:duration-(--dur-2) [&>svg]:ease-out pointer-fine:hover:[&>svg]:-translate-x-0.5',
        // No celular, sobre a luz da categoria (ToolStage): de vidro, como a área de abrir.
        'in-[.tool-stage]:rounded-full! in-[.tool-stage]:bg-(--ambient-field)!',
        className,
      )}
    />
  )
}
