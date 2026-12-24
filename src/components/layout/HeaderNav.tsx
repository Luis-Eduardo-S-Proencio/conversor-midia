import { useRef } from 'react'
import { cx } from '../ui/cx'
import { TAB_ITEMS } from './nav-items'
import { TransitionNavLink } from './TransitionLink'
import { useStretchingPill } from './useStretchingPill'

/**
 * Navegação principal no cabeçalho, a partir de 768 px. A página atual fica numa pílula, com o ponto na cor da
 * categoria. No computador e no tablet, ao trocar de aba, a pílula se estica até a nova e solta a antiga (24/12/2026,
 * escolhida pelo usuário entre sete; `useStretchingPill`). Tem view-transition-name próprio, para a troca de página não
 * esmaecer a pílula por cima do movimento (base.css).
 */
export function HeaderNav({ desktop }: { desktop: boolean }) {
  const capsuleRef = useRef<HTMLDivElement>(null)
  useStretchingPill(capsuleRef, desktop)

  return (
    // A partir de 1024 px, no meio exato da página, em todas as telas; antes disso não cabe, e fica entre a marca e os botões.
    <nav aria-label="Principal" className="mx-auto hidden min-w-0 [view-transition-name:header-nav] md:block lg:absolute lg:left-1/2 lg:-translate-x-1/2">
      <div ref={capsuleRef} className={cx('group/nav relative rounded-full border p-1', desktop ? 'glass-rim bg-(--ambient-field) [--rim:1px]' : 'border-border bg-bg-subtle/80')}>
        {/* A pílula em movimento: a peça de fora dá a borda direita, e a de dentro, a esquerda. Só aparece durante a troca. */}
        <span aria-hidden="true" data-pill="track" className="pointer-events-none invisible absolute inset-1 overflow-hidden rounded-full group-data-moving/nav:visible">
          <span data-pill="right" className="absolute inset-0 overflow-hidden rounded-r-full">
            <span data-pill="left" className="absolute inset-0 rounded-l-full bg-(--ambient-lens)" />
          </span>
        </span>
        <ul className="relative flex items-center gap-0.5">
          {TAB_ITEMS.map((item) => (
            <li key={item.to}>
              <TransitionNavLink
                to={item.to}
                end={item.end}
                direction="tab"
                aria-label={item.label}
                data-tone={item.category}
                className={cx(
                  // No toque, a área passa da cápsula (48 px), sem mudar o desenho.
                  "group flex h-9 items-center gap-2 rounded-full px-3 text-sm font-medium whitespace-nowrap text-fg-muted duration-(--dur-2) hover:text-fg aria-[current=page]:text-fg pointer-coarse:relative pointer-coarse:h-10 pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-1 pointer-coarse:before:content-[''] lg:px-3.5 forced-colors:aria-[current=page]:underline",
                  // O fundo não esmaece no computador: ele dá lugar à pílula em movimento, no mesmo quadro.
                  desktop
                    ? 'transition-[color] aria-[current=page]:bg-(--ambient-lens) group-data-moving/nav:bg-transparent!'
                    : 'transition-colors aria-[current=page]:bg-surface-3 aria-[current=page]:shadow-1',
                )}
              >
                {/* O ponto na cor da categoria: aceso na página atual, esboçado sob o ponteiro. */}
                {item.category && (
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full bg-tone opacity-0 transition-[opacity,scale] duration-(--dur-2) group-hover:opacity-50 group-aria-[current=page]:scale-125 group-aria-[current=page]:opacity-100 max-lg:hidden"
                  />
                )}
                {/* Os nomes inteiros só a partir de 1280 px: em 1024, "PDF e documentos" empurrava Utilitários para baixo do tema. */}
                <span className="xl:hidden">{item.short}</span>
                <span className="max-xl:hidden">{item.label}</span>
              </TransitionNavLink>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}
