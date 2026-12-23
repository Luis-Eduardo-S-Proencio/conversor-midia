import { cx } from '../ui/cx'
import { LOGO_BLADE_PATHS, LOGO_VIEWBOX } from './logo-geometry'

interface LogoMarkProps {
  className?: string
}

/**
 * Símbolo "Obturador" num ladrilho com o degradê da marca, como um ícone de app.
 * O degradê é CSS (sem id de SVG), então vários símbolos na mesma página não conflitam.
 * Decorativo: o nome vem do texto ao lado ou do link que o envolve.
 */
export function LogoMark({ className }: LogoMarkProps) {
  return (
    <span aria-hidden="true" className={cx('inline-block shrink-0 rounded-[26%] bg-brand', className)}>
      <svg viewBox={LOGO_VIEWBOX} focusable="false" className="block size-full">
        {LOGO_BLADE_PATHS.map((path) => (
          <path key={path} d={path} className="origin-[24px_24px] fill-fg forced-colors:fill-[CanvasText]" />
        ))}
      </svg>
    </span>
  )
}

/** O nome: "Moldak", inteiro na cor do texto (até 21/12/2026, "Moldaki", com "ki" em cinza). */
export function LogoName() {
  return <>Moldak</>
}

const SIZES = {
  sm: { mark: 'size-6', text: 'text-sm' },
  md: { mark: 'size-8', text: 'text-lg' },
  /** Do tamanho da grande do Início do celular (`PaintedLogo`): no menu dele. */
  lg: { mark: 'size-11.5', text: 'gap-3! text-[2rem] leading-none' },
} as const

interface LogoProps {
  size?: keyof typeof SIZES
  className?: string
}

/** Assinatura completa, parada: símbolo + nome. A do cabeçalho é a `PaintedLogo`. */
export function Logo({ size = 'md', className }: LogoProps) {
  return (
    <span className={cx('inline-flex items-center gap-2.5 font-bold tracking-tight text-fg', SIZES[size].text, className)}>
      <LogoMark className={SIZES[size].mark} />
      <span>
        <LogoName />
      </span>
    </span>
  )
}
