import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { currentTheme, setTheme } from '../../app/theme'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { AppShell } from './AppShell'
import type { RouteHandle } from './route-handle'

/** O navegador dos testes tem mouse: só a regra do celular responde "sim". */
function pretendPhone() {
  const matchMedia = window.matchMedia.bind(window)
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    const list = matchMedia(query)
    return query === PHONE_HOME ? ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList) : list
  })
}

async function openMenu(top = 0) {
  const router = createMemoryRouter([
    {
      path: '/',
      element: <AppShell />,
      children: [
        { index: true, handle: { layout: 'root' } satisfies RouteHandle, element: <h1>Página inicial</h1> },
        { path: 'termos', element: <h1>Termos</h1> },
      ],
    },
  ])
  const screen = await render(<RouterProvider router={router} />)
  await screen.getByRole('button', { name: 'Menu' }).click()
  const menu = screen.getByRole('dialog', { name: 'Menu' })
  await expect.element(menu).toBeVisible()
  // A entrada desliza 24 px: as medidas esperam ela terminar.
  await expect.poll(() => menu.element().firstElementChild?.getBoundingClientRect().top).toBe(top)
  return { screen, menu, router }
}

describe('O menu na gaveta do computador', () => {
  afterEach(() => {
    setTheme('dark')
    localStorage.clear()
  })

  it('é um cartão solto das bordas, com o tema em uma pílula e sem nome cortado', async () => {
    await page.viewport(1280, 800)
    const { menu } = await openMenu(12)
    await expect.poll(() => menu.element().firstElementChild?.getBoundingClientRect().left).toBe(12)
    const box = menu.element().getBoundingClientRect()
    expect([box.left, box.top, box.bottom, box.width]).toEqual([12, 12, 788, 328])
    const panel = menu.element().firstElementChild as HTMLElement
    expect(panel.scrollHeight).toBe(panel.clientHeight)

    const links = menu.getByRole('link').elements()
    expect(links.map((link) => link.textContent)).toEqual(['Sobre', 'Termos', 'Privacidade'])
    expect(new Set(links.map((link) => Math.round(link.getBoundingClientRect().top))).size).toBe(1)

    const light = menu.getByRole('radiogroup', { name: 'Tema' }).getByRole('radio', { name: 'Claro' })
    await light.click()
    await expect.element(light).toHaveAttribute('aria-checked', 'true')
    expect(currentTheme()).toBe('light')
    const thumb = menu.getByRole('radiogroup', { name: 'Tema' }).element().firstElementChild as HTMLElement
    await expect.poll(() => Math.abs(thumb.getBoundingClientRect().left - light.element().getBoundingClientRect().left)).toBeLessThan(1)
  })

  it('em janela baixa, o conteúdo rola dentro do cartão', async () => {
    await page.viewport(1280, 360)
    const { menu } = await openMenu(12)
    const panel = menu.element().firstElementChild as HTMLElement
    expect(panel.scrollHeight).toBeGreaterThan(panel.clientHeight)
    expect(panel.scrollWidth).toBe(panel.clientWidth)
  })

  it('voltar de uma página aberta por ele o reabre', async () => {
    await page.viewport(1280, 800)
    const { screen, menu, router } = await openMenu(12)
    await menu.getByRole('link', { name: 'Termos de uso' }).click()
    await expect.element(screen.getByRole('heading', { name: 'Termos' })).toBeVisible()
    await router.navigate(-1)
    await expect.element(screen.getByRole('dialog', { name: 'Menu' })).toBeVisible()
    // O teste seguinte muda o tamanho da janela, o que derruba a transição de página ainda em curso.
    await expect.poll(() => document.documentElement.matches(':active-view-transition')).toBe(false)
  })
})

describe('O menu no celular', () => {
  beforeEach(pretendPhone)
  afterEach(() => {
    vi.restoreAllMocks()
    setTheme('dark')
    localStorage.clear()
  })

  it('ocupa a tela inteira, com Sobre, Termos e Privacidade em uma linha no fim dela', async () => {
    await page.viewport(412, 860)
    const { menu } = await openMenu()
    const box = menu.element().getBoundingClientRect()
    expect([box.left, box.top, box.width, box.height]).toEqual([0, 0, 412, 860])

    const links = ['Sobre o Moldak', 'Termos de uso', 'Política de privacidade'].map((name) => menu.getByRole('link', { name }).element())
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/sobre', '/termos', '/privacidade'])
    expect(links.map((link) => link.textContent)).toEqual(['Sobre', 'Termos', 'Privacidade'])
    expect(new Set(links.map((link) => Math.round(link.getBoundingClientRect().top))).size).toBe(1)
    expect(860 - (links[0]?.getBoundingClientRect().bottom ?? 0)).toBeLessThan(40)
  })

  it('em 320 px, nenhum nome sai do lugar dele; em tela baixa, o menu rola', async () => {
    await page.viewport(320, 480)
    const { menu } = await openMenu()
    const panel = menu.element().firstElementChild as HTMLElement
    expect(panel.scrollWidth).toBe(panel.clientWidth)
    for (const link of menu.getByRole('link').elements()) expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth)
    expect(panel.scrollHeight).toBeGreaterThan(panel.clientHeight)
  })

  it('a pílula troca o tema, e a marca vai para a opção escolhida', async () => {
    await page.viewport(412, 860)
    const { menu } = await openMenu()
    const light = menu.getByRole('radio', { name: 'Claro' })
    await expect.element(menu.getByRole('radio', { name: 'Escuro' })).toHaveAttribute('aria-checked', 'true')
    await light.click()
    await expect.element(light).toHaveAttribute('aria-checked', 'true')
    expect(currentTheme()).toBe('light')
    const thumb = menu.getByRole('radiogroup', { name: 'Tema' }).element().firstElementChild as HTMLElement
    await expect.poll(() => Math.abs(thumb.getBoundingClientRect().left - light.element().getBoundingClientRect().left)).toBeLessThan(1)
  })

  it('voltar de uma página aberta pelo menu reabre o menu; depois, o ✕ leva ao Início sem passo sobrando', async () => {
    await page.viewport(412, 860)
    const { screen, menu, router } = await openMenu()
    await menu.getByRole('link', { name: 'Termos de uso' }).click()
    await expect.element(screen.getByRole('heading', { name: 'Termos' })).toBeVisible()

    await router.navigate(-1)
    const again = screen.getByRole('dialog', { name: 'Menu' })
    await expect.element(again).toBeVisible()
    expect(router.state.location.pathname).toBe('/')

    await again.getByRole('button', { name: 'Fechar menu' }).click()
    await expect.element(again).not.toBeInTheDocument()
    await expect.poll(() => (router.state.location.state as { overlays?: string[] } | null)?.overlays).toBeUndefined()
  })

  it('fecha pelo ✕', async () => {
    await page.viewport(412, 860)
    const { menu } = await openMenu()
    await menu.getByRole('button', { name: 'Fechar menu' }).click()
    await expect.element(menu).not.toBeInTheDocument()
  })
})
