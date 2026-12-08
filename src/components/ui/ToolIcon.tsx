import type { LucideIcon } from 'lucide-react'
import type { Category } from '../../app/catalog/types'
import { cx } from './cx'
import { Icon } from './Icon'

const SIZES = {
  sm: { box: 'size-8 rounded-[9px]', icon: 'sm' },
  md: { box: 'size-9 rounded-[10px]', icon: 'md' },
  lg: { box: 'size-11 rounded-md', icon: 'md' },
  xl: { box: 'size-12 rounded-[14px]', icon: 'lg' },
} as const

interface ToolIconProps {
  icon: LucideIcon
  size?: keyof typeof SIZES
  /** A categoria: o ladrilho ganha a cor dela (tinta suave e ícone no tom). Sem ela, fica neutro. */
  tone?: Category
  /** Ladrilho neutro sobre um grupo já elevado (dentro de painel): sobe mais um tom. */
  raised?: boolean
  className?: string
}

/**
 * Ícone de ferramenta num ladrilho: com o tom da categoria (violeta nas imagens, azul nos vídeos…) ou neutro.
 * Decorativo: o nome fica no texto ao lado.
 */
export function ToolIcon({ icon, size = 'md', tone, raised = false, className }: ToolIconProps) {
  const dimensions = SIZES[size]
  return (
    <span
      aria-hidden="true"
      data-tone={tone}
      className={cx('grid shrink-0 place-items-center', tone ? 'tone-tile' : cx('text-fg', raised ? 'bg-surface-hover' : 'bg-surface-3'), dimensions.box, className)}
    >
      <Icon icon={icon} size={dimensions.icon} />
    </span>
  )
}
