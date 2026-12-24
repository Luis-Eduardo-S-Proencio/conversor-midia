import { Menu, Search } from 'lucide-react'
import { useState } from 'react'
import { useLocation } from 'react-router'
import { BRAND_PASSED, HOME_SEARCH_PASSED, PHONE_HOME, PHONE_UPRIGHT } from '../../pages/home/home-layout'
import { PaintedLogo } from '../brand/PaintedLogo'
import { controlLabel } from '../tool/shortcut-label'
import { IconButton } from '../ui/Button'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { overlaysOf } from '../ui/useBackDismiss'
import { useMediaQuery } from '../ui/useMediaQuery'
import { HeaderNav } from './HeaderNav'
import { MENU_STEP, MenuDrawer } from './MenuDrawer'
import { ThemeToggle } from './ThemeToggle'
import { useOpenSearch } from './search-palette-context'
import { TransitionLink } from './TransitionLink'
import { useScrolled } from './useScrolled'

/**
 * Cabeçalho das telas raiz (Início e categorias): o menu (☰) no canto esquerdo, a marca, a navegação principal
 * no meio (a partir de 768 px; no celular ela fica nas abas de baixo) e, à direita, a pesquisa, que abre o painel
 * de pesquisa (também pelo Ctrl+Espaço), e o tema. No Início do computador, a pesquisa daqui só aparece depois que a da
 * página passa por baixo do cabeçalho (23/12/2026); o lugar dela fica guardado, para nada mudar de posição. No celular, sem a pesquisa (22/12/2026, a pedido): lá, ela é o campo do
 * Início. Com o celular em pé, a marca fica no meio; no Início dele, só aparece depois que a grande da página
 * (`PhoneBrand`) passa por baixo do cabeçalho (23/12/2026, a pedido). No computador, tudo de vidro sobre a luz do fundo, no Início (23/12/2026) e nas categorias (24/12/2026). A página atual fica numa pílula com o ponto na cor da categoria (`HeaderNav`). Ganha fundo
 * translúcido só depois que a página rola, e fica parado na troca de página (view-transition-name próprio).
 */
export function AppHeader() {
  const scrolled = useScrolled()
  const openSearch = useOpenSearch()
  const phone = useMediaQuery(PHONE_HOME)
  const upright = useMediaQuery(PHONE_UPRIGHT)
  const brandPassed = useScrolled(BRAND_PASSED)
  const searchPassed = useScrolled(HOME_SEARCH_PASSED)
  const { pathname, state } = useLocation()
  // As telas raiz do computador também ficam sobre a luz do fundo: a navegação e a pesquisa são de vidro.
  const desktop = !phone
  const searchHidden = desktop && pathname === '/' && !searchPassed
  // Começa aberto quando a pessoa volta de uma página que abriu pelo menu.
  const [menuOpen, setMenuOpen] = useState(() => overlaysOf(state).includes(MENU_STEP))
  const brandHidden = upright && pathname === '/' && !brandPassed

  return (
    <header
      data-scrolled={scrolled || undefined}
      className={cx(
        'sticky top-0 z-20 border-b border-transparent pt-[env(safe-area-inset-top)] transition-[background-color,border-color] duration-(--dur-2) [view-transition-name:app-header] [--header-glass:var(--ambient-header)] data-scrolled:glass-header',
        // O vidro deixa passar a cor do fundo, sem a borda; sobre ela, os ícones vão no texto principal.
        desktop && '[--color-fg-muted:var(--ambient-text-2)] [--color-fg-subtle:var(--ambient-text-3)]',
      )}
    >
      {/* Na largura do conteúdo (Container): o menu fica no canto superior esquerdo e o ícone, de 20 px num botão de 44,
          alinha com a margem das páginas. Em 1440 px ou mais, na largura toda, ele ficava 72 px para fora do conteúdo. */}
      <div className="relative mx-auto flex h-(--header-h) w-full max-w-[calc(var(--container-page)+2*var(--gutter))] items-center gap-1 px-(--gutter)">
        <IconButton icon={Menu} label="Menu" tooltipAlign="start" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)} className="-ml-3 text-fg!" />
        <TransitionLink to="/" direction="tab" inert={brandHidden} className={cx('pressable flex h-11 shrink-0 items-center rounded-md px-1', upright && 'absolute left-1/2 -translate-x-1/2')}>
          <span className={cx('flex transition-[opacity,translate] duration-(--dur-2) ease-out', brandHidden && 'translate-y-2 opacity-0')}>
            <PaintedLogo hidden={brandHidden} />
          </span>
        </TransitionLink>
        <HeaderNav desktop={desktop} />
        {!phone && (
          <div className={cx('ml-auto flex items-center md:ml-0 lg:ml-auto', searchHidden && 'invisible')}>
            <IconButton icon={Search} label="Pesquisar" shortcut={`${controlLabel()}+Espaço`} tooltipAlign="end" aria-haspopup="dialog" onClick={openSearch} className="text-fg! lg:hidden" />
            <button
              type="button"
              aria-haspopup="dialog"
              aria-keyshortcuts="Control+Space"
              onClick={openSearch}
              className="pressable hidden h-10 w-36 shrink-0 items-center gap-2.5 rounded-full border border-border-strong pr-1.5 pl-3.5 text-sm text-fg-subtle transition-colors duration-(--dur-2) hover:border-stroke hover:text-fg-muted bg-(--ambient-field) lg:flex xl:w-60"
            >
              <Icon icon={Search} size="sm" />
              <span className="flex-1 text-left">Pesquisar</span>
              {/* Entre 1024 e 1280 px, a tecla não cabe ao lado da navegação (o campo do Início continua a mostrá-la). */}
              <span aria-hidden="true" className="kbd max-xl:hidden">
                {controlLabel()} Espaço
              </span>
            </button>
          </div>
        )}
        <ThemeToggle className={cx('-mr-3', 'text-fg!', phone && 'ml-auto md:ml-0')} />
      </div>
      <MenuDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />
    </header>
  )
}
