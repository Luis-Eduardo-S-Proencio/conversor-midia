import { useLayoutEffect, useRef } from 'react'
import { LogoMark, LogoName } from './Logo'
import { LOGO_DROPS, paintLogo } from './logo-ink'

/** Se o logo já foi pintado desde que o site abriu: ir de uma tela a outra não o pinta de novo. */
let painted = false

/**
 * A assinatura do cabeçalho, pintada com tinta uma vez, ao abrir o site, e de novo ao passar o mouse ou tocar nela.
 * Com "reduzir movimento", fica parada.
 */
export function PaintedLogo() {
  const root = useRef<HTMLSpanElement>(null)
  const running = useRef<Animation[]>([])

  const paint = () => {
    // Passar o mouse de novo no meio não recomeça a pintura.
    if (running.current.some((animation) => animation.playState === 'running')) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const part = (name: string) => root.current?.querySelector(`[data-logo="${name}"]`)
    const mark = part('mark')?.firstElementChild
    const name = part('name')
    const brush = part('paint')
    if (!mark || !name || !brush) return
    running.current = paintLogo({ mark, drops: [...(part('drops')?.children ?? [])], name, paint: brush })
  }

  // Antes da primeira pintura da tela: o logo pronto não pisca antes da tinta.
  useLayoutEffect(() => {
    if (painted) return
    painted = true
    paint()
  }, [])

  return (
    <span
      ref={root}
      onPointerEnter={(event) => event.pointerType === 'mouse' && paint()}
      onPointerDown={(event) => event.pointerType !== 'mouse' && paint()}
      className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-fg"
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
          <LogoMark className="size-8" />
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
