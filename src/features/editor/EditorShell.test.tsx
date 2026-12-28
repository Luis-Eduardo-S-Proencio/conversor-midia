import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { ToastProvider } from '../../components/ui/Toast'
import { overlaysOf } from '../../components/ui/useBackDismiss'
import { EditorDemoPage } from '../../pages/EditorDemoPage'

// O casco pelo editor de exemplo da vitrine, que o usa por inteiro.

/** Os passos de painel que a tela já conhece: o voltar só pode ser tocado depois disso. */
const Steps = () => <output aria-label="Passos abertos" className="fixed top-0">{overlaysOf(useLocation().state).length}</output>

function open(initialEntries: string[] = ['/_design/editor']) {
  const router = createMemoryRouter(
    [
      { path: '/_design/editor', element: <><EditorDemoPage /><Steps /></> },
      { path: '/_design', element: <h1>Vitrine</h1> },
    ],
    { initialEntries },
  )
  return {
    router,
    screenPromise: render(
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>,
    ),
  }
}

type Screen = Awaited<ReturnType<typeof open>['screenPromise']>

const card = (screen: Screen, text = 'Exemplo') => screen.getByRole('img', { name: `Cartão: ${text}` })
const undoButton = (screen: Screen) => screen.getByRole('button', { name: 'Desfazer' })
const corners = (screen: Screen) => card(screen).element().querySelector('rect')?.getAttribute('rx')

/** O teclado age no que está focado: no corpo da página, vale para o que está selecionado. */
const blur = () => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

beforeEach(() => sessionStorage.clear())
afterEach(() => sessionStorage.clear())

describe('casco do editor no computador', () => {
  beforeEach(() => page.viewport(1280, 800))

  it('abas verticais: o primeiro grupo já aberto, e as setas trocam', async () => {
    const screen = await open().screenPromise
    const tabs = screen.getByRole('tablist', { name: 'Grupos de edição' })
    await expect.element(tabs.getByRole('tab', { name: 'Ajustes' })).toHaveAttribute('aria-selected', 'true')
    await expect.element(screen.getByRole('tabpanel', { name: 'Ajustes' })).toBeVisible()

    await tabs.getByRole('tab', { name: 'Ajustes' }).click()
    await userEvent.keyboard('{ArrowDown}')
    await expect.element(screen.getByRole('tabpanel', { name: 'Texto' })).toBeVisible()
    await expect.element(tabs.getByRole('tab', { name: 'Texto' })).toHaveFocus()
    await userEvent.keyboard('{Home}')
    await expect.element(tabs.getByRole('tab', { name: 'Ajustes' })).toHaveFocus()
    // Um painel por vez.
    expect(screen.getByRole('tabpanel').elements()).toHaveLength(1)
  })

  it('prévia grande, painel ao lado, e tudo cabe na tela sem rolar a página', async () => {
    const screen = await open().screenPromise
    const preview = screen.getByRole('region', { name: 'Prévia' }).element().getBoundingClientRect()
    const panel = screen.getByRole('tabpanel').element().getBoundingClientRect()
    expect(preview.width).toBeGreaterThan(800)
    expect(panel.left).toBeGreaterThanOrEqual(preview.right)
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(800)
  })

  it('?painel= abre o grupo pedido, e trocar o endereço com o editor aberto também', async () => {
    const { router, screenPromise } = open(['/_design/editor?painel=texto'])
    const screen = await screenPromise
    await expect.element(screen.getByRole('tabpanel', { name: 'Texto' })).toBeVisible()
    await router.navigate('/_design/editor?painel=ajustes')
    await expect.element(screen.getByRole('tabpanel', { name: 'Ajustes' })).toBeVisible()
    await router.navigate('/_design/editor?painel=exportar')
    await expect.element(screen.getByRole('dialog', { name: 'Exportar' })).toBeVisible()
  })

  it('grupo inexistente no endereço: abre o primeiro', async () => {
    const screen = await open(['/_design/editor?painel=nao-existe']).screenPromise
    await expect.element(screen.getByRole('tabpanel', { name: 'Ajustes' })).toBeVisible()
  })

  it('desfazer e refazer: pelos botões e pelas teclas, com o arraste num passo só', async () => {
    const screen = await open().screenPromise
    await expect.element(undoButton(screen)).toBeDisabled()
    const slider = screen.getByRole('slider', { name: /Cantos/ })
    await slider.fill('40')
    await slider.fill('60')
    expect(corners(screen)).toBe('60')
    await undoButton(screen).click()
    expect(corners(screen)).toBe('24')
    await expect.element(undoButton(screen)).toBeDisabled()
    await expect.element(screen.getByText('Desfeito.')).toBeInTheDocument()

    blur()
    await userEvent.keyboard('{Control>}y{/Control}')
    expect(corners(screen)).toBe('60')
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(corners(screen)).toBe('24')
    await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    expect(corners(screen)).toBe('60')
  })

  it('num campo de texto, as teclas são do campo', async () => {
    const screen = await open(['/_design/editor?painel=texto']).screenPromise
    const field = screen.getByRole('textbox', { name: 'Texto do cartão' })
    await field.fill('Olá')
    await field.click()
    await userEvent.keyboard('{End}{ArrowLeft}{Backspace}')
    await expect.element(card(screen, 'Oá')).toBeInTheDocument()
    // As setas moveram o cursor, não o texto no cartão.
    expect(card(screen, 'Oá').element().querySelector('text')?.getAttribute('x')).toBe('160')
  })

  it('setas movem e Delete apaga o que está selecionado; segurar a seta é um passo só', async () => {
    const screen = await open().screenPromise
    blur()
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{Shift>}{ArrowDown}{/Shift}')
    const text = card(screen).element().querySelector('text')
    expect([text?.getAttribute('x'), text?.getAttribute('y')]).toEqual(['162', '110'])
    await userEvent.keyboard('{Delete}')
    await expect.element(card(screen, 'sem texto')).toBeInTheDocument()
    await userEvent.keyboard('{Control>}z{/Control}')
    await expect.element(card(screen)).toBeInTheDocument()
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(card(screen).element().querySelector('text')?.getAttribute('x')).toBe('160')
  })

  it('"Original" mostra como era, sem mudar a edição', async () => {
    const screen = await open().screenPromise
    await screen.getByRole('slider', { name: /Cantos/ }).fill('60')
    const original = screen.getByRole('button', { name: 'Original' })
    await original.click()
    await expect.element(original).toHaveAttribute('aria-pressed', 'true')
    expect(corners(screen)).toBe('24')
    await original.click()
    expect(corners(screen)).toBe('60')
  })
})

describe('exportar', () => {
  beforeEach(() => page.viewport(1280, 800))

  async function openExport(screen: Screen) {
    await screen.getByRole('button', { name: 'Exportar' }).click()
    const sheet = screen.getByRole('dialog', { name: 'Exportar' })
    await expect.element(sheet).toBeVisible()
    return sheet
  }

  it('opções e o resultado para baixar, com o foco nele', async () => {
    const screen = await open().screenPromise
    const sheet = await openExport(screen)
    await sheet.getByRole('button', { name: 'Exportar' }).click()
    await expect.element(sheet.getByRole('heading', { name: 'Cartão pronto' })).toHaveFocus()
    await expect.element(sheet.getByText('cartao.svg')).toBeVisible()
    await expect.element(sheet.getByRole('button', { name: 'Baixar' })).toBeVisible()
  })

  it('enquanto exporta, só Cancelar fecha: Esc não derruba, e cancelar volta às opções', async () => {
    const screen = await open(['/_design/editor?lento']).screenPromise
    const sheet = await openExport(screen)
    await sheet.getByRole('button', { name: 'Exportar' }).click()
    await expect.element(sheet.getByRole('progressbar', { name: 'Exportando' })).toBeVisible()
    await expect.element(sheet.getByRole('button', { name: 'Cancelar' })).toBeVisible()
    expect(sheet.getByRole('button', { name: 'Fechar' }).elements()).toHaveLength(0)
    await userEvent.keyboard('{Escape}')
    await expect.element(sheet.getByRole('button', { name: 'Cancelar' })).toBeVisible()
    await sheet.getByRole('button', { name: 'Cancelar' }).click()
    await expect.element(sheet.getByRole('radiogroup', { name: 'Formato' })).toBeVisible()
    await expect.element(sheet.getByRole('button', { name: 'Exportar' })).toBeEnabled()
  })

  it('fechar por engano não perde o resultado; mudar a edição, sim', async () => {
    const screen = await open().screenPromise
    const sheet = await openExport(screen)
    await sheet.getByRole('button', { name: 'Exportar' }).click()
    await expect.element(sheet.getByRole('button', { name: 'Baixar' })).toBeVisible()
    await sheet.getByRole('button', { name: 'Fechar' }).click()
    await expect.element(sheet).not.toBeInTheDocument()

    await openExport(screen)
    await expect.element(screen.getByRole('dialog', { name: 'Exportar' }).getByRole('button', { name: 'Baixar' })).toBeVisible()
    await screen.getByRole('button', { name: 'Fechar' }).click()
    await expect.element(sheet).not.toBeInTheDocument()

    await screen.getByRole('slider', { name: /Cantos/ }).fill('60')
    await openExport(screen)
    await expect.element(screen.getByRole('dialog', { name: 'Exportar' }).getByRole('radiogroup', { name: 'Formato' })).toBeVisible()
  })

  it('o formato escolhido continua na sessão', async () => {
    const first = await open(['/_design/editor?painel=exportar']).screenPromise
    await first.getByRole('radio', { name: 'Texto' }).click()
    expect(JSON.parse(sessionStorage.getItem('media-tools:opcoes:vitrine') ?? '')).toEqual({ format: 'txt' })
    await first.unmount()
    const second = await open(['/_design/editor?painel=exportar']).screenPromise
    await expect.element(second.getByRole('radio', { name: 'Texto' })).toBeChecked()
  })

  it.each([
    ['valor que não existe', '{"format":"exe"}'],
    ['não é um objeto', '7'],
    ['não é JSON', '{{{'],
  ])('opção guardada inválida (%s): vale a de sempre', async (_name, saved) => {
    sessionStorage.setItem('media-tools:opcoes:vitrine', saved)
    const screen = await open(['/_design/editor?painel=exportar']).screenPromise
    await expect.element(screen.getByRole('radio', { name: 'SVG' })).toBeChecked()
  })

  it('sair com edição não exportada pede confirmação; depois de exportar, não', async () => {
    const { router, screenPromise } = open()
    const screen = await screenPromise
    await screen.getByRole('slider', { name: /Cantos/ }).fill('60')
    await screen.getByRole('button', { name: 'Voltar' }).click()
    const guard = screen.getByRole('alertdialog', { name: 'Descartar a edição?' })
    await expect.element(guard).toBeVisible()
    await guard.getByRole('button', { name: 'Continuar editando' }).click()
    await expect.element(guard).not.toBeInTheDocument()
    expect(corners(screen)).toBe('60')

    const sheet = await openExport(screen)
    await sheet.getByRole('button', { name: 'Exportar' }).click()
    await expect.element(sheet.getByRole('button', { name: 'Baixar' })).toBeVisible()
    await sheet.getByRole('button', { name: 'Fechar' }).click()
    await expect.element(sheet).not.toBeInTheDocument()
    await router.navigate('/_design')
    await expect.element(screen.getByRole('heading', { name: 'Vitrine' })).toBeVisible()
  })
})

describe('casco do editor no celular', () => {
  beforeEach(() => page.viewport(360, 780))

  it('nenhum grupo aberto: a prévia inteira, com os grupos embaixo', async () => {
    const screen = await open().screenPromise
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Editor de exemplo' })).toBeInTheDocument()
    expect(screen.getByRole('dialog').elements()).toHaveLength(0)
    const groups = screen.getByRole('group', { name: 'Grupos de edição' })
    expect(Math.round(groups.element().getBoundingClientRect().bottom)).toBe(780)
    await expect.element(groups.getByRole('button', { name: 'Ajustes' })).toBeVisible()
    expect(document.documentElement.scrollWidth).toBe(360)
  })

  it('o grupo troca a barra de baixo pelas opções dele, sem nada por cima da prévia', async () => {
    const screen = await open().screenPromise
    await screen.getByRole('button', { name: 'Ajustes' }).click()
    const bar = screen.getByRole('group', { name: 'Ajustes' })
    await expect.element(bar).toBeVisible()
    expect(screen.getByRole('dialog').elements()).toHaveLength(0)
    expect(screen.getByRole('group', { name: 'Grupos de edição' }).elements()).toHaveLength(0)

    await bar.getByRole('button', { name: /Cantos/ }).click()
    const slider = screen.getByRole('slider', { name: /Cantos/ })
    await expect.element(slider).toBeVisible()
    // As duas linhas, juntas, e a prévia inteira acima delas.
    const line = document.querySelector('[data-dock-control]')?.parentElement?.getBoundingClientRect()
    expect(line?.bottom).toBeCloseTo(bar.element().getBoundingClientRect().top, 0)
    expect(card(screen).element().getBoundingClientRect().bottom).toBeLessThanOrEqual((line?.top ?? 0) + 1)
    expect(line?.top).toBeGreaterThan(780 * 0.7)

    await slider.fill('60')
    expect(corners(screen)).toBe('60')
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(corners(screen)).toBe('24')
  })

  it('Voltar, na barra, traz os grupos de novo, e o foco fica no que estava aberto', async () => {
    const screen = await open().screenPromise
    await screen.getByRole('button', { name: 'Ajustes' }).click()
    await screen.getByRole('button', { name: 'Voltar aos grupos' }).click()
    await expect.element(screen.getByRole('group', { name: 'Grupos de edição' }).getByRole('button', { name: 'Ajustes' })).toHaveFocus()
  })

  it('o voltar do navegador sai do grupo sem sair do editor', async () => {
    const { router, screenPromise } = open(['/_design', '/_design/editor'])
    const screen = await screenPromise
    await screen.getByRole('button', { name: 'Texto' }).click()
    const bar = screen.getByRole('group', { name: 'Texto' })
    await expect.element(bar).toBeVisible()
    await expect.element(screen.getByLabelText('Passos abertos')).toHaveTextContent('1')
    await router.navigate(-1)
    await expect.element(bar).not.toBeInTheDocument()
    await expect.element(screen.getByRole('region', { name: 'Prévia' })).toBeVisible()
  })

  it('?painel= já abre o grupo', async () => {
    const screen = await open(['/_design/editor?painel=texto']).screenPromise
    await expect.element(screen.getByRole('group', { name: 'Texto' })).toBeVisible()
  })
})
