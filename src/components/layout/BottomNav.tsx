import { LayoutGrid } from 'lucide-react'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { useMediaQuery } from '../ui/useMediaQuery'
import { TAB_ITEMS } from './nav-items'
import { TransitionNavLink } from './TransitionLink'

/**
 * No celular (a mesma regra do Início): as seis opções dentro de uma moldura, o ícone na cor da categoria em cima do
 * nome, e a da tela aberta marcada em grafite, sem o roxo (22/12/2026, a pedido). A primeira, "Todas", leva ao Início. As colunas são iguais e só
 * crescem quando o nome não cabe ("Utilitários" em 320 px).
 */
function PhoneBar() {
  return (
    <div className="mx-auto h-(--bottomnav-h) max-w-xl px-1 py-0.75">
      <ul className="grid h-full grid-cols-[repeat(6,minmax(max-content,1fr))] rounded-md border border-border bg-surface-1 p-0.5">
        {TAB_ITEMS.map((item) => (
          <li key={item.to}>
            <TransitionNavLink
              to={item.to}
              end={item.end}
              direction="tab"
              aria-label={item.category ? item.label : 'Todas as ferramentas'}
              data-tone={item.category}
              className="pressable flex h-full flex-col items-center justify-center gap-1 rounded-sm border border-transparent px-0.5 text-nav font-semibold text-fg-muted focus-visible:-outline-offset-2 aria-[current=page]:border-border-strong aria-[current=page]:bg-surface-3 aria-[current=page]:text-fg aria-[current=page]:shadow-1 forced-colors:aria-[current=page]:underline"
            >
              <Icon icon={item.category ? item.icon : LayoutGrid} className={item.category && 'text-tone-fill'} />
              {item.category ? item.short : 'Todas'}
            </TransitionNavLink>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Abas da janela estreita no computador: Início e as categorias. A aba ativa fica com o ícone preenchido na cor da
 * categoria, um traço dela no alto e o nome em branco.
 */
function Tabs() {
  return (
    <ul className="mx-auto grid h-(--bottomnav-h) max-w-xl grid-cols-6">
      {TAB_ITEMS.map((item) => (
        <li key={item.to}>
          <TransitionNavLink
            to={item.to}
            end={item.end}
            direction="tab"
            aria-label={item.label}
            data-tone={item.category}
            className="pressable group relative flex h-full flex-col items-center justify-center gap-1 text-nav font-medium text-fg-subtle focus-visible:-outline-offset-4 aria-[current=page]:text-fg forced-colors:aria-[current=page]:underline"
          >
            {({ isActive }) => (
              <>
                <span
                  aria-hidden="true"
                  className={cx('absolute top-0 h-0.5 w-6 rounded-full bg-tone transition-[opacity,scale] duration-(--dur-2)', isActive ? 'opacity-100' : 'scale-x-50 opacity-0')}
                />
                <Icon icon={item.icon} filled={isActive} className={cx('transition-colors duration-(--dur-2)', isActive && 'text-tone')} />
                {item.short}
              </>
            )}
          </TransitionNavLink>
        </li>
      ))}
    </ul>
  )
}

/**
 * Barra de baixo do celular, igual no navegador e no app instalado: 64 px mais a área da barra de gestos. Com 768 px
 * ou mais de largura (inclusive o celular deitado), a navegação fica no cabeçalho.
 */
export function BottomNav() {
  const phone = useMediaQuery(PHONE_HOME)
  return (
    <nav
      aria-label="Principal"
      className="glass-header fixed inset-x-0 bottom-0 z-20 border-t border-border pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] [view-transition-name:bottom-nav] md:hidden"
    >
      {phone ? <PhoneBar /> : <Tabs />}
    </nav>
  )
}
