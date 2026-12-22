import type { CSSProperties } from 'react'
import { useLocation } from 'react-router'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { useMediaQuery } from '../ui/useMediaQuery'
import { BarIcon } from './BarIcon'
import { categoryOfPath, TAB_ITEMS } from './nav-items'
import { TransitionNavLink } from './TransitionLink'

/**
 * No celular (a mesma regra do Início): uma barra de vidro solta do fundo da tela, só com os ícones (22/12/2026,
 * escolhida pelo usuário entre várias). A da tela aberta fica no degradê dela, dentro de uma cápsula que desliza até
 * ela. A primeira, "Todas", leva ao Início. Os nomes ficam para o leitor de tela.
 */
function PhoneBar() {
  const { pathname } = useLocation()
  const category = categoryOfPath(pathname)
  const open = category || pathname === '/' ? TAB_ITEMS.findIndex((item) => item.category === category) : -1
  return (
    <div className="bar-glass pointer-events-auto mx-auto h-(--bar-h) max-w-xl [view-transition-name:phone-bar]">
      {open >= 0 && <span aria-hidden="true" className="bar-lens" style={{ '--bar-tab': open } as CSSProperties} />}
      <ul className="relative grid h-full grid-cols-6 px-2">
        {TAB_ITEMS.map((item) => (
          <li key={item.to}>
            <TransitionNavLink
              to={item.to}
              end={item.end}
              direction="tab"
              aria-label={item.category ? item.label : 'Todas as ferramentas'}
              className="pressable flex h-full items-center justify-center rounded-full text-bar-ink focus-visible:-outline-offset-6"
            >
              {({ isActive }) => <BarIcon category={item.category} active={isActive} />}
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
 * Barra de baixo, igual no navegador e no app instalado, acima da área da barra de gestos. No celular, a de vidro, solta
 * do fundo: em volta dela, o toque passa para o conteúdo. Com 768 px ou mais de largura (inclusive o celular deitado), a
 * navegação fica no cabeçalho.
 */
export function BottomNav() {
  const phone = useMediaQuery(PHONE_HOME)
  if (phone) {
    return (
      <nav
        aria-label="Principal"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 pr-[max(10px,env(safe-area-inset-right))] pb-[max(12px,env(safe-area-inset-bottom))] pl-[max(10px,env(safe-area-inset-left))] md:hidden"
      >
        <PhoneBar />
      </nav>
    )
  }
  return (
    <nav
      aria-label="Principal"
      className="glass-header fixed inset-x-0 bottom-0 z-20 border-t border-border pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] [view-transition-name:bottom-nav] md:hidden"
    >
      <Tabs />
    </nav>
  )
}
