import { expect, test, type Page } from '@playwright/test'
import { ALL_TOOLS } from '../../src/app/tool-catalog'

// O "?" da barra da ferramenta: o que ela faz, num cartão preso ao botão (computador e tablet) ou numa folha (celular).

const help = (page: Page) => page.getByRole('button', { name: 'Sobre esta ferramenta' })
const card = (page: Page) => page.locator('dialog[open]')

// As funções de PDF abrem com nome próprio na tela; as dos editores abrem a ferramenta.
const ADDRESSES = ALL_TOOLS.flatMap((tool) => [tool.to, ...(tool.features ?? []).filter(({ alsoIn }) => alsoIn?.includes(tool.media)).map(({ query }) => `${tool.to}?${query}`)])

for (const address of ADDRESSES) {
  test(`${address} explica a ferramenta da tela`, async ({ page }) => {
    await page.goto(address)
    const heading = page.getByRole('heading', { level: 1 })
    const title = (await heading.textContent()) ?? ''
    // O nome inteiro continua à vista ao lado dos botões.
    expect(await heading.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true)
    await help(page).click()
    await expect(card(page).getByRole('heading', { name: title, exact: true })).toBeVisible()
    await expect(card(page).locator('p').first()).toHaveText(/\.$/)
  })
}

test('abre junto ao botão, dentro da tela, e fecha com Esc devolvendo o foco', async ({ page, isMobile }) => {
  await page.goto('/documentos/converter?para=word')
  await help(page).click()
  await expect(card(page)).toContainText('documento do Word fácil de editar')
  await expect(card(page).getByRole('button', { name: 'Fechar' })).toBeFocused()
  const button = await help(page).boundingBox()
  const width = await page.evaluate(() => document.documentElement.clientWidth)
  // Depois da animação de entrada.
  await expect
    .poll(async () => {
      const box = await card(page).boundingBox()
      if (!box || !button) return 'fora'
      if (box.x < 0 || box.x + box.width > width + 1) return 'passa da tela'
      return isMobile || Math.abs(box.y - (button.y + button.height + 8)) < 2 ? 'ok' : 'longe do botão'
    })
    .toBe('ok')
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  await expect(help(page)).toBeFocused()
})

test('os limites da ferramenta ficam no "?", e não na tela de abrir', async ({ page }) => {
  await page.goto('/documentos/converter?para=word')
  await expect(page.getByRole('button', { name: 'Selecionar PDF' })).toBeVisible()
  await expect(page.getByText('layout complexo').filter({ visible: true })).toHaveCount(0)
  await help(page).click()
  await expect(card(page)).toContainText('páginas com layout complexo podem exigir ajustes')
})

test('na tela de 320 px, o nome mais longo cabe inteiro ao lado do "?"', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/documentos/remover-linhas-duplicadas')
  await expect(help(page)).toBeVisible()
  const heading = page.getByRole('heading', { level: 1 })
  expect(await heading.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true)
})

test('fecha tocando fora e com o voltar, sem sair da ferramenta', async ({ page }) => {
  await page.goto('/imagens/comprimir')
  await help(page).click()
  await expect(card(page)).toBeVisible()
  await page.mouse.click(20, 200)
  await expect(card(page)).toHaveCount(0)
  await help(page).click()
  await expect(card(page)).toBeVisible()
  await page.goBack()
  await expect(card(page)).toHaveCount(0)
  await expect(page).toHaveURL(/\/imagens\/comprimir$/)
})
