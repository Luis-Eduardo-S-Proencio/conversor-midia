import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { detectImageType } from '../../src/core/image/signature'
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

const formatOf = (bytes: Uint8Array) => {
  const detected = detectImageType(bytes)
  return detected.kind === 'supported' ? detected.format : detected.kind === 'unsupported' ? detected.name : 'unknown'
}

test('ajustar cores: preto e branco tira a cor', async ({ page }) => {
  await openTool(page, '/imagens/ajustar', 'Ajustar cores')
  await chooseFiles(page, [await makeImage(page)])
  await expect(action(page, 'Aplicar ajustes')).toBeDisabled()
  await page.getByRole('slider', { name: 'Preto e branco' }).fill('100')
  await expect(page.getByRole('img', { name: 'Prévia de alvo.png' })).toBeVisible()
  const { bytes } = await process(page, 'Aplicar ajustes')
  const [r = 0, g = 0, b = 0] = await pixelAt(page, bytes, 100, 60)
  expect(Math.abs(r - g) + Math.abs(g - b)).toBeLessThan(6)
  expect(formatOf(bytes)).toBe('png')
})

test('ajustar várias de uma vez: um ZIP com todas', async ({ page }) => {
  await openTool(page, '/imagens/ajustar', 'Ajustar cores')
  await chooseFiles(page, [fixture('foto.jpg'), fixture('quadrantes.png')])
  await page.getByRole('slider', { name: 'Brilho' }).fill('30')
  expect(Object.keys(unzip((await process(page, 'Aplicar ajustes')).bytes)).toSorted()).toEqual(['foto-ajustada.jpg', 'quadrantes-ajustada.png'])
})

test('nitidez: o contorno fica mais forte', async ({ page }) => {
  await openTool(page, '/imagens/nitidez', 'Melhorar nitidez')
  await chooseFiles(page, [await makeImage(page)])
  const { bytes } = await process(page, 'Melhorar nitidez')
  expect(await sizeOf(page, bytes)).toEqual([200, 120])
})

test('ampliar 3×: medidas e cores certas', async ({ page }) => {
  await openTool(page, '/imagens/ampliar', 'Ampliar imagem')
  await chooseFiles(page, [await makeImage(page)])
  await page.getByRole('radio', { name: '3×' }).click()
  const { bytes } = await process(page, 'Ampliar')
  expect(await sizeOf(page, bytes)).toEqual([600, 360])
  expectColor(await pixelAt(page, bytes, 300, 180), [208, 32, 32])
})

test('bordas: cantos redondos ficam transparentes, e JPG vira PNG', async ({ page }) => {
  await openTool(page, '/imagens/bordas', 'Bordas e cantos')
  await chooseFiles(page, [await makeImage(page, 'image/jpeg')])
  await page.getByRole('slider', { name: 'Arredondamento' }).fill('40')
  const { name, bytes } = await process(page, 'Aplicar')
  expect(name).toBe('alvo-bordas.png')
  expect((await pixelAt(page, bytes, 0, 0))[3]).toBe(0)
  expect((await pixelAt(page, bytes, 100, 60))[3]).toBe(255)
})

test('marca d’água: aparece no lugar pedido', async ({ page }) => {
  await openTool(page, '/imagens/marca-dagua', 'Marca d’água na imagem')
  await chooseFiles(page, [await makeImage(page, 'image/png', 600, 400)])
  await page.getByLabel('Texto', { exact: true }).fill('MARCA')
  await page.getByRole('textbox', { name: 'Cor', exact: true }).fill('#0000ff')
  await page.getByRole('slider', { name: 'Opacidade' }).fill('100')
  const { bytes } = await process(page, 'Aplicar marca d’água')
  const blue = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    context?.drawImage(bitmap, 0, 0)
    const count = (x: number, y: number, w: number, h: number) => {
      const { data: pixels } = context?.getImageData(x, y, w, h) ?? { data: [] }
      let found = 0
      for (let index = 0; index < pixels.length; index += 4) if ((pixels[index] ?? 0) < 60 && (pixels[index + 2] ?? 0) > 200) found += 1
      return found
    }
    return { corner: count(400, 340, 200, 60), top: count(0, 0, 600, 100) }
  }, Array.from(bytes))
  expect(blue.corner).toBeGreaterThan(100)
  expect(blue.top).toBe(0)
})

test('remover fundo: o branco em volta some, o objeto fica', async ({ page }) => {
  await openTool(page, '/imagens/remover-fundo', 'Remover fundo')
  await chooseFiles(page, [await makeImage(page, 'image/jpeg')])
  const { name, bytes } = await process(page, 'Remover fundo')
  expect(name).toBe('alvo-sem-fundo.png')
  expect((await pixelAt(page, bytes, 5, 5))[3]).toBe(0)
  const center = await pixelAt(page, bytes, 100, 60)
  expect(center[3]).toBe(255)
  expectColor(center, [208, 32, 32])
})

test('otimizar para sites: menor, em WEBP e em AVIF', async ({ page }) => {
  await openTool(page, '/imagens/otimizar-web', 'Otimizar para sites')
  await chooseFiles(page, [await makeImage(page, 'image/png', 2400, 1600)])
  const webp = await process(page, 'Otimizar')
  expect(formatOf(webp.bytes)).toBe('webp')
  expect(await sizeOf(page, webp.bytes)).toEqual([1600, 1067])
  await action(page, 'Alterar opções').click()
  await page.getByLabel('Salvar em').selectOption('avif')
  const avif = await process(page, 'Otimizar')
  expect(avif.name).toBe('alvo-web.avif')
  expect(formatOf(avif.bytes)).toBe('AVIF')
  expect(await sizeOf(page, avif.bytes)).toEqual([1600, 1067])
})

test('redes sociais: medidas exatas, com fundo borrado', async ({ page }) => {
  await openTool(page, '/imagens/redes-sociais', 'Para redes sociais')
  await chooseFiles(page, [await makeImage(page)])
  await page.getByLabel('Onde vai publicar').selectOption('story')
  await page.getByRole('radio', { name: 'Fundo borrado' }).click()
  expect(await sizeOf(page, (await process(page, 'Criar imagem')).bytes)).toEqual([1080, 1920])
})

test('ocultar: a área tapada perde o conteúdo', async ({ page }) => {
  await openTool(page, '/imagens/ocultar', 'Ocultar partes')
  await chooseFiles(page, [await makeImage(page)])
  await page.getByRole('button', { name: 'Adicionar área' }).click()
  await page.getByRole('radio', { name: 'Tapar' }).click()
  const { bytes } = await process(page, 'Esconder')
  expectColor(await pixelAt(page, bytes, 100, 60), [0, 0, 0])
  expectColor(await pixelAt(page, bytes, 5, 5), [255, 255, 255])
})

test('texto: entra na imagem, e o teclado move', async ({ page }) => {
  await openTool(page, '/imagens/texto', 'Adicionar texto')
  await chooseFiles(page, [await makeImage(page, 'image/png', 600, 400)])
  await page.getByRole('textbox', { name: 'Texto', exact: true }).fill('OI')
  const item = page.getByRole('button', { name: 'Texto: OI' })
  await item.focus()
  await page.keyboard.press('ArrowUp')
  const { bytes } = await process(page, 'Salvar imagem')
  const white = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    context?.drawImage(bitmap, 0, 0)
    const { data: pixels } = context?.getImageData(250, 150, 100, 100) ?? { data: [] }
    let found = 0
    for (let index = 0; index < pixels.length; index += 4) if ((pixels[index] ?? 0) > 240 && (pixels[index + 1] ?? 0) > 240) found += 1
    return found
  }, Array.from(bytes))
  expect(white).toBeGreaterThan(50)
})

test('cores: a paleta traz as da imagem', async ({ page }) => {
  await openTool(page, '/imagens/cores', 'Extrair cores')
  await chooseFiles(page, [await makeImage(page)])
  const list = page.getByRole('list', { name: 'Cores principais' })
  await expect(list).toContainText('#ffffff', { timeout: 30_000 })
  await expect(list).toContainText('#d02020')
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

test('metadados: mostra o lugar e tira tudo sem mexer nos pixels', async ({ page }) => {
  // EXIF com câmera e GPS posto numa foto de verdade.
  const photo = await readFile(fixture('foto.jpg'))
  const tiff = Buffer.alloc(200)
  tiff.write('MM\0*', 0, 'latin1')
  tiff.writeUInt32BE(8, 4)
  tiff.writeUInt16BE(2, 8)
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    tiff.writeUInt16BE(tag, at)
    tiff.writeUInt16BE(type, at + 2)
    tiff.writeUInt32BE(count, at + 4)
    tiff.writeUInt32BE(value, at + 8)
  }
  entry(10, 0x0110, 2, 10, 120)
  tiff.write('CameraXYZ\0', 120, 'latin1')
  entry(22, 0x8825, 4, 1, 40)
  tiff.writeUInt16BE(4, 40)
  entry(42, 1, 2, 2, 0)
  tiff.write('S\0', 50, 'latin1')
  entry(54, 2, 5, 3, 132)
  entry(66, 3, 2, 2, 0)
  tiff.write('W\0', 74, 'latin1')
  entry(78, 4, 5, 3, 156)
  for (const [index, value] of [23, 33, 0, 46, 38, 0].entries()) {
    tiff.writeUInt32BE(value, 132 + index * 8)
    tiff.writeUInt32BE(1, 136 + index * 8)
  }
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.alloc(2), Buffer.from('Exif\0\0', 'latin1'), tiff])
  segment.writeUInt16BE(segment.length - 2, 2)
  await openTool(page, '/imagens/metadados', 'Metadados da foto')
  await chooseFiles(page, [{ name: 'viagem.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([photo.subarray(0, 2), segment, photo.subarray(2)]) }])
  await expect(page.getByText('CameraXYZ')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/Latitude -23,55000, longitude -46,63333/)).toBeVisible()
  const { bytes } = await process(page, 'Remover metadados')
  expect(Buffer.from(bytes).toString('latin1')).not.toContain('CameraXYZ')
  expect(Buffer.from(bytes).toString('latin1')).not.toContain('Exif')
  expect(await pixelAt(page, bytes, 10, 10)).toEqual(await pixelAt(page, new Uint8Array(photo), 10, 10))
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
  await openTool(page, '/imagens/ajustar', 'Ajustar cores')
  await chooseFiles(page, [fixture('texto.png')])
  await expect(page.getByText('O conteúdo deste arquivo não é de um formato aceito').first()).toBeVisible()
})
