import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readColorTokens } from '../styles/contrast'
import tokensCss from '../styles/tokens.css?raw'
import { BAR_COLOR, INK_INNER, THEME_KEY, currentTheme, setTheme } from './theme'

const root = document.documentElement

/** O navegador dos testes tem View Transitions: aqui, trocado por um que o teste controla. */
function fakeTransitions() {
  const finish: Array<() => void> = []
  const start = vi.fn((update: () => void) => {
    update()
    const finished = new Promise<void>((resolve) => finish.push(resolve))
    // Como no navegador quando outra transição pula esta: `ready` falha, e ninguém deve ver esse erro.
    return { ready: Promise.reject(new DOMException('Pulada', 'AbortError')), finished }
  })
  Object.defineProperty(document, 'startViewTransition', { value: start, configurable: true })
  return { start, finish }
}

describe('setTheme', () => {
  let button: HTMLButtonElement

  beforeEach(() => {
    button = document.createElement('button')
    button.style.cssText = 'position:fixed;left:100px;top:20px;width:40px;height:40px'
    document.body.append(button)
  })

  afterEach(() => {
    Reflect.deleteProperty(document, 'startViewTransition')
    vi.restoreAllMocks()
    button.remove()
    root.classList.remove('theme-ink', 'theme-wave', 'theme-switching')
    root.style.removeProperty('view-transition-name')
    delete root.dataset['theme']
    localStorage.removeItem(THEME_KEY)
  })

  it('a partir de um controle: troca o tema com a tinta e limpa tudo no fim', async () => {
    const { start, finish } = fakeTransitions()
    setTheme('light', button)
    expect(start).toHaveBeenCalledOnce()
    expect(currentTheme()).toBe('light')
    expect(localStorage.getItem(THEME_KEY)).toBe('light')
    expect(root.classList.contains('theme-ink')).toBe(true)
    expect(root.style.getPropertyValue('view-transition-name')).toBe('tema')

    finish[0]?.()
    await vi.waitFor(() => expect(root.classList.contains('theme-ink')).toBe(false))
    expect(root.style.getPropertyValue('view-transition-name')).toBe('')
  })

  it('dois toques seguidos: o fim da primeira tinta não corta a segunda', async () => {
    const { finish } = fakeTransitions()
    setTheme('light', button)
    setTheme('dark', button)
    expect(currentTheme()).toBe('dark')
    finish[0]?.()
    await new Promise((resolve) => setTimeout(resolve))
    expect(root.classList.contains('theme-ink')).toBe(true)
    finish[1]?.()
    await vi.waitFor(() => expect(root.classList.contains('theme-ink')).toBe(false))
  })

  it('a tinta de uma troca não fica guardada para a seguinte', async () => {
    const animate = vi.spyOn(root, 'animate')
    const states = () => animate.mock.results.map((result) => (result.value as Animation).playState)
    setTheme('light', button)
    await vi.waitFor(() => expect(states()).toEqual(['running', 'running', 'running']))
    await vi.waitFor(() => expect(root.classList.contains('theme-ink')).toBe(false), { timeout: 5000 })
    expect(states()).toEqual(['idle', 'idle', 'idle'])

    // Com outro toque no meio, a primeira também é desfeita: só a segunda anda.
    setTheme('dark', button)
    await vi.waitFor(() => expect(states()).toHaveLength(6))
    setTheme('light', button)
    await vi.waitFor(() => expect(states()).toHaveLength(9))
    expect(states().slice(3, 6)).toEqual(['idle', 'idle', 'idle'])
    await vi.waitFor(() => expect(root.classList.contains('theme-ink')).toBe(false), { timeout: 5000 })
  })

  it('um toque durante a tinta, que cai no html, a termina e vale para o que está embaixo', async () => {
    const clicked = vi.fn()
    button.addEventListener('click', clicked)
    const touch = () => root.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 120, clientY: 40 }))
    setTheme('light', button)
    await vi.waitFor(() => expect(document.getAnimations()).not.toHaveLength(0))
    touch()
    expect(clicked).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(root.classList.contains('theme-ink')).toBe(false), { timeout: 500 })
    touch()
    expect(clicked).toHaveBeenCalledOnce()
  })

  const touchScreen = () => {
    const real = window.matchMedia.bind(window)
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => (query === '(pointer: coarse)' ? ({ matches: true } as MediaQueryList) : real(query)))
  }

  it('no toque: a onda, que só move a página antiga, e limpa tudo no fim', async () => {
    touchScreen()
    const animate = vi.spyOn(root, 'animate')
    setTheme('light', button)
    expect(root.classList.contains('theme-wave')).toBe(true)
    expect(document.querySelector('.theme-splash')).toBeNull()
    await vi.waitFor(() => expect(animate).toHaveBeenCalledTimes(2))
    const layers = animate.mock.calls.map(([, options]) => (options as KeyframeAnimationOptions).pseudoElement)
    expect(layers).toEqual(['::view-transition-group(root)', '::view-transition-old(root)'])
    // Só `transform`: a janela desce e a imagem sobe o mesmo tanto, para ficar parada na tela.
    const moves = animate.mock.calls.map(([frames]) => (frames as Keyframe[]).map((frame) => Object.keys(frame).join()))
    expect(moves.flat().every((keys) => keys === 'transform')).toBe(true)
    const travel = animate.mock.calls.map(([frames]) => parseFloat(String((frames as Keyframe[]).at(-1)?.transform).slice(11)))
    const [down = 0, up] = travel
    expect(down).toBeGreaterThan(window.innerHeight)
    expect(up).toBe(-down)
    expect(currentTheme()).toBe('light')
    await vi.waitFor(() => expect(root.className).not.toMatch(/theme-ink/), { timeout: 5000 })
  })

  describe('no toque, sem View Transitions (iOS antes do 18)', () => {
    const cover = () => document.querySelector<HTMLElement>('.theme-splash')
    const finishInk = () => cover()?.getAnimations({ subtree: true }).forEach((animation) => animation.finish())

    beforeEach(() => {
      touchScreen()
      Object.defineProperty(document, 'startViewTransition', { value: undefined, configurable: true })
    })

    it('a tinta leve cobre a tela, o tema troca por baixo e ela sai sem deixar nada', async () => {
      setTheme('light', button)
      expect(cover()?.matches(':popover-open')).toBe(true)
      // Os respingos e as duas manchas.
      expect(cover()?.children).toHaveLength(3)
      // Só o que a placa gráfica anima sozinha.
      const animated = cover()?.getAnimations({ subtree: true }).flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes().flatMap(Object.keys)) ?? []
      expect(new Set(animated)).toEqual(new Set(['offset', 'computedOffset', 'easing', 'composite', 'transform', 'opacity']))
      expect(currentTheme()).toBe('dark')
      expect(localStorage.getItem(THEME_KEY)).toBe('light')

      finishInk()
      await vi.waitFor(() => expect(currentTheme()).toBe('light'))
      // A saída: o furo e as quatro tampas em volta, a tela ainda coberta, e de novo só `transform`.
      await vi.waitFor(() => expect(cover()?.children).toHaveLength(5))
      const opening = cover()?.getAnimations({ subtree: true }).flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes().flatMap(Object.keys)) ?? []
      expect(new Set(opening)).toEqual(new Set(['offset', 'computedOffset', 'easing', 'composite', 'transform']))
      finishInk()
      await vi.waitFor(() => expect(cover()).toBeNull(), { timeout: 3000 })
      await vi.waitFor(() => expect(root.classList.contains('theme-ink')).toBe(false), { timeout: 3000 })
    })

    it('outro toque para o mesmo tema não recomeça; desistir antes de cobrir deixa tudo como estava', async () => {
      setTheme('light', button)
      const first = cover()
      setTheme('light', button)
      expect(document.querySelectorAll('.theme-splash')).toHaveLength(1)
      expect(cover()).toBe(first)

      setTheme('dark', button)
      expect(cover()).toBeNull()
      expect(localStorage.getItem(THEME_KEY)).toBe('dark')
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(currentTheme()).toBe('dark')
    })

    it('trocar de novo enquanto a tinta sai: a nova toma o lugar dela', async () => {
      setTheme('light', button)
      finishInk()
      await vi.waitFor(() => expect(currentTheme()).toBe('light'))
      setTheme('dark', button)
      expect(document.querySelectorAll('.theme-splash')).toHaveLength(1)
      finishInk()
      await vi.waitFor(() => expect(currentTheme()).toBe('dark'))
      await vi.waitFor(() => expect(cover()).toBeNull(), { timeout: 3000 })
      await vi.waitFor(() => expect(root.classList.contains('theme-ink')).toBe(false), { timeout: 3000 })
    })

    it('sem a camada superior no navegador: troca direto', () => {
      const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover') as PropertyDescriptor
      Object.defineProperty(HTMLElement.prototype, 'showPopover', { value: undefined, configurable: true })
      try {
        setTheme('light', button)
      } finally {
        Object.defineProperty(HTMLElement.prototype, 'showPopover', original)
      }
      expect(currentTheme()).toBe('light')
      expect(cover()).toBeNull()
      expect(root.classList.contains('theme-switching')).toBe(false)
    })
  })

  it('as cores da tinta leve são as dos tokens', () => {
    const [dark = '', light = ''] = tokensCss.split(':root[data-theme="light"] {')
    expect(dark).toContain(`--ink-inner: ${INK_INNER.dark};`)
    expect(light).toContain(`--ink-inner: ${INK_INNER.light};`)
    expect(readColorTokens(tokensCss)['bg']).toBe(BAR_COLOR.dark)
    expect(light).toContain(`--color-bg: ${BAR_COLOR.light};`)
  })

  it('sem View Transitions no navegador: só as cores passam de um tema ao outro', () => {
    Object.defineProperty(document, 'startViewTransition', { value: undefined, configurable: true })
    setTheme('light', button)
    expect(currentTheme()).toBe('light')
    expect(root.classList.contains('theme-ink')).toBe(false)
    expect(root.classList.contains('theme-switching')).toBe(true)
  })

  it('com "reduzir movimento": troca direto', () => {
    const { start } = fakeTransitions()
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    setTheme('light', button)
    expect(currentTheme()).toBe('light')
    expect(start).not.toHaveBeenCalled()
    expect(root.className).not.toMatch(/theme-(ink|switching)/)
  })
})
