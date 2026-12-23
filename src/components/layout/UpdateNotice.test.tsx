import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { prepareUpdate, reloadApp, useUpdateReady, type UpdateResult } from '../../app/app-update'
import { AppShell } from './AppShell'
import type { RouteHandle } from './route-handle'

vi.mock('../../app/app-update', () => ({ prepareUpdate: vi.fn(), reloadApp: vi.fn(), useUpdateReady: vi.fn() }))

/** Resposta que o teste libera na hora certa. */
function deferredResult() {
  let resolve: (result: UpdateResult) => void = () => {}
  const promise = new Promise<UpdateResult>((settle) => {
    resolve = settle
  })
  return { promise, resolve: (result: UpdateResult) => resolve(result) }
}

async function renderApp(path = '/') {
  await page.viewport(390, 844)
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { index: true, handle: { layout: 'root' } satisfies RouteHandle, element: <h1>Página inicial</h1> },
          { path: 'imagens/converter', handle: { layout: 'tool' } satisfies RouteHandle, element: <h1>Converter imagem</h1> },
        ],
      },
    ],
    { initialEntries: [path] },
  )
  return render(<RouterProvider router={router} />)
}

beforeEach(() => {
  vi.mocked(prepareUpdate).mockReset()
  vi.mocked(reloadApp).mockReset()
  vi.mocked(useUpdateReady).mockReset().mockReturnValue(false)
})

describe('Aviso de versão nova', () => {
  it('sem versão nova, não aparece', async () => {
    const screen = await renderApp()
    await expect.element(screen.getByRole('heading', { name: 'Página inicial' })).toBeVisible()
    expect(screen.getByText('Nova versão disponível').elements()).toHaveLength(0)
  })

  it('com versão nova, "Atualizar" recarrega o app', async () => {
    vi.mocked(useUpdateReady).mockReturnValue(true)
    const screen = await renderApp()
    await expect.element(screen.getByText('Nova versão disponível')).toBeVisible()
    await screen.getByRole('button', { name: 'Atualizar' }).click()
    expect(reloadApp).toHaveBeenCalledOnce()
  })

  it('dentro de uma ferramenta, não aparece: recarregar perderia os arquivos abertos', async () => {
    vi.mocked(useUpdateReady).mockReturnValue(true)
    const screen = await renderApp('/imagens/converter')
    await expect.element(screen.getByRole('heading', { name: 'Converter imagem' })).toBeVisible()
    expect(screen.getByText('Nova versão disponível').elements()).toHaveLength(0)
  })
})

describe('Atualizar app, no menu', () => {
  async function askUpdate(answer: Promise<UpdateResult>) {
    vi.mocked(prepareUpdate).mockReturnValue(answer)
    const screen = await renderApp()
    await screen.getByRole('button', { name: 'Menu' }).click()
    await screen.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /^Atualizar app/ }).click()
    return screen
  }

  it('já na versão mais recente: fecha o menu e avisa', async () => {
    const screen = await askUpdate(Promise.resolve('current'))
    await expect.element(screen.getByText('O app já está na versão mais recente.')).toBeVisible()
    await expect.element(screen.getByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
    expect(reloadApp).not.toHaveBeenCalled()
  })

  it('sem internet: avisa', async () => {
    const screen = await askUpdate(Promise.resolve('failed'))
    await expect.element(screen.getByText('Não foi possível atualizar. Verifique a internet e tente novamente.')).toBeVisible()
  })

  it('com versão nova: mostra que está verificando e recarrega quando fica pronta', async () => {
    const answer = deferredResult()
    const screen = await askUpdate(answer.promise)
    await expect.element(screen.getByRole('button', { name: /Verificando atualização\.\.\./ })).toHaveAttribute('aria-busy', 'true')
    expect(reloadApp).not.toHaveBeenCalled()
    answer.resolve('ready')
    await vi.waitFor(() => expect(reloadApp).toHaveBeenCalledOnce())
  })

  it('com o menu fechado antes de terminar, não recarrega sozinho', async () => {
    const answer = deferredResult()
    const screen = await askUpdate(answer.promise)
    await screen.getByRole('button', { name: 'Fechar menu' }).click()
    await expect.element(screen.getByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
    answer.resolve('ready')
    await answer.promise
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(reloadApp).not.toHaveBeenCalled()
  })
})
