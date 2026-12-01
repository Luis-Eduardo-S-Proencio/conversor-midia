import { expect, test, type Locator, type Page } from '@playwright/test'
import { chooseFiles, documentFixture, errorsOf, makePdf, openTool } from './kit-tool.ts'

// As páginas do PDF aparecem de verdade na tela (o arquivo salvo é conferido em pdf-tools.spec.ts).

test.describe.configure({ timeout: 90_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

/** A imagem da página está carregada e tem tinta: uma folha branca também carregaria. */
async function expectDrawn(image: Locator) {
  await expect(image).toBeVisible({ timeout: 30_000 })
  const ink = () =>
    image.evaluate(async (element) => {
      if (!(element instanceof HTMLImageElement)) throw new Error('não é imagem')
      await element.decode()
      const canvas = new OffscreenCanvas(element.naturalWidth, element.naturalHeight)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      context.drawImage(element, 0, 0)
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      let dark = 0
      for (let at = 0; at < data.length; at += 4) if ((data[at] ?? 255) < 128) dark += 1
      return dark
    })
  await expect.poll(ink, { timeout: 15_000 }).toBeGreaterThan(20)
}

const sheet = (page: Page, number: number) => page.getByRole('group', { name: `Página ${number}`, exact: true })

for (const { path, heading } of [
  { path: '/documentos/editar', heading: 'Editar PDF' },
  { path: '/documentos/assinar', heading: 'Assinar PDF' },
]) {
  test(`${heading}: a folha aparece ao abrir, ao mudar de página e ao trocar de arquivo`, async ({ page }) => {
    await openTool(page, path, heading)
    await chooseFiles(page, [await makePdf(['Primeira', 'Segunda'], 'a.pdf')])
    await expectDrawn(sheet(page, 1).locator('img'))
    await page.getByRole('button', { name: 'Próxima página' }).click()
    await expectDrawn(sheet(page, 2).locator('img'))
    await chooseFiles(page, [await makePdf(['Outro arquivo'], 'b.pdf')])
    await expectDrawn(sheet(page, 1).locator('img'))
  })
}

for (const { path, heading } of [
  { path: '/documentos/organizar', heading: 'Organizar páginas' },
  { path: '/documentos/girar', heading: 'Girar PDF' },
  { path: '/documentos/extrair-paginas', heading: 'Extrair páginas' },
  { path: '/documentos/excluir-paginas', heading: 'Excluir páginas' },
]) {
  test(`${heading}: as miniaturas aparecem`, async ({ page }) => {
    await openTool(page, path, heading)
    await chooseFiles(page, [await makePdf(['Página número um', 'Página número dois', 'Página número três'])])
    const cards = page.getByRole('list', { name: 'Páginas' }).getByRole('listitem')
    await expect(cards).toHaveCount(3)
    for (let index = 0; index < 3; index += 1) {
      await cards.nth(index).scrollIntoViewIfNeeded()
      await expectDrawn(cards.nth(index).locator('img'))
    }
  })
}

test('PDF do Office, com fontes e imagens: a folha aparece', async ({ page }) => {
  await openTool(page, '/documentos/editar', 'Editar PDF')
  await chooseFiles(page, [documentFixture('relatorio.pdf')])
  await expectDrawn(sheet(page, 1).locator('img'))
})
