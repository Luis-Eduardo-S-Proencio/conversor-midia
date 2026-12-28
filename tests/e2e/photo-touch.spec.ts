import { expect, test, type Page } from '@playwright/test'
import { reveal } from './dock.ts'
import { fixture, pixelAt } from './image-tool.ts'
import { errorsOf, watchErrors } from './kit-tool.ts'
import { centerOf, swipe } from './touch.ts'

// Editar imagem com o dedo: escrever na foto, copiar, colar e excluir pela barra, mover a foto na moldura.

test.beforeEach(({ page }) => watchErrors(page))
test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const isPhone = () => test.info().project.name === 'mobile'
const stage = (page: Page) => page.getByRole('group', { name: 'Foto editada' })
const bar = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const group = (page: Page, name: string) => page.getByRole(isPhone() ? 'button' : 'tab', { name, exact: true })

async function open(page: Page, files: Parameters<ReturnType<Page['locator']>['setInputFiles']>[0]) {
  await page.goto('/imagens/editar')
  await page.locator('input[type="file"]').first().setInputFiles(files)
  await expect(page.getByRole('img', { name: /^Prévia: / })).toBeAttached({ timeout: 30_000 })
}

async function save(page: Page): Promise<Buffer> {
  await bar(page, 'Exportar').click()
  const sheet = page.getByRole('dialog', { name: 'Exportar' })
  await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: /^Baixar/ }).first().click()
  const chunks: Buffer[] = []
  for await (const chunk of await (await waiting).createReadStream()) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

test('celular: o texto novo se escreve na foto, e a barra copia, cola e exclui', async ({ page }) => {
  test.skip(!isPhone(), 'Só no celular.')
  await open(page, fixture('foto.jpg'))
  await group(page, 'Texto e elementos').tap()
  await page.getByRole('button', { name: 'Adicionar texto' }).tap()
  // Nada cobre a foto, e o texto já está pronto para escrever.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const field = stage(page).getByRole('textbox', { name: 'Texto' })
  await expect(field).toBeFocused()
  await page.keyboard.type('Oi\nmar')
  const text = stage(page).getByRole('button', { name: /^Texto: Oi/ })
  await expect(text).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(field).toHaveCount(0)
  // Um toque no texto selecionado volta a escrever nele.
  const middle = await centerOf(text)
  await page.touchscreen.tap(middle.x, middle.y)
  await expect(field).toBeFocused()
  await page.keyboard.type('!')
  await expect(stage(page).getByRole('button', { name: /mar!/ })).toBeVisible()
  await page.keyboard.press('Escape')
  // Arrastar move, sem abrir a escrita.
  const before = await text.boundingBox()
  await swipe(page, middle, { x: middle.x + 30, y: middle.y + 50 })
  expect((await text.boundingBox())?.y).toBeGreaterThan((before?.y ?? 0) + 25)
  await expect(field).toHaveCount(0)

  // Um botão só: copiado, "Copiar" vira "Colar"; colado, volta a ser "Copiar".
  await expect(bar(page, 'Colar')).toHaveCount(0)
  await bar(page, 'Copiar').tap()
  await expect(bar(page, 'Copiar')).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: 'Copiado. O botão agora é Colar.' })).toBeAttached()
  await bar(page, 'Colar').tap()
  await expect(text).toHaveCount(2)
  await expect(bar(page, 'Colar')).toHaveCount(0)
  await bar(page, 'Copiar').tap()
  await bar(page, 'Colar').tap()
  await expect(text).toHaveCount(3)
  await bar(page, 'Excluir').tap()
  await expect(text).toHaveCount(2)
  // Nada selecionado: ficam as ferramentas do grupo; com outro elemento, o botão volta a copiar.
  await expect(bar(page, 'Excluir')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Adicionar retângulo' })).toBeVisible()
  await page.getByRole('button', { name: 'Adicionar retângulo' }).tap()
  await expect(bar(page, 'Copiar')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar aos grupos' }).tap()
  await expect(group(page, 'Ajustes')).toBeVisible()
})

test('celular: texto deixado em branco sai da foto', async ({ page }) => {
  test.skip(!isPhone(), 'Só no celular.')
  await open(page, fixture('foto.jpg'))
  await group(page, 'Texto e elementos').tap()
  await page.getByRole('button', { name: 'Adicionar texto' }).tap()
  await expect(stage(page).getByRole('textbox')).toBeFocused()
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Escape')
  await expect(stage(page).getByRole('button', { name: /^Texto/ })).toHaveCount(0)
})

test('computador: clicar no texto selecionado escreve nele, e Ctrl+C e Ctrl+V copiam', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'Só no computador.')
  await open(page, fixture('foto.jpg'))
  await group(page, 'Texto e elementos').click()
  await page.getByRole('button', { name: 'Adicionar texto' }).click()
  const text = stage(page).getByRole('button', { name: /^Texto: / })
  await text.click()
  await expect(stage(page).getByRole('textbox', { name: 'Texto' })).toBeFocused()
  await page.keyboard.type('Praia')
  await page.keyboard.press('Escape')
  await expect(text).toHaveAccessibleName('Texto: Praia')
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
  await expect(text).toHaveCount(2)
})

test('moldura: a foto se move e muda de tamanho dentro dela, e o arquivo sai igual', async ({ page }) => {
  test.skip(!isPhone() && test.info().project.name !== 'desktop', 'Celular e computador.')
  await page.goto('/imagens/editar')
  const blue = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(600, 300)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('sem canvas')
    context.fillStyle = '#0000ff'
    context.fillRect(0, 0, 600, 300)
    return [...new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())]
  })
  await open(page, [{ name: 'azul.png', mimeType: 'image/png', buffer: Buffer.from(blue) }])
  await group(page, 'Bordas').click()
  await (await reveal(page.getByText('Círculo', { exact: true }))).click()
  await (await reveal(page.getByRole('slider', { name: 'Zoom da foto' }))).fill('50')
  await expect((await reveal(page.getByRole('radiogroup', { name: 'Cor em volta da foto: cores prontas' }))).first()).toBeVisible()
  const photo = page.getByRole('img', { name: /^Prévia: / })
  const [from, to] = [await centerOf(photo, 0.5, 0.3), await centerOf(photo, 0.5, 0.9)]
  if (isPhone()) await swipe(page, from, to)
  else {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 6 })
    await page.mouse.up()
  }
  await page.waitForTimeout(500)
  const bytes = await save(page)
  // 300 × 300, com a foto (reduzida à metade, 300 × 150) encostada embaixo: em cima, a cor da moldura (branca).
  const above = await pixelAt(page, bytes, 150, 60)
  const below = await pixelAt(page, bytes, 150, 225)
  expect(above.slice(0, 3)).toEqual([255, 255, 255])
  expect(below.slice(0, 3)).toEqual([0, 0, 255])
})
