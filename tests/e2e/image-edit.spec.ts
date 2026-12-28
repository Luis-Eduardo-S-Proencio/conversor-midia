import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { backToGroups, isWide, openPanel, reveal } from './dock.ts'
import { expectColor, expectImage, expectNoAxeViolations, expectUniformGray, fixture, hasOffscreenCanvas, pixelAt, redRowAt, stripesPng } from './image-tool.ts'
import { errorsOf, unzip, watchErrors, type Downloaded, type Payload } from './kit-tool.ts'
import { horizontalOverflow } from './video-tool.ts'

// Editar imagem: cada função que era uma ferramenta, conferida no arquivo, e o que só o editor faz (várias edições
// numa exportação só, desfazer, esta ou todas).

test.describe.configure({ timeout: 90_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const EXPORT_TIMEOUT = 60_000
const exportSheet = (page: Page) => page.getByRole('dialog', { name: 'Exportar' })
const preview = (page: Page, name: string) => page.getByRole('img', { name: `Prévia: ${name}`, includeHidden: true })
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const cropArea = (page: Page) => page.getByRole('group', { name: /Área de recorte/ })

/** Abre o editor com as imagens, já no grupo pedido. */
async function openEditor(page: Page, files: string[] | Payload[], query = '') {
  watchErrors(page)
  await page.goto(`/imagens/editar${query}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Editar imagem' })).toBeVisible()
  test.skip(!(await hasOffscreenCanvas(page)), 'Este motor não tem OffscreenCanvas (WebKit do Playwright no Windows).')
  await page.locator('input[type="file"]').first().setInputFiles(files)
  await expect(page.getByRole('img', { name: /^Prévia: /, includeHidden: true })).toBeAttached({ timeout: 30_000 })
}

/** Uma cópia do escolhido: no computador, pelo botão Duplicar; na barra do celular, Copiar vira Colar. */
async function duplicate(page: Page) {
  if (isWide(page)) return page.getByRole('button', { name: 'Duplicar' }).click()
  await (await reveal(page.getByRole('button', { name: 'Copiar', exact: true }))).click()
  await page.getByRole('button', { name: 'Colar', exact: true }).click()
}

/** A lista do painel; na barra, atrás do botão dela. */
const elementList = (page: Page) => reveal(page.getByRole('list', { name: 'Elementos da foto' }))

const sizeTab = (page: Page) => page.getByRole('tab', { name: 'Tamanho', exact: true }).click()

/** Exporta e baixa (o ZIP, com várias). */
async function exportImage(page: Page, doneLabel = 'Imagem pronta'): Promise<Downloaded> {
  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  const sheet = exportSheet(page)
  await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(sheet.getByRole('heading', { name: doneLabel })).toBeFocused({ timeout: EXPORT_TIMEOUT })
  const [file] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: /^Baixar( \d+ arquivos em ZIP)?$/ }).click()])
  return { name: file.suggestedFilename(), bytes: new Uint8Array(await readFile(await file.path())) }
}

/** Fundo branco com um quadrado vermelho no meio (ou quatro quadrantes coloridos). */
async function makeImage(page: Page, { type = 'image/png', width = 200, height = 120, quadrants = false }: { type?: 'image/png' | 'image/jpeg'; width?: number; height?: number; quadrants?: boolean } = {}): Promise<Payload> {
  await page.goto('/imagens/editar')
  test.skip(!(await hasOffscreenCanvas(page)), 'Este motor não tem OffscreenCanvas (WebKit do Playwright no Windows).')
  const bytes = await page.evaluate(
    async ({ type, width, height, quadrants }) => {
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
      context.fillStyle = '#d02020'
      if (quadrants) {
        for (const [index, color] of ['#ff0000', '#00ff00', '#0000ff', '#ffff00'].entries()) {
          context.fillStyle = color
          context.fillRect(((index % 2) * width) / 2, (Math.floor(index / 2) * height) / 2, width / 2, height / 2)
        }
      } else context.fillRect(width * 0.3, height * 0.3, width * 0.4, height * 0.4)
      return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.95 })).arrayBuffer()))
    },
    { type, width, height, quadrants },
  )
  return { name: type === 'image/png' ? 'alvo.png' : 'alvo.jpg', mimeType: type, buffer: Buffer.from(bytes) }
}

async function tabTo(page: Page, target: Locator) {
  for (let presses = 0; presses < 60; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return
    await page.keyboard.press('Tab')
  }
  throw new Error('O elemento não foi alcançado com Tab')
}

/** Quantos pixels passam na conta, num pedaço da imagem. */
const countPixels = (page: Page, bytes: Uint8Array, area: [number, number, number, number], kind: 'white' | 'blue') =>
  page.evaluate(
    async ({ data, area: [x, y, width, height], kind }) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')
      context?.drawImage(bitmap, 0, 0)
      const { data: pixels } = context?.getImageData(x, y, width, height) ?? { data: [] }
      let found = 0
      for (let index = 0; index < pixels.length; index += 4) {
        const [r = 0, g = 0, b = 0] = [pixels[index], pixels[index + 1], pixels[index + 2]]
        if (kind === 'white' ? r > 240 && g > 240 : r < 60 && b > 200) found += 1
      }
      return found
    },
    { data: Array.from(bytes), area, kind },
  )

test('sem os recursos necessários, a página explica que o navegador não é compatível', async ({ page }) => {
  await page.goto('/imagens/editar')
  test.skip(await hasOffscreenCanvas(page), 'este motor tem os recursos necessários')
  await expect(page.getByText(/não tem os recursos necessários para processar arquivos/)).toBeVisible()
  await expect(page.locator('input[type="file"]')).toHaveCount(0)
})

test.describe('giro', () => {
  test('cada quadrante no lugar certo, com a transparência', async ({ page }) => {
    await openEditor(page, [fixture('quadrantes.png')], '?painel=recorte')
    await page.getByRole('button', { name: 'Girar à direita' }).click()
    await expect(await reveal(page.getByText('Girada 90° para a direita.'))).toBeVisible()
    const { name, bytes } = await exportImage(page)
    expect(name).toBe('quadrantes-editada.png')
    expectImage(bytes, 'png', 64, 64)
    expectColor(await pixelAt(page, bytes, 16, 16), [0, 0, 255]) // o azul, que estava embaixo à esquerda
    expectColor(await pixelAt(page, bytes, 48, 16), [255, 0, 0])
    expectColor(await pixelAt(page, bytes, 48, 48), [0, 255, 0])
    expect((await pixelAt(page, bytes, 16, 48))[3]).toBe(0)
  })

  test('várias de uma vez: um ZIP, com a orientação EXIF respeitada, sem enviar nada', async ({ page, baseURL }) => {
    const requests: string[] = []
    page.on('request', (request) => {
      const url = request.url()
      if (url.startsWith('blob:') || url.startsWith('data:')) return
      if (!url.startsWith(baseURL ?? '') || request.method() !== 'GET') requests.push(`${request.method()} ${url}`)
    })
    await openEditor(page, [fixture('foto.jpg'), fixture('foto-girada.jpg'), fixture('quadrantes.png')], '?painel=recorte')
    await expect(page.getByRole('button', { name: 'Mostrar quadrantes.png', includeHidden: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Girar à esquerda' }).click()
    const zip = await exportImage(page, 'Imagens prontas')
    expect(zip.name).toBe('imagens-editadas.zip')
    const files = unzip(zip.bytes)
    expect(Object.keys(files).toSorted()).toEqual(['foto-editada.jpg', 'foto-girada-editada.jpg', 'quadrantes-editada.png'])
    expectImage(files['foto-editada.jpg']!, 'jpeg', 48, 64)
    // Aparece em pé (32 × 64) pela orientação EXIF: girada à esquerda, deita com o vermelho, que estava em cima, à esquerda.
    expectImage(files['foto-girada-editada.jpg']!, 'jpeg', 64, 32)
    expectColor(await pixelAt(page, files['foto-girada-editada.jpg']!, 16, 16), [255, 0, 0])
    expectColor(await pixelAt(page, files['foto-girada-editada.jpg']!, 48, 16), [0, 0, 255])
    expect(requests).toEqual([])
  })

  test('espelhar volta ao lugar com outro espelho, e o leitor de tela ouve cada passo', async ({ page }) => {
    await openEditor(page, [fixture('foto.jpg')], '?painel=recorte')
    await page.getByRole('button', { name: 'Espelhar na vertical' }).click()
    await expect(await reveal(page.getByText('Espelhada na vertical.'))).toBeVisible()
    await page.getByRole('button', { name: 'Espelhar na vertical' }).click()
    await expect(await reveal(page.getByText('Na posição original.'))).toBeVisible()
  })
})

test.describe('recorte', () => {
  test('1:1: quadrado no meio, com as medidas antes de exportar', async ({ page }) => {
    await openEditor(page, [fixture('foto.jpg')], '?painel=recorte') // 64 × 48
    await (await reveal(page.getByRole('radio', { name: '1:1' }))).click()
    await expect(await reveal(field(page, 'Margem esquerda'))).toHaveValue('8')
    await expect(await reveal(field(page, 'Largura'))).toHaveValue('48')
    await expect(await reveal(page.getByText('48 × 48', { exact: true }))).toBeVisible()
    const { name, bytes } = await exportImage(page)
    expect(name).toBe('foto-editada.jpg')
    expectImage(bytes, 'jpeg', 48, 48)
  })

  test('medidas digitadas: exatamente o quadrante pedido', async ({ page }) => {
    await openEditor(page, [fixture('quadrantes.png')], '?painel=recorte')
    await (await reveal(field(page, 'Largura'))).fill('32')
    await (await reveal(field(page, 'Altura'))).fill('32')
    await (await reveal(field(page, 'Margem esquerda'))).fill('32')
    const { bytes } = await exportImage(page)
    expectImage(bytes, 'png', 32, 32)
    expectColor(await pixelAt(page, bytes, 16, 16), [0, 255, 0]) // o verde, de cima à direita
  })

  test('arrastar o canto com o mouse: o arquivo sai com a área arrastada, e desfazer é um passo só', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'firefox'].includes(testInfo.project.name), 'arrasto com mouse: conferido no Chromium e no Firefox')
    const image = await makeImage(page, { width: 400, height: 300, quadrants: true })
    await openEditor(page, [image], '?painel=recorte')
    await expect(cropArea(page)).toBeVisible()
    const stage = await page.getByRole('img', { name: 'Prévia: alvo.png' }).boundingBox()
    const corner = await page.getByRole('button', { name: /Canto inferior direito/ }).boundingBox()
    if (!corner || !stage) throw new Error('canto ausente')
    const [x, y] = [corner.x + corner.width / 2, corner.y + corner.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - stage.width / 4, y - stage.height / 4, { steps: 6 })
    await page.mouse.move(x - stage.width / 2 - 2, y - stage.height / 2 - 2, { steps: 6 })
    await page.mouse.up()
    const width = Number(await field(page, 'Largura').inputValue())
    expect(Math.abs(width - 198)).toBeLessThanOrEqual(4)

    const { bytes } = await exportImage(page)
    expectColor(await pixelAt(page, bytes, 10, 10), [255, 0, 0])
    expectColor(await pixelAt(page, bytes, width - 3, 100), [255, 0, 0]) // nada do verde ao lado
    await exportSheet(page).getByRole('button', { name: 'Fechar', exact: true }).click()
    await page.getByRole('button', { name: 'Desfazer' }).click()
    await expect(await reveal(field(page, 'Largura'))).toHaveValue('400')
  })

  test('teclado: as setas movem a área', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'firefox'].includes(testInfo.project.name), 'Tab segue a configuração do sistema no WebKit e não existe no celular')
    await openEditor(page, [fixture('foto.jpg')], '?painel=recorte')
    await (await reveal(page.getByRole('radio', { name: '1:1' }))).click()
    await expect(await reveal(field(page, 'Margem esquerda'))).toHaveValue('8')
    await cropArea(page).focus()
    // A foto de 64 px aparece ampliada: um passo da seta é uma fração de pixel, que precisa se somar às outras.
    await page.keyboard.press('Shift+ArrowLeft')
    await expect(await reveal(field(page, 'Margem esquerda'))).toHaveValue('7')
    for (let press = 0; press < 16; press += 1) await page.keyboard.press('ArrowRight')
    await expect(await reveal(field(page, 'Margem esquerda'))).toHaveValue('9')
  })

  test('medida errada aparece na hora; "Usar a imagem inteira" desfaz o recorte', async ({ page }) => {
    await openEditor(page, [fixture('quadrantes.png')], '?painel=recorte')
    await (await reveal(field(page, 'Margem esquerda'))).fill('40') // com 64 px de largura, passa da borda
    await expect(page.getByRole('alert')).toHaveText('A área ultrapassa a borda direita da imagem, que tem 64 px de largura. Diminua a margem esquerda ou a largura.')
    await expect(await reveal(field(page, 'Largura'))).toHaveAttribute('aria-invalid', 'true')
    await (await reveal(field(page, 'Largura'))).fill('24')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(await reveal(page.getByText('24 × 64', { exact: true }))).toBeVisible()

    await page.getByRole('button', { name: 'Usar a imagem inteira' }).click()
    await expect(await reveal(field(page, 'Largura'))).toHaveValue('64')
    await expect(await reveal(page.getByRole('radio', { name: 'Livre' }))).toBeChecked()
  })

  test('foto com orientação EXIF: a área vale para a foto como ela aparece', async ({ page }) => {
    await openEditor(page, [fixture('foto-girada.jpg')], '?painel=recorte') // em pé: 32 × 64, vermelho em cima
    await (await reveal(field(page, 'Altura'))).fill('28')
    const { bytes } = await exportImage(page)
    expectImage(bytes, 'jpeg', 32, 28)
    expectColor(await pixelAt(page, bytes, 16, 14), [255, 0, 0])
  })

  test('girar depois de recortar leva a área junto', async ({ page }) => {
    await openEditor(page, [fixture('quadrantes.png')], '?painel=recorte')
    await (await reveal(field(page, 'Largura'))).fill('32')
    await (await reveal(field(page, 'Altura'))).fill('32')
    await page.getByRole('button', { name: 'Girar à direita' }).click()
    await expect(await reveal(field(page, 'Margem esquerda'))).toHaveValue('32')
    const { bytes } = await exportImage(page)
    expectImage(bytes, 'png', 32, 32)
    expectColor(await pixelAt(page, bytes, 16, 16), [255, 0, 0])
  })

  test('?proporcao=1:1 (um atalho antigo) já abre recortado', async ({ page }) => {
    watchErrors(page)
    await page.goto('/imagens/recortar?proporcao=1:1')
    await expect(page).toHaveURL(/\/imagens\/editar\?.*painel=recorte/)
    test.skip(!(await hasOffscreenCanvas(page)), 'este motor não tem OffscreenCanvas')
    await page.locator('input[type="file"]').first().setInputFiles(fixture('foto.jpg'))
    await openPanel(page, 'Recorte e tamanho')
    await expect(await reveal(page.getByRole('radio', { name: '1:1' }))).toBeChecked()
    await expect(await reveal(field(page, 'Largura'))).toHaveValue('48')
    await expect(page.getByRole('button', { name: 'Desfazer', includeHidden: true })).toBeDisabled()
  })

  test('celular: com a folha fechada dá para arrastar a área, e "Concluir" mostra o resultado', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'no computador o painel fica ao lado')
    await openEditor(page, [fixture('foto.jpg')])
    await openPanel(page, 'Recorte e tamanho')
    await (await reveal(page.getByRole('radio', { name: '1:1' }))).click()
    await expect(cropArea(page)).toBeVisible()
    await expect(await reveal(page.getByText('Arraste os cantos para recortar.'))).toBeVisible()
    await expectNoAxeViolations(page)
    await page.getByRole('button', { name: 'Voltar aos grupos' }).click()
    await expect(cropArea(page)).toHaveCount(0)
    const box = await preview(page, 'foto.jpg').boundingBox()
    expect(box && Math.abs(box.width - box.height)).toBeLessThanOrEqual(1)
  })
})

test.describe('tamanho', () => {
  test('a 50%: metade das medidas, cores e transparência no lugar', async ({ page }) => {
    await openEditor(page, [fixture('quadrantes.png')], '?painel=recorte')
    await sizeTab(page)
    await (await reveal(page.getByLabel('Redimensionar'))).selectOption('percent')
    await expect(await reveal(page.getByText('32 × 32', { exact: true }))).toBeVisible()
    const { bytes } = await exportImage(page)
    expectImage(bytes, 'png', 32, 32)
    expectColor(await pixelAt(page, bytes, 8, 8), [255, 0, 0])
    expectColor(await pixelAt(page, bytes, 24, 8), [0, 255, 0])
    expect((await pixelAt(page, bytes, 24, 24))[3]).toBe(0)
  })

  test('várias em pixels: cabem na largura, e a que já cabe sai como era', async ({ page }) => {
    await openEditor(page, [fixture('foto.jpg'), fixture('quadrantes.png'), fixture('transparente.webp')], '?painel=recorte')
    await expect(page.getByRole('button', { name: 'Mostrar transparente.webp', includeHidden: true })).toBeEnabled()
    await sizeTab(page)
    await (await reveal(page.getByLabel('Redimensionar'))).selectOption('pixels')
    await (await reveal(field(page, 'Largura'))).fill('48')
    const zip = await exportImage(page, 'Imagens prontas')
    await expect(exportSheet(page).getByText('transparente.webp: sem alterações, a original foi mantida, com os metadados.')).toBeVisible()
    const files = unzip(zip.bytes)
    expect(Object.keys(files).toSorted()).toEqual(['foto-editada.jpg', 'quadrantes-editada.png', 'transparente.webp'])
    expectImage(files['foto-editada.jpg']!, 'jpeg', 48, 36)
    expectImage(files['quadrantes-editada.png']!, 'png', 48, 48)
    expect(Buffer.from(files['transparente.webp']!).equals(await readFile(fixture('transparente.webp')))).toBe(true)
  })

  test('sem manter a proporção: medidas exatas; campos por preencher impedem exportar', async ({ page }) => {
    await openEditor(page, [fixture('foto.jpg')], '?painel=recorte')
    await sizeTab(page)
    await (await reveal(page.getByLabel('Redimensionar'))).selectOption('pixels')
    const lock = page.getByRole('button', { name: 'Manter proporção' })
    await lock.click()
    await expect(lock).toHaveAttribute('aria-pressed', 'false')
    await (await reveal(field(page, 'Largura'))).fill('12px')
    await expect(await reveal(field(page, 'Largura'))).toHaveValue('12') // só algarismos
    await (await reveal(field(page, 'Largura'))).fill('20000')
    await expect(page.getByRole('alert')).toHaveText('Use um valor de 1 a 16384 px.')
    await (await reveal(field(page, 'Largura'))).fill('100')
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(exportSheet(page).getByRole('button', { name: 'Exportar', exact: true })).toBeDisabled()
    await expect(exportSheet(page).getByText('Sem manter a proporção, preencha a largura e a altura.')).toBeVisible()
    await exportSheet(page).getByRole('button', { name: 'Fechar', exact: true }).click()
    await expect(exportSheet(page)).toHaveCount(0)

    await openPanel(page, 'Recorte e tamanho')
    await (await reveal(field(page, 'Altura'))).fill('20')
    await expect(await reveal(page.getByText('100 × 20', { exact: true }))).toBeVisible()
    const { bytes } = await exportImage(page)
    expectImage(bytes, 'jpeg', 100, 20)
  })

  test('redução forte sem listras falsas (moiré), inclusive no Firefox', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'firefox'].includes(testInfo.project.name), 'filtro da redução: conferido nos dois motores que processam aqui')
    await makeImage(page)
    const buffer = await stripesPng(page, 800, 40)
    await openEditor(page, [{ name: 'listras.png', mimeType: 'image/png', buffer }], '?painel=recorte')
    await sizeTab(page)
    await (await reveal(page.getByLabel('Redimensionar'))).selectOption('pixels')
    await (await reveal(field(page, 'Largura'))).fill('103')
    const { bytes } = await exportImage(page)
    expectUniformGray(await redRowAt(page, bytes, 2))
  })

  test('redes sociais: medidas exatas, com fundo borrado', async ({ page }) => {
    const image = await makeImage(page)
    await openEditor(page, [image], '?painel=recorte')
    await sizeTab(page)
    await (await reveal(page.getByLabel('Redimensionar'))).selectOption('social')
    await (await reveal(page.getByLabel('Destino da publicação'))).selectOption('story')
    await (await reveal(page.getByRole('radio', { name: 'Fundo desfocado' }))).click()
    const { bytes } = await exportImage(page)
    expectImage(bytes, 'png', 1080, 1920)
    expectColor(await pixelAt(page, bytes, 540, 960), [208, 32, 32])
  })
})

test.describe('cor e efeitos', () => {
  test('preto e branco', async ({ page }) => {
    const image = await makeImage(page)
    await openEditor(page, [image], '?painel=ajustes')
    await (await reveal(page.getByRole('slider', { name: 'Preto e branco' }))).fill('100')
    const { bytes } = await exportImage(page)
    const [r = 0, g = 0, b = 0] = await pixelAt(page, bytes, 100, 60)
    expect(Math.abs(r - g) + Math.abs(g - b)).toBeLessThan(6)
    expectImage(bytes, 'png', 200, 120)
  })

  test('em todas as fotos ou só nesta', async ({ page }) => {
    const image = await makeImage(page)
    await openEditor(page, [image, { ...image, name: 'outra.png' }], '?painel=ajustes')
    await expect(page.getByRole('button', { name: 'Mostrar outra.png', includeHidden: true })).toBeEnabled()
    await (await reveal(page.getByRole('slider', { name: 'Preto e branco' }))).fill('100')
    await (await reveal(page.getByRole('radio', { name: 'Apenas esta' }))).click()
    await (await reveal(page.getByRole('slider', { name: 'Preto e branco' }))).fill('0')
    await (await reveal(page.getByRole('slider', { name: 'Exposição' }))).fill('-50')
    await page.getByRole('button', { name: 'Mostrar outra.png' }).click()
    await openPanel(page, 'Ajustes')
    await expect(await reveal(page.getByRole('slider', { name: 'Exposição' }))).toHaveValue('0')
    await expect(await reveal(page.getByRole('slider', { name: 'Preto e branco' }))).toHaveValue('100')

    const files = unzip((await exportImage(page, 'Imagens prontas')).bytes)
    expectColor(await pixelAt(page, files['alvo-editada.png']!, 100, 60), [104, 16, 16])
    const [r = 0, g = 0] = await pixelAt(page, files['outra-editada.png']!, 100, 60)
    expect(Math.abs(r - g)).toBeLessThan(4)
  })

  test('filtro e desfoque', async ({ page }) => {
    const image = await makeImage(page)
    await openEditor(page, [image], '?painel=efeitos')
    await (await reveal(page.getByRole('radio', { name: 'P&B' }))).click()
    await (await reveal(page.getByRole('slider', { name: 'Força do filtro' }))).fill('100')
    await (await reveal(page.getByRole('slider', { name: 'Desfoque' }))).fill('100')
    const { bytes } = await exportImage(page)
    const [r = 0, g = 0] = await pixelAt(page, bytes, 60, 60) // a borda do quadrado, agora borrada
    expect(Math.abs(r - g)).toBeLessThan(4)
    expect(r).toBeGreaterThan(90)
    expect(r).toBeLessThan(230)
  })
})

test.describe('texto e elementos', () => {
  test('texto entra na imagem, e o teclado move', async ({ page }) => {
    const image = await makeImage(page, { width: 600, height: 400 })
    await openEditor(page, [image], '?painel=texto')
    await page.getByRole('button', { name: 'Adicionar texto' }).click()
    // No celular, nada cobre a foto, e o texto se escreve nela.
    if (!isWide(page)) await expect(page.getByRole('dialog')).toHaveCount(0)
    await (await reveal(page.getByRole('textbox', { name: 'Texto', exact: true }))).fill('OI')
    if (!isWide(page)) await page.keyboard.press('Escape')
    const item = page.getByRole('group', { name: 'Foto editada' }).getByRole('button', { name: 'Texto: OI', exact: true })
    const before = await item.boundingBox()
    await item.focus()
    await page.keyboard.press('Shift+ArrowUp')
    await expect.poll(async () => (await item.boundingBox())?.y).toBeLessThan((before?.y ?? 0) - 5)
    await page.keyboard.press('Shift+ArrowDown')
    const { bytes } = await exportImage(page)
    expect(await countPixels(page, bytes, [250, 150, 100, 100], 'white')).toBeGreaterThan(50)
  })

  test('Delete apaga o escolhido, e desfazer traz de volta', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile' || testInfo.project.name === 'tablet', 'teclado')
    await openEditor(page, [fixture('foto.jpg')], '?painel=texto')
    await page.getByRole('button', { name: 'Adicionar retângulo' }).click()
    const list = page.getByRole('list', { name: 'Elementos da foto' })
    await expect(list).toBeVisible()
    await page.getByRole('group', { name: 'Foto editada' }).getByRole('button', { name: 'Retângulo' }).focus()
    await page.keyboard.press('Delete')
    await expect(list).toHaveCount(0)
    await page.keyboard.press('Control+z')
    await expect(list).toBeVisible()
    await page.keyboard.press('Control+y')
    await expect(list).toHaveCount(0)
  })

  test('forma, linha e desenho à mão saem no arquivo', async ({ page }, testInfo) => {
    const image = await makeImage(page, { width: 400, height: 400 })
    await openEditor(page, [image], '?painel=texto')
    await page.getByRole('button', { name: 'Adicionar elipse' }).click()
    await (await reveal(field(page, 'Cor'))).fill('#0000ff')
    await (await reveal(page.getByRole('switch', { name: 'Preencher' }))).click()
    await page.getByRole('button', { name: 'Adicionar seta' }).click()
    await (await reveal(page.getByRole('slider', { name: 'Posição vertical' }))).fill('90')
    await page.getByRole('button', { name: 'Desenhar' }).click()
    const stage = await preview(page, 'alvo.png').boundingBox()
    if (!stage) throw new Error('prévia ausente')
    const at = (x: number, y: number) => [stage.x + stage.width * x, stage.y + stage.height * y] as const
    await page.mouse.move(...at(0.1, 0.1))
    await page.mouse.down()
    await page.mouse.move(...at(0.5, 0.1), { steps: 8 })
    await page.mouse.move(...at(0.9, 0.1), { steps: 8 })
    await page.mouse.up()
    if (testInfo.project.name === 'desktop') await expect(page.getByRole('list', { name: 'Elementos da foto' })).toContainText('Desenho')
    const { bytes } = await exportImage(page)
    expectColor(await pixelAt(page, bytes, 200, 200), [0, 0, 255])
    expectColor(await pixelAt(page, bytes, 200, 40), [255, 69, 58])
  })

  test('marca d’água: aparece no lugar pedido', async ({ page }) => {
    const image = await makeImage(page, { width: 600, height: 400 })
    await openEditor(page, [image], '?painel=texto')
    await page.getByRole('tab', { name: 'Marca d’água' }).click()
    await (await reveal(page.getByRole('switch', { name: 'Adicionar marca d’água' }))).click()
    await (await reveal(page.getByLabel('Texto da marca'))).fill('MARCA')
    await (await reveal(field(page, 'Cor'))).fill('#0000ff')
    await (await reveal(page.getByRole('slider', { name: 'Opacidade' }))).fill('100')
    const { bytes } = await exportImage(page)
    expect(await countPixels(page, bytes, [400, 340, 200, 60], 'blue')).toBeGreaterThan(100)
    expect(await countPixels(page, bytes, [0, 0, 600, 100], 'blue')).toBe(0)
  })

  test('marca d’água: a alça de cima inclina e arrastar muda o lugar, na hora; o arquivo sai como a prévia', async ({ page }) => {
    const image = await makeImage(page, { width: 600, height: 400 })
    await openEditor(page, [image], '?painel=texto')
    await page.getByRole('tab', { name: 'Marca d’água' }).click()
    await (await reveal(page.getByRole('switch', { name: 'Adicionar marca d’água' }))).click()
    await (await reveal(page.getByLabel('Texto da marca'))).fill('MARCA')
    await (await reveal(field(page, 'Cor'))).fill('#0000ff')
    await (await reveal(page.getByRole('slider', { name: 'Opacidade' }))).fill('100')
    const photo = page.getByRole('group', { name: 'Foto editada' })
    const mark = photo.getByRole('button', { name: 'Marca d’água' })
    await mark.click()
    const stage = await photo.boundingBox()
    const start = await mark.boundingBox()
    if (!stage || !start) throw new Error('prévia ausente')
    expect(start.x).toBeGreaterThan(stage.x + stage.width / 2) // começa embaixo, à direita

    // A alça de cima levada para a direita do centro: um quarto de volta no sentido do relógio.
    const handle = await mark.locator('.cursor-grab').boundingBox()
    if (!handle) throw new Error('sem alça de girar')
    const center = { x: start.x + start.width / 2, y: start.y + start.height / 2 }
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
    await page.mouse.down()
    await page.mouse.move(center.x + 60, center.y - 30, { steps: 6 })
    await page.mouse.move(center.x + 80, center.y, { steps: 6 })
    await page.mouse.up()
    await expect.poll(async () => (await mark.boundingBox())?.height ?? 0).toBeGreaterThan(start.height * 2)

    // Arrastada até o canto de cima, à esquerda.
    const turned = await mark.boundingBox()
    if (!turned) throw new Error('marca sumiu')
    await page.mouse.move(turned.x + turned.width / 2, turned.y + turned.height / 2)
    await page.mouse.down()
    await page.mouse.move(stage.x + 4, stage.y + 4, { steps: 12 })
    await page.mouse.up()
    await expect.poll(async () => (await mark.boundingBox())?.x ?? 0).toBeLessThan(stage.x + stage.width / 4)
    // A camada da tela já desenhou a marca no lugar novo, sem esperar o Worker.
    const blueInLayer = () =>
      photo.locator('canvas[aria-hidden="true"]').evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas.getContext('2d')?.getImageData(0, 0, canvas.width / 4, canvas.height) ?? { data: [] }
        let found = 0
        for (let index = 0; index < data.length; index += 4) if ((data[index + 2] ?? 0) > 200 && (data[index] ?? 0) < 60 && (data[index + 3] ?? 0) > 200) found += 1
        return found
      })
    await expect.poll(blueInLayer).toBeGreaterThan(30)

    // Os controles do painel mostram o mesmo: a marca escolhida abre os ajustes dela.
    await expect(await reveal(page.getByRole('slider', { name: 'Inclinação' }))).toHaveValue('-90')
    await expect(await reveal(page.getByRole('slider', { name: 'Posição horizontal' }))).toHaveValue('0')
    await expect(await reveal(page.getByRole('slider', { name: 'Posição vertical' }))).toHaveValue('0')

    // Em pé, de 12 a cerca de 57 px na largura, colada no alto.
    const { bytes } = await exportImage(page)
    expect(await countPixels(page, bytes, [0, 0, 100, 240], 'blue')).toBeGreaterThan(100)
    expect(await countPixels(page, bytes, [100, 0, 500, 400], 'blue')).toBe(0)
  })

  test('duplicar, mudar a ordem das camadas e travar no lugar', async ({ page }) => {
    await openEditor(page, [fixture('foto.jpg')], '?painel=texto')
    await page.getByRole('button', { name: 'Adicionar retângulo' }).click()
    await duplicate(page)
    await expect((await elementList(page)).getByRole('listitem')).toHaveCount(2)
    // A cópia entra por cima e já escolhida.
    await expect(await reveal(page.getByRole('button', { name: 'Para a frente' }))).toBeDisabled()
    await page.getByRole('button', { name: 'Para trás' }).click()
    await expect(page.getByRole('button', { name: 'Para trás' })).toBeDisabled()
    await expect((await elementList(page)).getByRole('listitem').first()).toContainText('Retângulo 2')

    await (await reveal(page.getByRole('button', { name: 'Travar' }))).click()
    await expect(page.getByRole('button', { name: 'Travar' })).toHaveAttribute('aria-pressed', 'true')
    const locked = page.getByRole('group', { name: 'Foto editada' }).getByRole('button', { name: 'Retângulo 2 (travado)' })
    const before = await locked.boundingBox()
    if (!before) throw new Error('elemento ausente')
    // O de baixo, travado, fica fora do alcance do de cima: pega-se pela ponta que sobra.
    await page.mouse.move(before.x + before.width - 3, before.y + before.height - 3)
    await page.mouse.down()
    await page.mouse.move(before.x - 80, before.y - 60, { steps: 10 })
    await page.mouse.up()
    const after = await locked.boundingBox()
    expect(Math.abs((after?.x ?? 0) - before.x)).toBeLessThan(1)
    expect(Math.abs((after?.y ?? 0) - before.y)).toBeLessThan(1)
  })

  test('vários de uma vez: escolher, alinhar, arrastar juntos, duplicar e excluir', async ({ page }) => {
    const image = await makeImage(page, { width: 600, height: 400 })
    await openEditor(page, [image], '?painel=texto')
    // Duas formas azuis de 60 × 40 px, em alturas diferentes: centros em (120, 100) e (420, 300).
    for (const [kind, x, y] of [['retângulo', '20', '25'], ['elipse', '70', '75']] as const) {
      await page.getByRole('button', { name: `Adicionar ${kind}` }).click()
      await (await reveal(field(page, 'Cor'))).fill('#0000ff')
      await (await reveal(page.getByRole('switch', { name: 'Preencher' }))).click()
      await (await reveal(page.getByRole('slider', { name: 'Largura' }))).fill('10')
      await (await reveal(page.getByRole('slider', { name: 'Altura' }))).fill('10')
      await (await reveal(page.getByRole('slider', { name: 'Posição horizontal' }))).fill(x)
      await (await reveal(page.getByRole('slider', { name: 'Posição vertical' }))).fill(y)
    }
    const photo = page.getByRole('group', { name: 'Foto editada' })
    const rect = photo.getByRole('button', { name: 'Retângulo', exact: true })
    const ellipse = photo.getByRole('button', { name: 'Elipse', exact: true })
    const group = isWide(page) ? page.getByRole('region', { name: 'Elementos escolhidos' }) : page.getByRole('group', { name: 'Ações: 2 elementos', exact: true })
    const items = async () => (await elementList(page)).getByRole('listitem')

    // A elipse (a última) está escolhida; o retângulo entra junto: com Shift no computador, por "Escolher vários" no toque.
    if (isWide(page)) await rect.click({ modifiers: ['Shift'] })
    else {
      await (await reveal(page.getByRole('button', { name: 'Selecionar vários' }))).click()
      await rect.click()
    }
    await expect(group).toBeVisible()
    await (await reveal(page.getByRole('group', { name: 'Alinhar entre si' }))).getByRole('button', { name: 'Alinhar ao topo' }).click()
    await expect.poll(async () => Math.abs(((await ellipse.boundingBox())?.y ?? 0) - ((await rect.boundingBox())?.y ?? 99))).toBeLessThan(1)

    // Arrastar a elipse leva o retângulo: 40% da altura para baixo (centros em 260).
    const stage = await photo.boundingBox()
    const start = await ellipse.boundingBox()
    const rectStart = await rect.boundingBox()
    if (!stage || !start || !rectStart) throw new Error('prévia ausente')
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
    await page.mouse.down()
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2 + stage.height * 0.4, { steps: 10 })
    await page.mouse.up()
    await expect.poll(async () => (await rect.boundingBox())?.y ?? 0).toBeGreaterThan(rectStart.y + stage.height * 0.35)

    // Duplicar copia os dois (e as cópias ficam escolhidas); Excluir tira as cópias.
    await duplicate(page)
    await expect(await items()).toHaveCount(4)
    await (await reveal(group.getByRole('button', { name: 'Excluir' }))).click()
    await expect(await items()).toHaveCount(2)
    await expect(group).toHaveCount(0)

    // Um só alinha na foto: o retângulo vai para a beirada esquerda.
    await (await items()).getByRole('button', { name: 'Retângulo', exact: true }).click()
    await (await reveal(page.getByRole('group', { name: 'Alinhar na foto' }))).getByRole('button', { name: 'Alinhar à esquerda' }).click()

    const { bytes } = await exportImage(page)
    expect(await countPixels(page, bytes, [5, 245, 40, 30], 'blue')).toBeGreaterThan(500)
    expect(await countPixels(page, bytes, [400, 245, 40, 30], 'blue')).toBeGreaterThan(500)
    expect(await countPixels(page, bytes, [0, 0, 600, 220], 'blue')).toBe(0)
  })
})

test('zoom: aumentar, rolar a área, Ctrl e a roda no ponteiro, e voltar à foto inteira', async ({ page }, testInfo) => {
  const image = await makeImage(page, { width: 1600, height: 1000 })
  await openEditor(page, [image])
  const photo = preview(page, 'alvo.png')
  const before = await photo.boundingBox()
  if (!before) throw new Error('prévia ausente')
  const zoom = page.getByRole('group', { name: 'Zoom' })
  const fit = zoom.getByRole('button', { name: /^Zoom de \d+%\. Ajustar à tela$/ })
  await expect(fit).toBeDisabled()
  await expect(zoom.getByRole('button', { name: 'Diminuir zoom' })).toBeDisabled()
  await zoom.getByRole('button', { name: 'Aumentar zoom' }).click()
  await zoom.getByRole('button', { name: 'Aumentar zoom' }).click()
  await expect.poll(async () => (await photo.boundingBox())?.width ?? 0).toBeGreaterThan(before.width * 1.4)
  // Maior que a área: dá para rolar até a outra ponta.
  const scroller = page.getByRole('group', { name: 'Foto editada' }).locator('xpath=ancestor::div[contains(@class, "overflow-auto")][1]')
  expect(await scroller.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true)
  await expect(fit).toBeEnabled()
  if (testInfo.project.name === 'desktop') {
    const zoomed = (await photo.boundingBox())?.width ?? 0
    const area = await scroller.boundingBox()
    if (!area) throw new Error('sem área')
    await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, 200)
    await page.keyboard.up('Control')
    await expect.poll(async () => (await photo.boundingBox())?.width ?? 0).toBeLessThan(zoomed * 0.9)
  }
  await fit.click()
  await expect.poll(async () => Math.round((await photo.boundingBox())?.width ?? 0)).toBe(Math.round(before.width))
  await expect(fit).toBeDisabled()
})

test('dois cliques no fundo da foto: tamanho real, nítido como a foto; de novo, a foto inteira', async ({ page }) => {
  // Maior que a cópia de 2000 px aberta no começo: no tamanho real, a prévia passa a ter as medidas da foto.
  const image = await makeImage(page, { width: 3000, height: 2000 })
  await openEditor(page, [image])
  const photo = preview(page, 'alvo.png')
  const before = await photo.boundingBox()
  if (!before) throw new Error('prévia ausente')
  expect(await photo.evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBeLessThanOrEqual(2000)
  const fit = page.getByRole('group', { name: 'Zoom' }).getByRole('button', { name: /^Zoom de \d+%\. Ajustar à tela$/ })
  await page.getByRole('group', { name: 'Foto editada' }).dblclick({ position: { x: before.width / 2, y: before.height / 2 } })
  await expect(page.getByRole('group', { name: 'Zoom' }).getByRole('button', { name: 'Zoom de 100%. Ajustar à tela' })).toBeVisible()
  await expect.poll(() => photo.evaluate((canvas: HTMLCanvasElement) => canvas.width), { timeout: 15_000 }).toBe(3000)
  await page.getByRole('group', { name: 'Foto editada' }).dblclick({ position: { x: 200, y: 200 } })
  await expect(fit).toBeDisabled()
  await expect.poll(async () => Math.round((await photo.boundingBox())?.width ?? 0)).toBe(Math.round(before.width))
})

test('pinça: dois dedos ampliam no meio deles, e um dedo move a foto ampliada', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'toque de verdade pelo protocolo do Chromium, no celular')
  const image = await makeImage(page, { width: 1600, height: 1000 })
  await openEditor(page, [image])
  const photo = preview(page, 'alvo.png')
  const before = await photo.boundingBox()
  if (!before) throw new Error('prévia ausente')
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: Array<[number, number]>) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  const [cx, cy] = [before.x + before.width / 2, before.y + before.height / 2]
  await touch('touchStart', [[cx - 20, cy], [cx + 20, cy]])
  for (let step = 1; step <= 10; step += 1) await touch('touchMove', [[cx - 20 - step * 8, cy], [cx + 20 + step * 8, cy]])
  await touch('touchEnd', [])
  // De 40 para 200 px entre os dedos: a foto fica bem maior, e o zoom deixa de ser o da foto inteira.
  await expect.poll(async () => (await photo.boundingBox())?.width ?? 0).toBeGreaterThan(before.width * 2)
  await expect(page.getByRole('group', { name: 'Zoom' }).getByRole('button', { name: /^Zoom de \d+%\. Ajustar à tela$/ })).toBeEnabled()
  const scroller = page.getByRole('group', { name: 'Foto editada' }).locator('xpath=ancestor::div[contains(@class, "overflow-auto")][1]')
  const scrolled = await scroller.evaluate((element) => element.scrollLeft)
  await touch('touchStart', [[cx, cy]])
  for (let step = 1; step <= 8; step += 1) await touch('touchMove', [[cx - step * 10, cy]])
  await touch('touchEnd', [])
  // O dedo foi para a esquerda: a foto vai junto, e a área rola para a direita.
  await expect.poll(() => scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(scrolled + 40)
})

test('bordas: cantos redondos ficam transparentes, e JPG vira PNG', async ({ page }) => {
  const image = await makeImage(page, { type: 'image/jpeg' })
  await openEditor(page, [image], '?painel=bordas')
  await (await reveal(page.getByRole('radio', { name: 'Redondos' }))).click()
  await (await reveal(page.getByRole('slider', { name: 'Arredondamento' }))).fill('40')
  const { name, bytes } = await exportImage(page)
  expect(name).toBe('alvo-editada.png')
  expect((await pixelAt(page, bytes, 0, 0))[3]).toBe(0)
  expect((await pixelAt(page, bytes, 100, 60))[3]).toBe(255)
})

test.describe('privacidade', () => {
  test('a área tapada perde o conteúdo', async ({ page }) => {
    const image = await makeImage(page)
    await openEditor(page, [image], '?painel=privacidade')
    await page.getByRole('button', { name: 'Adicionar área' }).click()
    await (await reveal(page.getByRole('radio', { name: 'Tarja' }))).click()
    const { bytes } = await exportImage(page)
    expectColor(await pixelAt(page, bytes, 100, 60), [0, 0, 0])
    expectColor(await pixelAt(page, bytes, 5, 5), [255, 255, 255])
  })

  test('arrastar sobre a foto marca a área, que continua no lugar depois de recortar', async ({ page }) => {
    const image = await makeImage(page, { width: 400, height: 400, quadrants: true })
    await openEditor(page, [image])
    await openPanel(page, 'Privacidade')
    const stage = await preview(page, 'alvo.png').boundingBox()
    if (!stage) throw new Error('prévia ausente')
    await page.mouse.move(stage.x + stage.width * 0.55, stage.y + stage.height * 0.55)
    await page.mouse.down()
    await page.mouse.move(stage.x + stage.width * 0.95, stage.y + stage.height * 0.95, { steps: 8 })
    await page.mouse.up()
    await openPanel(page, 'Privacidade')
    await (await reveal(page.getByRole('radio', { name: 'Tarja' }))).click()
    await openPanel(page, 'Recorte e tamanho')
    await (await reveal(field(page, 'Largura'))).fill('200')
    await (await reveal(field(page, 'Altura'))).fill('200')
    await (await reveal(field(page, 'Margem esquerda'))).fill('200')
    await (await reveal(field(page, 'Margem superior'))).fill('200')
    const { bytes } = await exportImage(page)
    expectImage(bytes, 'png', 200, 200)
    expectColor(await pixelAt(page, bytes, 100, 100), [0, 0, 0])
    expectColor(await pixelAt(page, bytes, 5, 5), [255, 255, 0])
  })
})

test.describe('o editor', () => {
  test('várias edições numa exportação só; desfazer e refazer', async ({ page }) => {
    await openEditor(page, [fixture('quadrantes.png')], '?painel=recorte')
    await (await reveal(field(page, 'Largura'))).fill('32')
    await openPanel(page, 'Ajustes')
    await (await reveal(page.getByRole('slider', { name: 'Preto e branco' }))).fill('100')
    await openPanel(page, 'Bordas')
    await (await reveal(page.getByRole('slider', { name: 'Espessura da moldura' }))).fill('25')

    const undo = page.getByRole('button', { name: 'Desfazer' })
    await undo.click()
    await undo.click()
    await page.getByRole('button', { name: 'Refazer' }).click()
    // Sobraram o recorte e o preto e branco; a moldura ficou desfeita.
    const { bytes } = await exportImage(page)
    expectImage(bytes, 'png', 32, 64)
    const [r = 0, g = 0, b = 0] = await pixelAt(page, bytes, 16, 16)
    expect(Math.abs(r - g) + Math.abs(g - b)).toBeLessThan(6)
  })

  test('ver o original e voltar', async ({ page }) => {
    await openEditor(page, [fixture('foto.jpg')])
    await openPanel(page, 'Bordas')
    await (await reveal(page.getByRole('slider', { name: 'Espessura da moldura' }))).fill('25')
    const original = page.getByRole('button', { name: 'Original' })
    await original.click()
    await expect(page.getByRole('img', { name: 'Original: foto.jpg' })).toBeVisible()
    await expect(original).toHaveAttribute('aria-pressed', 'true')
    await original.click()
    await expect(preview(page, 'foto.jpg')).toBeVisible()
  })

  test('sem mudar nada, exportar fica desligado com o motivo; trocar o formato basta', async ({ page }) => {
    await openEditor(page, [fixture('foto.jpg')], '?painel=exportar')
    const sheet = exportSheet(page)
    await expect(sheet.getByRole('button', { name: 'Exportar', exact: true })).toBeDisabled()
    await expect(sheet.getByText('Faça alguma alteração na foto (ou no formato) antes de exportar.')).toBeVisible()
    await sheet.getByLabel('Salvar em').selectOption('webp')
    await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(sheet.getByRole('heading', { name: 'Imagem pronta' })).toBeFocused({ timeout: EXPORT_TIMEOUT })
    const [file] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Baixar', exact: true }).click()])
    expect(file.suggestedFilename()).toBe('foto-editada.webp')
    expectImage(new Uint8Array(await readFile(await file.path())), 'webp', 64, 48)
  })

  test('arquivo que não é imagem é recusado; junto de um bom, só o aviso', async ({ page }) => {
    watchErrors(page)
    await page.goto('/imagens/editar')
    test.skip(!(await hasOffscreenCanvas(page)), 'este motor não tem OffscreenCanvas')
    const input = page.locator('input[type="file"]').first()
    await input.setInputFiles(fixture('texto.png'))
    await expect(page.getByRole('alert')).toContainText('texto.png: Não foi possível abrir o arquivo: ele pode estar danificado ou não ser uma imagem')
    await expectNoAxeViolations(page)
    await input.setInputFiles([fixture('vazio.png'), fixture('foto.jpg')])
    await expect(preview(page, 'foto.jpg')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'vazio.png: O arquivo está vazio.' })).toBeVisible()
    await expectNoAxeViolations(page)
    await page.getByRole('button', { name: 'Fechar aviso' }).click()
    await expect(page.getByText('vazio.png: O arquivo está vazio.')).toHaveCount(0)
  })

  test('pôr e tirar fotos: a que chega recebe o que vale para todas; sem nenhuma, volta ao começo', async ({ page }) => {
    const image = await makeImage(page)
    await openEditor(page, [image], '?painel=ajustes')
    await (await reveal(page.getByRole('slider', { name: 'Preto e branco' }))).fill('100')
    // Com uma foto só, a faixa dela sai da frente enquanto um grupo está aberto no celular.
    await backToGroups(page)
    await page.locator('input[type="file"]').first().setInputFiles([{ ...image, name: 'outra.png' }])
    await page.getByRole('button', { name: 'Mostrar outra.png' }).click()
    await expect(preview(page, 'outra.png')).toBeVisible()
    await openPanel(page, 'Ajustes')
    await expect(await reveal(page.getByRole('slider', { name: 'Preto e branco' }))).toHaveValue('100')
    await page.getByRole('button', { name: 'Remover outra.png' }).click()
    await expect(preview(page, 'alvo.png')).toBeVisible()
    await backToGroups(page)
    await page.getByRole('button', { name: 'Remover alvo.png' }).click()
    await expect(page.getByRole('button', { name: 'Selecionar imagens' })).toBeFocused()
  })

  test('sair com edição não exportada pede confirmação; depois de exportar, não', async ({ page }) => {
    watchErrors(page)
    await page.goto('/imagens')
    await page.getByRole('main').getByRole('link', { name: /^Editar imagem/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Editar imagem' })).toBeVisible()
    test.skip(!(await hasOffscreenCanvas(page)), 'este motor não tem OffscreenCanvas')
    await page.locator('input[type="file"]').first().setInputFiles(fixture('foto.jpg'))
    await openPanel(page, 'Bordas')
    await (await reveal(page.getByRole('slider', { name: 'Espessura da moldura' }))).fill('10')
    await page.getByRole('button', { name: 'Voltar', exact: true }).click()
    const guard = page.getByRole('alertdialog', { name: 'Descartar a edição?' })
    await expect(guard).toBeVisible()
    await guard.getByRole('button', { name: 'Continuar editando' }).click()
    await exportImage(page)
    await exportSheet(page).getByRole('button', { name: 'Fechar', exact: true }).click()
    await expect(exportSheet(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Voltar' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Imagens' })).toBeVisible()
  })

  test('cancelar no meio volta às opções, e a tentativa seguinte funciona', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'precisa de um processamento longo e previsível: conferido no Chromium desktop')
    const image = await makeImage(page, { type: 'image/jpeg', width: 7000, height: 5000 })
    await openEditor(page, [image], '?painel=efeitos')
    await (await reveal(page.getByRole('slider', { name: 'Desfoque' }))).fill('10')
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    const sheet = exportSheet(page)
    await sheet.getByLabel('Salvar em').selectOption('png')
    await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(sheet.getByRole('progressbar', { name: 'Exportando' })).toBeVisible()
    await sheet.getByRole('button', { name: 'Cancelar' }).click()
    await expect(sheet.getByRole('button', { name: 'Exportar', exact: true })).toBeEnabled()
    await sheet.getByLabel('Salvar em').selectOption('jpeg')
    await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(sheet.getByRole('heading', { name: 'Imagem pronta' })).toBeVisible({ timeout: EXPORT_TIMEOUT })
  })

  test('HEIC abre e sai em JPG', async ({ page }) => {
    await openEditor(page, [fixture('quadrantes.heic')], '?painel=recorte')
    await page.getByRole('button', { name: 'Girar à direita' }).click()
    const { name, bytes } = await exportImage(page)
    expect(name).toBe('quadrantes-editada.jpg')
    expectImage(bytes, 'jpeg', 64, 64)
  })

  test('cada grupo: sem violações de acessibilidade, sem rolagem lateral e com alvos de toque de 44 px', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'tablet', 'mobile'].includes(testInfo.project.name), 'o axe independe do motor: conferido no Chromium, nas três larguras')
    await openEditor(page, [fixture('foto.jpg'), fixture('quadrantes.png')])
    await expect(page.getByRole('button', { name: 'Mostrar quadrantes.png' })).toBeEnabled()
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)

    const check = async (label: string) => {
      await expectNoAxeViolations(page)
      expect(await horizontalOverflow(page), label).toBe(0)
      if (testInfo.project.name === 'desktop') return
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('a, button, input, select, [role="radio"], [role="tab"]')]
          .filter((element) => !element.closest('p, [inert]') && !element.closest('.crop-area') && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
          .map((element) => ({ text: element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '', height: (element.closest('label') ?? element).getBoundingClientRect().height }))
          .filter(({ height }) => height > 1 && height < 43.5),
      )
      expect(small, label).toEqual([])
    }

    for (const name of ['Ajustes', 'Recorte e tamanho', 'Texto e elementos', 'Efeitos', 'Bordas', 'Privacidade']) {
      await openPanel(page, name)
      await check(name)
      if (name === 'Recorte e tamanho') {
        await sizeTab(page)
        for (const mode of ['pixels', 'social']) {
          await (await reveal(page.getByLabel('Redimensionar'))).selectOption(mode)
          await check(`${name}: ${mode}`)
        }
        await (await reveal(page.getByLabel('Redimensionar'))).selectOption('original')
      }
      if (name === 'Texto e elementos') {
        for (const item of ['texto', 'retângulo', 'seta']) {
          await page.getByRole('button', { name: `Adicionar ${item}` }).click()
          await check(`${name}: ${item}`)
          // No celular, o texto novo já se escreve na foto: o Esc termina a escrita.
          if (!isWide(page) && item === 'texto') await page.keyboard.press('Escape')
          // Um de cada vez: sobrepostos, um tapa parte do outro (a lista do painel é o outro jeito de pegar).
          await page.getByRole('button', { name: /^Excluir( texto| elemento)?$/ }).click()
        }
        await page.getByRole('tab', { name: 'Marca d’água' }).click()
        await (await reveal(page.getByRole('switch', { name: 'Adicionar marca d’água' }))).click()
        await check(`${name}: marca d’água`)
      }
      if (name === 'Privacidade') {
        await page.getByRole('button', { name: 'Adicionar área' }).click()
        await check(`${name}: área`)
      }
    }
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    await check('exportar')
  })

  test('a 320 px, os grupos cabem sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'reflow conferido no celular')
    await page.setViewportSize({ width: 320, height: 640 })
    await openEditor(page, [fixture('foto.jpg'), fixture('quadrantes.png')])
    expect(await horizontalOverflow(page)).toBe(0)
    for (const name of ['Recorte e tamanho', 'Texto e elementos', 'Efeitos', 'Privacidade']) {
      await openPanel(page, name)
      expect(await horizontalOverflow(page), name).toBe(0)
    }
  })

  test('fluxo completo só com o teclado', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'firefox'].includes(testInfo.project.name), 'Tab segue a configuração do sistema no WebKit e não existe no celular')
    watchErrors(page)
    await page.goto('/imagens/editar')
    await tabTo(page, page.getByRole('button', { name: 'Selecionar imagens' }))
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')])
    await chooser.setFiles(fixture('foto.jpg'))
    await expect(preview(page, 'foto.jpg')).toBeVisible()

    await tabTo(page, page.getByRole('tab', { name: 'Ajustes' }))
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('tabpanel', { name: 'Recorte e tamanho' })).toBeVisible()
    await tabTo(page, page.getByRole('button', { name: 'Espelhar na horizontal' }))
    await page.keyboard.press('Enter')
    await expect(await reveal(page.getByText('Espelhada na horizontal.'))).toBeVisible()
    await page.getByRole('button', { name: 'Exportar', exact: true }).focus()
    await page.keyboard.press('Enter')
    const sheet = exportSheet(page)
    await tabTo(page, sheet.getByRole('button', { name: 'Exportar', exact: true }))
    await page.keyboard.press('Enter')
    await expect(sheet.getByRole('heading', { name: 'Imagem pronta' })).toBeFocused({ timeout: EXPORT_TIMEOUT })
    await tabTo(page, sheet.getByRole('button', { name: 'Baixar', exact: true }))
    const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
    expectImage(new Uint8Array(await readFile(await file.path())), 'jpeg', 64, 48)
  })
})
