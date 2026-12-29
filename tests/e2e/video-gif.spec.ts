import { expect, test, type Locator, type Page } from '@playwright/test'
import { decodeGif } from '../../src/test/format-readers'
import { button, download, expectNoAxeViolations, fileInput } from './image-tool.ts'
import { centerOf, swipe } from './touch.ts'
import {
  OPEN_TIMEOUT,
  UNSUPPORTED_DECODING,
  canDecodeVideo,
  canPlayMedia,
  classify,
  horizontalOverflow,
  smallTouchTargets,
  tabTo,
  timeField,
  trackOutgoingRequests,
  videoFixture,
} from './video-tool.ts'

// Vídeos de teste (tests/fixtures/videos): "segundos.mp4" (320 × 240, 4 s: vermelho, verde, azul e amarelo, um
// por segundo), "detalhado.mp4" (976 × 736, 1 s), "com-som.mov" (160 × 120) e "longo.mp4" (30 s). O GIF baixado
// é lido por um leitor independente (src/test/format-readers.ts), quadro a quadro.

/** Criar o GIF lê o vídeo quadro a quadro: com vários navegadores testando ao mesmo tempo, passa dos 5 s padrão. */
const PROCESS_TIMEOUT = 30_000

async function openTool(page: Page) {
  await page.goto('/videos/gif')
  await expect(page.getByRole('heading', { level: 1, name: 'Criar GIF' })).toBeVisible()
}

/** Criar GIF exige ler o vídeo: onde não há decodificador, o teste se pula com o motivo. */
async function openWithDecoding(page: Page) {
  await openTool(page)
  test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
}

const radio = (page: Page, label: string | RegExp) => page.getByRole('radio', { name: label })

/** A tela do celular (também em janela estreita): as escolhas ficam atrás de três botões, e não à vista. */
const onCard = (page: Page) => (page.viewportSize()?.width ?? 0) < 768

type Choice = 'Trecho' | 'Tamanho' | 'Fluidez'
const pill = (page: Page, choice: Choice) => page.getByRole('button', { name: new RegExp(`^${choice} `) })

/** No celular, abre a escolha (ou a deixa aberta); no computador, ela já está à vista. */
async function reveal(page: Page, choice: Choice) {
  if (onCard(page) && (await pill(page, choice).getAttribute('aria-expanded')) === 'false') await pill(page, choice).click()
}

/** Mostra os campos de início e fim: no computador, eles são da duração personalizada. */
async function revealTimes(page: Page) {
  if (onCard(page)) await reveal(page, 'Trecho')
  else await radio(page, 'Personalizada').click()
  await expect(timeField(page, 'Início')).toBeVisible()
}

async function load(page: Page, name: string) {
  await fileInput(page).setInputFiles(videoFixture(name))
  await expect(button(page, 'Criar GIF')).toBeVisible({ timeout: OPEN_TIMEOUT })
}

async function setRange(page: Page, start: string, end: string) {
  await revealTimes(page)
  await timeField(page, 'Início').fill(start)
  await timeField(page, 'Fim').fill(end)
}

/** Arrasta com o mouse, a partir do meio (ou de `from`, da largura). */
async function drag(page: Page, target: Locator, dx: number, from = 0.5) {
  const box = await target.boundingBox()
  if (!box) throw new Error('Fora da tela')
  const x = box.x + box.width * from
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y, { steps: 4 })
  await page.mouse.move(x + dx, y, { steps: 4 })
  await page.mouse.up()
}

const slider = (page: Page, name: string) => page.getByRole('slider', { name })
const valueOf = async (target: Locator) => Number(await target.getAttribute('aria-valuenow'))

async function create(page: Page) {
  await button(page, 'Criar GIF').click()
  await expect(page.getByRole('heading', { name: 'GIF criado' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
}

test.describe('Criar GIF', () => {
  test('trecho de 2 s vira GIF animado, com as cores de cada momento, que dá para pausar, sem enviar nada', async ({ page, baseURL }) => {
    const requests = trackOutgoingRequests(page, baseURL)
    await openWithDecoding(page)
    await load(page, 'segundos.mp4')
    // Vídeo de 4 s: já vem inteiro marcado; 320 × 240, então 480 e 640 ficam desligados.
    await reveal(page, 'Tamanho')
    await expect(radio(page, '320 px')).toBeChecked()
    await expect(radio(page, '480 px')).toBeDisabled()
    await revealTimes(page)
    await expect(timeField(page, 'Fim')).toHaveValue('0:04,01')
    await setRange(page, '0:00,50', '0:02,50')
    await expect(page.getByText(onCard(page) ? '2,0 s' : '2,0 s de GIF', { exact: true })).toBeVisible()
    await create(page)

    await expect(page.getByRole('status')).toHaveText('GIF criado. Pronto para baixar.')
    await expect(page.getByRole('img', { name: 'Resultado: segundos.gif' })).toBeVisible()
    // O GIF e o botão de baixar cabem juntos na tela, sem rolar.
    await expect(page.getByRole('img', { name: 'Resultado: segundos.gif' })).toBeInViewport({ ratio: 0.99 })
    await expect(button(page, 'Baixar GIF')).toBeInViewport({ ratio: 0.99 })
    await expect(page.getByText(/^\d+ (KB|bytes), 320 × 240, 2,0 s$/)).toBeVisible()
    await button(page, 'Pausar animação').click()
    await expect(page.getByRole('img', { name: 'Resultado (pausado): segundos.gif' })).toBeVisible()
    await expect(button(page, 'Reproduzir animação')).toBeVisible()

    const result = await download(page, button(page, 'Baixar GIF'))
    expect(result.name).toBe('segundos.gif')
    const gif = decodeGif(result.bytes)
    expect(gif).toMatchObject({ width: 320, height: 240, loops: 0 })
    expect(gif.frames).toHaveLength(20)
    const colorOf = (frame: number) => {
      const at = (120 * 320 + 160) * 4
      return classify(Array.from(gif.frames[frame]?.rgba.subarray(at, at + 4) ?? []))
    }
    expect([colorOf(0), colorOf(6), colorOf(16)]).toEqual(['red', 'green', 'blue']) // 0,5 s, 1,1 s e 2,1 s
    expect(requests).toEqual([])
  })

  test('mais de 15 segundos: aviso ligado ao campo e nada é criado', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'longo.mp4') // 30 s: já vem marcado só o começo
    await revealTimes(page)
    await expect(timeField(page, 'Fim')).toHaveValue('0:05,00')
    await timeField(page, 'Fim').fill('0:20,00')
    const alert = page.getByRole('alert')
    await expect(alert).toContainText('O GIF pode ter no máximo 15 segundos, para que o arquivo não fique grande demais. O trecho marcado tem 0:20.')
    await expect(timeField(page, 'Fim')).toHaveAttribute('aria-invalid', 'true')
    // No celular, com os campos fechados, o botão mostra que há algo a corrigir, e criar abre os campos de novo.
    if (onCard(page)) {
      await pill(page, 'Trecho').click()
      await expect(pill(page, 'Trecho')).toHaveText(/Corrigir/)
    }
    await button(page, 'Criar GIF').click()
    await expect(timeField(page, 'Fim')).toBeFocused()
    await expect(timeField(page, 'Fim')).toBeInViewport()
    await expect(alert).toBeInViewport()
    await expect(page.getByRole('heading', { name: 'GIF criado' })).toHaveCount(0)
  })

  test('tamanho pelo lado maior, sem aumentar, e a fluidez muda os quadros', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'detalhado.mp4') // 976 × 736, 1 s
    await reveal(page, 'Tamanho')
    await expect(radio(page, '480 px')).toBeChecked()
    await radio(page, '640 px').click()
    if (onCard(page)) await expect(page.getByText('O GIF terá 640 × 483 pixels.')).toBeVisible()
    await reveal(page, 'Fluidez')
    await radio(page, 'Suave').click()
    await create(page)
    await expect(page.getByText(/, 640 × 483, 1,0 s$/)).toBeVisible()
    const gif = decodeGif((await download(page, button(page, 'Baixar GIF'))).bytes)
    expect([gif.width, gif.height, gif.frames.length]).toEqual([640, 483, 15])
  })

  test('vídeo menor que todos os tamanhos: o GIF fica do tamanho dele', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'com-som.mov') // 160 × 120
    if (onCard(page)) await expect(pill(page, 'Tamanho')).toHaveText(/Original/)
    await reveal(page, 'Tamanho')
    await expect(page.getByText('Como o vídeo é pequeno, o GIF mantém o tamanho original: 160 × 120.')).toBeVisible()
    await expect(page.getByRole('radiogroup', { name: 'Tamanho' })).toHaveCount(0)
  })

  test('com "reduzir movimento" ligado, o GIF aparece parado, e dá para reproduzir', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openWithDecoding(page)
    await load(page, 'segundos.mp4')
    await expect(button(page, 'Reproduzir')).toBeVisible() // a prévia também espera
    await setRange(page, '0:00,00', '0:01,00')
    await create(page)
    await expect(page.getByRole('img', { name: 'Resultado (pausado): segundos.gif' })).toBeVisible()
    await button(page, 'Reproduzir animação').click()
    await expect(page.getByRole('img', { name: 'Resultado: segundos.gif' })).toBeVisible()
  })

  test('teclado: as setas escolhem a fluidez e Enter cria o GIF', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'teclado conferido no computador')
    await openWithDecoding(page)
    await load(page, 'segundos.mp4')
    await setRange(page, '0:00,00', '0:01,00')
    await tabTo(page, radio(page, 'Normal'))
    await page.keyboard.press('ArrowRight')
    await expect(radio(page, 'Suave')).toBeChecked()
    await tabTo(page, button(page, 'Criar GIF'))
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'GIF criado' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
  })

  test('estados sem violações automáticas de acessibilidade nem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'mobile'].includes(testInfo.project.name), 'o axe independe do motor: conferido no Chromium em duas larguras')
    await openTool(page)
    await expectNoAxeViolations(page) // seleção do vídeo
    await load(page, 'segundos.mp4')
    await expectNoAxeViolations(page) // prévia, filme, tamanho e fluidez
    expect(await horizontalOverflow(page)).toBe(0)

    await revealTimes(page)
    await timeField(page, 'Fim').fill('0:30,00')
    await expectNoAxeViolations(page) // aviso no campo
    await setRange(page, '0:00,00', '0:01,00')
    await create(page)
    await expectNoAxeViolations(page) // resultado, com o GIF e o botão de pausar
    expect(await horizontalOverflow(page)).toBe(0)
  })

  test('celular a 320 px: sem rolagem lateral e alvos de toque de 44 px', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'reflow e toque conferidos no celular')
    await page.setViewportSize({ width: 320, height: 700 })
    await openTool(page)
    await load(page, 'detalhado.mp4')
    for (const choice of ['Trecho', 'Tamanho', 'Fluidez'] as const) {
      await reveal(page, choice)
      expect(await horizontalOverflow(page)).toBe(0)
      expect(await smallTouchTargets(page)).toEqual([])
    }
  })

  test('computador: a duração pronta mantém a moldura, e arrastar o filme muda o momento', async ({ page }) => {
    test.skip(onCard(page), 'no celular, o trecho é marcado pelas pontas')
    await openWithDecoding(page)
    await load(page, 'longo.mp4')
    const frame = slider(page, 'Posição do trecho no vídeo')
    await expect(radio(page, /^5 s$/)).toBeChecked()
    const before = await frame.boundingBox()
    await drag(page, frame, -120) // o filme anda para a esquerda: o trecho vai para mais tarde
    const start = await valueOf(frame)
    expect(start).toBeGreaterThan(0.5)
    expect(await frame.boundingBox()).toEqual(before)
    await radio(page, '10 s').click()
    await expect(page.getByText('10,0 s de GIF')).toBeVisible()
    expect(await valueOf(frame)).toBeCloseTo(start, 2)
    await frame.press('ArrowRight')
    expect(await valueOf(frame)).toBeCloseTo(start + 0.1, 2)
    await frame.press('End')
    await expect(page.getByText('De 0:20,00 a 0:30,00')).toBeVisible()
    // Até o começo do vídeo, sem sair da janela (o Firefox do Playwright não entrega o mouse fora dela).
    const reach = (page.viewportSize()?.width ?? 0) * 0.65
    for (let pull = 0; pull < 3; pull += 1) await drag(page, frame, reach, 0.05)
    expect(await valueOf(frame)).toBe(0)
  })

  test('computador: na duração personalizada, as pontas e os botões chegam ao tempo exato', async ({ page }) => {
    test.skip(onCard(page), 'a duração personalizada é da tela do computador')
    await openWithDecoding(page)
    await load(page, 'longo.mp4')
    await expect(timeField(page, 'Início')).toHaveCount(0)
    await radio(page, 'Personalizada').click()
    await button(page, 'Fim: 0,1 segundo antes').click()
    await expect(page.getByText('4,9 s de GIF')).toBeVisible()
    await expect(timeField(page, 'Fim')).toHaveValue('0:04,90')
    await expect(radio(page, 'Personalizada')).toBeChecked()
    await drag(page, slider(page, 'Fim do trecho'), 450) // a ponta para na duração máxima
    await expect(page.getByText('Duração máxima: 15 segundos')).toBeVisible()
    await expect(timeField(page, 'Fim')).toHaveValue('0:15,00')
    await radio(page, '3 s').click()
    await expect(timeField(page, 'Início')).toHaveCount(0)
    await expect(page.getByText('3,0 s de GIF')).toBeVisible()
  })

  test('celular: puxar as pontas e o meio do trecho, com os campos acompanhando', async ({ page }, testInfo) => {
    test.skip(!onCard(page), 'no computador, a duração personalizada tem o próprio teste')
    await openWithDecoding(page)
    await load(page, 'longo.mp4')
    await reveal(page, 'Trecho')
    const start = slider(page, 'Início do trecho')
    const end = slider(page, 'Fim do trecho')
    await drag(page, end, 60)
    const later = await valueOf(end)
    expect(later).toBeGreaterThan(8)
    await expect(timeField(page, 'Fim')).toHaveValue(`0:${later.toFixed(2).replace('.', ',').padStart(5, '0')}`)
    // O meio leva o trecho inteiro, com a mesma duração, e o filme não fecha os campos.
    const film = page.locator('[data-grip="move"]')
    await drag(page, film, 40)
    expect(await valueOf(start)).toBeGreaterThan(2)
    expect((await valueOf(end)) - (await valueOf(start))).toBeCloseTo(later, 1)
    await expect(timeField(page, 'Início')).toBeVisible()
    // Com o dedo de verdade (Chromium): a página não rola no lugar do filme, e o toque seguinte vale.
    if (testInfo.project.name === 'mobile') {
      const before = await valueOf(end)
      await swipe(page, await centerOf(end), { x: (await centerOf(end)).x - 40, y: (await centerOf(end)).y + 6 })
      expect(await valueOf(end)).toBeLessThan(before - 1)
      await pill(page, 'Fluidez').tap()
      await expect(radio(page, 'Suave')).toBeVisible()
      await reveal(page, 'Trecho')
    }
    // Esc fecha e devolve o foco ao botão.
    await start.press('Escape')
    await expect(timeField(page, 'Início')).toHaveCount(0)
    await expect(pill(page, 'Trecho')).toBeFocused()
  })

  test('a prévia repete só o trecho, sem som, e o resultado volta para os ajustes', async ({ page }) => {
    await openWithDecoding(page)
    test.skip(!(await canPlayMedia(page)), 'este navegador não toca mídia')
    await load(page, 'segundos.mp4')
    await setRange(page, '0:02,00', '0:02,50')
    const preview = page.getByLabel('Prévia do GIF')
    await expect(preview).toHaveJSProperty('muted', true)
    await expect(preview).toHaveJSProperty('paused', false)
    for (let look = 0; look < 6; look += 1) {
      await page.waitForTimeout(200)
      const time = await preview.evaluate((element) => (element as HTMLVideoElement).currentTime)
      expect(time).toBeGreaterThan(1.9)
      expect(time).toBeLessThan(2.7)
    }
    await button(page, 'Pausar').click()
    await expect(preview).toHaveJSProperty('paused', true)
    await create(page)
    await button(page, 'Ajustar').click()
    await expect(button(page, 'Criar GIF')).toBeFocused()
    await revealTimes(page)
    await expect(timeField(page, 'Fim')).toHaveValue('0:02,50') // o trecho continua marcado
  })

  test('arquivo que não é vídeo: o motivo aparece e dá para selecionar outro', async ({ page }) => {
    await openTool(page)
    await fileInput(page).setInputFiles(videoFixture('texto.mp4'))
    await expect(page.getByRole('alert')).toContainText('Não foi possível abrir o vídeo')
    await expect(button(page, 'Selecionar outro vídeo')).toBeVisible()
    await expect(button(page, 'Criar GIF')).toHaveCount(0)
  })
})
