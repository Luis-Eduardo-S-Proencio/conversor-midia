import { useId } from 'react'
import { cx } from '../ui/cx'
import { LOGO_BLADE_PATHS } from './logo-geometry'

/** O "4" em duas peças cheias, com o mesmo vão das lâminas do símbolo e a altura do círculo dele (33). */
const FOUR_PATHS = ['M14.5 7.5V31.5H0V28.4Z', 'M16.7 7.5H24V24.5H28.5V31.5H24V40.5H16.7Z'] as const

const [LEFT_BLADE, LOST_BLADE, TOP_BLADE] = LOGO_BLADE_PATHS

function Four({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`} className="fill-fg forced-colors:fill-[CanvasText]">
      {FOUR_PATHS.map((path) => (
        <path key={path} d={path} />
      ))}
    </g>
  )
}

/**
 * O "404" da página não encontrada: o zero é o símbolo do Moldak com uma lâmina fora do lugar (`lost-blade`), e o
 * contorno mostra de onde ela saiu. Sob o ponteiro, ela volta. Decorativo: o título da página já diz o que houve.
 */
export function NotFoundArt({ className }: { className?: string }) {
  const gradient = useId()
  return (
    <svg viewBox="0 5 100 46" aria-hidden="true" focusable="false" className={cx('group overflow-visible', className)}>
      <defs>
        <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="8" y1="8" x2="40" y2="40">
          <stop offset="0" stopColor="var(--color-brand-start)" />
          <stop offset="1" stopColor="var(--color-brand-end)" />
        </linearGradient>
      </defs>
      <Four x={0} />
      <Four x={71.5} />
      <g transform="translate(26 0)" fill={`url(#${gradient})`} className="forced-colors:fill-[CanvasText]">
        <path d={LEFT_BLADE} />
        <path d={TOP_BLADE} />
        <path d={LOST_BLADE} fill="none" strokeWidth="0.5" strokeDasharray="1.4 1.4" className="lost-blade-place stroke-stroke" />
        <path d={LOST_BLADE} className="lost-blade" />
      </g>
    </svg>
  )
}
