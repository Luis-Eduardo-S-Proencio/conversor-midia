import { useLayoutEffect, useRef } from 'react'
import { cx } from '../ui/cx'
import { LogoMark, LogoName } from './Logo'
import { LOGO_DROPS, paintLogo, tintName } from './logo-ink'

/** Se o logo já foi pintado desde que o site abriu: ir de uma tela a outra não o pinta de novo. */
let painted = false

const SIZES = {
  /** A do cabeçalho. */
  md: { root: 'gap-2.5 text-lg tracking-tight', mark: 'size-8' },
  /** A grande, do Início do celular: símbolo de 46 px e nome de 32. */
  lg: { root: 'gap-3 text-[2rem] leading-none tracking-[-0.022em]', mark: 'size-11.5' },
} as const

interface PaintedLogoProps {
  size?: keyof typeof SIZES
  /** Se está escondida, com a grande na tela: a pintura de abertura fica para a outra. */
  hidden?: boolean
}

/**
 * A assinatura do cabeçalho e do Início do celular, pintada com tinta uma vez, ao abrir o site, e de novo ao clicar ou tocar nela. Com o mouse
 * em cima, só o nome ganha as cores da marca, até ele sair. Com "reduzir movimento", fica parada.
 */
export function PaintedLogo({ size = 'md', hidden = false }: PaintedLogoProps) {
  const root = useRef<HTMLSpanElement>(null)
  const painting = useRef<Animation[]>([])
  const tint = useRef<Animation[]>([])
  const hovered = useRef(false)

  const parts = () => {
    const part = (name: string) => root.current?.querySelector(`[data-logo="${name}"]`)
    const mark = part('mark')?.firstElementChild
    const name = part('name')
    const brush = part('paint')
    if (!mark || !name || !brush || matchMedia('(prefers-reduced-motion: reduce)').matches) return null
    return { mark, drops: [...(part('drops')?.children ?? [])], name, paint: brush }
  }

  const clearTint = () => {
    for (const animation of tint.current) animation.cancel()
    tint.current = []
  }

  const isPainting = () => painting.current.some((animation) => animation.playState === 'running')

  const enter = () => {
    hovered.current = true
    if (isPainting()) return
    if (tint.current.length > 0) {
      // Voltou antes de a cor sair de todo: ela entra de novo de onde estava.
      for (const animation of tint.current) if (animation.playbackRate < 0) animation.reverse()
      return
    }
    const found = parts()
    if (found) tint.current = tintName(found)
  }

  const leave = () => {
    hovered.current = false
    const leaving = tint.current
    for (const animation of leaving) if (animation.playbackRate > 0) animation.reverse()
    Promise.all(leaving.map((animation) => animation.finished)).then(
      () => {
        if (!hovered.current && leaving === tint.current) clearTint()
      },
      () => {
        // Um clique desfez a cor para pintar o logo inteiro: nada a limpar.
      },
    )
  }

  const paint = () => {
    // Outro clique no meio não recomeça a pintura.
    if (isPainting()) return
    const found = parts()
    if (!found) return
    clearTint()
    painting.current = paintLogo(found)
    Promise.all(painting.current.map((animation) => animation.finished)).then(
      () => {
        if (hovered.current) enter()
      },
      () => {
        // O logo saiu da tela no meio da pintura.
      },
    )
  }

  // Antes da primeira pintura da tela: o logo pronto não pisca antes da tinta.
  useLayoutEffect(() => {
    if (painted || hidden) return
    painted = true
    paint()
  }, [hidden])

  return (
    <span
      ref={root}
      onPointerEnter={(event) => event.pointerType === 'mouse' && enter()}
      onPointerLeave={(event) => event.pointerType === 'mouse' && leave()}
      onClick={paint}
      className={cx('inline-flex items-center font-bold text-fg', SIZES[size].root)}
    >
      <span className="relative inline-flex">
        <span data-logo="drops" aria-hidden="true" className="pointer-events-none absolute inset-0">
          {LOGO_DROPS.map(({ x, size, end }) => (
            <span
              key={x}
              className="absolute rounded-full opacity-0"
              style={{
                inset: `${50 - size * 50}%`,
                backgroundColor: `color-mix(in oklab, var(--color-brand-end) ${end}%, var(--color-brand-start))`,
              }}
            />
          ))}
        </span>
        <span data-logo="mark" className="relative inline-flex">
          <LogoMark className={SIZES[size].mark} />
        </span>
      </span>
      <span className="relative">
        <span data-logo="name" className="inline-block">
          <LogoName />
        </span>
        <span data-logo="paint" aria-hidden="true" className="absolute inset-0 bg-brand bg-clip-text text-transparent opacity-0 **:text-transparent">
          <LogoName />
        </span>
      </span>
    </span>
  )
}
