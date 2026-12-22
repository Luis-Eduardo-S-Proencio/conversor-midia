import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { PUBLIC_ROUTES, WCAG_TAGS } from './routes.ts'

// Tema escuro (padrão) e claro: troca pelo cabeçalho e pelo menu, escolha guardada no aparelho e aplicada antes
// da primeira pintura (public/tema.js), e as telas sem violações automáticas de acessibilidade também no claro.

const html = (page: Page) => page.locator('html')
const pageBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor)

test('começa escuro', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(html(page)).not.toHaveAttribute('data-theme')
  expect(await pageBackground(page)).toBe('rgb(11, 11, 13)') // #0B0B0D
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0b0b0d')
})

test('o botão do cabeçalho troca para o claro, e a escolha continua depois de recarregar', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Mudar para o tema claro' }).click()
  await expect(html(page)).toHaveAttribute('data-theme', 'light')
  await expect(page.getByRole('button', { name: 'Mudar para o tema escuro' })).toBeVisible()
  await expect.poll(() => pageBackground(page)).toBe('rgb(245, 245, 247)') // #F5F5F7, depois da transição
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f5f5f7')

  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(html(page)).toHaveAttribute('data-theme', 'light')
  expect(await pageBackground(page)).toBe('rgb(245, 245, 247)')
  // A transição só acontece na troca, não ao abrir.
  await expect(html(page)).not.toHaveClass(/theme-switching/)
})

test('o tema guardado vale antes do app montar', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('media-tools:tema', 'light'))
  // Sem deixar o código do app rodar: só o index.html e o tema.js.
  await page.route('**/assets/*.js', (route) => route.abort())
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(html(page)).toHaveAttribute('data-theme', 'light')
})

test('no menu, Escuro e Claro', async ({ page, isMobile }) => {
  test.skip(isMobile, 'o menu é o mesmo; basta conferir numa largura')
  await page.goto('/')
  await page.getByRole('button', { name: 'Menu' }).click()
  const menu = page.getByRole('dialog', { name: 'Menu' })
  await menu.getByRole('radio', { name: 'Claro' }).click()
  await expect(html(page)).toHaveAttribute('data-theme', 'light')
  await menu.getByRole('radio', { name: 'Escuro' }).click()
  await expect(html(page)).not.toHaveAttribute('data-theme')
  expect(await page.evaluate(() => localStorage.getItem('media-tools:tema'))).toBe('dark')
})

test('no toque, sem View Transitions (iOS antes do 18), a tinta leve cobre a tela e o tema novo se abre', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => Object.defineProperty(Document.prototype, 'startViewTransition', { value: undefined, configurable: true }))
  await page.goto('/')
  test.skip(!(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)), 'Com o mouse, a tinta é a do teste seguinte.')
  const ink = page.locator('.theme-splash')
  const covered = await page.getByRole('button', { name: /Mudar para o tema/ }).evaluate((button: HTMLElement) => {
    button.click()
    const cover = document.querySelector<HTMLElement>('.theme-splash')
    if (!cover) return null
    for (const animation of cover.getAnimations({ subtree: true })) {
      animation.pause()
      animation.currentTime = 400
    }
    // A página continua recebendo os toques por baixo da tinta.
    const box = button.getBoundingClientRect()
    const under = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return { theme: document.documentElement.dataset['theme'] ?? 'dark', touch: button.contains(under) }
  })
  expect(covered).toEqual({ theme: 'dark', touch: true })
  await ink.evaluate((cover) => cover.getAnimations({ subtree: true }).forEach((animation) => animation.play()))
  await expect(html(page)).toHaveAttribute('data-theme', 'light')
  await expect(ink).toHaveCount(0)
  await expect(html(page)).not.toHaveClass(/theme-ink/)
  expect(await pageBackground(page)).toBe('rgb(245, 245, 247)')
  expect(errors).toEqual([])
})

test('o tema novo se espalha como tinta a partir do botão (no toque, a onda)', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
  const toggle = page.getByRole('button', { name: /Mudar para o tema/ })
  // Para a animação no meio, para conferir sem depender do relógio.
  const layers = await toggle.evaluate(async (button: HTMLElement) => {
    button.click()
    const ink = () => document.getAnimations().filter((animation) => (animation.effect as KeyframeEffect).pseudoElement?.startsWith('::view-transition'))
    while (ink().length === 0) await new Promise(requestAnimationFrame)
    for (const animation of ink()) {
      animation.pause()
      animation.currentTime = 400
    }
    return ink().map((animation) => (animation.effect as KeyframeEffect).pseudoElement)
  })
  // Cor, tom do meio e tema novo; o cabeçalho entra na mesma imagem, sem animação própria. No toque, a onda: a janela da
  // página antiga e a imagem dela, por cima do tema novo parado.
  const parts = touch ? ['group(root)', 'old(root)'] : ['group(tema)', 'image-pair(tema)', 'new(tema)']
  expect(layers.sort()).toEqual(parts.map((part) => `::view-transition-${part}`))
  await expect(html(page)).toHaveClass(touch ? /theme-wave/ : /theme-ink/)
  await expect(html(page)).toHaveAttribute('data-theme', 'light')

  // Outro toque no meio termina a tinta e vale para o botão embaixo dele, e nada fica para trás. Pelo mouse, no lugar do
  // botão: durante a tinta, o Chrome entrega o toque ao html, e o `click` do Playwright esperaria o botão recebê-lo.
  const box = await toggle.boundingBox()
  if (!box) throw new Error('Botão do tema fora da tela')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(html(page)).not.toHaveAttribute('data-theme')
  await expect(html(page)).not.toHaveClass(/theme-ink/)
  expect((await html(page).getAttribute('style')) ?? '').not.toContain('view-transition-name')
  expect(await pageBackground(page)).toBe('rgb(11, 11, 13)')
  expect(errors).toEqual([])
})

test('com "reduzir movimento", troca sem transição', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Mudar para o tema claro' }).click()
  await expect(html(page)).not.toHaveClass(/theme-switching|theme-ink/)
  expect(await pageBackground(page)).toBe('rgb(245, 245, 247)')
})

test.describe('tema claro sem violações automáticas de acessibilidade', () => {
  test.skip(({ viewport }) => viewport?.width !== 1280, 'o contraste não depende da largura')
  for (const route of PUBLIC_ROUTES.filter(({ path }) => path !== '/endereco-que-nao-existe')) {
    test(route.path, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('media-tools:tema', 'light'))
      await page.goto(route.path)
      await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible()
      await expect(html(page)).toHaveAttribute('data-theme', 'light')
      const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
      expect(results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`)).toEqual([])
    })
  }
})
