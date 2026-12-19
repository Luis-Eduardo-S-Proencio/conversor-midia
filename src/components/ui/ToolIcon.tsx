import type { LucideIcon } from 'lucide-react'
import type { Category } from '../../app/catalog/types'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { cx } from './cx'
import { Icon } from './Icon'
import { useMediaQuery } from './useMediaQuery'

const SIZES = {
  sm: { box: 'size-8 rounded-[9px]', icon: 'sm', glyph: 17 },
  md: { box: 'size-9 rounded-[10px]', icon: 'md', glyph: 20 },
  lg: { box: 'size-11 rounded-md', icon: 'md', glyph: 22 },
  xl: { box: 'size-12 rounded-[14px]', icon: 'lg', glyph: 24 },
} as const

interface ToolIconProps {
  icon: LucideIcon
  size?: keyof typeof SIZES
  /** A categoria: o ladrilho ganha a cor dela (tinta suave e ícone no tom). Sem ela, fica neutro. */
  tone?: Category
  /** Ladrilho neutro sobre um grupo já elevado (dentro de painel): sobe mais um tom. */
  raised?: boolean
  /** No celular, o ícone cheio do Início (`app-icon`) no lugar do ladrilho em tinta. Pede `tone`. */
  appOnPhone?: boolean
  className?: string
}

/**
 * Ícone de ferramenta num ladrilho: com o tom da categoria (violeta nas imagens, azul nos vídeos…) ou neutro.
 * Decorativo: o nome fica no texto ao lado.
 */
export function ToolIcon({ icon: Glyph, size = 'md', tone, raised = false, appOnPhone = false, className }: ToolIconProps) {
  const dimensions = SIZES[size]
  const phone = useMediaQuery(PHONE_HOME)
  const app = appOnPhone && phone && tone !== undefined
  const tile = app ? 'app-icon' : tone ? 'tone-tile' : cx('text-fg', raised ? 'bg-surface-hover' : 'bg-surface-3')
  return (
    <span
      aria-hidden="true"
      data-tone={tone}
      className={cx('grid shrink-0 place-items-center', tile, dimensions.box, className)}
    >
      {/* Traço de 2 px no branco sobre a cor: o 1,75 das outras telas some. */}
      {app ? <Glyph size={dimensions.glyph} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" focusable="false" /> : <Icon icon={Glyph} size={dimensions.icon} />}
    </span>
  )
}
