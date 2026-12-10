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

test('com "reduzir movimento", troca sem transição', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Mudar para o tema claro' }).click()
  await expect(html(page)).not.toHaveClass(/theme-switching/)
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
