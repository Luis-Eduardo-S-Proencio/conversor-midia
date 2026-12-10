import { expect, test, type Page } from '@playwright/test'
import { button, download, fileInput, fixture, openImageTool } from './image-tool.ts'

/*
 * Trabalho que não se perde sem aviso (fase 3 da transformação): um resultado pronto que ainda não foi baixado,
 * compartilhado nem levado a outra ferramenta pede confirmação antes de sair da tela.
 */

const back = (page: Page) => page.getByRole('button', { name: 'Voltar', exact: true })
const guard = (page: Page) => page.getByRole('alertdialog', { name: 'Sair sem baixar?' })

async function convertPhoto(page: Page) {
  await openImageTool(page, '/imagens/converter', 'Converter imagem')
  await fileInput(page).setInputFiles(fixture('foto.jpg'))
  await button(page, 'Converter').click()
  await expect(page.getByRole('heading', { name: 'Imagem convertida' })).toBeFocused()
}

test.describe('Sair sem baixar', () => {
  test('imagem: voltar com o resultado não baixado pergunta; "Continuar aqui" fica; depois de baixar, sai direto', async ({ page }) => {
    await convertPhoto(page)

    await back(page).click()
    await expect(guard(page)).toBeVisible()
    await guard(page).getByRole('button', { name: 'Continuar aqui' }).click()
    await expect(guard(page)).toBeHidden()
    await expect(page).toHaveURL(/\/imagens\/converter$/)
    await expect(page.getByRole('heading', { name: 'Imagem convertida' })).toBeVisible()

    await download(page, button(page, 'Baixar imagem'))
    await back(page).click()
    await expect(page).toHaveURL(/\/imagens$/)
    await expect(guard(page)).toHaveCount(0)
  })

  test('kit: "Sair sem baixar" sai mesmo assim', async ({ page }) => {
    await openImageTool(page, '/imagens/remover-fundo', 'Remover fundo')
    await fileInput(page).setInputFiles(fixture('quadrantes.png'))
    await page.getByRole('radio', { name: 'Fundo liso' }).click()
    const start = page.getByRole('button', { name: 'Remover fundo', exact: true }).filter({ visible: true }).first()
    await expect(start).toBeEnabled()
    await start.click()
    await expect(page.getByRole('button', { name: /^Baixar/ }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })

    await back(page).click()
    await guard(page).getByRole('button', { name: 'Sair sem baixar' }).click()
    await expect(page).toHaveURL(/\/imagens$/)
  })

  test('"Usar em outra ferramenta" leva o resultado sem perguntar', async ({ page }) => {
    await convertPhoto(page)

    await page.getByRole('button', { name: 'Usar em outra ferramenta' }).click()
    await page.getByRole('dialog').getByRole('link', { name: /^Comprimir imagem/ }).click()
    await expect(page).toHaveURL(/\/imagens\/comprimir/)
    await expect(page.getByRole('heading', { level: 1, name: 'Comprimir imagem' })).toBeVisible()
    await expect(guard(page)).toHaveCount(0)
    // O resultado do Converter (foto.webp, a sugestão para JPG) chega aberto.
    await expect(page.getByText(/^foto\.\w+$/).first()).toBeVisible()
  })
})

test.describe('Prévia presa no alto', () => {
  test('celular e tablet: rolando até o fim das opções, a prévia continua à vista, sem cobrir o cabeçalho', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop', 'no computador as opções ficam ao lado da prévia')
    await openImageTool(page, '/imagens/remover-fundo', 'Remover fundo')
    await fileInput(page).setInputFiles(fixture('quadrantes.png'))
    const preview = page.getByRole('img', { name: 'Original: quadrantes.png' })
    await expect(preview).toBeVisible()

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    if (testInfo.project.name === 'mobile') expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200)
    await expect(preview).toBeInViewport()
    const header = await page.locator('header').first().boundingBox()
    const shown = await preview.boundingBox()
    expect(shown && header && shown.y >= header.y + header.height).toBe(true)
    // A altura dela entra no `scroll-padding-top`: o campo focado não para atrás dela.
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--stage-h'))).not.toBe('0px')
  })

  test('computador: a prévia rola com a página (as opções ficam ao lado)', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'só no computador')
    await openImageTool(page, '/imagens/remover-fundo', 'Remover fundo')
    await fileInput(page).setInputFiles(fixture('quadrantes.png'))
    await expect(page.getByRole('img', { name: 'Original: quadrantes.png' })).toBeVisible()
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--stage-h'))).toBe('0px')
  })

  test('Comprimir no celular: o tamanho e o antes e depois ficam à vista enquanto as opções rolam', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'só no celular')
    await openImageTool(page, '/imagens/comprimir', 'Comprimir imagem')
    await fileInput(page).setInputFiles(fixture('foto.jpg'))
    const tiles = page.getByRole('group', { name: 'Antes e depois em tamanho real' })
    await expect(tiles).toBeVisible()

    await page.getByRole('radio', { name: 'Forte' }).scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(tiles).toBeInViewport()
    await expect(page.getByText('Esta foto')).toBeInViewport()
  })
})
