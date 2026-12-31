import { expect, test, type Locator, type Page } from '@playwright/test'
import { makeWav } from './audio.ts'
import { openVideoOption } from './dock.ts'
import { button, expectNoAxeViolations, fileInput } from './image-tool.ts'
import { OPEN_TIMEOUT, UNSUPPORTED_DECODING, canDecodeVideo, horizontalOverflow, smallTouchTargets, videoFixture } from './video-tool.ts'

// As telas de vídeo nas medidas em que algo não cabia (30/12/2026): o celular deitado e a janela baixa do computador.
// As soluções foram escolhidas pelo usuário entre alternativas; as outras medidas não mudam.

test.describe.configure({ timeout: 90_000 })

const TOOLS = [
  { path: '/videos/comprimir', action: 'Comprimir' },
  { path: '/videos/converter', action: 'Converter' },
] as const

async function open(page: Page, path: string, size: { width: number; height: number }) {
  await page.setViewportSize(size)
  await page.goto(path)
  test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
  await fileInput(page).setInputFiles(videoFixture('segundos.mp4'))
}

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox({ timeout: 10_000 })
  if (!box) throw new Error('fora da tela')
  return box
}

test.describe('celular deitado', () => {
  test.skip(({ isMobile }) => !isMobile, 'telas de celular')

  for (const { path, action } of TOOLS) {
    test(`${action}: o botão fica na barra do alto, à vista ao abrir e ao rolar`, async ({ page }) => {
      await open(page, path, { width: 844, height: 390 })
      const start = button(page, action).filter({ visible: true })
      await expect(start).toBeEnabled({ timeout: OPEN_TIMEOUT })
      for (const size of [{ width: 780, height: 360 }, { width: 844, height: 390 }, { width: 932, height: 430 }]) {
        await page.setViewportSize(size)
        // Um botão só: o do painel de opções não se repete.
        await expect(start).toHaveCount(1)
        await expect(page.locator('header').filter({ has: start })).toHaveCount(1)
        await page.evaluate(() => scrollTo(0, 0))
        await expect(start).toBeInViewport({ ratio: 1 })
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
        await expect(start).toBeInViewport({ ratio: 1 })
        expect(await horizontalOverflow(page)).toBe(0)
        expect(await smallTouchTargets(page)).toEqual([])
      }
      await expectNoAxeViolations(page)
      await page.evaluate(() => scrollTo(0, 0))
      await start.tap()
      await expect(page.getByRole('heading', { name: /^Vídeo (comprimido|convertido)$/ })).toBeVisible({ timeout: 30_000 })
      await expect(page.getByRole('button', { name: /^Baixar( vídeo)?$/ }).filter({ visible: true })).toHaveCount(1)
      await expect(start).toHaveCount(0)
      // Quem começou pelo alto da tela não precisa procurar o resultado: Baixar já aparece.
      await expect(page.getByRole('button', { name: /^Baixar( vídeo)?$/ }).filter({ visible: true })).toBeInViewport({ ratio: 1 })
    })

    test(`${action}: em pé e no celular pequeno deitado, o botão continua na barra de baixo`, async ({ page }) => {
      await open(page, path, { width: 412, height: 915 })
      const start = page.locator('[data-action-bar]').getByRole('button', { name: action, exact: true })
      await expect(start).toBeEnabled({ timeout: OPEN_TIMEOUT })
      for (const size of [{ width: 412, height: 915 }, { width: 667, height: 375 }]) {
        await page.setViewportSize(size)
        await expect(start).toBeInViewport({ ratio: 1 })
        await expect(button(page, action).filter({ visible: true })).toHaveCount(1)
      }
    })
  }

  test('Editar vídeo: o aviso aparece sobre o vídeo, sem cobrir o painel', async ({ page }) => {
    for (const size of [{ width: 844, height: 390 }, { width: 568, height: 320 }]) {
      await open(page, '/videos/editar', size)
      await expect(page.locator('[data-phone-zone]')).toBeVisible({ timeout: OPEN_TIMEOUT })
      await openVideoOption(page, 'Música')
      await page.locator('[data-phone-panel] input[type="file"]').first().setInputFiles(makeWav([[440, 1]], 'musica.wav'))
      const toast = page.locator('[data-toast-region] > *').filter({ hasText: 'Música colocada' })
      await expect(toast).toBeVisible()
      const [shown, zone] = [await boxOf(toast), await boxOf(page.locator('[data-phone-zone]'))]
      expect(shown.x).toBeGreaterThanOrEqual(0)
      expect(shown.x + shown.width).toBeLessThanOrEqual(zone.x)
      expect(shown.y + shown.height).toBeLessThanOrEqual(size.height)
    }
  })
})

test.describe('computador', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'telas de computador')

  test('janela baixa: o botão fica no pé do cartão, e as opções rolam acima dele', async ({ page }) => {
    await open(page, '/videos/comprimir', { width: 1030, height: 640 })
    const start = button(page, 'Comprimir').filter({ visible: true })
    await expect(start).toBeEnabled({ timeout: OPEN_TIMEOUT })
    for (const [mode, action] of [['Nível', 'Comprimir'], ['Até X MB', 'Comprimir'], ['Resolução', 'Alterar resolução'], ['Avançado', 'Aplicar']] as const) {
      await page.getByRole('radiogroup', { name: 'Modo' }).getByRole('radio', { name: mode, exact: true }).click()
      await expect(button(page, action).filter({ visible: true }), mode).toBeInViewport({ ratio: 1 })
      expect(await horizontalOverflow(page), mode).toBe(0)
    }
    await page.getByRole('radiogroup', { name: 'Modo' }).getByRole('radio', { name: 'Nível', exact: true }).click()
    const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Opções' }) }).last()
    const end = await card.evaluate((element) => {
      element.scrollTop = element.scrollHeight
      return { rolls: element.scrollTop, sideways: element.scrollWidth - element.clientWidth, bottom: element.getBoundingClientRect().bottom }
    })
    expect(end.rolls).toBeGreaterThan(0)
    expect(end.sideways).toBe(0)
    expect(end.bottom).toBeLessThanOrEqual(640)
    // No fim da rolagem, o último texto fica inteiro acima do botão, e uma linha separa os dois.
    const note = await boxOf(card.getByText(/^Informações ocultas do arquivo/))
    const foot = card.locator('[data-pinned]')
    expect(note.y + note.height).toBeLessThanOrEqual((await boxOf(foot)).y)
    expect(await foot.evaluate((element) => getComputedStyle(element).borderTopColor)).not.toBe('rgba(0, 0, 0, 0)')
    await expectNoAxeViolations(page)
  })

  test('janela alta: o cartão mostra tudo, sem rolar e sem linha acima do botão', async ({ page }) => {
    await open(page, '/videos/comprimir', { width: 1440, height: 900 })
    const start = button(page, 'Comprimir').filter({ visible: true })
    await expect(start).toBeEnabled({ timeout: OPEN_TIMEOUT })
    const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Opções' }) }).last()
    expect(await card.evaluate((element) => element.scrollHeight - element.clientHeight)).toBe(0)
    await expect(card.locator('[data-pinned]')).toHaveCount(0)
    // O botão fica no lugar dele, depois do último texto e a 20 px do fim do cartão, sem cobrir nada.
    const [note, action, box] = [await boxOf(card.getByText(/^Informações ocultas do arquivo/)), await boxOf(start), await boxOf(card)]
    expect(action.y - (note.y + note.height)).toBeGreaterThanOrEqual(20)
    expect(Math.round(box.y + box.height - (action.y + action.height))).toBe(21)
  })

  test('mover o segmento: um botão embaixo do outro, com o nome inteiro dentro dele', async ({ page }) => {
    await open(page, '/videos/editar', { width: 1030, height: 640 })
    const timeline = page.getByRole('group', { name: 'Linha do tempo do vídeo editado', exact: true })
    await expect(timeline).toBeVisible({ timeout: OPEN_TIMEOUT })
    await timeline.focus()
    await page.keyboard.press('Shift+ArrowRight')
    await button(page, 'Congelar').click()
    const [back, forward] = [button(page, 'Mover para trás'), button(page, 'Mover para a frente')]
    for (const target of [back, forward]) {
      await target.scrollIntoViewIfNeeded()
      expect(await target.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
    }
    const [first, second] = [await boxOf(back), await boxOf(forward)]
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height)
    expect(second.x).toBe(first.x)
  })
})
