import { expect, test, type Page } from '@playwright/test'
import { isWide, openPanel, reveal, setColor } from './dock.ts'
import { hasOffscreenCanvas } from './image-tool.ts'
import { errorsOf, watchErrors } from './kit-tool.ts'
import { centerOf, swipe } from './touch.ts'

// Textos e cores do Editar imagem (28/12/2026): formato, estilos, letras, a roda, a cor da foto e o que sai no arquivo.

test.beforeEach(({ page }) => watchErrors(page))
test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const stage = (page: Page) => page.getByRole('group', { name: 'Foto editada' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const isFinger = () => ['mobile', 'tablet'].includes(test.info().project.name)

/** 600 × 600: cinza azulado em cima e laranja embaixo (o conta-gotas precisa acertar a metade). */
async function makePhoto(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 600 })
    const context = canvas.getContext('2d')
    if (!context) throw new Error('canvas indisponível')
    context.fillStyle = '#304050'
    context.fillRect(0, 0, 600, 600)
    context.fillStyle = '#d08030'
    context.fillRect(0, 300, 600, 300)
    return canvas.toDataURL('image/png').split(',')[1] ?? ''
  })
  return { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') }
}

async function open(page: Page, text = 'MMMM') {
  await page.goto('/imagens/editar?painel=texto')
  test.skip(!(await hasOffscreenCanvas(page)), 'Este motor não tem OffscreenCanvas (WebKit do Playwright no Windows).')
  await page.locator('input[type="file"]').first().setInputFiles([await makePhoto(page)])
  await expect(page.getByRole('img', { name: /^Prévia: / })).toBeAttached({ timeout: 30_000 })
  await openPanel(page, 'Texto e elementos')
  await button(page, 'Adicionar texto').click()
  await expect(page.getByRole('textbox', { name: 'Texto', exact: true })).toBeFocused()
  await page.keyboard.type(text)
  if (!isWide(page)) await page.keyboard.press('Escape')
}

async function save(page: Page): Promise<Buffer> {
  await button(page, 'Exportar').click()
  await page.getByRole('dialog', { name: 'Exportar' }).getByRole('button', { name: 'Exportar', exact: true }).click()
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: /^Baixar/ }).first().click()
  const chunks: Buffer[] = []
  for await (const chunk of await (await waiting).createReadStream()) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

/** Quantos pontos do arquivo, numa grade no meio, têm a cor pedida. */
const countColor = (page: Page, bytes: Buffer, color: readonly [number, number, number]) =>
  page.evaluate(
    async ([base64, [red, green, blue]]) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0))]))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')
      if (!context) return 0
      context.drawImage(bitmap, 0, 0)
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      let count = 0
      for (let index = 0; index < data.length; index += 4) if (Math.abs((data[index] ?? 0) - red) < 12 && Math.abs((data[index + 1] ?? 0) - green) < 12 && Math.abs((data[index + 2] ?? 0) - blue) < 12) count += 1
      return count
    },
    [bytes.toString('base64'), color] as const,
  )

const option = async (page: Page, role: 'radio' | 'switch' | 'slider', name: string) => reveal(page.getByRole(role, { name, exact: true }))
const width = async (page: Page) => (await stage(page).getByRole('button', { name: /^Texto: / }).first().boundingBox())?.width ?? 0

test('formato: um toque em cada, desfazer devolve, e o negrito vale em outra letra', async ({ page }) => {
  await open(page, 'Praia boa')
  for (const name of ['Itálico', 'Sublinhado', 'Tachado', 'Maiúsculas']) {
    const toggle = await option(page, 'switch', name)
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
  }
  await button(page, 'Desfazer').click()
  await expect(await option(page, 'switch', 'Maiúsculas')).toHaveAttribute('aria-checked', 'false')
  await (await option(page, 'radio', 'Moderna')).click()
  // Com a letra ainda chegando, a caixa é a da letra reserva: mede só depois de ela chegar e de a tela se refazer.
  await page.waitForFunction(() => [...document.fonts].some((face) => face.family.includes('Montserrat') && face.weight === '700' && face.style === 'italic' && face.status === 'loaded'))
  await page.evaluate(() => new Promise((done) => setTimeout(done, 300)))
  // A caixa acompanha a letra: mais estreita sem o negrito.
  const bold = await width(page)
  await (await option(page, 'switch', 'Negrito')).click()
  await expect.poll(() => width(page)).toBeLessThan(bold - 1)
})

test('estilo pronto e cor própria saem no arquivo', async ({ page }) => {
  await open(page)
  await (await option(page, 'radio', 'Marca-texto')).click()
  await expect(await option(page, 'radio', 'Marca-texto')).toHaveAttribute('aria-checked', 'true')
  await setColor(page, 'Cor', '#ff00c8')
  const bytes = await save(page)
  expect(await countColor(page, bytes, [255, 214, 10])).toBeGreaterThan(1500) // o fundo amarelo do estilo
  expect(await countColor(page, bytes, [255, 0, 200])).toBeGreaterThan(800) // a cor escolhida depois
})

test('espaçamento e curva mudam a caixa do texto na foto', async ({ page }) => {
  await open(page)
  const before = await width(page)
  await (await option(page, 'slider', 'Espaço entre letras')).fill('50')
  await expect.poll(() => width(page)).toBeGreaterThan(before * 1.2)
  const box = await stage(page).getByRole('button', { name: /^Texto: / }).boundingBox()
  await (await option(page, 'slider', 'Curvar')).fill('60')
  await expect.poll(async () => (await stage(page).getByRole('button', { name: /^Texto: / }).boundingBox())?.height ?? 0).toBeGreaterThan((box?.height ?? 0) * 1.5)
})

test('cor da foto: o toque entrega a cor do ponto, sem mover nem selecionar nada', async ({ page }) => {
  await open(page)
  const wide = isWide(page)
  if (!wide) await button(page, 'Cor').click()
  const pick = button(page, wide ? 'Cor: usar uma cor da foto' : 'Usar uma cor da foto')
  await pick.click()
  await expect(page.getByRole('status').filter({ hasText: 'Toque na cor da foto' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('Toque na cor da foto')).toHaveCount(0)
  await pick.click()
  const photo = await stage(page).boundingBox()
  if (!photo) throw new Error('prévia ausente')
  const spot = { x: photo.x + photo.width * 0.5, y: photo.y + photo.height * 0.8 }
  await (isFinger() ? page.touchscreen.tap(spot.x, spot.y) : page.mouse.click(spot.x, spot.y))
  await expect(page.getByText('Toque na cor da foto')).toHaveCount(0)
  const picked = wide ? page.getByRole('textbox', { name: 'Cor', exact: true }) : page.getByRole('textbox', { name: 'Código da cor' })
  if (!wide) await button(page, 'Personalizada').click()
  const color = await picked.inputValue()
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((from) => Number.parseInt(color.slice(from, from + 2), 16))
  // A cor da metade de baixo, e o texto sai com ela no arquivo.
  expect(Math.max(Math.abs(red - 0xd0), Math.abs(green - 0x80), Math.abs(blue - 0x30))).toBeLessThan(6)
  await (await option(page, 'slider', 'Posição vertical')).fill('25')
  const bytes = await save(page)
  const top = await countColor(page, bytes, [red, green, blue])
  expect(top).toBeGreaterThan(600 * 300 + 500)
})

test('celular: arrastar o dedo na roda muda a cor, e a página não rola', async ({ page }) => {
  test.skip(!isFinger(), 'Só no toque.')
  await open(page)
  await button(page, 'Cor').tap()
  await button(page, 'Personalizada').tap()
  const wheel = page.getByRole('slider', { name: 'Roda de cores' })
  const code = page.getByRole('textbox', { name: 'Código da cor' })
  const colors = new Set<string>([await code.inputValue()])
  await swipe(page, await centerOf(wheel), await centerOf(wheel, 0.95, 0.5))
  colors.add(await code.inputValue())
  expect(await code.inputValue()).toMatch(/^#ff[0-2]/)
  await swipe(page, await centerOf(wheel, 0.95, 0.5), await centerOf(wheel, 0.5, 0.95))
  colors.add(await code.inputValue())
  const bright = page.getByRole('slider', { name: 'Brilho da cor' })
  await swipe(page, await centerOf(bright, 0.98), await centerOf(bright, 0.3))
  colors.add(await code.inputValue())
  expect(colors.size).toBe(4)
  expect(await page.evaluate(() => [scrollY, document.documentElement.scrollWidth - innerWidth])).toEqual([0, 0])
  // O gesto inteiro na roda é um passo só de desfazer.
  await button(page, 'Desfazer').tap()
  await expect(stage(page).getByRole('button', { name: /^Texto: MMMM/ })).toBeVisible()
})

test('celular: preto, branco, verde, azul e vermelho à vista sem rolar, com alvos de 44 px', async ({ page }) => {
  test.skip(!isFinger(), 'Só no toque.')
  await open(page)
  await button(page, 'Cor').tap()
  for (const name of ['Preto', 'Branco', 'Verde', 'Azul', 'Vermelho']) {
    const box = await page.getByRole('radio', { name, exact: true }).boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(44)
    expect(box?.height).toBeGreaterThanOrEqual(44)
    expect((box?.x ?? 999) + 38, name).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0)
  }
  await page.getByRole('radio', { name: 'Verde', exact: true }).tap()
  await expect(page.getByRole('radio', { name: 'Verde', exact: true })).toHaveAttribute('aria-checked', 'true')
})

test('celular: escrever, copiar e excluir ficam sobre a foto com um controle aberto, em 320 px também', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', 'Só no celular.')
  await page.setViewportSize({ width: 320, height: 640 })
  await open(page)
  await button(page, 'Cor').tap()
  const capsule = page.getByRole('group', { name: /^Na foto: / })
  const zoom = await page.getByRole('group', { name: 'Zoom' }).boundingBox()
  const box = await capsule.boundingBox()
  expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(zoom?.x ?? 0)
  for (const name of ['Escrever', 'Copiar', 'Excluir']) expect((await capsule.getByRole('button', { name }).boundingBox())?.width).toBeGreaterThanOrEqual(44)
  await capsule.getByRole('button', { name: 'Escrever' }).tap()
  await expect(stage(page).getByRole('textbox', { name: 'Texto' })).toBeFocused()
  await page.keyboard.type('!')
  await capsule.getByRole('button', { name: 'Excluir' }).tap()
  await expect(stage(page).getByRole('button', { name: /^Texto: / })).toHaveCount(0)
  await expect(capsule).toHaveCount(0)
})
