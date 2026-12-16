import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { formatBytes } from '../../src/core/format'
import { detectImageType } from '../../src/core/image/signature'
import { button, download, expectColor, expectImage, expectNoAxeViolations, fileInput, fixture, hasOffscreenCanvas, openImageTool, pixelAt } from './image-tool.ts'

const openTool = (page: Page) => openImageTool(page, '/imagens/comprimir', 'Comprimir imagem')

const KEPT_ORIGINAL = 'A imagem já estava otimizada, por isso a original foi mantida, com os metadados.'

const WIDTH = 320
const HEIGHT = 240

interface Recipe {
  name: string
  type: 'image/jpeg' | 'image/png'
  quality?: number
  /** Metade direita transparente. */
  transparentHalf?: boolean
}

const PHOTO: Recipe = { name: 'foto.jpg', type: 'image/jpeg', quality: 0.95 }
const SCREENSHOT: Recipe = { name: 'tela.png', type: 'image/png', transparentHalf: true }
/** Já comprimida ao extremo: recomprimir com mais qualidade só aumentaria o arquivo. */
const LOW_QUALITY: Recipe = { name: 'baixa.jpg', type: 'image/jpeg', quality: 0.3 }

/**
 * Gera no navegador imagens com textura de foto (degradê com ruído determinístico): cores
 * chapadas já ocupam quase nada e não exercitam a compressão.
 */
async function generateImages(page: Page, recipes: Recipe[]) {
  const encoded = await page.evaluate(
    async ({ recipes, width, height }) => {
      // xorshift32: o mesmo ruído em todo motor e a cada execução.
      let state = 2_463_534_242
      const noise = () => {
        state ^= state << 13
        state >>>= 0
        state ^= state >>> 17
        state ^= state << 5
        state >>>= 0
        return (state / 4_294_967_296 - 0.5) * 48
      }
      const results: number[][] = []
      for (const recipe of recipes) {
        const canvas = new OffscreenCanvas(width, height)
        const context = canvas.getContext('2d')
        if (!context) throw new Error('canvas indisponível')
        const pixels = context.createImageData(width, height)
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            const offset = (y * width + x) * 4
            pixels.data[offset] = 40 + (x / width) * 180 + noise()
            pixels.data[offset + 1] = 60 + (y / height) * 140 + noise()
            pixels.data[offset + 2] = 120 + noise()
            pixels.data[offset + 3] = recipe.transparentHalf && x >= width / 2 ? 0 : 255
          }
        }
        context.putImageData(pixels, 0, 0)
        const blob = await canvas.convertToBlob({ type: recipe.type, quality: recipe.quality })
        results.push(Array.from(new Uint8Array(await blob.arrayBuffer())))
      }
      return results
    },
    { recipes, width: WIDTH, height: HEIGHT },
  )
  return recipes.map((recipe, index) => ({ name: recipe.name, mimeType: recipe.type, buffer: Buffer.from(encoded[index] ?? []) }))
}

const canEncodeWebp = (page: Page) =>
  page.evaluate(async () => {
    const canvas = new OffscreenCanvas(1, 1)
    canvas.getContext('2d')
    return (await canvas.convertToBlob({ type: 'image/webp' })).type === 'image/webp'
  })

test.describe('Comprimir imagem', () => {
  test('sem os recursos necessários, a página explica que o navegador não é compatível', async ({ page }) => {
    await page.goto('/imagens/comprimir')
    test.skip(await hasOffscreenCanvas(page), 'este motor tem os recursos necessários')
    await expect(page.getByText(/não tem os recursos necessários para processar imagens/)).toBeVisible()
    await expect(page.locator('input[type="file"]')).toHaveCount(0)
  })

  test('lote: JPG fica menor, PNG vira WEBP com transparência e a já otimizada volta intacta, sem enviar nada', async ({ page, baseURL }) => {
    const requests: string[] = []
    page.on('request', (request) => {
      const url = request.url()
      if (url.startsWith('blob:') || url.startsWith('data:')) return
      if (!url.startsWith(baseURL ?? '') || request.method() !== 'GET') requests.push(`${request.method()} ${url}`)
    })
    await openTool(page)
    test.skip(!(await canEncodeWebp(page)), 'motor sem codificador WEBP: o destino do PNG é conferido nos testes unitários')
    const originals = await generateImages(page, [PHOTO, SCREENSHOT, LOW_QUALITY])
    await fileInput(page).setInputFiles(originals)

    await expect(page.getByRole('status')).toHaveText('3 arquivos prontos para comprimir.')
    await expect(page.getByRole('radio', { name: 'Média' })).toBeChecked()
    await expect(page.getByText(/PNG é salvo em WEBP/)).toBeVisible()
    await page.getByRole('radio', { name: 'Leve' }).click()
    await button(page, 'Comprimir 3 imagens').click()

    await expect(page.getByRole('heading', { name: '3 imagens comprimidas' })).toBeFocused()
    await expect(page.getByRole('status')).toHaveText('3 imagens comprimidas. Prontas para baixar.')
    await expect(page.getByText(KEPT_ORIGINAL)).toBeVisible()

    const zip = await download(page, page.getByRole('button', { name: /^Baixar \d+ imagens em ZIP$/ }))
    expect(zip.name).toBe('imagens-comprimidas.zip')
    const files = unzipSync(zip.bytes)
    expect(Object.keys(files).sort()).toEqual(['baixa.jpg', 'foto.jpg', 'tela.webp'])
    const [photo, screenshot, lowQuality] = originals

    expectImage(files['foto.jpg']!, 'jpeg', WIDTH, HEIGHT)
    expect(files['foto.jpg']!.length).toBeLessThan(photo!.buffer.length)

    const webp = files['tela.webp']!
    expectImage(webp, 'webp', WIDTH, HEIGHT)
    expect(webp.length).toBeLessThan(screenshot!.buffer.length)
    expect((await pixelAt(page, webp, WIDTH / 4, HEIGHT / 2))[3]).toBeGreaterThanOrEqual(247)
    expect((await pixelAt(page, webp, (WIDTH * 3) / 4, HEIGHT / 2))[3]).toBeLessThanOrEqual(8) // continua transparente

    // Sem ganho, a original volta byte a byte (com os metadados que tivesse).
    expect(Buffer.from(files['baixa.jpg']!).equals(lowQuality!.buffer)).toBe(true)
    expect(requests).toEqual([])
  })

  test('o nível muda o resultado: Forte gera arquivo menor que Leve', async ({ page }) => {
    await openTool(page)
    const [photo] = await generateImages(page, [PHOTO])
    await fileInput(page).setInputFiles(photo!)

    await page.getByRole('radio', { name: 'Leve' }).click()
    await button(page, 'Comprimir').click()
    await expect(page.getByRole('heading', { name: 'Imagem comprimida' })).toBeFocused()
    const light = await download(page, button(page, 'Baixar imagem'))

    await button(page, 'Alterar opções').click()
    await page.getByRole('radio', { name: 'Forte' }).click()
    await button(page, 'Comprimir').click()
    const strong = await download(page, button(page, 'Baixar imagem'))

    expect(light.name).toBe('foto.jpg')
    expect(strong.name).toBe('foto.jpg')
    expectImage(strong.bytes, 'jpeg', WIDTH, HEIGHT)
    expect(light.bytes.length).toBeLessThan(photo!.buffer.length)
    expect(strong.bytes.length).toBeLessThan(light.bytes.length)
  })

  test('qualidade livre: o tamanho mostrado antes é o do arquivo que sai, e o detalhe compara em tamanho real', async ({ page }) => {
    await openTool(page)
    const [photo] = await generateImages(page, [PHOTO])
    await fileInput(page).setInputFiles(photo!)
    await page.getByRole('radio', { name: 'Livre' }).click()
    const slider = page.getByRole('slider', { name: 'Qualidade' })
    await expect(slider).toHaveValue('70')
    await slider.fill('25')

    const compare = page.getByRole('group', { name: 'Antes e depois em tamanho real' })
    await expect(compare).toHaveAttribute('aria-busy', 'false')
    for (const name of ['Antes: detalhe de foto.jpg', 'Depois: detalhe de foto.jpg']) {
      await expect.poll(() => page.getByRole('img', { name }).evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBeGreaterThan(100)
    }
    const shown = page.locator('p').filter({ hasText: /^Esta foto/ })
    await expect(shown).toContainText('−')
    const promised = await shown.innerText()

    await button(page, 'Comprimir').click()
    await expect(page.getByRole('heading', { name: 'Imagem comprimida' })).toBeFocused()
    const result = await download(page, button(page, 'Baixar imagem'))
    expectImage(result.bytes, 'jpeg', WIDTH, HEIGHT)
    expect(promised.replace(/\s+/g, ' ')).toContain(formatBytes(result.bytes.length).replace(/\s+/g, ' '))
    expect(result.bytes.length).toBeLessThan(photo!.buffer.length)
  })

  test('já otimizada: a tela diz antes que a original será mantida', async ({ page }) => {
    await openTool(page)
    const [low] = await generateImages(page, [LOW_QUALITY])
    await fileInput(page).setInputFiles(low!)
    await page.getByRole('radio', { name: 'Leve' }).click()
    await expect(page.getByText(/já está otimizada: a original será mantida/)).toBeVisible()
  })

  test('para sites: o endereço antigo abre no modo certo, e sai menor em WEBP e em AVIF', async ({ page }) => {
    await page.goto('/imagens/otimizar-web')
    await expect(page.getByRole('heading', { level: 1, name: 'Comprimir imagem' })).toBeVisible()
    test.skip(!(await hasOffscreenCanvas(page)) || !(await canEncodeWebp(page)), 'motor sem codificador WEBP: o destino é conferido nos testes unitários')
    const bytes = await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(2400, 1600)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, 2400, 1600)
      context.fillStyle = '#d02020'
      context.fillRect(720, 480, 960, 640)
      return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()))
    })
    await fileInput(page).setInputFiles({ name: 'loja.png', mimeType: 'image/png', buffer: Buffer.from(bytes) })
    await expect(page.getByRole('radio', { name: 'Para sites' })).toBeChecked()
    await expect(page.getByText('Sai com 1600 × 1067.')).toBeVisible()
    await button(page, 'Comprimir').click()
    const webp = await download(page, button(page, 'Baixar imagem'))
    expect(webp.name).toBe('loja-web.webp')
    expectImage(webp.bytes, 'webp', 1600, 1067)
    expectColor(await pixelAt(page, webp.bytes, 800, 533), [208, 32, 32])

    await button(page, 'Alterar opções').click()
    await page.getByLabel('Salvar em').selectOption('avif')
    await page.getByLabel('Maior lado').selectOption('1200')
    await button(page, 'Comprimir').click()
    await expect(page.getByRole('heading', { name: 'Imagem comprimida' })).toBeFocused({ timeout: 30_000 })
    const avif = await download(page, button(page, 'Baixar imagem'))
    expect(avif.name).toBe('loja-web.avif')
    expect(detectImageType(avif.bytes)).toEqual({ kind: 'unsupported', name: 'AVIF' })
    expectColor(await pixelAt(page, avif.bytes, 600, 400), [208, 32, 32])
  })

  test('HEIC que já é menor continua HEIC, e não uma cópia em JPG', async ({ page }) => {
    await openTool(page)
    await fileInput(page).setInputFiles(fixture('quadrantes.heic'))
    await expect(page.getByText(/^HEIC · 64 × 64/)).toBeVisible({ timeout: 60_000 })
    await page.getByRole('radio', { name: 'Leve' }).click()
    await button(page, 'Comprimir').click()
    await expect(page.getByRole('heading', { name: 'Imagem comprimida' })).toBeFocused({ timeout: 30_000 })
    const result = await download(page, button(page, 'Baixar imagem'))
    const kept = await page.getByText(KEPT_ORIGINAL).isVisible()
    expect(result.name).toBe(kept ? 'quadrantes.heic' : 'quadrantes.jpg')
    expect(detectImageType(result.bytes)).toEqual(kept ? { kind: 'unsupported', name: 'HEIC' } : { kind: 'supported', format: 'jpeg' })
  })

  test('estados da ferramenta sem violações automáticas de acessibilidade nem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'mobile'].includes(testInfo.project.name), 'o axe independe do motor: conferido no Chromium em duas larguras')
    const expectNoHorizontalScroll = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    await openTool(page)
    await fileInput(page).setInputFiles(await generateImages(page, [PHOTO, LOW_QUALITY]))

    await expect(button(page, 'Comprimir 2 imagens')).toBeEnabled()
    await expect(page.getByRole('group', { name: 'Antes e depois em tamanho real' })).toHaveAttribute('aria-busy', 'false')
    await expectNoAxeViolations(page) // lista, opções e detalhe
    await expectNoHorizontalScroll()
    await page.getByRole('radio', { name: 'Para sites' }).click()
    await expectNoAxeViolations(page)
    await expectNoHorizontalScroll()
    await page.getByRole('radio', { name: 'Equilibrado' }).click()

    await button(page, 'Comprimir 2 imagens').click()
    await expect(page.getByRole('heading', { name: '2 imagens comprimidas' })).toBeFocused()
    await expect(page.getByText(KEPT_ORIGINAL)).toBeVisible()
    await expectNoAxeViolations(page) // resultado com a nota de original mantida
    await expectNoHorizontalScroll()
  })
})
