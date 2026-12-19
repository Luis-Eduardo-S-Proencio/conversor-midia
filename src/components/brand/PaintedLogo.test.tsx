import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { PaintedLogo } from './PaintedLogo'

const link = (
  <a href="#inicio">
    <PaintedLogo />
  </a>
)

/** As animações em curso dentro do logo. */
const running = (element: Element) => element.getAnimations({ subtree: true })

const finish = (element: Element) => running(element).forEach((animation) => animation.finish())

describe('PaintedLogo', () => {
  afterEach(() => vi.restoreAllMocks())

  // Um teste só: "uma vez desde que o site abriu" vale para o arquivo inteiro.
  it('é pintado ao abrir, não a cada tela, e de novo ao clicar; no fim, é o logo de sempre', async () => {
    await page.viewport(800, 600)
    const first = await render(link)
    const logo = first.getByRole('link', { name: 'Moldaki', exact: true })
    expect(running(logo.element())).not.toHaveLength(0)
    expect(getComputedStyle(logo.element().querySelector('[data-logo="name"]') as Element).opacity).toBe('0')

    finish(logo.element())
    expect(running(logo.element())).toHaveLength(0)
    expect(getComputedStyle(logo.element().querySelector('[data-logo="name"]') as Element).opacity).toBe('1')
    expect(getComputedStyle(logo.element().querySelector('[data-logo="paint"]') as Element).opacity).toBe('0')
    expect(getComputedStyle(logo.element().querySelector('[data-logo="mark"]')?.firstElementChild as Element).clipPath).toBe('none')
    await first.unmount()

    const second = await render(link)
    const again = second.getByRole('link', { name: 'Moldaki', exact: true })
    expect(running(again.element())).toHaveLength(0)

    // Dois cliques seguidos: no meio da pintura, o segundo não a recomeça.
    const click = () => again.element().firstElementChild?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    click()
    const painting = running(again.element())
    expect(painting).not.toHaveLength(0)
    click()
    expect(running(again.element())).toEqual(painting)
    finish(again.element())
    click()
    expect(running(again.element())).toHaveLength(painting.length)
  })

  it('com o mouse em cima, só o nome ganha as cores da marca; o símbolo não se mexe, e a cor sai com o mouse', async () => {
    const screen = await render(link)
    const logo = screen.getByRole('link', { name: 'Moldaki', exact: true })
    const part = (name: string) => logo.element().querySelector(`[data-logo="${name}"]`) as Element
    await userEvent.hover(logo)
    await vi.waitFor(() => expect(getComputedStyle(part('paint')).opacity).toBe('1'))
    expect(part('mark').getAnimations({ subtree: true })).toHaveLength(0)
    expect(part('drops').getAnimations({ subtree: true })).toHaveLength(0)
    finish(logo.element())
    expect(getComputedStyle(part('paint')).opacity).toBe('1')

    await userEvent.unhover(logo)
    await vi.waitFor(() => expect(logo.element().getAnimations({ subtree: true })).toHaveLength(0))
    expect(getComputedStyle(part('paint')).opacity).toBe('0')
    expect(getComputedStyle(part('name')).clipPath).toBe('none')
  })

  it('com "reduzir movimento", fica parado', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    const screen = await render(link)
    const logo = screen.getByRole('link', { name: 'Moldaki', exact: true })
    await userEvent.hover(logo)
    await userEvent.click(logo)
    expect(running(logo.element())).toHaveLength(0)
  })
})
