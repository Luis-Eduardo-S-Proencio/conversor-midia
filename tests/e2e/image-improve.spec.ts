import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { button, download, expectColor, expectImage, expectNoAxeViolations, fileInput, fixture, hasOffscreenCanvas, openImageTool, pixelAt } from './image-tool.ts'
import { errorsOf, watchErrors } from './kit-tool.ts'
import { horizontalOverflow } from './video-tool.ts'

// Melhorar imagem: com inteligência artificial (o padrão, menos no celular) ou por cálculo, com a nitidez, o ruído e a
// ampliação numa gravação só, e o antes e depois em tamanho real.

test.describe.configure({ timeout: 90_000 })

test.beforeEach(({ page }) => watchErrors(page))
test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const openTool = (page: Page, address = '/imagens/melhorar') => openImageTool(page, address, 'Melhorar imagem')
const compare = (page: Page) => page.getByRole('group', { name: 'Antes e depois em tamanho real' })
const ready = (page: Page) => expect(compare(page)).toHaveAttribute('aria-busy', 'false')

/** Por cálculo, com cada força nos controles. No celular, é o único jeito: a escolha não aparece. */
async function chooseMath(page: Page) {
  const ai = page.getByRole('radio', { name: 'Inteligência artificial' })
  if (test.info().project.name === 'mobile') await expect(ai).toHaveCount(0)
  else await page.getByRole('radio', { name: 'Cálculo' }).click()
  await page.getByRole('radio', { name: 'Manuais' }).click()
}

interface Drawing {
  name?: string
  type?: 'image/png' | 'image/jpeg'
  width?: number
  height?: number
  /** Amplitude do grão. */
  grain?: number
}

/** Cinza claro com um quadrado escuro no meio e, se pedido, grão. */
async function photo(page: Page, { name = 'alvo.png', type = 'image/png', width = 400, height = 300, grain = 0 }: Drawing = {}) {
  const bytes = await page.evaluate(
    async ({ type, width, height, grain }) => {
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      const pixels = context.createImageData(width, height)
      let state = 77
      for (let pixel = 0; pixel < width * height; pixel += 1) {
        state = (state * 16807) % 2147483647
        const [x, y] = [pixel % width, Math.floor(pixel / width)]
        const dark = x >= width * 0.3 && x < width * 0.7 && y >= height * 0.3 && y < height * 0.7
        const value = (dark ? 60 : 190) + ((state / 2147483647) * 2 - 1) * grain
        pixels.data.set([value, value, value, 255], pixel * 4)
      }
      context.putImageData(pixels, 0, 0)
      return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.95 })).arrayBuffer()))
    },
    { type, width, height, grain },
  )
  return { name, mimeType: type, buffer: Buffer.from(bytes) }
}

/** Foto grande feita e escolhida dentro da página: passar milhões de bytes de um lado ao outro demoraria mais que o teste. */
async function chooseLarge(page: Page, width: number, height: number) {
  await page.evaluate(
    async ({ width, height }) => {
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      context.fillStyle = '#fff'
      context.fillRect(0, 0, width, height)
      context.fillStyle = '#c00'
      context.fillRect(width / 4, height / 3, width / 3, height / 3)
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
      const transfer = new DataTransfer()
      transfer.items.add(new File([blob], 'grande.jpg', { type: 'image/jpeg' }))
      const input = document.querySelector<HTMLInputElement>('input[type="file"]')
      if (!input) throw new Error('input ausente')
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    },
    { width, height },
  )
  await expect(page.getByText(new RegExp(`^JPG · ${width} × ${height}`))).toBeVisible({ timeout: 20_000 })
}

/** Uma linha da imagem decodificada no próprio navegador (só o vermelho). */
async function row(page: Page, bytes: Uint8Array, y: number): Promise<number[]> {
  return page.evaluate(
    async ({ data, y }) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('canvas indisponível')
      context.drawImage(bitmap, 0, 0)
      const pixels = context.getImageData(0, y, bitmap.width, 1).data
      return Array.from({ length: bitmap.width }, (_, x) => pixels[x * 4] ?? -1)
    },
    { data: Array.from(bytes), y },
  )
}

const deviation = (values: number[]) => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length)
}

test('sem os recursos necessários, a página explica que o navegador não é compatível', async ({ page }) => {
  await page.goto('/imagens/melhorar')
  test.skip(await hasOffscreenCanvas(page), 'este motor tem os recursos necessários')
  await expect(page.getByText(/não tem os recursos necessários para processar imagens/)).toBeVisible()
})

test('nitidez (endereço antigo): o contorno fica mais marcado, e o liso não muda', async ({ page }) => {
  await page.goto('/imagens/nitidez')
  await expect(page.getByRole('heading', { level: 1, name: 'Melhorar imagem' })).toBeVisible()
  test.skip(!(await hasOffscreenCanvas(page)), 'motor sem OffscreenCanvas')
  await expect(page.getByRole('button', { name: 'Nitidez' })).toHaveAttribute('aria-pressed', 'true')
  await fileInput(page).setInputFiles(await photo(page))
  await chooseMath(page)
  await ready(page)
  await button(page, 'Melhorar').click()
  await expect(page.getByRole('heading', { name: 'Imagem melhorada' })).toBeFocused()
  const result = await download(page, button(page, 'Baixar imagem'))
  expect(result.name).toBe('alvo-melhorada.png')
  expectImage(result.bytes, 'png', 400, 300)
  const line = await row(page, result.bytes, 150)
  expect(line[20]).toBe(190)
  expect(line[118] ?? 0).toBeGreaterThan(195) // o claro, encostado no quadrado, clareia
  expect(line[121] ?? 99).toBeLessThan(55) // o escuro, escurece
})

test('reduzir ruído: menos grão nas áreas lisas, com o quadrado no lugar', async ({ page }) => {
  await openTool(page, '/imagens/melhorar?modo=ruido')
  const original = await photo(page, { grain: 16 })
  await fileInput(page).setInputFiles(original)
  await chooseMath(page)
  await expect(page.getByRole('slider', { name: 'Reduzir ruído' })).toHaveValue('50')
  await page.getByRole('slider', { name: 'Reduzir ruído' }).fill('70')
  await button(page, 'Melhorar').click()
  const result = await download(page, button(page, 'Baixar imagem'))
  const [before, after] = [await row(page, new Uint8Array(original.buffer), 30), await row(page, result.bytes, 30)]
  expect(deviation(after.slice(10, 390))).toBeLessThan(deviation(before.slice(10, 390)) * 0.35)
  const middle = await row(page, result.bytes, 150)
  expect(middle[200]).toBeLessThan(75)
  expect(middle[60]).toBeGreaterThan(175)
})

test('ampliar 3× (endereço antigo) com nitidez e ruído juntos: uma gravação só, medidas e cores certas', async ({ page }) => {
  await page.goto('/imagens/ampliar')
  await expect(page.getByRole('heading', { level: 1, name: 'Melhorar imagem' })).toBeVisible()
  test.skip(!(await hasOffscreenCanvas(page)), 'motor sem OffscreenCanvas')
  await fileInput(page).setInputFiles(fixture('quadrantes.png'))
  await expect(page.getByRole('radio', { name: '2×' })).toBeChecked()
  await page.getByRole('radio', { name: '3×' }).click()
  await chooseMath(page)
  await page.getByRole('slider', { name: 'Nitidez' }).fill('60')
  await page.getByRole('slider', { name: 'Reduzir ruído' }).fill('20')
  await expect(page.getByText('De 64 × 64 para 192 × 192')).toBeVisible()
  await button(page, 'Melhorar').click()
  const result = await download(page, button(page, 'Baixar imagem'))
  expectImage(result.bytes, 'png', 192, 192)
  expectColor(await pixelAt(page, result.bytes, 48, 48), [255, 0, 0])
  expectColor(await pixelAt(page, result.bytes, 144, 48), [0, 255, 0])
  expect((await pixelAt(page, result.bytes, 150, 150))[3]).toBe(0)
})

test('antes e depois em tamanho real: a marca anda, e o detalhe é o do arquivo', async ({ page }) => {
  await openTool(page)
  const original = await photo(page, { width: 1600, height: 1200 })
  await fileInput(page).setInputFiles(original)
  await chooseMath(page)
  await ready(page)
  const tile = page.getByRole('img', { name: 'Depois: detalhe de alvo.png' })
  const pixel = (x: number, y: number) => tile.evaluate((canvas: HTMLCanvasElement, at) => canvas.getContext('2d')?.getImageData(at.x, at.y, 1, 1).data[0], { x, y })
  await expect.poll(() => pixel(20, 20)).toBe(60) // o meio da foto: dentro do quadrado escuro
  // Tocar no canto da foto leva o detalhe para lá, na parte clara.
  const map = page.getByRole('img', { name: 'Pré-visualização de alvo.png' })
  await map.click({ position: { x: 4, y: 4 } })
  await expect.poll(() => pixel(20, 20)).toBe(190)
  // Com as setas, volta para o meio.
  const marker = page.getByRole('button', { name: 'Parte mostrada: mova com as setas' })
  await marker.focus()
  for (let step = 0; step < 12 && (await pixel(20, 20)) !== 60; step += 1) {
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')
    await ready(page)
  }
  expect(await pixel(20, 20)).toBe(60)
  expect(await horizontalOverflow(page)).toBe(0)
})

test('nada ligado: o botão explica; aumento grande demais também', async ({ page }) => {
  await openTool(page)
  await chooseLarge(page, 5000, 3500)
  await chooseMath(page)
  await ready(page)
  await page.getByRole('slider', { name: 'Nitidez' }).fill('0')
  await expect(button(page, 'Melhorar')).toBeDisabled()
  await expect(page.getByText('Escolha a nitidez, a redução de ruído ou um tamanho maior.').filter({ visible: true })).toBeVisible()
  await page.getByRole('radio', { name: '4×' }).click()
  await expect(page.getByText(/ultrapassaria 268 megapixels/).filter({ visible: true })).toBeVisible()
  await expect(button(page, 'Melhorar')).toBeDisabled()
  await page.getByRole('radio', { name: '1,5×' }).click()
  await expect(button(page, 'Melhorar')).toBeEnabled()
})

test('lote: estragada recusada, as outras num ZIP; mudar as opções refaz; nada sai do aparelho', async ({ page, baseURL }) => {
  const requests: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (url.startsWith('blob:') || url.startsWith('data:')) return
    if (!url.startsWith(baseURL ?? '') || request.method() !== 'GET') requests.push(`${request.method()} ${url}`)
  })
  await openTool(page)
  const whole = await readFile(fixture('quadrantes.png'))
  await fileInput(page).setInputFiles([
    await photo(page, { name: 'a.jpg', type: 'image/jpeg' }),
    { name: 'b.tif', mimeType: 'image/tiff', buffer: await readFile(fixture('quadrantes.tif')) },
    { name: 'cortada.png', mimeType: 'image/png', buffer: whole.subarray(0, 20) },
    { name: 'texto.png', mimeType: 'image/png', buffer: await readFile(fixture('texto.png')) },
  ])
  await expect(page.getByRole('status')).toHaveText('2 arquivos prontos para melhorar. 2 arquivos recusados; os motivos estão na lista.')
  await chooseMath(page)
  await page.getByRole('radio', { name: 'Original' }).click()
  await button(page, 'Melhorar 2 imagens').click()
  await expect(page.getByRole('heading', { name: '2 imagens melhoradas' })).toBeFocused()
  const zip = await download(page, page.getByRole('button', { name: /^Baixar \d+ imagens em ZIP$/ }))
  expect(zip.name).toBe('imagens-melhoradas.zip')
  const files = unzipSync(zip.bytes)
  expect(Object.keys(files).sort()).toEqual(['a-melhorada.jpg', 'b-melhorada.png'])
  expectImage(files['a-melhorada.jpg']!, 'jpeg', 400, 300)
  expectImage(files['b-melhorada.png']!, 'png', 64, 64)

  await button(page, 'Alterar opções').click()
  await page.getByRole('radio', { name: '2×' }).click()
  await button(page, 'Melhorar 2 imagens').click()
  const larger = unzipSync((await download(page, page.getByRole('button', { name: /^Baixar \d+ imagens em ZIP$/ }))).bytes)
  expectImage(larger['a-melhorada.jpg']!, 'jpeg', 800, 600)
  expect(requests).toEqual([])
})

test('cancelar no meio, e a seguinte funciona', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'precisa de um processamento longo e previsível: conferido no Chromium desktop')
  await openTool(page)
  await chooseLarge(page, 5000, 4000)
  await chooseMath(page)
  await ready(page)
  await page.getByRole('slider', { name: 'Reduzir ruído' }).fill('60')
  await button(page, 'Melhorar').click()
  await button(page, 'Cancelar').click()
  await expect(page.getByRole('status')).toHaveText('Melhoria cancelada.')
  await page.getByRole('slider', { name: 'Reduzir ruído' }).fill('0')
  await button(page, 'Melhorar').click()
  await expect(page.getByRole('heading', { name: 'Imagem melhorada' })).toBeFocused({ timeout: 30_000 })
})

test('foto de 48 megapixels: nitidez e ruído terminam', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'tamanho conferido uma vez, no Chromium')
  await openTool(page)
  await chooseLarge(page, 8000, 6000)
  await chooseMath(page)
  await page.getByRole('slider', { name: 'Reduzir ruído' }).fill('40')
  await button(page, 'Melhorar').click()
  await expect(page.getByRole('heading', { name: 'Imagem melhorada' })).toBeFocused({ timeout: 80_000 })
  const result = await download(page, button(page, 'Baixar imagem'))
  expectImage(result.bytes, 'jpeg', 8000, 6000)
})

test('com IA: pergunta antes de baixar, amplia com o contorno firme, compara em tamanho real, não baixa de novo, e nada vem de fora do site', async ({ page, baseURL }, testInfo) => {
  test.skip(!['desktop', 'firefox'].includes(testInfo.project.name), 'o modelo é o mesmo em todas as larguras: conferido no Chromium e no Firefox')
  test.setTimeout(180_000)
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  const models = () => requests.filter((url) => url.includes('/modelos/')).length
  await openTool(page, '/imagens/melhorar?modo=ampliar')
  test.skip(!(await hasOffscreenCanvas(page)), 'motor sem OffscreenCanvas')
  await fileInput(page).setInputFiles(await photo(page, { width: 120, height: 90 }))
  await expect(page.getByRole('radio', { name: 'Inteligência artificial' })).toBeChecked()
  await expect(page.getByText('De 120 × 90 para 240 × 180')).toBeVisible()
  await expect(compare(page)).toHaveCount(0)

  // "Agora não" não baixa nada.
  await button(page, 'Melhorar').click()
  const question = page.getByRole('alertdialog', { name: 'Baixar os modelos de inteligência artificial?' })
  await expect(question).toContainText('20,6 MB')
  await expect(question).toContainText('Sua foto não é enviada')
  await question.getByRole('button', { name: 'Agora não' }).click()
  await expect(question).toHaveCount(0)
  expect(models()).toBe(0)

  await button(page, 'Melhorar').click()
  await question.getByRole('button', { name: 'Baixar e melhorar' }).click()
  await expect(page.getByRole('heading', { name: 'Imagem melhorada' })).toBeFocused({ timeout: 120_000 })
  await expect(page.getByText('Tipo reconhecido: desenho ou texto.')).toBeVisible()
  const result = await download(page, button(page, 'Baixar imagem'))
  expect(result.name).toBe('alvo-melhorada.png')
  expectImage(result.bytes, 'png', 240, 180)
  const line = await row(page, result.bytes, 90)
  expect(Math.abs((line[20] ?? 0) - 190)).toBeLessThanOrEqual(8)
  expect(Math.abs((line[120] ?? 0) - 60)).toBeLessThanOrEqual(8)
  // O quadrado começa no pixel 72 (36 no original): o modelo deixa a borda em até 2 pixels; o cálculo, em mais.
  expect(line.slice(60, 84).filter((value) => value > 85 && value < 165).length).toBeLessThanOrEqual(2)
  expect(models()).toBeGreaterThan(0)

  // O resultado sobre o original, um pixel do arquivo por ponto da tela, com a divisória.
  await expect(page.getByRole('radio', { name: 'Comparar' })).toBeChecked()
  const after = compare(page).getByRole('img', { name: 'Depois: alvo.png' })
  await expect(after).toBeVisible()
  expect(await after.evaluate((image) => [image.clientWidth, image.clientHeight])).toEqual([240, 180])
  await compare(page).getByRole('slider', { name: 'Divisória entre antes e depois' }).fill('20')
  await expectNoAxeViolations(page)
  expect(await horizontalOverflow(page)).toBe(0)

  // Guardado no aparelho: a próxima não pergunta nem baixa de novo.
  const before = models()
  await button(page, 'Alterar opções').click()
  await page.getByRole('radio', { name: '4×' }).click()
  await button(page, 'Melhorar').click()
  await expect(page.getByRole('heading', { name: 'Imagem melhorada' })).toBeFocused({ timeout: 120_000 })
  await expect(question).toHaveCount(0)
  expectImage((await download(page, button(page, 'Baixar imagem'))).bytes, 'png', 480, 360)
  expect(models()).toBe(before)
  expect(requests.filter((url) => !url.startsWith(baseURL ?? '') && !url.startsWith('blob:') && !url.startsWith('data:'))).toEqual([])
})

test('no celular, é por cálculo e automático: sem a escolha da inteligência artificial e sem baixar modelo', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'só o celular fica sem a inteligência artificial')
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await openTool(page)
  await fileInput(page).setInputFiles(await photo(page))
  await ready(page)
  await expect(page.getByRole('radio', { name: 'Automáticos' })).toBeChecked()
  await expect(page.getByText('De 400 × 300 para 1600 × 1200')).toBeVisible()
  await expect(page.getByText('Como melhorar')).toHaveCount(0)
  await expect(page.getByText('Inteligência artificial', { exact: true })).toHaveCount(0)
  await button(page, 'Melhorar').click()
  await expect(page.getByRole('heading', { name: 'Imagem melhorada' })).toBeFocused({ timeout: 30_000 })
  expectImage((await download(page, button(page, 'Baixar imagem'))).bytes, 'png', 1600, 1200)
  await expect(page.getByRole('radio', { name: 'Comparar' })).toBeChecked()
  await expect(compare(page).getByRole('img', { name: 'Depois: alvo.png' })).toBeVisible()
  expect(await horizontalOverflow(page)).toBe(0)
  await expectNoAxeViolations(page)
  expect(requests.filter((url) => url.includes('/modelos/') || url.includes('ort-wasm'))).toEqual([])
})

test('acessibilidade, rolagem lateral e alvos de toque', async ({ page }, testInfo) => {
  test.skip(!['desktop', 'tablet', 'mobile'].includes(testInfo.project.name), 'o axe independe do motor: conferido no Chromium nas três larguras')
  await openTool(page)
  await expectNoAxeViolations(page)
  await fileInput(page).setInputFiles([await photo(page, { name: 'a.png', width: 1600, height: 1200 }), await photo(page, { name: 'b.png' })])
  await page.getByRole('radio', { name: '2×' }).click()
  // Com a inteligência artificial (o padrão, menos no celular), sem o antes e depois; com o cálculo, ele volta.
  if (testInfo.project.name !== 'mobile') {
    await expect(page.getByRole('radio', { name: 'Inteligência artificial' })).toBeChecked()
    await expectNoAxeViolations(page)
    expect(await horizontalOverflow(page)).toBe(0)
    await page.getByRole('radio', { name: 'Cálculo' }).click()
    await ready(page)
    await expectNoAxeViolations(page)
  }
  await page.getByRole('radio', { name: 'Manuais' }).click()
  await ready(page)
  await expectNoAxeViolations(page)
  expect(await horizontalOverflow(page)).toBe(0)
  if (testInfo.project.name === 'mobile') {
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('a, button, input, select, [role="radio"]')]
        .filter((element) => !element.closest('p') && element.getClientRects().length > 0)
        .map((element) => ({ text: element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '', ...element.getBoundingClientRect().toJSON() }) as { text: string; width: number; height: number })
        .filter(({ width, height }) => height > 1 && (height < 44 || width < 24))
        .map(({ text }) => text),
    )
    expect(small).toEqual([])
  }
  await button(page, 'Melhorar 2 imagens').click()
  await expect(page.getByRole('heading', { name: '2 imagens melhoradas' })).toBeFocused({ timeout: 30_000 })
  await expectNoAxeViolations(page)
  expect(await horizontalOverflow(page)).toBe(0)
})
