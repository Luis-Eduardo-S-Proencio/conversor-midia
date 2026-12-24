import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { cx } from '../ui/cx'

interface ActionBarProps {
  className?: string
  children: ReactNode
}

/**
 * Ação principal de uma ferramenta. No celular fica fixa no rodapé, ao alcance do polegar;
 * a rota da ferramenta deve declarar `handle: { editor: true }`.
 * A partir de 768 px volta ao fluxo normal da página.
 *
 * Fixa, ela cobre o fim da tela: a altura dela vai para `--action-bar-h`, que o `scroll-padding-bottom` da página
 * usa para o campo focado pelo teclado nunca parar escondido atrás dela (WCAG 2.4.11).
 */
export function ActionBar({ className, children }: ActionBarProps) {
  const bar = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = bar.current
    if (!element) return
    const root = document.documentElement
    const update = () => root.style.setProperty('--action-bar-h', getComputedStyle(element).position === 'sticky' ? `${element.offsetHeight}px` : '0px')
    update()
    // A altura muda com o conteúdo (progresso, baixar) e com a largura (a partir de 768 px a barra sai do rodapé).
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--action-bar-h')
    }
  }, [])

  return (
    <div
      ref={bar}
      data-action-bar=""
      className={cx(
        'sticky bottom-0 z-20 -mx-(--gutter) grid gap-2 border-t border-border bg-surface-1 px-(--gutter) pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]',
        // Celular deitado: a barra mais baixa deixa mais tela para as opções.
        'short:max-md:pt-2 short:max-md:pb-[max(0.5rem,env(safe-area-inset-bottom))]',
        'md:static md:mx-0 md:border-t-0 md:bg-transparent md:p-0',
        className,
      )}
    >
      {children}
    </div>
  )
}
