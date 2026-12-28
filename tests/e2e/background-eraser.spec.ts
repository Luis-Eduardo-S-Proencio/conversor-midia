import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { hasOffscreenCanvas, pixelAt } from './image-tool.ts'
import { errorsOf, watchErrors } from './kit-tool.ts'
import { centerOf, swipe } from './touch.ts'

// A borracha do Remover fundo: de dois objetos, fica só um.

test.beforeEach(({ page }) => watchErrors(page))
test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const action = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first()

/** Dois discos, vermelho e azul, num fundo liso ou com listras. */
async function twoDiscs(page: Page, striped: boolean) {
  const bytes = await page.evaluate(async (striped) => {
    const canvas = new OffscreenCanvas(800, 400)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('sem canvas')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, 800, 400)
    context.fillStyle = '#cfe3cf'
    if (striped) for (let y = 0; y < 400; y += 40) context.fillRect(0, y, 800, 20)
    for (const [x, color] of [[200, '#d6336c'], [600, '#1c4fd6']] as const) {
      context.fillStyle = color
      context.beginPath()
      context.arc(x, 200, 130, 0, Math.PI * 2)
      context.fill()
    }
    return [...new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())]
  }, striped)
  return { name: 'gatos.png', mimeType: 'image/png', buffer: Buffer.from(bytes) }
}

async function openTool(page: Page, striped: boolean) {
  await page.goto('/imagens/remover-fundo')
  test.skip(!(await hasOffscreenCanvas(page)), 'este motor não tem OffscreenCanvas')
  await page.locator('input[type="file"]').first().setInputFiles(await twoDiscs(page, striped))
}

async function paint(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  if (test.info().project.name === 'mobile') return swipe(page, from, to)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 12 })
  await page.mouse.up()
}

async function save(page: Page): Promise<Uint8Array> {
  const button = action(page, 'Baixar')
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()])
  return new Uint8Array(await readFile(await file.path()))
}

/** Passa a borracha grande por cima do disco azul e aplica. */
async function eraseBlue(page: Page) {
  await action(page, 'Apagar ou restaurar partes').click()
  const sheet = page.getByRole('dialog', { name: 'Retocar o recorte' })
  const photo = sheet.getByRole('img', { name: 'Foto para retocar' })
  await expect(photo).toBeVisible({ timeout: 30_000 })
  await sheet.getByRole('slider', { name: 'Tamanho do pincel' }).fill('40')
  await page.waitForTimeout(400)
  for (const y of [0.2, 0.5, 0.8]) await paint(page, await centerOf(photo, 0.62, y), await centerOf(photo, 0.9, y))
  return { sheet, photo }
}

test('fundo liso: apaga um dos objetos com o dedo, desfaz e restaura', async ({ page }) => {
  await openTool(page, false)
  await page.getByRole('radio', { name: 'Fundo liso' }).click()
  await action(page, 'Remover fundo').click()
  await expect(action(page, 'Baixar')).toBeVisible({ timeout: 60_000 })
  const { sheet, photo } = await eraseBlue(page)
  // Um traço sem querer no disco vermelho: desfazer tira só ele.
  await paint(page, await centerOf(photo, 0.2, 0.5), await centerOf(photo, 0.3, 0.5))
  await sheet.getByRole('button', { name: 'Desfazer' }).click()
  await sheet.getByRole('button', { name: 'Aplicar' }).click()
  await expect(sheet).toHaveCount(0, { timeout: 30_000 })
  let bytes = await save(page)
  expect(await pixelAt(page, bytes, 200, 200)).toEqual([0xd6, 0x33, 0x6c, 255])
  expect((await pixelAt(page, bytes, 600, 200))[3]).toBe(0)
  expect((await pixelAt(page, bytes, 400, 10))[3]).toBe(0)

  // A próxima retocada parte da anterior: restaurar devolve o miolo do disco azul.
  await action(page, 'Apagar ou restaurar partes').click()
  await sheet.getByRole('radio', { name: 'Restaurar' }).click()
  await expect(photo).toBeVisible({ timeout: 30_000 })
  await page.waitForTimeout(400)
  await paint(page, await centerOf(photo, 0.72, 0.5), await centerOf(photo, 0.78, 0.5))
  await sheet.getByRole('button', { name: 'Aplicar' }).click()
  await expect(sheet).toHaveCount(0, { timeout: 30_000 })
  bytes = await save(page)
  expect(await pixelAt(page, bytes, 600, 200)).toEqual([0x1c, 0x4f, 0xd6, 255])
  expect((await pixelAt(page, bytes, 600, 90))[3]).toBe(0)
})

test('com IA: a borracha tira um dos objetos do recorte', async ({ page }) => {
  test.setTimeout(180_000)
  await openTool(page, true)
  await expect(action(page, 'Remover fundo')).toBeEnabled({ timeout: 30_000 })
  await action(page, 'Remover fundo').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Baixar e remover' }).click()
  await expect(action(page, 'Baixar')).toBeVisible({ timeout: 150_000 })
  const { sheet } = await eraseBlue(page)
  await sheet.getByRole('button', { name: 'Aplicar' }).click()
  await expect(sheet).toHaveCount(0, { timeout: 30_000 })
  const bytes = await save(page)
  expect(await pixelAt(page, bytes, 200, 200)).toEqual([0xd6, 0x33, 0x6c, 255])
  expect((await pixelAt(page, bytes, 600, 200))[3]).toBe(0)
})
