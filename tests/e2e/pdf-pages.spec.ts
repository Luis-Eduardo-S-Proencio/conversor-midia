import { expect, test, type Locator, type Page } from '@playwright/test'
import { chooseFiles, documentFixture, errorsOf, makePdf, openTool, type Payload } from './kit-tool.ts'

// As páginas do PDF aparecem de verdade na tela (o arquivo salvo é conferido em pdf-tools.spec.ts).

test.describe.configure({ timeout: 90_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

/** A imagem da página está carregada e tem tinta: uma folha branca também carregaria. Na miniatura, o texto miúdo sai cinza. */
async function expectDrawn(image: Locator, darker = 128) {
  await expect(image).toBeVisible({ timeout: 30_000 })
  const ink = () =>
    image.evaluate(async (element, limit) => {
      if (!(element instanceof HTMLImageElement)) throw new Error('não é imagem')
      await element.decode()
      const canvas = new OffscreenCanvas(element.naturalWidth, element.naturalHeight)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      context.drawImage(element, 0, 0)
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      let dark = 0
      for (let at = 0; at < data.length; at += 4) if ((data[at] ?? 255) < limit) dark += 1
      return dark
    }, darker)
  await expect.poll(ink, { timeout: 15_000 }).toBeGreaterThan(20)
}

const sheet = (page: Page, number: number) => page.getByRole('group', { name: `Página ${number}`, exact: true })
const strip = (page: Page) => page.getByRole('group', { name: 'Páginas do PDF' })

/** No celular, o Assinar PDF abre com a folha da assinatura por cima: fecha para ver a página. */
async function closeSheet(page: Page) {
  const dialog = page.getByRole('dialog')
  if ((await dialog.count()) === 0) return
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click()
  await expect(dialog).toHaveCount(0)
}

/** Trocar de PDF pelo botão da faixa de páginas. */
async function replacePdf(page: Page, file: Payload) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Trocar PDF' }).click()])
  await chooser.setFiles(file)
}

for (const { path, heading } of [
  { path: '/documentos/editar', heading: 'Editar PDF' },
  { path: '/documentos/assinar', heading: 'Assinar PDF' },
]) {
  test(`${heading}: a folha e as miniaturas aparecem ao abrir, ao mudar de página e ao trocar de arquivo`, async ({ page }) => {
    await openTool(page, path, heading)
    await chooseFiles(page, [await makePdf(['Primeira', 'Segunda'], 'a.pdf')])
    await expectDrawn(sheet(page, 1).locator('img'))
    await closeSheet(page)
    const thumbnails = strip(page).getByRole('button')
    await expect(thumbnails).toHaveCount(2)
    for (let index = 0; index < 2; index += 1) await expectDrawn(thumbnails.nth(index).locator('img'), 230)
    await strip(page).getByRole('button', { name: 'Mostrar a página 2' }).click()
    await expectDrawn(sheet(page, 2).locator('img'))
    await replacePdf(page, await makePdf(['Outro arquivo'], 'b.pdf'))
    await expectDrawn(sheet(page, 1).locator('img'))
    await expect(strip(page).getByRole('button')).toHaveCount(1)
  })
}

for (const { path, title } of [
  { path: '/documentos/organizar', title: 'Organizar páginas' },
  { path: '/documentos/organizar?modo=girar', title: 'Girar PDF' },
  { path: '/documentos/organizar?modo=extrair', title: 'Extrair páginas' },
  { path: '/documentos/organizar?modo=excluir', title: 'Excluir páginas' },
]) {
  test(`${title}: as miniaturas aparecem`, async ({ page }) => {
    await openTool(page, path, title)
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
