import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, ScrollRestoration, useLocation, useMatches } from 'react-router'
import { rememberTool } from '../../app/recent-tools'
import { toolByPath } from '../../app/tool-catalog'
import { isSearchShortcut } from '../tool/shortcut-label'
import { cx } from '../ui/cx'
import { ToastProvider } from '../ui/Toast'
import { AppHeader } from './AppHeader'
import { BottomNav } from './BottomNav'
import { categoryOfPath } from './nav-items'
import { NavigationProgress } from './NavigationProgress'
import { layoutOf } from './route-handle'
import { SearchPalette } from './SearchPalette'
import { SearchPaletteContext } from './search-palette-context'
import { UpdateNotice } from './UpdateNotice'

function SkipLink() {
  return (
    <a
      href="#conteudo"
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-surface-2 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-fg"
    >
      Pular para o conteúdo
    </a>
  )
}

/** Digitando num campo, "/" é texto: não abre a pesquisa. */
function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
}

/**
 * Ctrl+Espaço (Control também no Mac) ou "/" abrem o painel de pesquisa, menos nos editores (as teclas lá são da
 * edição), com um painel já aberto, e onde a página tem a própria pesquisa (o Início: o atalho leva o foco a ela).
 */
function useSearchShortcut(enabled: boolean, openSearch: () => void) {
  useEffect(() => {
    if (!enabled) return
    function handleKey(event: KeyboardEvent) {
      const palette = isSearchShortcut(event)
      const slash = event.key === '/' && !isTyping(event.target)
      if (!palette && !slash) return
      if (document.querySelector('[data-search-shortcut], dialog[open]')) return
      event.preventDefault()
      openSearch()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [enabled, openSearch])
}

/**
 * Estrutura comum a todas as telas, conforme o layout da rota (`handle.layout`):
 * - telas raiz (Início e categorias): cabeçalho com o menu (☰), a marca, a navegação e a pesquisa; no celular,
 *   abas embaixo; a partir de 768 px, a navegação fica no próprio cabeçalho;
 * - telas internas (ferramentas, Sobre): só a barra superior da própria tela (TopAppBar), com voltar;
 * - editor: tela cheia, sem nenhuma barra do site.
 * O tom (a cor da categoria) vem do endereço: dentro de "/imagens" tudo o que usa o acento fica violeta.
 * Ao trocar de página, o foco vai para o conteúdo principal, para o leitor de tela não ficar no menu.
 */
export function AppShell() {
  const { pathname, hash } = useLocation()
  const layout = layoutOf(useMatches().map((match) => match.handle))
  const mainRef = useRef<HTMLElement>(null)
  const previousLocation = useRef(pathname + hash)
  const [searchOpen, setSearchOpen] = useState(false)
  const openSearch = useCallback(() => setSearchOpen(true), [])
  useSearchShortcut(layout !== 'editor', openSearch)

  useEffect(() => {
    // Comparar com o endereço anterior evita mover o foco na primeira carga (inclusive no StrictMode).
    const location = pathname + hash
    if (previousLocation.current === location) return
    previousLocation.current = location
    // Com âncora (#secao), o foco vai para a seção pedida; senão, para o início do conteúdo.
    const anchorTarget = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null
    const isFocusable = anchorTarget !== null && (anchorTarget.tabIndex >= 0 || anchorTarget.hasAttribute('tabindex'))
    if (anchorTarget && isFocusable) {
      anchorTarget.focus()
    } else {
      mainRef.current?.focus({ preventScroll: true })
    }
  }, [pathname, hash])

  // Ferramentas abertas viram atalhos do Início (só o nome delas, neste aparelho).
  useEffect(() => {
    const tool = toolByPath(pathname)
    if (tool) rememberTool(tool.id)
  }, [pathname])

  const root = layout === 'root'
  return (
    <div
      data-tone={categoryOfPath(pathname)}
      className={cx(
        'min-h-dvh',
        // Avisos acima da barra inferior do celular, quando ela aparece.
        root && 'max-md:[--toast-lift:var(--bottomnav-h)]',
      )}
    >
      <SearchPaletteContext value={openSearch}>
        <ToastProvider>
          <SkipLink />
          <NavigationProgress />
          <div
            className={cx(
              'flex min-h-dvh min-w-0 flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]',
              root && 'max-md:pb-[calc(var(--bottomnav-h)+env(safe-area-inset-bottom))]',
            )}
          >
            {root && <AppHeader />}
            {root && <UpdateNotice />}
            <main id="conteudo" ref={mainRef} tabIndex={-1} className="flex-1 focus:outline-none">
              <Outlet />
            </main>
          </div>
          {root && <BottomNav />}
          <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
          <ScrollRestoration />
        </ToastProvider>
      </SearchPaletteContext>
    </div>
  )
}
