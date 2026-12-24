import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { CATEGORIES, type Category } from '../../app/tool-catalog'

const CATEGORY_IDS: readonly Category[] = CATEGORIES.map(({ id }) => id)

const isCategory = (value: string | undefined): value is Category => CATEGORY_IDS.some((id) => id === value)

/** A luz do fundo: uma camada por categoria, já pintada; a troca é só de opacidade, para não pesar no celular. */
export function AmbientLight({ categories, lit }: { categories: readonly Category[]; lit: Category }) {
  return (
    <div aria-hidden="true" className="ambient">
      {categories.map((id) => (
        <span
          key={id}
          data-ambient={id}
          data-lit={id === lit || undefined}
          className="ambient-light"
          style={{ '--ambient-start': `var(--bar-${id}-start)`, '--ambient-end': `var(--bar-${id}-end)` } as CSSProperties}
        />
      ))}
    </div>
  )
}

interface PhoneStageProps {
  /** A categoria da página. Sem ela (o Início), a cor é a do painel que está no meio da tela. */
  category?: Category
  children: ReactNode
}

/**
 * O fundo das telas raiz do celular (23/12/2026, escolhido pelo usuário entre seis, para combinar com a barra de vidro):
 * a luz da categoria, nas duas cores da aba dela na barra, parada atrás do conteúdo. No Início, muda com a rolagem.
 */
export function PhoneStage({ category, children }: PhoneStageProps) {
  const stage = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState<Category>('image')
  const lit = category ?? inView

  useEffect(() => {
    if (category || !stage.current) return
    // Uma linha no meio da tela: o painel que passa por ela dá a cor; entre dois, fica a do anterior.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          const tone = target instanceof HTMLElement ? target.dataset['tone'] : undefined
          if (isIntersecting && isCategory(tone)) setInView(tone)
        }
      },
      { rootMargin: '-50% 0px' },
    )
    for (const panel of stage.current.querySelectorAll('section[data-tone]')) observer.observe(panel)
    return () => observer.disconnect()
  }, [category])

  return (
    <div ref={stage} className="ambient-stage">
      <AmbientLight categories={category ? [category] : CATEGORY_IDS} lit={lit} />
      {children}
    </div>
  )
}
