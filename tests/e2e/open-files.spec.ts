import { copyFile, utimes } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { openPanel, reveal } from './dock.ts'
import { fixture, hasOffscreenCanvas } from './image-tool.ts'
import { chooseFiles, makePdf, openTool } from './kit-tool.ts'

// Falhas passageiras ao adicionar uma imagem: a pessoa via um erro, tentava de novo e dava certo. O site insiste por ela.

/** Escolhe a imagem e, em seguida, muda a data dela no disco: o navegador passa a recusar o arquivo, como no Android. */
async function pickBorrowed(page: Page, button: Locator, path: string) {
  await copyFile(fixture('quadrantes.png'), path)
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button.click()])
  await chooser.setFiles(path)
  return () => utimes(path, new Date(), new Date(Date.now() + 60_000))
}

/** O primeiro pedido de um Worker falha (`null`) ou chega com este código na frente; os seguintes vêm inteiros. */
async function breakWorkerOnce(page: Page, name: string, prefix: string | null) {
  let broken = false
  await page.route(new RegExp(`/assets/${name}\\.worker-`), async (route) => {
    if (broken) return route.continue()
    broken = true
    if (prefix === null) return route.abort()
    const response = await route.fetch()
    return route.fulfill({ response, body: prefix + (await response.text()) })
  })
}

const FAIL_FIRST_DECODE =
  "{const open=self.createImageBitmap.bind(self);let calls=0;self.createImageBitmap=(...args)=>calls++===0?Promise.reject(new DOMException('The source image could not be decoded.','InvalidStateError')):open(...args)};"

async function openWith(page: Page, path: string, files: string[]) {
  await page.goto(path)
  test.skip(!(await hasOffscreenCanvas(page)), 'Este motor não tem OffscreenCanvas.')
  await page.locator('input[type="file"]').first().setInputFiles(files)
}

const TOOLS = [
  { path: '/imagens/editar', worker: 'image-tools', opened: (page: Page) => page.getByRole('img', { name: /^Prévia: /, includeHidden: true }) },
  { path: '/imagens/converter', worker: 'image', opened: (page: Page) => page.getByRole('button', { name: /^Converter/ }).first() },
]

for (const { path, worker, opened } of TOOLS) {
  for (const [what, prefix] of [['o processo não carrega', null], ['a imagem não decodifica', FAIL_FIRST_DECODE]] as const) {
    test(`${path}: na primeira vez ${what}, e a imagem abre assim mesmo`, async ({ page }) => {
      await breakWorkerOnce(page, worker, prefix)
      await openWith(page, path, [fixture('foto.jpg')])
      await expect(opened(page)).toBeAttached({ timeout: 20_000 })
      if (path === '/imagens/converter') await expect(opened(page)).toBeEnabled({ timeout: 20_000 })
      await expect(page.getByText(/Não foi possível|corrompid|interrompid|não gera WEBP|não consegue gerar/)).toHaveCount(0)
    })
  }
}

test('Editar imagem: o logotipo continua legível depois que o aparelho recusa o original', async ({ page }, info) => {
  await openWith(page, '/imagens/editar?painel=texto', [fixture('foto.jpg')])
  await page.getByRole('tab', { name: 'Marca d’água' }).click()
  await (await reveal(page.getByRole('switch', { name: 'Adicionar marca d’água' }))).click()
  await (await reveal(page.getByRole('radio', { name: 'Logo', exact: true }))).click()
  const refuse = await pickBorrowed(page, await reveal(page.getByRole('button', { name: 'Escolher logotipo' })), info.outputPath('logo.png'))
  await expect(page.getByRole('button', { name: 'Remover logo.png' })).toBeAttached()
  await refuse()
  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Exportar' })
  await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(sheet.getByRole('button', { name: 'Baixar', exact: true })).toBeVisible({ timeout: 30_000 })
})

test('Editar PDF: a imagem adicionada continua legível depois que o aparelho recusa o original', async ({ page }, info) => {
  await openTool(page, '/documentos/editar', 'Editar PDF')
  await chooseFiles(page, [await makePdf(['Página'])])
  await expect(page.getByRole('group', { name: 'Página 1', exact: true })).toBeVisible({ timeout: 30_000 })
  await openPanel(page, 'Inserir')
  const refuse = await pickBorrowed(page, await reveal(page.getByRole('button', { name: 'Adicionar imagem' })), info.outputPath('figura.png'))
  await expect(page.getByRole('button', { name: /^Imagem/ }).first()).toBeAttached()
  await refuse()
  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Exportar' })
  await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(sheet.getByRole('heading', { name: 'PDF pronto' })).toBeVisible({ timeout: 60_000 })
})

test('muitas fotos de uma vez: abrem poucas por vez, e todas abrem', async ({ page }) => {
  let [now, most] = [0, 0]
  page.on('worker', (worker) => {
    most = Math.max(most, (now += 1))
    worker.on('close', () => (now -= 1))
  })
  await openWith(page, '/documentos/converter', Array.from({ length: 24 }, () => fixture('foto.jpg')))
  await expect(page.getByText('Página 1 de 24').first()).toBeAttached({ timeout: 40_000 })
  await expect(page.getByText(/Não foi possível|corrompid/)).toHaveCount(0)
  expect(most).toBeLessThanOrEqual(6)
})

test('foto HEIC: o leitor não baixa na primeira vez, e a foto abre assim mesmo', async ({ page }) => {
  let tries = 0
  await page.route(/libheif.*\.wasm/, (route) => ((tries += 1) === 1 ? route.abort() : route.continue()))
  await openWith(page, '/imagens/editar', [fixture('quadrantes.heic')])
  await expect(page.getByRole('img', { name: /^Prévia: /, includeHidden: true })).toBeAttached({ timeout: 20_000 })
  expect(tries).toBeGreaterThan(1)
})
