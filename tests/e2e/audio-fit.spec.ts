import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { makeWav } from './audio.ts'
import { openPanel } from './dock.ts'
import { button, expectNoAxeViolations } from './image-tool.ts'
import { action, chooseFiles, errorsOf, openTool, watchErrors } from './kit-tool.ts'
import { horizontalOverflow, smallTouchTargets } from './video-tool.ts'

// As telas de áudio nas medidas em que algo não cabia (31/12/2026): o celular deitado, o celular pequeno e a janela
// baixa do computador. As soluções foram escolhidas pelo usuário entre alternativas; as outras medidas não mudam.

test.describe.configure({ timeout: 90_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const sound = makeWav([[440, 2]])
const speech = async () => ({ name: 'fala-curta.wav', mimeType: 'audio/wav', buffer: await readFile(fileURLToPath(new URL('../fixtures/audio/fala-curta.wav', import.meta.url))) })

const TOOLS = [
  { path: '/audio/converter', title: 'Converter áudio', name: 'Converter', done: 'Áudio convertido' },
  { path: '/audio/comprimir', title: 'Comprimir áudio', name: 'Comprimir', done: 'Áudio comprimido' },
  { path: '/audio/transcrever', title: 'Transcrever áudio', name: 'Transcrever', done: null },
] as const

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox({ timeout: 10_000 })
  if (!box) throw new Error('fora da tela')
  return box
}

type Box = Awaited<ReturnType<typeof boxOf>>
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1

/** À vista e livre: nem fora da tela, nem atrás da barra de baixo. */
async function expectReachable(target: Locator, label: string) {
  await expect(target, label).toBeInViewport({ ratio: 1 })
  const hit = await target.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    return [0.1, 0.5, 0.9].every((share) => element.contains(document.elementFromPoint(left + width / 2, top + height * share)))
  })
  expect(hit, `${label}: coberto`).toBe(true)
}

/** Um microfone de mentira: um tom de 440 Hz. */
const fakeMicrophone = (page: Page) =>
  page.evaluate(() => {
    const context = new AudioContext()
    const tone = context.createOscillator()
    const out = context.createMediaStreamDestination()
    tone.connect(out)
    tone.start()
    navigator.mediaDevices.getUserMedia = () => Promise.resolve(out.stream)
  })

test.describe('celular deitado', () => {
  test.skip(({ isMobile }) => !isMobile, 'telas de celular')

  for (const { path, title, name, done } of TOOLS) {
    test(`${name}: o botão fica na barra do alto, à vista ao abrir e ao rolar`, async ({ page }) => {
      await page.setViewportSize({ width: 844, height: 390 })
      await openTool(page, path, title)
      await chooseFiles(page, [done ? sound : await speech()])
      const start = button(page, name).filter({ visible: true })
      await expect(start).toBeEnabled({ timeout: 30_000 })
      for (const size of [{ width: 780, height: 360 }, { width: 844, height: 390 }, { width: 932, height: 430 }]) {
        await page.setViewportSize(size)
        await expect(start).toHaveCount(1)
        await expect(page.locator('header').filter({ has: start })).toHaveCount(1)
        for (const top of [0, 10_000]) {
          await page.evaluate((y) => scrollTo(0, y), top)
          await expect(start).toBeInViewport({ ratio: 1 })
        }
        expect(await horizontalOverflow(page)).toBe(0)
        expect(await smallTouchTargets(page)).toEqual([])
      }
      await expectNoAxeViolations(page)
      if (!done) return
      await page.evaluate(() => scrollTo(0, 0))
      await start.tap()
      const heading = page.getByRole('heading', { name: done })
      await expect(heading).toBeFocused({ timeout: 30_000 })
      await expect(start).toHaveCount(0)
      // Quem começou pelo alto da tela não precisa procurar o resultado.
      await expect(heading).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('button', { name: /^Baixar( áudio)?$/ }).filter({ visible: true })).toBeInViewport({ ratio: 1 })
    })

    test(`${name}: em pé e no celular pequeno deitado, o botão continua na barra de baixo`, async ({ page }) => {
      await page.setViewportSize({ width: 412, height: 915 })
      await openTool(page, path, title)
      await chooseFiles(page, [done ? sound : await speech()])
      const start = page.locator('[data-action-bar]').getByRole('button', { name, exact: true })
      await expect(start).toBeEnabled({ timeout: 30_000 })
      for (const size of [{ width: 412, height: 915 }, { width: 667, height: 375 }]) {
        await page.setViewportSize(size)
        await expect(start).toBeInViewport({ ratio: 1 })
        await expect(button(page, name).filter({ visible: true })).toHaveCount(1)
      }
    })
  }

  test('Gravar: o círculo, o tempo e os botões ficam em uma linha, sem precisar rolar', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Só o Chromium tem microfone falso nos testes.')
    const sizes = [{ width: 568, height: 320 }, { width: 667, height: 375 }, { width: 780, height: 360 }, { width: 844, height: 390 }, { width: 932, height: 430 }]
    const check = async (names: readonly string[]) => {
      for (const size of sizes) {
        await page.setViewportSize(size)
        await page.evaluate(() => scrollTo(0, 0))
        for (const name of names) await expectReachable(button(page, name), `${name} em ${size.width} x ${size.height}`)
        const [time, last] = [await boxOf(page.getByText(/^\d+:\d\d,\d\d$/)), await boxOf(button(page, names.at(-1) ?? ''))]
        expect(time.y).toBeLessThan(last.y + last.height)
        expect(time.x + time.width).toBeLessThanOrEqual((await boxOf(button(page, names[0] ?? ''))).x)
        expect(await horizontalOverflow(page)).toBe(0)
        expect(await smallTouchTargets(page)).toEqual([])
      }
    }
    await page.setViewportSize({ width: 844, height: 390 })
    await openTool(page, '/audio/gravar', 'Gravar áudio')
    await fakeMicrophone(page)
    await check(['Gravar'])
    await button(page, 'Gravar').tap()
    await expect(page.getByText('Gravando', { exact: true })).toBeVisible()
    await check(['Pausar', 'Parar'])
    await button(page, 'Pausar').tap()
    await check(['Continuar', 'Parar'])
    await button(page, 'Continuar').tap()
    await page.waitForTimeout(1200)
    await button(page, 'Parar').tap()
    await expect(page.getByText('Gravação pronta. Ouça e salve.')).toBeVisible()
    await check(['Gravar novamente'])
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(page.locator('audio[aria-label="Gravação"]')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('header').getByRole('button', { name: 'Salvar gravação' })).toBeInViewport({ ratio: 1 })
    await expectNoAxeViolations(page)
  })
})

const ACTIONS = ['Ouvir o trecho', 'Remover o trecho', 'Manter apenas o trecho'] as const
const wave = (page: Page) => page.getByRole('group', { name: /^Edição: / })

async function openEditor(page: Page, size: { width: number; height: number }, seconds = 20) {
  watchErrors(page)
  await page.setViewportSize(size)
  await page.goto('/audio/editar')
  await page.locator('input[type="file"]').first().setInputFiles([makeWav([[440, seconds], [600, seconds]], 'entrevista.wav'), makeWav([[440, 2]], 'abertura.wav')])
  await expect(page.getByRole('slider', { name: 'Início do trecho' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: /^Mostrar 2\. / })).toBeVisible()
  // Os áudios são lidos um por vez, com um instante sem aviso entre um e outro.
  const reading = page.getByText(/Lendo o áudio/)
  await expect(async () => {
    expect(await reading.count()).toBe(0)
    await page.waitForTimeout(300)
    expect(await reading.count()).toBe(0)
  }).toPass({ timeout: 30_000 })
}

/** A onda à vista, por inteiro, com altura para mexer nela, e nada por cima. */
async function expectWaveFree(page: Page, minimum: number, label: string) {
  const [box, area] = [await boxOf(wave(page)), await boxOf(page.getByRole('region', { name: 'Prévia' }))]
  expect(box.height, label).toBeGreaterThanOrEqual(minimum)
  expect(box.y + box.height, label).toBeLessThanOrEqual(area.y + area.height)
  for (const name of ACTIONS) {
    const target = button(page, name)
    expect(overlaps(box, await boxOf(target)), `${label}: ${name} sobre a onda`).toBe(false)
    expect(await target.evaluate((element) => element.scrollWidth - element.clientWidth), `${label}: ${name} cortado`).toBe(0)
  }
}

test.describe('editor no celular pequeno', () => {
  test.skip(({ isMobile }) => !isMobile, 'telas de celular')

  test('deitado: o tempo cabe em uma linha e a onda tem altura, com e sem um grupo aberto', async ({ page }) => {
    await openEditor(page, { width: 568, height: 320 })
    const time = page.getByText(/^0:00,00 de /)
    for (const size of [{ width: 568, height: 320 }, { width: 600, height: 340 }]) {
      await page.setViewportSize(size)
      await expectWaveFree(page, 90, `${size.width}`)
      expect((await boxOf(time)).height).toBeLessThan(24)
      await expect(button(page, 'Manter apenas o trecho')).toHaveText('Manter', { useInnerText: true })
    }
    await page.setViewportSize({ width: 568, height: 320 })
    await openPanel(page, 'Volume')
    await expectWaveFree(page, 80, 'Volume')
    expect(await horizontalOverflow(page)).toBe(0)
    expect(await smallTouchTargets(page)).toEqual([])
    await expectNoAxeViolations(page)
  })

  test('em pé: os botões ficam em uma linha e nada cobre a onda com um grupo aberto', async ({ page }) => {
    // Longo o bastante para a análise ainda estar na tela durante a conferência.
    await openEditor(page, { width: 320, height: 568 }, 150)
    await expectWaveFree(page, 112, 'fechado')
    const tops = new Set<number>()
    for (const name of ACTIONS) tops.add(Math.round((await boxOf(button(page, name))).y))
    expect(tops.size).toBe(1)
    await openPanel(page, 'Volume')
    await expectWaveFree(page, 112, 'Volume')
    await openPanel(page, 'Limpeza')
    await page.getByRole('switch', { name: 'Reduzir ruído' }).tap()
    const status = page.getByText(/^Analisando /)
    await expect(status.first()).toBeVisible()
    await expectWaveFree(page, 100, 'Limpeza')
    expect(await horizontalOverflow(page)).toBe(0)
    expect(await smallTouchTargets(page)).toEqual([])
  })

  test('com um trecho já removido, "Restaurar" também cabe', async ({ page }) => {
    await openEditor(page, { width: 320, height: 568 })
    const start = page.getByRole('slider', { name: 'Início do trecho' })
    await start.focus()
    for (let press = 0; press < 5; press += 1) await page.keyboard.press('Shift+ArrowRight')
    await button(page, 'Remover o trecho').tap()
    await page.getByRole('slider', { name: 'Fim do trecho' }).focus()
    await page.keyboard.press('Shift+ArrowLeft')
    for (const size of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
      await page.setViewportSize(size)
      const restore = button(page, 'Restaurar o trecho')
      await restore.scrollIntoViewIfNeeded()
      await expect(restore).toHaveText('Restaurar', { useInnerText: true })
      // A legenda ("Removido") toma uma linha embaixo da onda.
      await expectWaveFree(page, 70, `${size.width}`)
      expect(await restore.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
    }
  })

  test('nos outros celulares, os nomes continuam inteiros', async ({ page }) => {
    await openEditor(page, { width: 390, height: 844 })
    for (const size of [{ width: 360, height: 780 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 667, height: 375 }]) {
      await page.setViewportSize(size)
      for (const name of ACTIONS) expect(await button(page, name).innerText(), `${size.width}`).toBe(name)
    }
  })
})

test.describe('computador', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'telas de computador')

  test('Transcrever em janela baixa: o botão fica no pé do cartão, e as opções rolam acima dele', async ({ page }) => {
    await page.setViewportSize({ width: 1030, height: 640 })
    await openTool(page, '/audio/transcrever', 'Transcrever áudio')
    await chooseFiles(page, [await speech()])
    const start = button(page, 'Transcrever').filter({ visible: true })
    await expect(start).toBeEnabled({ timeout: 30_000 })
    await expect(start).toBeInViewport({ ratio: 1 })
    const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Opções' }) }).last()
    const end = await card.evaluate((element) => {
      element.scrollTop = element.scrollHeight
      return { rolls: element.scrollTop, sideways: element.scrollWidth - element.clientWidth, bottom: element.getBoundingClientRect().bottom }
    })
    expect(end.rolls).toBeGreaterThan(0)
    expect(end.sideways).toBe(0)
    expect(end.bottom).toBeLessThanOrEqual(640)
    const note = await boxOf(card.getByText(/os modelos de transcrição/))
    const foot = card.locator('[data-pinned]')
    expect(note.y + note.height).toBeLessThanOrEqual((await boxOf(foot)).y)
    expect(await foot.evaluate((element) => getComputedStyle(element).borderTopColor)).not.toBe('rgba(0, 0, 0, 0)')
    await expectNoAxeViolations(page)
  })

  test('em janela alta, o cartão mostra tudo, com o botão no lugar de sempre', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await openTool(page, '/audio/transcrever', 'Transcrever áudio')
    await chooseFiles(page, [await speech()])
    const start = button(page, 'Transcrever').filter({ visible: true })
    await expect(start).toBeEnabled({ timeout: 30_000 })
    const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Opções' }) }).last()
    expect(await card.evaluate((element) => element.scrollHeight - element.clientHeight)).toBe(0)
    await expect(card.locator('[data-pinned]')).toHaveCount(0)
    const [note, place, box] = [await boxOf(card.getByText(/os modelos de transcrição/)), await boxOf(start), await boxOf(card)]
    expect(Math.round(place.y - (note.y + note.height))).toBe(20)
    expect(Math.round(box.y + box.height - (place.y + place.height))).toBe(21)
  })

  test('Gravar e Editar continuam como eram', async ({ page }) => {
    await page.setViewportSize({ width: 1030, height: 640 })
    await openTool(page, '/audio/gravar', 'Gravar áudio')
    const [time, record] = [await boxOf(page.getByText('0:00,00', { exact: true })), await boxOf(action(page, 'Gravar'))]
    expect(record.y).toBeGreaterThan(time.y + time.height)
    await openEditor(page, { width: 1030, height: 640 })
    for (const name of ACTIONS) expect(await button(page, name).innerText()).toBe(name)
  })
})
