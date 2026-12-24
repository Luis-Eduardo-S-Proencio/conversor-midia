import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { AppShell } from './AppShell'
import type { RouteHandle } from './route-handle'
import { PHONE_HOME } from '../../pages/home/home-layout'

function renderShell(initialPath = '/') {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { index: true, handle: { layout: 'root' } satisfies RouteHandle, element: <h1>Página inicial</h1> },
          {
            path: 'busca-propria',
            handle: { layout: 'root' } satisfies RouteHandle,
            element: <input aria-label="Pesquisa da página" data-search-shortcut="" />,
          },
          { path: 'imagens', handle: { layout: 'root' } satisfies RouteHandle, element: <h1>Imagens</h1> },
          { path: 'sobre', element: <h1>Sobre</h1> },
          { path: 'imagens/converter', handle: { layout: 'tool' } satisfies RouteHandle, element: <h1>Converter imagem</h1> },
          { path: 'editor', handle: { layout: 'editor' } satisfies RouteHandle, element: <h1>Editor</h1> },
        ],
      },
    ],
    { initialEntries: [initialPath] },
  )
  return { router, screenPromise: render(<RouterProvider router={router} />) }
}

const ALL_TABS = ['Início', 'Imagens', 'Vídeos', 'PDF e documentos', 'Áudio', 'Utilitários']

function linkNames(nav: { getByRole: (role: 'link') => { elements: () => Element[] } }): string[] {
  return nav
    .getByRole('link')
    .elements()
    .map((link) => link.getAttribute('aria-label') ?? '')
}

describe('AppShell no celular', () => {
  it('telas raiz: menu (☰) e marca no alto e seis abas embaixo, com a atual marcada', async () => {
    await page.viewport(390, 844)
    const { screenPromise } = renderShell('/imagens')
    const screen = await screenPromise
    const nav = screen.getByRole('navigation', { name: 'Principal' })

    await expect.element(screen.getByRole('banner').getByRole('button', { name: 'Menu' })).toBeVisible()
    await expect.element(screen.getByRole('banner').getByRole('link', { name: 'Moldak' })).toBeVisible()
    await expect.element(nav).toBeVisible()
    expect(linkNames(nav)).toEqual(ALL_TABS)
    await expect.element(nav.getByRole('link', { name: 'Imagens' })).toHaveAttribute('aria-current', 'page')
    await expect.element(nav.getByRole('link', { name: 'Início' })).not.toHaveAttribute('aria-current')
    // As abas ficam embaixo, coladas ao fim da tela.
    expect(Math.round(nav.element().getBoundingClientRect().bottom)).toBe(844)
  })

  it('no aparelho celular: uma barra de vidro só com ícones, "Todas" e as categorias, e a cápsula na da tela aberta', async () => {
    const matchMedia = window.matchMedia.bind(window)
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
      const list = matchMedia(query)
      return query === PHONE_HOME ? ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList) : list
    })
    await page.viewport(390, 844)
    const screen = await renderShell('/imagens').screenPromise
    const nav = screen.getByRole('navigation', { name: 'Principal' })

    await expect.element(nav.getByRole('link', { name: 'Imagens' })).toHaveAttribute('aria-current', 'page')
    // No alto, só o menu, a marca e o tema: a pesquisa fica no Início.
    const header = screen.getByRole('banner')
    await expect.element(header.getByRole('button', { name: 'Mudar para o tema claro' })).toBeVisible()
    expect(header.getByRole('button', { name: 'Pesquisar' }).elements()).toHaveLength(0)
    expect(linkNames(nav)).toEqual(['Todas as ferramentas', ...ALL_TABS.slice(1)])
    // Os nomes não aparecem: ficam para o leitor de tela.
    expect(nav.element().textContent).toBe('')
    // A barra fica solta: 62 px, com 12 px embaixo e 10 px de cada lado.
    const bar = nav.element().firstElementChild as HTMLElement
    const box = bar.getBoundingClientRect()
    expect([box.left, 390 - box.right, 844 - box.bottom, box.height].map(Math.round)).toEqual([10, 10, 12, 62])

    const middle = (element: Element) => {
      const { left, width } = element.getBoundingClientRect()
      return left + width / 2
    }
    const lens = bar.querySelector('.bar-lens') as HTMLElement
    const tab = (name: string) => nav.getByRole('link', { name }).element()
    expect(middle(lens)).toBeCloseTo(middle(tab('Imagens')), 0)
    // Só a aba aberta tem cor: o degradê dela.
    const paint = (name: string) => tab(name).querySelector('[data-shape]')?.getAttribute('stroke')
    expect(['Todas as ferramentas', ...ALL_TABS.slice(1)].map(paint)).toEqual(['currentColor', 'url(#bar-image)', 'currentColor', 'currentColor', 'currentColor', 'currentColor'])
    const stops = [...tab('Imagens').querySelectorAll('stop')].map((stop) => getComputedStyle(stop).stopColor)
    expect(new Set(stops).size).toBe(2)

    await nav.getByRole('link', { name: 'Todas as ferramentas' }).click()
    await expect.element(screen.getByRole('heading', { name: 'Página inicial' })).toBeVisible()
    await expect.element(nav.getByRole('link', { name: 'Todas as ferramentas' })).toHaveAttribute('aria-current', 'page')
    await expect.poll(() => Math.abs(middle(lens) - middle(tab('Todas as ferramentas')))).toBeLessThan(1)
    expect(paint('Imagens')).toBe('currentColor')
    expect(paint('Todas as ferramentas')).toBe('url(#bar-all)')
    vi.restoreAllMocks()
  })

  it('o menu abre pela esquerda, com Sobre, Termos e Privacidade no rodapé', async () => {
    await page.viewport(390, 844)
    const { screenPromise } = renderShell('/')
    const screen = await screenPromise

    await screen.getByRole('button', { name: 'Menu' }).click()
    const menu = screen.getByRole('dialog', { name: 'Menu' })
    await expect.element(menu).toBeVisible()
    await expect.element(menu.getByRole('link', { name: 'Sobre o Moldak' })).toHaveAttribute('href', '/sobre')
    await expect.element(menu.getByRole('link', { name: 'Termos de uso' })).toHaveAttribute('href', '/termos')
    await expect.element(menu.getByRole('link', { name: 'Política de privacidade' })).toHaveAttribute('href', '/privacidade')
    expect(menu.getByRole('link', { name: 'Licenças de código aberto' }).elements()).toHaveLength(0)
    expect(menu.getByText(/^Versão/).elements()).toHaveLength(0)

    await menu.getByRole('button', { name: 'Fechar menu' }).click()
    await expect.element(menu).not.toBeInTheDocument()
  })

  describe('Compartilhar app, no menu', () => {
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'share')
      vi.restoreAllMocks()
    })

    it('abre a folha do sistema com o endereço do app e fecha o menu', async () => {
      const share = vi.fn(() => Promise.resolve())
      Object.defineProperty(navigator, 'share', { value: share, configurable: true })
      await page.viewport(390, 844)
      const screen = await renderShell('/imagens').screenPromise

      await screen.getByRole('button', { name: 'Menu' }).click()
      await screen.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /^Compartilhar app/ }).click()

      expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'Moldak', url: `${window.location.origin}/` }))
      await expect.element(screen.getByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
    })

    it('sem a folha do sistema, copia o link e avisa', async () => {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
      const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
      await page.viewport(390, 844)
      const screen = await renderShell('/').screenPromise

      await screen.getByRole('button', { name: 'Menu' }).click()
      await screen.getByRole('button', { name: /^Compartilhar app/ }).click()

      expect(write).toHaveBeenCalledWith(`${window.location.origin}/`)
      await expect.element(screen.getByText('Link copiado.')).toBeVisible()
    })
  })

  it('o Sobre não tem as abas: só a barra com voltar da própria tela', async () => {
    await page.viewport(390, 844)
    const { screenPromise } = renderShell('/sobre')
    const screen = await screenPromise

    await expect.element(screen.getByRole('heading', { name: 'Sobre' })).toBeVisible()
    expect(screen.getByRole('navigation', { name: 'Principal' }).elements()).toHaveLength(0)
    expect(screen.getByRole('banner').elements()).toHaveLength(0)
  })

  it('a barra inferior não cobre o fim da página', async () => {
    await page.viewport(390, 844)
    const { screenPromise } = renderShell('/')
    const screen = await screenPromise
    const column = screen.getByRole('main').element().parentElement
    if (!column) throw new Error('coluna do conteúdo ausente')
    // O espaço reservado embaixo é a altura da barra (64 px), fora a área da barra de gestos.
    expect(Number.parseFloat(getComputedStyle(column).paddingBottom)).toBeGreaterThanOrEqual(64)
  })

  it('esconde as abas nas ferramentas (modo foco)', async () => {
    await page.viewport(390, 844)
    const { screenPromise } = renderShell('/imagens/converter')
    const screen = await screenPromise

    await expect.element(screen.getByRole('heading', { name: 'Converter imagem' })).toBeVisible()
    expect(screen.getByRole('navigation', { name: 'Principal' }).elements()).toHaveLength(0)
  })

  it('o editor é tela cheia, sem nenhuma barra do site', async () => {
    await page.viewport(1280, 800)
    const { screenPromise } = renderShell('/editor')
    const screen = await screenPromise

    await expect.element(screen.getByRole('heading', { name: 'Editor' })).toBeVisible()
    expect(screen.getByRole('navigation').elements()).toHaveLength(0)
    expect(screen.getByRole('banner').elements()).toHaveLength(0)
  })
})

describe('AppShell a partir de 768 px', () => {
  it('a navegação fica no cabeçalho, sem abas embaixo nem barra lateral', async () => {
    await page.viewport(1280, 800)
    const { screenPromise } = renderShell('/')
    const screen = await screenPromise
    const banner = screen.getByRole('banner')
    const nav = banner.getByRole('navigation', { name: 'Principal' })

    await expect.element(banner.getByRole('button', { name: 'Menu' })).toBeVisible()
    expect(linkNames(nav)).toEqual(ALL_TABS)
    await expect.element(nav.getByRole('link', { name: 'Início' })).toHaveAttribute('aria-current', 'page')
    // Uma navegação principal só por largura (a das abas fica escondida).
    expect(screen.getByRole('navigation', { name: 'Principal' }).elements()).toHaveLength(1)
    expect(nav.element().getBoundingClientRect().top).toBeLessThan(80)
    expect(screen.getByRole('complementary').elements()).toHaveLength(0)
  })

  it('no tablet, também no cabeçalho', async () => {
    await page.viewport(800, 1024)
    const { screenPromise } = renderShell('/imagens')
    const screen = await screenPromise
    const nav = screen.getByRole('banner').getByRole('navigation', { name: 'Principal' })
    await expect.element(nav.getByRole('link', { name: 'Imagens' })).toHaveAttribute('aria-current', 'page')
  })
})

describe('a pílula do cabeçalho', () => {
  const edges = (element: Element) => {
    const { left, right } = element.getBoundingClientRect()
    return { left, right }
  }

  async function renderNav() {
    await page.viewport(1440, 900)
    const { router, screenPromise } = renderShell('/')
    const screen = await screenPromise
    const nav = screen.getByRole('banner').getByRole('navigation', { name: 'Principal' })
    await expect.element(nav).toBeVisible()
    const capsule = nav.element().firstElementChild as HTMLElement
    const part = (name: string) => capsule.querySelector(`[data-pill="${name}"]`)!
    const freeze = (time: number) => {
      for (const name of ['right', 'left']) {
        for (const animation of part(name).getAnimations()) {
          animation.pause()
          animation.currentTime = time
        }
      }
      return { left: edges(part('left')).left, right: edges(part('right')).right }
    }
    const link = (name: string) => nav.getByRole('link', { name, exact: true }).element()
    return { router, capsule, freeze, link, part }
  }

  it('ao abrir a página, já está no lugar; ao trocar de aba, estica até a nova, solta a antiga e devolve o fundo à aba', async () => {
    const { router, capsule, freeze, link, part } = await renderNav()
    expect(capsule.dataset.moving).toBeUndefined()

    await router.navigate('/imagens')
    await vi.waitFor(() => expect(capsule.dataset.moving).toBe(''))
    const home = edges(link('Início'))
    const images = edges(link('Imagens'))

    const start = freeze(0)
    expect(start.left).toBeCloseTo(home.left, 0)
    expect(start.right).toBeCloseTo(home.right, 0)
    const stretched = freeze(0.42 * 480)
    expect(stretched.left).toBeCloseTo(home.left, 0)
    expect(stretched.right).toBeCloseTo(images.right, 0)
    const end = freeze(479.9)
    expect(end.left).toBeCloseTo(images.left, 0)
    expect(end.right).toBeCloseTo(images.right, 0)
    // Uma marca só: durante o movimento, a aba fica sem o fundo dela.
    expect(getComputedStyle(link('Imagens')).backgroundColor).toBe('rgba(0, 0, 0, 0)')

    for (const name of ['right', 'left']) for (const animation of part(name).getAnimations()) animation.play()
    await vi.waitFor(() => expect(capsule.dataset.moving).toBeUndefined())
    expect(getComputedStyle(link('Imagens')).backgroundColor).not.toBe('rgba(0, 0, 0, 0)')
  })

  it('uma troca no meio do movimento continua de onde a pílula está', async () => {
    const { router, capsule, freeze, link } = await renderNav()
    await router.navigate('/imagens')
    await vi.waitFor(() => expect(capsule.dataset.moving).toBe(''))
    const before = freeze(120)
    await router.navigate('/')
    await vi.waitFor(() => expect(link('Início').getAttribute('aria-current')).toBe('page'))
    const after = freeze(0)
    expect(after.left).toBeCloseTo(before.left, 0)
    expect(after.right).toBeCloseTo(before.right, 0)
  })

  it('com "reduzir movimento", só troca', async () => {
    const original = window.matchMedia.bind(window)
    const spy = vi.spyOn(window, 'matchMedia').mockImplementation((query) => (query.includes('reduced-motion') ? ({ matches: true } as MediaQueryList) : original(query)))
    const { router, capsule, link } = await renderNav()
    await router.navigate('/imagens')
    await vi.waitFor(() => expect(link('Imagens').getAttribute('aria-current')).toBe('page'))
    expect(capsule.dataset.moving).toBeUndefined()
    spy.mockRestore()
  })
})

describe('AppShell e foco', () => {
  it('oferece link para pular ao conteúdo', async () => {
    const { screenPromise } = renderShell('/')
    const screen = await screenPromise
    await expect.element(screen.getByRole('link', { name: 'Pular para o conteúdo' })).toHaveAttribute('href', '#conteudo')
  })

  it('leva o foco ao conteúdo ao trocar de página, mas não na primeira carga', async () => {
    const { router, screenPromise } = renderShell('/')
    const screen = await screenPromise
    const main = screen.getByRole('main')

    await expect.element(main).not.toHaveFocus()
    await router.navigate('/imagens')
    await expect.element(screen.getByRole('heading', { name: 'Imagens' })).toBeVisible()
    await expect.element(main).toHaveFocus()
  })
})

describe('AppShell e a pesquisa (Ctrl+Espaço)', () => {
  it('Ctrl+Espaço abre a pesquisa por cima, já no campo; a escolhida abre a ferramenta no lugar do painel', async () => {
    await page.viewport(1280, 800)
    const { router, screenPromise } = renderShell('/imagens')
    const screen = await screenPromise
    await expect.element(screen.getByRole('heading', { name: 'Imagens' })).toBeVisible()

    await userEvent.keyboard('{Control>}[Space]{/Control}')
    const dialog = screen.getByRole('dialog', { name: 'Pesquisar ferramentas' })
    await expect.element(dialog).toBeVisible()
    const field = dialog.getByRole('combobox', { name: 'Pesquisar ferramentas' })
    await expect.element(field).toHaveFocus()
    // Antes de digitar: as categorias, para ir direto.
    await expect.element(dialog.getByRole('group', { name: 'Categorias' })).toBeVisible()

    await userEvent.keyboard('converter imagem')
    // Nenhuma vem escolhida (↓ vai à primeira, e não à segunda): Enter abre a primeira.
    const converter = dialog.getByRole('group', { name: 'Imagens' }).getByRole('option', { name: /^Converter imagem/ })
    await expect.element(converter).toHaveAttribute('aria-selected', 'false')
    await userEvent.keyboard('{ArrowDown}')
    await expect.element(converter).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{ArrowUp}{ArrowDown}')
    await expect.element(converter).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{Enter}')

    await expect.element(screen.getByRole('heading', { name: 'Converter imagem' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/imagens/converter')
    // A ferramenta tomou o lugar da página de onde a pesquisa foi aberta: voltar não reabre nada.
    expect(router.state.historyAction).toBe('REPLACE')
    await expect.element(dialog).not.toBeInTheDocument()
  })

  it('o botão do cabeçalho abre a mesma pesquisa, e Esc fecha', async () => {
    await page.viewport(1280, 800)
    const screen = await renderShell('/imagens').screenPromise

    await screen.getByRole('banner').getByRole('button', { name: 'Pesquisar' }).click()
    const dialog = screen.getByRole('dialog', { name: 'Pesquisar ferramentas' })
    await expect.element(dialog).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(dialog).not.toBeInTheDocument()
  })

  it('não abre no editor nem onde a página tem a própria pesquisa', async () => {
    await page.viewport(1280, 800)
    const editor = await renderShell('/editor').screenPromise
    await expect.element(editor.getByRole('heading', { name: 'Editor' })).toBeVisible()
    await userEvent.keyboard('{Control>}[Space]{/Control}')
    expect(editor.getByRole('dialog').elements()).toHaveLength(0)
    await editor.unmount()

    const own = await renderShell('/busca-propria').screenPromise
    await expect.element(own.getByRole('textbox', { name: 'Pesquisa da página' })).toBeVisible()
    await userEvent.keyboard('{Control>}[Space]{/Control}')
    expect(own.getByRole('dialog').elements()).toHaveLength(0)
  })
})
