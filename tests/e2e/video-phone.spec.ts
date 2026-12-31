import { expect, test, type Page } from '@playwright/test'
import { makeWav } from './audio.ts'
import { closeSheet, openVideoOption } from './dock.ts'
import { button, download, expectNoAxeViolations, fileInput } from './image-tool.ts'
import { centerOf, swipe } from './touch.ts'
import { OPEN_TIMEOUT, UNSUPPORTED_DECODING, canDecodeVideo, frameColors, horizontalOverflow, probeVideo, smallTouchTargets, videoFixture } from './video-tool.ts'

// O Editar vídeo do celular (28/12/2026), com o dedo de verdade: uma linha para cada texto, tocar no que se quer mudar,
// arrastar no vídeo e na barra. O arquivo que sai de cada função é conferido em video-edit.spec.ts; aqui, os gestos e o
// que só existe nesta tela. "segundos.mp4": 320 × 240, 4,01 s, vermelho, verde, azul e amarelo, um por segundo.

test.skip(({ isMobile }) => !isMobile, 'a tela do celular')
test.describe.configure({ timeout: 120_000 })

const timeline = (page: Page) => page.getByRole('group', { name: 'Linha do tempo do vídeo editado', exact: true })
const part = (page: Page, index: number, total: number) => timeline(page).getByRole('button', { name: new RegExp(`^Segmento ${index} de ${total}`) })
const duration = (page: Page) => page.getByText(/^Duração: \d/)
const done = (page: Page) => button(page, 'Pronto')
const onVideo = (page: Page, text: string) => page.getByRole('button', { name: `Texto: ${text}`, exact: true })
const blocks = (page: Page) => timeline(page).getByRole('button', { name: /, texto de / })
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })

async function open(page: Page, files = ['segundos.mp4']) {
  await page.goto('/videos/editar')
  test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
  await fileInput(page).setInputFiles(files.map(videoFixture))
  await expect(timeline(page)).toBeVisible({ timeout: OPEN_TIMEOUT })
  await expect(duration(page)).toBeVisible()
}

/** Leva a linha a um ponto do vídeo editado, em segundos inteiros. */
async function lineAt(page: Page, seconds: number) {
  await timeline(page).focus()
  await page.keyboard.press('Home')
  for (let second = 0; second < seconds; second += 1) await page.keyboard.press('Shift+ArrowRight')
}

async function write(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Texto', exact: true }).fill(text)
  await done(page).tap()
}

async function exportFile(page: Page) {
  await button(page, 'Exportar').tap()
  const sheet = page.getByRole('dialog', { name: 'Exportar' })
  await sheet.getByRole('button', { name: 'Exportar', exact: true }).tap()
  await expect(sheet.getByRole('heading', { name: 'Vídeo pronto' })).toBeVisible({ timeout: 60_000 })
  return download(page, sheet.getByRole('button', { name: 'Baixar', exact: true }))
}

test('vários textos no mesmo momento: cada um na sua linha e em um lugar livre do vídeo', async ({ page }) => {
  await open(page)
  await button(page, 'Adicionar texto').tap()
  await write(page, 'Praia')
  await done(page).tap()
  await page.getByRole('toolbar').getByRole('button', { name: 'Texto', exact: true }).tap()
  await write(page, 'Verão')
  const [first, second] = [await onVideo(page, 'Praia').boundingBox(), await onVideo(page, 'Verão').boundingBox()]
  if (!first || !second) throw new Error('textos fora da tela')
  expect(first.y + first.height <= second.y || second.y + second.height <= first.y, 'um texto por cima do outro no vídeo').toBe(true)
  await expect(blocks(page)).toHaveCount(2)
  const rows = await blocks(page).evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().y)))
  expect(new Set(rows).size).toBe(2)
})

test('o texto anda com o dedo, gruda no meio, cresce pelo canto e se duplica; tocar nele de novo abre a escrita', async ({ page }) => {
  await open(page)
  await button(page, 'Adicionar texto').tap()
  await write(page, 'Praia do Sul')
  const text = onVideo(page, 'Praia do Sul')
  const from = await centerOf(text)
  await swipe(page, from, { x: from.x - 60, y: from.y - 50 })
  const moved = await centerOf(text)
  expect(moved.x).toBeLessThan(from.x - 45)
  expect(moved.y).toBeLessThan(from.y - 35)
  await swipe(page, moved, { x: 183, y: moved.y })
  expect(Math.abs((await centerOf(text)).x - 180)).toBeLessThan(1.5)

  const small = await text.boundingBox()
  const corner = await centerOf(page.locator('[data-corner]'))
  await swipe(page, corner, { x: corner.x + 35, y: corner.y + 25 })
  expect((await text.boundingBox())?.width ?? 0).toBeGreaterThan((small?.width ?? 0) * 1.2)

  await text.tap()
  await expect(page.getByRole('textbox', { name: 'Texto', exact: true })).toBeFocused()
  await done(page).tap()
  await button(page, 'Duplicar o texto').tap()
  await expect(text).toHaveCount(2)
  // Mover a cópia é outro passo: desfazer não some com ela.
  const copy = await centerOf(text.last())
  await swipe(page, copy, { x: copy.x + 30, y: copy.y })
  await button(page, 'Desfazer').tap()
  await expect(text).toHaveCount(2)
  await button(page, 'Excluir o texto').tap()
  await expect(text).toHaveCount(1)
})

test('na barra, o dedo muda quando o texto aparece: o bloco inteiro e cada ponta', async ({ page }) => {
  await open(page)
  await button(page, 'Adicionar texto').tap()
  await write(page, 'Oi')
  const block = blocks(page)
  await expect(block).toHaveAccessibleName('Oi, texto de 0:00,00 a 0:03,00 do vídeo original')
  const at = await centerOf(block, 0.3)
  await swipe(page, at, { x: at.x + 30, y: at.y })
  await expect(block).toHaveAccessibleName(/^Oi, texto de 0:00,[2-9]\d a 0:03,[2-9]\d do vídeo original$/)
  await button(page, 'Desfazer').tap()
  await expect(block).toHaveAccessibleName('Oi, texto de 0:00,00 a 0:03,00 do vídeo original')
  const start = await centerOf(page.getByRole('slider', { name: 'Início do texto' }))
  await swipe(page, start, { x: start.x + 40, y: start.y })
  await expect(block).toHaveAccessibleName(/^Oi, texto de 0:0[01],\d\d a 0:03,00 do vídeo original$/)
  await expect(block).not.toHaveAccessibleName(/de 0:00,00 a/)
})

test('a cor da letra e a do fundo são separadas, e o texto girado sai assim no arquivo', async ({ page }) => {
  await open(page)
  await button(page, 'Adicionar texto').tap()
  await page.getByRole('textbox', { name: 'Texto', exact: true }).fill('Oi oi oi')
  await page.getByRole('slider', { name: 'Tamanho' }).fill('45')
  await tab(page, 'Cor').tap()
  await page.getByRole('radio', { name: 'Verde', exact: true }).tap()
  await button(page, 'Fundo').tap()
  await page.getByRole('radio', { name: 'Azul', exact: true }).tap()
  await tab(page, 'Estilo').tap()
  await button(page, 'Itálico').tap()
  await tab(page, 'Lugar').tap()
  await button(page, 'No meio, no centro').tap()
  await page.getByRole('slider', { name: 'Girar' }).fill('90')
  await closeSheet(page)

  const { bytes } = await exportFile(page)
  // Em pé, a caixa azul passa por cima e por baixo do meio, e não pelos lados.
  const column = Array.from({ length: 20 }, (_, index) => [160, 80 + index * 4] as const)
  const colors = await frameColors(page, bytes, 0.5, [[60, 120], [260, 120], ...column])
  expect(colors.slice(0, 2)).toEqual(['red', 'red'])
  const inside = await frameColors(page, bytes, 0.5, Array.from({ length: 400 }, (_, index) => [150 + (index % 20), 60 + Math.floor(index / 20) * 6] as const))
  expect(inside.filter((color) => color === 'green').length, 'letra verde').toBeGreaterThan(20)
  expect(colors.slice(2), 'a caixa em pé').not.toContain('red')
})

test('Cortar: a parte marcada com o dedo sai; de novo, fica só a marcada', async ({ page }) => {
  await open(page)
  await openVideoOption(page, 'Cortar')
  const end = page.getByRole('slider', { name: 'Fim da parte marcada' })
  const start = page.getByRole('slider', { name: 'Início da parte marcada' })
  const seconds = async () => Number(await end.getAttribute('aria-valuenow')) - Number(await start.getAttribute('aria-valuenow'))
  const before = await seconds()
  const at = await centerOf(end)
  await swipe(page, at, { x: at.x + 50, y: at.y })
  const marked = await seconds()
  expect(marked).toBeGreaterThan(before + 0.3)
  await button(page, 'Remover parte').tap()
  await expect(duration(page)).not.toHaveText('Duração: 0:04,01')
  await button(page, 'Desfazer').tap()
  await expect(duration(page)).toHaveText('Duração: 0:04,01')
  await button(page, 'Ficar só com ela').tap()
  await closeSheet(page)
  await expect(part(page, 1, 1)).toBeAttached()
  await expect(duration(page)).not.toHaveText('Duração: 0:04,01')
  const { bytes } = await exportFile(page)
  expect((await probeVideo(bytes)).duration).toBeLessThan(3.9)
})

test('uma parte selecionada: a ponta encurta e devolve; tocar fora solta a parte', async ({ page }) => {
  await open(page, ['segundos.mp4', 'quadrantes.mov'])
  await part(page, 1, 2).tap()
  const start = page.getByRole('slider', { name: 'Início da parte selecionada' })
  const at = await centerOf(start)
  await swipe(page, at, { x: at.x + 40, y: at.y })
  await expect(duration(page)).toHaveText(/^Duração: 0:0[34],/)
  await start.press('Shift+ArrowLeft')
  await start.press('Shift+ArrowLeft')
  await expect(duration(page)).toHaveText(/^Duração: 0:05,0/)
  await expect(button(page, 'Dividir')).toBeVisible()
  await done(page).tap()
  await expect(button(page, 'Dividir')).toHaveCount(0)
  await expect(button(page, 'Cortar')).toBeVisible()
})

for (const answer of [
  { name: 'Levar junto', after: 'Oi, texto de 0:00,00 a 0:02,00 do vídeo original' },
  { name: 'Não levar', after: /^Oi, texto de 0:02,0\d a 0:04,0\d do vídeo original$/ },
] as const) {
  test(`trocar a ordem com o dedo pergunta sobre os textos: ${answer.name}`, async ({ page }) => {
    await open(page)
    await button(page, 'Adicionar texto').tap()
    await page.getByRole('textbox', { name: 'Texto', exact: true }).fill('Oi')
    await tab(page, 'Tempo').tap()
    await button(page, 'Some em: 0,5 segundo antes').tap()
    await button(page, 'Some em: 0,5 segundo antes').tap()
    await closeSheet(page)
    await done(page).tap()
    await lineAt(page, 2)
    const bar = await timeline(page).boundingBox()
    if (!bar) throw new Error('barra fora da tela')
    await page.touchscreen.tap(bar.x + bar.width / 2 + 4, bar.y + 44)
    await button(page, 'Dividir').tap()
    await openVideoOption(page, 'Ordem')
    const cards = page.getByRole('list', { name: 'Partes do vídeo, em ordem' }).getByRole('button')
    await swipe(page, await centerOf(cards.nth(0)), await centerOf(cards.nth(1)))
    const question = page.getByRole('alertdialog', { name: 'Levar os textos junto?' })
    await expect(question).toBeVisible()
    await question.getByRole('button', { name: answer.name, exact: true }).tap()
    await expect(question).toHaveCount(0)
    await closeSheet(page)
    await expect(blocks(page)).toHaveAccessibleName(answer.after)
    // A troca e a resposta são um passo só.
    await button(page, 'Desfazer').tap()
    await expect(blocks(page)).toHaveAccessibleName('Oi, texto de 0:00,00 a 0:02,00 do vídeo original')
    await expect(part(page, 1, 2)).toHaveAccessibleName(/de 0:00,00 a 0:02,00/)
  })
}

test('sem texto nas partes, trocar a ordem não pergunta nada', async ({ page }) => {
  await open(page, ['segundos.mp4', 'quadrantes.mov'])
  await openVideoOption(page, 'Ordem')
  const cards = page.getByRole('list', { name: 'Partes do vídeo, em ordem' }).getByRole('button')
  await swipe(page, await centerOf(cards.nth(0)), await centerOf(cards.nth(1)))
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await closeSheet(page)
  await expect(timeline(page).getByRole('button', { name: /^Segmento 1 de 2, de quadrantes\.mov/ })).toBeAttached()
})

test('música: entra pelo botão da tela, vira um bloco na barra e o tempo dela muda', async ({ page }) => {
  await open(page)
  await openVideoOption(page, 'Música')
  await page.locator('[data-phone-panel] input[type="file"]').setInputFiles(makeWav([[880, 1]], 'musica.wav'))
  await expect(page.locator('[data-phone-panel]').getByRole('slider').first()).toBeVisible({ timeout: OPEN_TIMEOUT })
  await closeSheet(page)
  const block = timeline(page).getByRole('button', { name: /^musica\.wav, áudio de / })
  await expect(block).toBeAttached()
  const end = page.getByRole('slider', { name: 'Fim do áudio' })
  await end.press('Shift+ArrowLeft')
  await expect(block).toHaveAccessibleName(/^musica\.wav, áudio de 0:00,00 a 0:03,0\d do vídeo editado$/)
  await done(page).tap()
  await expect(end).toHaveCount(0)
  await block.tap()
  await expect(button(page, 'Volume')).toBeVisible()
})

/** Largura do que passa da borda dos painéis (eles escondem a sobra, então a página não rola). */
const cutOff = (page: Page) =>
  page.locator('[data-phone-panel]').evaluate((panel) => {
    const edge = panel.getBoundingClientRect().right
    return [...panel.querySelectorAll<HTMLElement>('button, input, output, [role="slider"]')]
      .filter((item) => !item.closest('[class*="overflow-x-auto"]') && item.getClientRects().length > 0 && item.getBoundingClientRect().right > edge + 0.5)
      .map((item) => item.getAttribute('aria-label') ?? item.textContent)
  })

test('Cortar com o celular pequeno deitado: tudo do painel cabe, sem rolar', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await open(page)
  await openVideoOption(page, 'Cortar')
  for (const name of ['Remover parte', 'Ficar só com ela']) await expect(button(page, name)).toBeInViewport({ ratio: 1 })
  expect(await cutOff(page)).toEqual([])
  expect(await smallTouchTargets(page)).toEqual([])
  const rolls = await page.locator('[data-phone-panel]').evaluate((panel) =>
    [...panel.querySelectorAll('*')].filter((item) => /auto|scroll/.test(getComputedStyle(item).overflowY) && item.scrollHeight > item.clientHeight).length,
  )
  expect(rolls).toBe(0)
  // Um pouco maior, a coluna tem a mesma largura: os nomes também cabem.
  await page.setViewportSize({ width: 640, height: 360 })
  expect(await cutOff(page)).toEqual([])
})

for (const width of [360, 320]) {
  test(`cada painel em ${width} px: acessível, sem nada cortado e com alvos de 44 px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 740 })
    await open(page, ['segundos.mp4', 'quadrantes.mov'])
    const check = async (label: string) => {
      await expectNoAxeViolations(page)
      expect(await horizontalOverflow(page), label).toBe(0)
      expect(await smallTouchTargets(page), label).toEqual([])
      if ((await page.locator('[data-phone-panel]').count()) > 0) expect(await cutOff(page), label).toEqual([])
    }
    await check('sem nada selecionado')
    for (const name of ['Cortar', 'Ordem', 'Filtros', 'Formato', 'Música', 'Velocidade']) {
      await openVideoOption(page, name)
      await check(name)
    }
    await closeSheet(page)
    await button(page, 'Mais').tap()
    await check('Mais')
    await closeSheet(page)
    await part(page, 1, 2).tap()
    await check('parte selecionada')
    await done(page).tap()
    await button(page, 'Adicionar texto').tap()
    await page.getByRole('textbox', { name: 'Texto', exact: true }).fill('Oi')
    for (const name of ['Escrever', 'Estilo', 'Fonte', 'Cor', 'Lugar', 'Tempo']) {
      await tab(page, name).tap()
      await check(`texto: ${name}`)
    }
    await closeSheet(page)
    await check('texto selecionado')
  })
}
