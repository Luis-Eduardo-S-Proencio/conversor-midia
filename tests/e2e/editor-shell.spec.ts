import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { expectNoAxeViolations } from './image-tool.ts'
import { horizontalOverflow } from './video-tool.ts'

// O casco dos editores, pelo editor de exemplo da vitrine: o mesmo que os editores de verdade usam.

const PATH = '/_design/editor'
const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024

/** Erros do console e da página: nenhum é esperado. */
function trackErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  return errors
}

async function openPanel(page: Page, name: string) {
  if (isWide(page)) {
    await page.getByRole('tab', { name }).click()
    await expect(page.getByRole('tabpanel', { name })).toBeVisible()
    return
  }
  await page.getByRole('group', { name: 'Grupos de edição' }).getByRole('button', { name }).click()
  await expect(page.getByRole('dialog', { name })).toBeVisible()
}

async function closePanel(page: Page) {
  if (isWide(page)) return
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test.describe('casco dos editores', () => {
  test('cabe na tela, sem rolagem, sem violações e sem erros no console', async ({ page }) => {
    const errors = trackErrors(page)
    await page.goto(PATH)
    await expect(page.getByRole('heading', { level: 1, name: 'Editor de exemplo' })).toBeAttached()
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    expect(await horizontalOverflow(page)).toBe(0)
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)
    await expectNoAxeViolations(page)
    expect(errors).toEqual([])
  })

  test('alvos de toque de pelo menos 44 px', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop', 'regra de toque')
    await page.goto(PATH)
    await expect(page.getByRole('button', { name: 'Exportar' })).toBeVisible()
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button')]
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => ({ name: element.getAttribute('aria-label') ?? element.textContent, box: element.getBoundingClientRect() }))
        .filter(({ box }) => box.height < 44 || box.width < 44)
        .map(({ name }) => name),
    )
    expect(small).toEqual([])
  })

  test('editar em dois grupos, desfazer e refazer', async ({ page }) => {
    await page.goto(PATH)
    await openPanel(page, 'Texto')
    await page.getByRole('textbox', { name: 'Texto do cartão' }).fill('Olá')
    await closePanel(page)
    await openPanel(page, 'Ajustes')
    await page.getByRole('slider', { name: /Cantos/ }).fill('0')
    await closePanel(page)

    const card = page.getByRole('img', { name: 'Cartão: Olá' })
    await expect(card.locator('rect')).toHaveAttribute('rx', '0')
    const undo = page.getByRole('button', { name: 'Desfazer' })
    await undo.click()
    await expect(card.locator('rect')).toHaveAttribute('rx', '24')
    await undo.click()
    await expect(page.getByRole('img', { name: 'Cartão: Exemplo' })).toBeVisible()
    await expect(undo).toBeDisabled()
    await page.getByRole('button', { name: 'Refazer' }).click()
    await expect(card).toBeVisible()
  })

  test('com o grupo aberto: a prévia continua à vista, sem violações nem rolagem lateral', async ({ page }) => {
    await page.goto(`${PATH}?painel=ajustes`)
    await expect(page.getByRole('slider', { name: /Cantos/ })).toBeVisible()
    await expectNoAxeViolations(page)
    expect(await horizontalOverflow(page)).toBe(0)
    const card = await page.getByRole('img', { name: 'Cartão: Exemplo', includeHidden: true }).boundingBox()
    const sheet = isWide(page) ? null : await page.getByRole('dialog').boundingBox()
    if (!card) throw new Error('prévia ausente')
    expect(card.height).toBeGreaterThan(100)
    if (sheet) expect(card.y + card.height).toBeLessThanOrEqual(sheet.y + 1)
  })

  test('exportar: o resultado e o arquivo com todas as edições', async ({ page }) => {
    await page.goto(`${PATH}?painel=texto`)
    await page.getByRole('textbox', { name: 'Texto do cartão' }).fill('Olá <b>')
    await closePanel(page)
    await page.getByRole('button', { name: 'Exportar' }).click()
    const sheet = page.getByRole('dialog', { name: 'Exportar' })
    await sheet.getByRole('button', { name: 'Exportar' }).click()
    await expect(sheet.getByRole('heading', { name: 'Cartão pronto' })).toBeFocused()
    await expectNoAxeViolations(page)
    expect(await horizontalOverflow(page)).toBe(0)

    const downloading = page.waitForEvent('download')
    await sheet.getByRole('button', { name: 'Baixar' }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toBe('cartao.svg')
    expect(await readFile(await download.path(), 'utf8')).toContain('>Olá &lt;b&gt;</text>')
  })

  test('progresso, e cancelar a exportação volta às opções', async ({ page }) => {
    await page.goto(`${PATH}?painel=exportar&lento`)
    const sheet = page.getByRole('dialog', { name: 'Exportar' })
    await sheet.getByRole('button', { name: 'Exportar' }).click()
    // No celular, o progresso abre no meio da tela, num diálogo próprio por cima do painel; no computador, no painel.
    const phone = await page.evaluate(() => matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 768)
    const progress = phone ? page.getByRole('dialog', { name: 'Exportando' }) : sheet
    await expect(progress.getByRole('progressbar', { name: 'Exportando' })).toBeVisible()
    if (phone) {
      const box = await progress.boundingBox()
      const viewport = page.viewportSize()
      expect(box && viewport && Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(4)
    }
    await expectNoAxeViolations(page)
    await progress.getByRole('button', { name: 'Cancelar' }).click()
    await expect(sheet.getByRole('button', { name: 'Exportar' })).toBeEnabled()
    await expect(page.getByRole('progressbar')).toHaveCount(0)
  })

  test('o voltar do navegador fecha o painel de exportar; sair com edição pede confirmação', async ({ page }) => {
    await page.goto('/_design')
    await expect(page.getByRole('heading', { level: 1, name: 'Design System' })).toBeVisible()
    await page.getByRole('link', { name: 'Abrir o editor de exemplo' }).click()
    // A vitrine também tem um botão "Exportar": esperar a tela trocar antes de procurar o do editor.
    await expect(page.getByRole('heading', { level: 1, name: 'Editor de exemplo' })).toBeAttached()
    await page.getByRole('button', { name: 'Exportar' }).click()
    await expect(page.getByRole('dialog', { name: 'Exportar' })).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).toHaveURL(/\/_design\/editor$/)

    await openPanel(page, 'Ajustes')
    await page.getByRole('slider', { name: /Cantos/ }).fill('0')
    await closePanel(page)
    await page.getByRole('button', { name: 'Voltar' }).click()
    const guard = page.getByRole('alertdialog', { name: 'Descartar a edição?' })
    await expect(guard).toBeVisible()
    await guard.getByRole('button', { name: 'Descartar' }).click()
    await expect(page).toHaveURL(/\/_design$/)
  })
})
