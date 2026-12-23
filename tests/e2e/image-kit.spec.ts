import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { expectColor, fixture, hasOffscreenCanvas, pixelAt } from './image-tool.ts'
import { action, chooseFiles, errorsOf, openTool, process, unzip, type Payload } from './kit-tool.ts'

// As ferramentas de imagem do kit: cada resultado é decodificado e os pixels são conferidos.

test.describe.configure({ timeout: 120_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

/** Imagem feita na hora: fundo branco com um quadrado vermelho no meio (ou o desenho pedido). */
async function makeImage(page: Page, type: 'image/png' | 'image/jpeg' = 'image/png', width = 200, height = 120): Promise<Payload> {
  const bytes = await page.evaluate(
    async ({ type, width, height }) => {
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
      context.fillStyle = '#d02020'
      context.fillRect(width * 0.3, height * 0.3, width * 0.4, height * 0.4)
      return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.95 })).arrayBuffer()))
    },
    { type, width, height },
  )
  return { name: type === 'image/png' ? 'alvo.png' : 'alvo.jpg', mimeType: type, buffer: Buffer.from(bytes) }
}

const sizeOf = (page: Page, bytes: Uint8Array) =>
  page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]))
    return [bitmap.width, bitmap.height]
  }, Array.from(bytes))

test('remover fundo liso: o branco em volta some, o objeto fica', async ({ page }) => {
  await openTool(page, '/imagens/remover-fundo', 'Remover fundo')
  await chooseFiles(page, [await makeImage(page, 'image/jpeg')])
  await page.getByRole('radio', { name: 'Fundo liso' }).click()
  const { name, bytes } = await process(page, 'Remover fundo')
  expect(name).toBe('alvo-sem-fundo.png')
  expect((await pixelAt(page, bytes, 5, 5))[3]).toBe(0)
  const center = await pixelAt(page, bytes, 100, 60)
  expect(center[3]).toBe(255)
  expectColor(center, [208, 32, 32])
})

/** Um disco no meio de um fundo verde com listras: a regra da cor lisa não o separaria. */
async function makeScene(page: Page): Promise<Payload> {
  const bytes = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(600, 400)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('sem canvas')
    const gradient = context.createLinearGradient(0, 0, 600, 400)
    gradient.addColorStop(0, '#2f9e44')
    gradient.addColorStop(1, '#8ce99a')
    context.fillStyle = gradient
    context.fillRect(0, 0, 600, 400)
    context.fillStyle = 'rgba(255, 255, 255, 0.25)'
    for (let x = 0; x < 600; x += 30) context.fillRect(x, 0, 10, 400)
    context.fillStyle = '#d6336c'
    context.beginPath()
    context.arc(300, 200, 110, 0, Math.PI * 2)
    context.fill()
    return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()))
  })
  return { name: 'cena.png', mimeType: 'image/png', buffer: Buffer.from(bytes) }
}

test('remover fundo com IA: pergunta antes de baixar, separa o objeto de um fundo com textura, e nada vem de fora do site', async ({ page }) => {
  test.setTimeout(180_000)
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  const models = () => requests.filter((url) => url.includes('/modelos/')).length
  await openTool(page, '/imagens/remover-fundo', 'Remover fundo')
  test.skip(!(await hasOffscreenCanvas(page)), 'este motor não tem OffscreenCanvas')
  await chooseFiles(page, [await makeScene(page)])
  // Com IA (o padrão), a prévia mostra a foto: o recorte aparece no resultado.
  await expect(page.getByRole('radio', { name: 'Inteligência artificial' })).toBeChecked()
  await expect(page.getByRole('img', { name: 'Original: cena.png' })).toBeVisible()

  // "Agora não" não baixa nada.
  const start = action(page, 'Remover fundo')
  await expect(start).toBeEnabled({ timeout: 30_000 })
  await start.click()
  const question = page.getByRole('alertdialog', { name: 'Baixar o modelo de remoção de fundo?' })
  await expect(question).toContainText('57,4 MB')
  await question.getByRole('button', { name: 'Agora não' }).click()
  await expect(question).toHaveCount(0)
  expect(models()).toBe(0)

  await start.click()
  await question.getByRole('button', { name: 'Baixar e remover' }).click()
  const download = action(page, 'Baixar')
  await expect(download).toBeVisible({ timeout: 120_000 })
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
  expect(file.suggestedFilename()).toBe('cena-sem-fundo.png')
  await expect(page.getByRole('listitem').filter({ hasText: /^Tamanho: \d+ KB$/ })).toBeVisible()
  const bytes = new Uint8Array(await readFile(await file.path()))
  const center = await pixelAt(page, bytes, 300, 200)
  expect(center[3]).toBe(255)
  expectColor(center, [0xd6, 0x33, 0x6c])
  for (const [x, y] of [
    [5, 5],
    [595, 395],
    [120, 200],
  ] as const)
    expect((await pixelAt(page, bytes, x, y))[3]).toBe(0)
  expect(models()).toBeGreaterThan(0)

  // Guardado no aparelho: a próxima não pergunta nem baixa de novo. Fundo trocado por branco.
  const before = models()
  await action(page, 'Escolher outras imagens').click()
  await chooseFiles(page, [await makeScene(page)])
  await page.getByRole('radio', { name: 'Cor', exact: true }).click()
  await action(page, 'Remover fundo').click()
  await expect(download).toBeVisible({ timeout: 120_000 })
  await expect(question).toHaveCount(0)
  expect(models()).toBe(before)
  const [again] = await Promise.all([page.waitForEvent('download'), download.click()])
  const filled = new Uint8Array(await readFile(await again.path()))
  expectColor(await pixelAt(page, filled, 5, 5), [255, 255, 255])
  expect((await pixelAt(page, filled, 5, 5))[3]).toBe(255)

  const origin = new URL(page.url()).origin
  expect(requests.filter((url) => !url.startsWith('blob:') && !url.startsWith('data:') && new URL(url).origin !== origin)).toEqual([])
})

test('cores: a paleta traz as da imagem', async ({ page }) => {
  await openTool(page, '/imagens/cores', 'Extrair cores')
  await chooseFiles(page, [await makeImage(page)])
  const list = page.getByRole('list', { name: 'Cores principais' })
  await expect(list).toContainText('#ffffff', { timeout: 30_000 })
  await expect(list).toContainText('#d02020')
  // As porcentagens somam 100; a cor com quase nada diz isso.
  const shares = await list.getByText(/ da imagem$/).allInnerTexts()
  expect(shares.length).toBeGreaterThan(1)
  expect(shares.reduce((sum, text) => sum + (Number(/^(\d+)%/.exec(text)?.[1]) || 0), 0)).toBe(100)
  expect(Object.keys(unzip((await process(page, 'Exportar paleta')).bytes))).toContain('alvo-paleta.css')
})

test('favicon: todos os tamanhos, e o ICO abre', async ({ page }) => {
  await openTool(page, '/imagens/favicon', 'Criar favicon')
  await chooseFiles(page, [await makeImage(page, 'image/png', 512, 512)])
  const files = unzip((await process(page, 'Criar ícones')).bytes)
  expect(Object.keys(files).toSorted()).toEqual(['apple-touch-icon.png', 'codigo-html.txt', 'favicon-16x16.png', 'favicon-32x32.png', 'favicon.ico', 'icon-192.png', 'icon-512.png', 'site.webmanifest'])
  expect(await sizeOf(page, files['icon-192.png'] as Uint8Array)).toEqual([192, 192])
  expect(await sizeOf(page, files['apple-touch-icon.png'] as Uint8Array)).toEqual([180, 180])
})

test('comparar: diz quanto mudou', async ({ page }) => {
  await openTool(page, '/imagens/comparar', 'Comparar imagens')
  const a = await makeImage(page)
  await chooseFiles(page, [a, { ...a, name: 'igual.png' }])
  await expect(page.getByText('As imagens são iguais.')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('radio', { name: 'Lado a lado' }).click()
  await expect(page.getByRole('img', { name: 'igual.png' })).toBeVisible()
})

test('HEIC: abre nas ferramentas de sempre e converte para JPG e PNG', async ({ page }) => {
  await page.goto('/imagens/converter')
  test.skip(!(await hasOffscreenCanvas(page)), 'este motor não tem OffscreenCanvas')
  await page.locator('input[type="file"]').first().setInputFiles(fixture('quadrantes.heic'))
  await expect(page.getByRole('button', { name: 'Converter', exact: true }).filter({ visible: true }).first()).toBeEnabled({ timeout: 60_000 })
  await page.getByRole('radio', { name: 'PNG' }).click()
  await page.getByRole('button', { name: 'Converter', exact: true }).filter({ visible: true }).first().click()
  const button = page.getByRole('button', { name: 'Baixar imagem', exact: true }).filter({ visible: true }).first()
  await expect(button).toBeVisible({ timeout: 30_000 })
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()])
  expect(file.suggestedFilename()).toBe('quadrantes.png')
  const bytes = new Uint8Array(await readFile(await file.path()))
  const original = new Uint8Array(await readFile(fixture('quadrantes.png')))
  const [a, b] = [await pixelAt(page, bytes, 10, 10), await pixelAt(page, original, 10, 10)]
  for (let channel = 0; channel < 3; channel += 1) expect(Math.abs((a[channel] ?? 0) - (b[channel] ?? 0))).toBeLessThan(40)
})

test('arquivo que não é imagem é recusado', async ({ page }) => {
  await openTool(page, '/imagens/remover-fundo', 'Remover fundo')
  await chooseFiles(page, [fixture('texto.png')])
  await expect(page.getByText('Não foi possível abrir o arquivo: ele pode estar danificado').first()).toBeVisible()
})
