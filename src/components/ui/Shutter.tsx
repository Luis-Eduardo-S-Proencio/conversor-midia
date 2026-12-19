import type { CSSProperties } from 'react'
import { LOGO_BLADE_PATHS, LOGO_VIEWBOX } from '../brand/logo-geometry'
import { cx } from './cx'

/** Para o centro, a partir do lugar de cada lâmina no símbolo: a da esquerda, a de baixo e a de cima. */
const INWARD = [
  { '--bx': 1, '--by': 0 },
  { '--bx': -0.5, '--by': -0.866 },
  { '--bx': -0.5, '--by': 0.866 },
] as unknown as readonly CSSProperties[]

interface ShutterProps {
  /** De 0 a 100. Sem valor, o obturador abre e fecha, girando um passo de cada vez (tempo desconhecido). */
  value?: number
  className?: string
}

/**
 * O símbolo da marca trabalhando: as três lâminas do obturador, fechadas no começo, abrem conforme o progresso até
 * formarem o símbolo. Na cor do texto em volta (`currentColor`). Decorativo: o nome e o número ficam ao lado.
 */
export function Shutter({ value, className }: ShutterProps) {
  const measured = value !== undefined
  return (
    <svg
      viewBox={LOGO_VIEWBOX}
      aria-hidden="true"
      focusable="false"
      data-shutter={measured ? 'measured' : 'indeterminate'}
      style={measured ? ({ '--open': Math.min(1, Math.max(0, value / 100)) } as CSSProperties) : undefined}
      className={cx('shutter shrink-0', className)}
    >
      <g>
        {LOGO_BLADE_PATHS.map((path, index) => (
          <path key={path} d={path} fill="currentColor" style={INWARD[index]} />
        ))}
      </g>
    </svg>
  )
}
