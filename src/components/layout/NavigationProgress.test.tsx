import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { NavigationProgress, PROGRESS_DELAY } from './NavigationProgress'

/** Uma tela carregada sob demanda que demora `ms` para chegar. */
function slowPage(title: string, ms: number) {
  return async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
    return { Component: () => <h1>{title}</h1> }
  }
}

function renderWithRoutes() {
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <>
          <NavigationProgress />
          <Outlet />
        </>
      ),
      children: [
        { index: true, element: <h1>Início</h1> },
        { path: 'lenta', lazy: slowPage('Lenta', 600) },
        { path: 'rapida', lazy: slowPage('Rápida', 10) },
      ],
    },
  ])
  return { router, screenPromise: render(<RouterProvider router={router} />) }
}

const state = () => document.querySelector('[data-navigation-progress]')?.getAttribute('data-navigation-progress')

describe('NavigationProgress', () => {
  it('mostra a linha enquanto a tela demora a chegar e a tira quando ela chega', async () => {
    const { router, screenPromise } = renderWithRoutes()
    const screen = await screenPromise
    expect(state()).toBe('idle')
    const done = router.navigate('/lenta')
    await expect.poll(state, { timeout: PROGRESS_DELAY + 300 }).toBe('loading')
    // Decorativa: o leitor de tela não a encontra.
    expect(document.querySelector('[data-navigation-progress]')?.getAttribute('aria-hidden')).toBe('true')
    await done
    await expect.element(screen.getByRole('heading', { name: 'Lenta' })).toBeVisible()
    expect(state()).toBe('idle')
  })

  it('troca rápida não pisca a linha', async () => {
    const { router, screenPromise } = renderWithRoutes()
    const screen = await screenPromise
    const seen: string[] = []
    const observer = new MutationObserver(() => seen.push(state() ?? ''))
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-navigation-progress'] })
    await router.navigate('/rapida')
    await expect.element(screen.getByRole('heading', { name: 'Rápida' })).toBeVisible()
    await new Promise((resolve) => setTimeout(resolve, PROGRESS_DELAY + 50))
    observer.disconnect()
    expect(seen).not.toContain('loading')
  })
})
