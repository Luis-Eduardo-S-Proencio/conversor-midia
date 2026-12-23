import { Menu, Search } from 'lucide-react'
import { useState } from 'react'
import { useLocation } from 'react-router'
import { BRAND_PASSED, PHONE_HOME, PHONE_UPRIGHT } from '../../pages/home/home-layout'
import { PaintedLogo } from '../brand/PaintedLogo'
import { controlLabel } from '../tool/shortcut-label'
import { IconButton } from '../ui/Button'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { overlaysOf } from '../ui/useBackDismiss'
import { useMediaQuery } from '../ui/useMediaQuery'
import { MENU_STEP, MenuDrawer } from './MenuDrawer'
import { ThemeToggle } from './ThemeToggle'
import { TAB_ITEMS } from './nav-items'
import { useOpenSearch } from './search-palette-context'
import { TransitionLink, TransitionNavLink } from './TransitionLink'
import { useScrolled } from './useScrolled'

/**
 * Cabeçalho das telas raiz (Início e categorias): o menu (☰) no canto esquerdo, a marca, a navegação principal
 * no meio (a partir de 768 px; no celular ela fica nas abas de baixo) e, à direita, o tema e a pesquisa, que abre o painel
 * de pesquisa (também pelo Ctrl+Espaço). No celular, sem a pesquisa (22/12/2026, a pedido): lá, ela é o campo do
 * Início. Com o celular em pé, a marca fica no meio; no Início dele, só aparece depois que a grande da página
 * (`PhoneBrand`) passa por baixo do cabeçalho (23/12/2026, a pedido). A página atual fica numa pílula com o ponto na cor da categoria. Ganha fundo
 * translúcido e borda só depois que a página rola, e fica parado na troca de página (view-transition-name próprio).
 */
export function AppHeader() {
  const scrolled = useScrolled()
  const openSearch = useOpenSearch()
  const phone = useMediaQuery(PHONE_HOME)
  const upright = useMediaQuery(PHONE_UPRIGHT)
  const brandPassed = useScrolled(BRAND_PASSED)
  const { pathname, state } = useLocation()
  // Começa aberto quando a pessoa volta de uma página que abriu pelo menu.
  const [menuOpen, setMenuOpen] = useState(() => overlaysOf(state).includes(MENU_STEP))
  const brandHidden = upright && pathname === '/' && !brandPassed

  return (
    <header
      data-scrolled={scrolled || undefined}
      className={cx(
        'sticky top-0 z-20 border-b border-transparent pt-[env(safe-area-inset-top)] transition-[background-color,border-color] duration-(--dur-2) [view-transition-name:app-header] data-scrolled:glass-header',
        // No celular, o vidro deixa passar a cor do fundo (PhoneStage), sem a borda; sobre ela, os ícones vão no texto principal.
        phone ? '[--header-glass:var(--ambient-header)]' : 'data-scrolled:border-border',
      )}
    >
      {/* Na largura do conteúdo (Container): o menu fica no canto superior esquerdo e o ícone, de 20 px num botão de 44,
          alinha com a margem das páginas. Em 1440 px ou mais, na largura toda, ele ficava 72 px para fora do conteúdo. */}
      <div className="relative mx-auto flex h-(--header-h) w-full max-w-[calc(var(--container-page)+2*var(--gutter))] items-center gap-1 px-(--gutter)">
        <IconButton icon={Menu} label="Menu" tooltipAlign="start" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)} className={cx('-ml-3', phone && 'text-fg!')} />
        <TransitionLink to="/" direction="tab" inert={brandHidden} className={cx('pressable flex h-11 shrink-0 items-center rounded-md px-1', upright && 'absolute left-1/2 -translate-x-1/2')}>
          <span className={cx('flex transition-[opacity,translate] duration-(--dur-2) ease-out', brandHidden && 'translate-y-2 opacity-0')}>
            <PaintedLogo hidden={brandHidden} />
          </span>
        </TransitionLink>
        <nav aria-label="Principal" className="mx-auto hidden min-w-0 md:block">
          <ul className="flex items-center gap-0.5 rounded-full border border-border bg-bg-subtle/80 p-1">
            {TAB_ITEMS.map((item) => (
              <li key={item.to}>
                <TransitionNavLink
                  to={item.to}
                  end={item.end}
                  direction="tab"
                  aria-label={item.label}
                  data-tone={item.category}
                  className="group flex h-9 items-center gap-2 rounded-full px-3 text-sm font-medium whitespace-nowrap text-fg-muted transition-colors duration-(--dur-2) hover:text-fg aria-[current=page]:bg-surface-3 aria-[current=page]:text-fg aria-[current=page]:shadow-1 pointer-coarse:h-10 lg:px-3.5 forced-colors:aria-[current=page]:underline"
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
        </nav>
        <ThemeToggle className={cx('ml-auto md:ml-0', phone ? '-mr-3 text-fg!' : 'lg:mr-1')} />
        {!phone && (
          <>
            <IconButton icon={Search} label="Pesquisar" shortcut={`${controlLabel()}+Espaço`} tooltipAlign="end" aria-haspopup="dialog" onClick={openSearch} className="-mr-3 lg:hidden" />
            <button
              type="button"
              aria-haspopup="dialog"
              aria-keyshortcuts="Control+Space"
              onClick={openSearch}
              className="pressable hidden h-10 w-48 shrink-0 items-center gap-2.5 rounded-full border border-border-strong bg-surface-1 pr-1.5 pl-3.5 text-sm text-fg-subtle transition-colors duration-(--dur-2) hover:border-stroke hover:text-fg-muted lg:flex xl:w-64"
            >
              <Icon icon={Search} size="sm" />
              <span className="flex-1 text-left">Pesquisar</span>
              {/* Entre 1024 e 1280 px, a tecla não cabe ao lado da navegação (o campo do Início continua a mostrá-la). */}
              <span aria-hidden="true" className="kbd max-xl:hidden">
                {controlLabel()} Espaço
              </span>
            </button>
          </>
        )}
      </div>
      <MenuDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />
    </header>
  )
}
