import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { cx } from '../ui/cx'

interface StickyStageProps {
  className?: string
  children: ReactNode
}

/**
 * A prévia que as opções mudam. Até 1024 px (celular e tablet, onde as opções ficam embaixo dela), fica presa logo
 * abaixo da barra enquanto a pessoa rola até as opções: mexer numa opção e ver o efeito sem rolar de volta. A partir
 * de 1024 px, as opções ficam ao lado, e ela volta ao fluxo normal. Em tela baixa (o celular deitado) também: presa, ela
 * e as barras tomavam a tela inteira, e não sobrava lugar para as opções.
 *
 * Só funciona se o elemento pai dela continuar até as opções (o `sticky` não sai do pai): nas telas das ferramentas,
 * as caixas entre ela e a grade da página usam `max-lg:contents`.
 *
 * Presa, ela cobre o alto da tela: a altura vai para `--stage-h`, que o `scroll-padding-top` da página soma à da
 * barra, para o campo focado pelo teclado nunca parar escondido atrás dela (WCAG 2.4.11). Dentro dela, a prévia
 * limita a altura por `--preview-max-h` (a de fora vale no computador).
 */
export function StickyStage({ className, children }: StickyStageProps) {
  const stage = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = stage.current
    if (!element) return
    const root = document.documentElement
    const update = () => root.style.setProperty('--stage-h', getComputedStyle(element).position === 'sticky' ? `${element.offsetHeight}px` : '0px')
    update()
    // A altura muda com o conteúdo (outra foto, a prévia pronta) e com a largura (a partir de 1024 px ela sai do alto).
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--stage-h')
    }
  }, [])

  return (
    <div
      ref={stage}
      data-sticky-stage=""
      className={cx(
        'min-w-0 max-lg:sticky max-lg:top-[calc(var(--header-h)+env(safe-area-inset-top))] max-lg:z-10 max-lg:-mx-(--gutter) max-lg:border-b max-lg:border-border max-lg:bg-bg max-lg:px-(--gutter) max-lg:pt-2 max-lg:pb-3 max-lg:[--preview-max-h:30dvh] max-lg:[--preview-min-h:7rem] max-lg:[--tile-h:8.5rem]',
        'short:max-lg:static',
        className,
      )}
    >
      {children}
    </div>
  )
}
