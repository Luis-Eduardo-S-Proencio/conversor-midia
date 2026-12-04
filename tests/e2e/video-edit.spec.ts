import { expect, test, type Locator, type Page } from '@playwright/test'
import { makeWav } from './audio.ts'
import { button, download, expectNoAxeViolations, fileInput } from './image-tool.ts'
import { unzip, type Downloaded } from './kit-tool.ts'
import {
  OPEN_TIMEOUT,
  UNSUPPORTED_DECODING,
  canDecodeVideo,
  expectVideoFormat,
  frameColors,
  horizontalOverflow,
  probeVideo,
  smallTouchTargets,
  tabTo,
  trackOutgoingRequests,
  videoFixture,
} from './video-tool.ts'

// "segundos.mp4" (tests/fixtures/videos): 320 × 240, 4,01 s, vermelho, verde, azul e amarelo, um por segundo, com um
// som de 440 Hz. Os tempos são levados à linha pelo teclado (Shift + seta: 1 s; seta: 0,1 s), o mesmo caminho de quem
// não usa o mouse. O editor reúne Cortar, Dividir, Ao contrário, Congelar, Velocidade, Remover áudio, Adicionar ou
// trocar áudio e Silenciar trechos: cada função é conferida no arquivo exportado.

test.describe.configure({ timeout: 120_000 })

/** Refazer o vídeo com vários navegadores testando ao mesmo tempo passa dos 5 s padrão. */
const PROCESS_TIMEOUT = 60_000

const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024
const timeline = (page: Page) => page.getByRole('group', { name: 'Linha do tempo do vídeo editado', exact: true })
const piece = (page: Page, index: number, total: number) => page.getByRole('button', { name: new RegExp(`^Pedaço ${index} de ${total}:`) })
const player = (page: Page) => page.getByLabel('Vídeo segundos.mp4, como está ficando', { exact: true })
/** A cópia leve, já invertida, que o player mostra nos pedaços ao contrário. */
const reversedPlayer = (page: Page) => page.locator('video[aria-hidden="true"]')
/** A duração do vídeo editado, no canto da barra. */
const duration = (page: Page) => page.getByText(/^Duração: \d/)
const said = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const exportSheet = (page: Page) => page.getByRole('dialog', { name: 'Exportar' })
const playerTime = (page: Page) => player(page).evaluate((video: HTMLVideoElement) => video.currentTime)
/** Um grupo aberto: painel ao lado no computador, folha embaixo no celular e no tablet. */
const panel = (page: Page, name: string) => (isWide(page) ? page.getByRole('tabpanel', { name, exact: true }) : page.getByRole('dialog', { name, exact: true }))

async function openTool(page: Page, path = '/videos/editar') {
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: 'Editar vídeo' })).toBeVisible()
}

async function openWithDecoding(page: Page) {
  await openTool(page)
  test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
}

async function load(page: Page, name = 'segundos.mp4') {
  await fileInput(page).setInputFiles(videoFixture(name))
  await expect(timeline(page)).toBeVisible({ timeout: OPEN_TIMEOUT })
}

async function openPanel(page: Page, name: string) {
  if (isWide(page)) {
    await page.getByRole('tab', { name, exact: true }).click()
    await expect(panel(page, name)).toBeVisible()
    return
  }
  await closePanel(page)
  await page.getByRole('group', { name: 'Grupos de edição' }).getByRole('button', { name, exact: true }).click()
  await expect(panel(page, name)).toBeVisible()
}

/** No celular, fecha a folha do grupo (ela não deixa tocar no resto); no computador, o painel fica. */
async function closePanel(page: Page) {
  if (isWide(page)) return
  const sheet = page.getByRole('dialog')
  if ((await sheet.count()) === 0) return
  await sheet.getByRole('button', { name: 'Fechar', exact: true }).click()
  await expect(sheet).toHaveCount(0)
}

/** Leva a linha a um ponto do vídeo editado: segundos e décimos. */
async function lineAt(page: Page, seconds: number, tenths = 0) {
  await closePanel(page)
  await timeline(page).focus()
  await page.keyboard.press('Home')
  for (let second = 0; second < seconds; second += 1) await page.keyboard.press('Shift+ArrowRight')
  for (let tenth = 0; tenth < tenths; tenth += 1) await page.keyboard.press('ArrowRight')
}

async function splitAt(page: Page, seconds: number) {
  await lineAt(page, seconds)
  await button(page, 'Dividir').click()
}

/** Toca num pedaço como uma pessoa, com a barra no meio da tela (senão o Playwright a rolaria de lado). */
async function selectPiece(page: Page, index: number, total: number) {
  await closePanel(page)
  await timeline(page).evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
  await piece(page, index, total).click()
}

async function openExport(page: Page): Promise<Locator> {
  await closePanel(page)
  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(exportSheet(page)).toBeVisible()
  return exportSheet(page)
}

async function closeExport(page: Page) {
  await exportSheet(page).getByRole('button', { name: 'Fechar', exact: true }).click()
  await expect(exportSheet(page)).toHaveCount(0)
}

/** Um dado do resumo da exportação ("Vídeo final", "Som"...). */
const summary = (sheet: Locator, term: string) =>
  sheet
    .getByRole('term')
    .filter({ hasText: new RegExp(`^${term}$`) })
    .locator('xpath=following-sibling::dd')

type SheetCheck = (sheet: Locator) => Promise<void>

/** Começa a exportação aberta, espera e baixa (o ZIP, com várias partes). A folha fica aberta, no resultado. */
async function finishExport(page: Page, sheet: Locator, doneLabel: string): Promise<Downloaded> {
  await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(sheet.getByRole('heading', { name: doneLabel })).toBeFocused({ timeout: PROCESS_TIMEOUT })
  return download(page, sheet.getByRole('button', { name: /^Baixar( \d+ arquivos em ZIP)?$/ }))
}

/** Exporta e baixa: aqui, nenhum navegador pode ficar sem exportar. */
async function exportVideo(page: Page, check?: SheetCheck, doneLabel = 'Vídeo pronto'): Promise<Downloaded> {
  const sheet = await openExport(page)
  await check?.(sheet)
  return finishExport(page, sheet, doneLabel)
}

/**
 * Exporta e baixa; sem AAC (Firefox), o que refaz o som não dá: lá a folha explica o motivo e o botão fica
 * desligado, e o teste para (`null`). Em qualquer outro navegador, ou por outro motivo, o teste falha.
 */
async function exportUnlessBlocked(page: Page, reason: RegExp, check?: SheetCheck): Promise<Downloaded | null> {
  const sheet = await openExport(page)
  await check?.(sheet)
  const start = sheet.getByRole('button', { name: 'Exportar', exact: true })
  if (await start.isEnabled()) return finishExport(page, sheet, 'Vídeo pronto')
  const why = (await start.locator('xpath=following-sibling::p').textContent()) ?? ''
  expect(test.info().project.name, `Exportar desligado: ${why}`).toBe('firefox')
  expect(why).toMatch(reason)
  await closeExport(page)
  return null
}

/** Volume (RMS) e tom (cruzamentos do zero) do som do vídeo em trechos, decodificado pelo navegador. */
function soundAt(page: Page, bytes: Uint8Array, ranges: ReadonlyArray<readonly [number, number]>) {
  return page.evaluate(
    async ({ data, ranges }) => {
      const context = new OfflineAudioContext(1, 48_000, 48_000)
      const audio = await context.decodeAudioData(new Uint8Array(data).buffer)
      const plane = audio.getChannelData(0)
      return ranges.map(([from, to]) => {
        const part = plane.subarray(Math.floor(from * audio.sampleRate), Math.floor(to * audio.sampleRate))
        let sum = 0
        let crossings = 0
        for (const [index, value] of part.entries()) {
          sum += value * value
          if (index > 0 && (part[index - 1] ?? 0) < 0 !== value < 0) crossings += 1
        }
        return { rms: Math.sqrt(sum / Math.max(1, part.length)), frequency: crossings / 2 / (to - from) }
      })
    },
    { data: Array.from(bytes), ranges },
  )
}

const expectTone = (frequency: number, expected: number) => expect(Math.abs(frequency - expected)).toBeLessThan(expected * 0.05)

test.describe('Editar vídeo: edição', () => {
  test('os endereços das ferramentas reunidas abrem o editor no grupo certo', async ({ page }) => {
    const groups: Record<string, string> = {
      '/videos/cortar': 'edicao',
      '/videos/dividir': 'edicao',
      '/videos/ao-contrario': 'edicao',
      '/videos/congelar': 'edicao',
      '/videos/velocidade': 'velocidade',
      '/videos/remover-audio': 'audio',
      '/videos/trocar-audio': 'audio',
      '/videos/silenciar': 'audio',
    }
    for (const [path, group] of Object.entries(groups)) {
      await openTool(page, path)
      await expect(page).toHaveURL(new RegExp(`/videos/editar\\?painel=${group}$`))
    }
    test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
    await load(page)
    await expect(panel(page, 'Áudio')).toBeVisible()
  })

  test('dividir, excluir o meio e ver na hora; o arquivo não tem a parte excluída, e nada é enviado', async ({ page, baseURL }) => {
    const requests = trackOutgoingRequests(page, baseURL)
    await openWithDecoding(page)
    await load(page)
    await expect(duration(page)).toHaveText('Duração: 0:04,01')

    await splitAt(page, 1)
    await splitAt(page, 2)
    await selectPiece(page, 2, 3)
    await expect(piece(page, 2, 3)).toHaveAttribute('aria-pressed', 'true')
    await button(page, 'Excluir').click()

    // Na hora, sem processar: o vídeo encurta, e o player, na linha (2 s do editado), já mostra 3 s do original.
    await expect(duration(page)).toHaveText('Duração: 0:03,01')
    await expect(piece(page, 2, 2)).toBeVisible()
    await expect.poll(() => playerTime(page)).toBeCloseTo(3, 1)

    const result = await exportUnlessBlocked(page, /^Para salvar mais de um pedaço, o som também é refeito/, async (sheet) => {
      await expect(summary(sheet, 'Vídeo final')).toHaveText('0:03,01')
      await expect(summary(sheet, 'Pedaços')).toHaveText('2')
      await expect(sheet.getByText(/^O vídeo é refeito, o que pode demorar em vídeos longos\. As emendas/)).toBeVisible()
    })
    if (!result) return
    await expect(said(page, 'Vídeo pronto')).toBeAttached()
    expect(result.name).toBe('segundos-editado.mp4')
    expectVideoFormat(result.bytes, 'mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
    expect(probe.duration).toBeCloseTo(3, 1)
    // Fica 0–1 s (vermelho) e 2–4 s (azul, amarelo): no resultado, vermelho, azul e amarelo.
    expect(await frameColors(page, result.bytes, 0.5, [[160, 120]])).toEqual(['red'])
    expect(await frameColors(page, result.bytes, 1.5, [[160, 120]])).toEqual(['blue'])
    expect(await frameColors(page, result.bytes, 2.5, [[160, 120]])).toEqual(['yellow'])
    expect(requests).toEqual([])
  })

  test('tirar só o começo: sobra um trecho, copiado sem refazer quando dá', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await splitAt(page, 1)
    await selectPiece(page, 1, 2)
    await button(page, 'Excluir').click()
    const result = await exportVideo(page, async (sheet) => {
      await expect(sheet.getByText(/^Sobrou um trecho só/)).toBeVisible()
    })
    expect(result.name).toBe('segundos-editado.mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe.duration).toBeCloseTo(3, 1)
    expect(probe.audioCodec).toBe('aac')
    expect(await frameColors(page, result.bytes, 0.2, [[160, 120]])).toEqual(['green'])
  })

  test('desfazer e refazer voltam e avançam pelas mudanças; o original mostra o vídeo sem elas', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await expect(button(page, 'Desfazer')).toBeDisabled()
    await splitAt(page, 2)
    await selectPiece(page, 2, 2)
    await button(page, 'Excluir').click()
    await expect(duration(page)).toHaveText('Duração: 0:02,00')
    await button(page, 'Desfazer').click()
    await expect(duration(page)).toHaveText('Duração: 0:04,01')
    await expect(piece(page, 2, 2)).toBeVisible()
    await button(page, 'Desfazer').click()
    await expect(piece(page, 1, 1)).toBeVisible()
    await button(page, 'Refazer').click()
    await button(page, 'Refazer').click()
    await expect(duration(page)).toHaveText('Duração: 0:02,00')

    await button(page, 'Original').click()
    await expect(button(page, 'Original')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByLabel('Vídeo segundos.mp4, original', { exact: true })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Linha do tempo do vídeo original' })).toBeVisible()
    await expect(duration(page)).toHaveText('Duração: 0:04,01')
    await expect(button(page, 'Dividir')).toHaveCount(0)
    await button(page, 'Original').click()
    await expect(duration(page)).toHaveText('Duração: 0:02,00')
  })

  test('marcar uma parte no meio com as alças e excluir, sem dividir', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await selectPiece(page, 1, 1) // marca o vídeo inteiro: as alças ficam nas pontas
    await expect(button(page, 'Excluir')).toBeDisabled() // tirar tudo não pode
    const start = page.getByRole('slider', { name: 'Começo da parte marcada' })
    const end = page.getByRole('slider', { name: 'Fim da parte marcada' })
    await start.focus()
    await page.keyboard.press('Shift+ArrowRight') // começo em 1 s
    await end.focus()
    await page.keyboard.press('Shift+ArrowLeft')
    await page.keyboard.press('Shift+ArrowLeft') // fim em 2,01 s
    await expect(start).toHaveAttribute('aria-valuetext', '0:01,00 do vídeo original')
    await expect(end).toHaveAttribute('aria-valuetext', '0:02,01 do vídeo original')
    await expect(duration(page)).toHaveText('Duração: 0:04,01') // marcar não muda o vídeo
    // O player mostra o quadro da alça que andou por último: 2,01 s do original (azul).
    await expect.poll(() => playerTime(page)).toBeCloseTo(2.01, 1)

    await button(page, 'Excluir').click()
    await expect(duration(page)).toHaveText('Duração: 0:03,00')
    await expect(piece(page, 2, 2)).toBeVisible()
    await expect(said(page, 'Parte de 0:01,00 a 0:02,01 excluída')).toBeAttached()

    const result = await exportUnlessBlocked(page, /^Para salvar mais de um pedaço, o som também é refeito/)
    if (!result) return
    expect((await probeVideo(result.bytes)).duration).toBeCloseTo(3, 1)
    // Fica 0–1 s (vermelho) e 2,01–4,01 s (azul, amarelo).
    expect(await frameColors(page, result.bytes, 0.5, [[160, 120]])).toEqual(['red'])
    expect(await frameColors(page, result.bytes, 1.5, [[160, 120]])).toEqual(['blue'])
  })

  test('a barra mostra miniaturas do vídeo', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    const tile = piece(page, 1, 1).locator('span[aria-hidden="true"]').first()
    await expect(tile).toHaveAttribute('style', /background-image: url\("?blob:/, { timeout: OPEN_TIMEOUT })
  })

  test('só pelo teclado: linha, Dividir, pedaço, Excluir e Exportar', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'teclado conferido no computador')
    await openWithDecoding(page)
    await load(page)
    await tabTo(page, timeline(page))
    await page.keyboard.press('Shift+ArrowRight')
    await tabTo(page, button(page, 'Dividir'))
    await page.keyboard.press('Enter')
    await tabTo(page, piece(page, 1, 2))
    await page.keyboard.press('Enter')
    await tabTo(page, button(page, 'Excluir'))
    await page.keyboard.press('Enter')
    await expect(duration(page)).toHaveText('Duração: 0:03,01')
    await tabTo(page, page.getByRole('button', { name: 'Exportar', exact: true }))
    await page.keyboard.press('Enter')
    await tabTo(page, exportSheet(page).getByRole('button', { name: 'Exportar', exact: true }))
    await page.keyboard.press('Enter')
    await expect(exportSheet(page).getByRole('heading', { name: 'Vídeo pronto' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
  })

  test('dividir em arquivos: duas partes num ZIP, nos tempos escritos', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Edição')
    const edit = panel(page, 'Edição')
    await edit.getByLabel('Dividir em partes').selectOption('points')
    await edit.getByLabel('Tempos de corte').fill('0:09')
    await expect(edit.getByText(/fica fora da duração/)).toBeVisible()
    await edit.getByLabel('Tempos de corte').fill('0:02')
    const result = await exportVideo(
      page,
      async (sheet) => {
        await expect(summary(sheet, 'Partes')).toHaveText('2 partes, num ZIP')
      },
      'Vídeos prontos',
    )
    expect(result.name).toBe('segundos-partes.zip')
    const parts = unzip(result.bytes)
    expect(Object.keys(parts).toSorted()).toEqual(['segundos-parte-1.mp4', 'segundos-parte-2.mp4'])
    const [first, second] = [parts['segundos-parte-1.mp4'], parts['segundos-parte-2.mp4']]
    if (!first || !second) throw new Error('faltou uma parte')
    expect((await probeVideo(first)).duration).toBeCloseTo(2, 1)
    expect((await probeVideo(second)).duration).toBeCloseTo(2, 1)
    expect(await frameColors(page, first, 0.5, [[160, 120]])).toEqual(['red'])
    expect(await frameColors(page, second, 0.5, [[160, 120]])).toEqual(['blue'])
  })

  test('trocar de vídeo com mudanças pergunta antes; continuar editando mantém tudo', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await splitAt(page, 2)
    await openPanel(page, 'Edição')
    const picker = panel(page, 'Edição').locator('input[type="file"]')
    await picker.setInputFiles(videoFixture('segundos.webm'))
    const confirm = page.getByRole('alertdialog', { name: 'Trocar de vídeo?' })
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: 'Continuar editando' }).click()
    await expect(confirm).toHaveCount(0)
    await expect(piece(page, 2, 2)).toBeAttached()

    await picker.setInputFiles(videoFixture('segundos.webm'))
    await page.getByRole('alertdialog', { name: 'Trocar de vídeo?' }).getByRole('button', { name: 'Trocar', exact: true }).click()
    await expect(page.getByLabel('Vídeo segundos.webm, como está ficando', { exact: true })).toBeVisible({ timeout: OPEN_TIMEOUT })
    await expect(piece(page, 1, 1)).toBeVisible()
  })
})

test.describe('Editar vídeo: ao contrário e congelar', () => {
  test('ao contrário: a prévia toca de trás para a frente, e o arquivo vai do amarelo ao vermelho', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Edição')
    const edit = panel(page, 'Edição')
    await expect(edit.getByText('De 0:00,00 a 0:04,01 do vídeo original', { exact: true })).toBeVisible()
    await edit.getByRole('switch', { name: 'Ao contrário' }).check()
    await closePanel(page)
    await expect(piece(page, 1, 1)).toHaveAccessibleName(/, ao contrário$/)
    // A cópia leve, invertida no aparelho, toma o lugar do player; no começo do editado, o fim do original.
    await expect(reversedPlayer(page)).not.toHaveClass(/invisible/, { timeout: PROCESS_TIMEOUT })
    await expect.poll(() => playerTime(page)).toBeCloseTo(4, 0)

    const result = await exportUnlessBlocked(page, /^Para tocar ao contrário, o som também é refeito/, async (sheet) => {
      await expect(summary(sheet, 'Ao contrário')).toHaveText('O vídeo todo')
    })
    if (!result) return
    expect(result.name).toBe('segundos-invertido.mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac' })
    expect(probe.duration).toBeCloseTo(4, 1)
    expect(await frameColors(page, result.bytes, 0.5, [[160, 120]])).toEqual(['yellow'])
    expect(await frameColors(page, result.bytes, 1.5, [[160, 120]])).toEqual(['blue'])
    expect(await frameColors(page, result.bytes, 3.5, [[160, 120]])).toEqual(['red'])
  })

  test('congelar: o quadro da linha fica parado pelo tempo escolhido, em silêncio', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await lineAt(page, 1, 5) // 1,5 s: verde
    await button(page, 'Congelar').click()
    await expect(said(page, 'Quadro congelado por 2 segundos')).toBeAttached()
    await expect(piece(page, 2, 3)).toHaveAccessibleName('Pedaço 2 de 3: quadro parado de 0:01,50 do vídeo original, por 2 s')
    await expect(piece(page, 2, 3)).toHaveAttribute('aria-pressed', 'true')
    await openPanel(page, 'Edição')
    await panel(page, 'Edição').getByRole('slider', { name: 'Tempo parado' }).fill('3')
    await expect(duration(page)).toHaveText('Duração: 0:07,01')

    const result = await exportUnlessBlocked(page, /^Para congelar um quadro, o som também é refeito/, async (sheet) => {
      await expect(summary(sheet, 'Quadros parados')).toHaveText('1')
    })
    if (!result) return
    expect(result.name).toBe('segundos-congelado.mp4')
    expect((await probeVideo(result.bytes)).duration).toBeCloseTo(7, 1)
    // 0–1,5 s como era; 1,5–4,5 s parado no verde; depois, o resto (1,5 s do original em 4,5 s).
    expect(await frameColors(page, result.bytes, 0.5, [[160, 120]])).toEqual(['red'])
    expect(await frameColors(page, result.bytes, 3, [[160, 120]])).toEqual(['green'])
    expect(await frameColors(page, result.bytes, 4.3, [[160, 120]])).toEqual(['green'])
    expect(await frameColors(page, result.bytes, 5.2, [[160, 120]])).toEqual(['blue'])
    const [before, still, after] = await soundAt(page, result.bytes, [
      [0.2, 1.2],
      [2, 4],
      [5, 6.5],
    ])
    expect(before?.rms).toBeGreaterThan(0.05)
    expect(still?.rms).toBeLessThan(0.01)
    expect(after?.rms).toBeGreaterThan(0.05)
  })
})

test.describe('Editar vídeo: velocidade', () => {
  test('2× no vídeo todo: o player toca mais rápido e o arquivo dura a metade, no mesmo tom', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Velocidade')
    const speed = panel(page, 'Velocidade')
    await speed.getByRole('radio', { name: '2×', exact: true }).click()
    await expect(speed.getByText('A 2×, o vídeo fica com 0:02,01 (era 0:04,01). O som acompanha sem mudar o tom.')).toBeVisible()
    await expect(duration(page)).toHaveText('Duração: 0:02,01')
    await closePanel(page)
    await expect(piece(page, 1, 1)).toHaveAccessibleName(/, a 2×$/)
    await button(page, 'Tocar o vídeo editado').click()
    await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => video.playbackRate)).toBe(2)
    // Toca até o fim (2 s) e para.
    await expect(button(page, 'Tocar o vídeo editado')).toBeVisible({ timeout: 10_000 })

    const result = await exportUnlessBlocked(page, /^Para mudar a velocidade, o som também é refeito/, async (sheet) => {
      await expect(summary(sheet, 'Velocidade')).toHaveText('2×')
    })
    if (!result) return
    expect(result.name).toBe('segundos-velocidade.mp4')
    expectVideoFormat(result.bytes, 'mp4')
    expect((await probeVideo(result.bytes)).duration).toBeCloseTo(2, 1)
    expect(await frameColors(page, result.bytes, 0.25, [[160, 120]])).toEqual(['red']) // 0,5 s do original
    expect(await frameColors(page, result.bytes, 1.25, [[160, 120]])).toEqual(['blue']) // 2,5 s do original
    const [tone] = await soundAt(page, result.bytes, [[0.2, 1.8]])
    expectTone(tone?.frequency ?? 0, 440)
  })

  test('só o pedaço marcado em câmera lenta; o resto na velocidade normal', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await splitAt(page, 2)
    await selectPiece(page, 2, 2)
    await openPanel(page, 'Velocidade')
    const speed = panel(page, 'Velocidade')
    await speed.getByRole('radio', { name: 'Pedaço marcado' }).click()
    await speed.getByRole('radio', { name: '0,5×', exact: true }).click()
    await expect(speed.getByText(/^A 0,5×, o pedaço fica com 0:04,0\d \(era 0:02,0\d\)/)).toBeVisible()
    await expect(piece(page, 2, 2)).toHaveAccessibleName('Pedaço 2 de 2: de 0:02,00 a 0:04,01 do vídeo original, a 0,5×')
    await expect(duration(page)).toHaveText(/^Duração: 0:06,0\d$/)

    const result = await exportUnlessBlocked(page, /^Para mudar a velocidade, o som também é refeito/, async (sheet) => {
      await expect(summary(sheet, 'Velocidade')).toHaveText('Varia por pedaço')
    })
    if (!result) return
    expect(result.name).toBe('segundos-velocidade.mp4')
    expect((await probeVideo(result.bytes)).duration).toBeCloseTo(6, 0)
    expect(await frameColors(page, result.bytes, 1.5, [[160, 120]])).toEqual(['green']) // 1,5 s do original
    expect(await frameColors(page, result.bytes, 3, [[160, 120]])).toEqual(['blue']) // 2,5 s do original
    expect(await frameColors(page, result.bytes, 5, [[160, 120]])).toEqual(['yellow']) // 3,5 s do original
  })
})

test.describe('Editar vídeo: som', () => {
  test('tirar o som: a imagem é copiada sem refazer, e o arquivo sai sem faixa de som', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Áudio')
    await panel(page, 'Áudio').getByRole('switch', { name: 'Tirar o som do vídeo' }).check()
    await expect(panel(page, 'Áudio').getByText('O som do vídeo foi tirado.')).toBeVisible()
    const result = await exportVideo(page, async (sheet) => {
      await expect(summary(sheet, 'Som')).toHaveText('Tirado')
      await expect(sheet.getByText(/^O som sai, e a imagem é copiada sem refazer/)).toBeVisible()
    })
    expect(result.name).toBe('segundos-sem-audio.mp4')
    await expect(exportSheet(page).getByText('Copiada, sem refazer')).toBeVisible()
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: null, width: 320, height: 240 })
    expect(probe.duration).toBeCloseTo(4, 1)
  })

  test('som novo no lugar do som do vídeo: repete até o fim, e a imagem é copiada', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Áudio')
    const sound = panel(page, 'Áudio')
    await sound.locator('input[type="file"]').setInputFiles(makeWav([[880, 1]], 'musica.wav'))
    await expect(sound.getByRole('button', { name: 'Tirar musica.wav' })).toBeVisible({ timeout: OPEN_TIMEOUT })
    await expect(sound.getByRole('radio', { name: 'Substituir' })).toHaveAttribute('aria-checked', 'true')
    await expect(sound.getByRole('switch', { name: 'Repetir até o fim' })).toBeChecked()
    // Com o som novo no lugar, não há o que silenciar no som do vídeo.
    await expect(sound.getByText('O som novo substitui o do vídeo.')).toBeVisible()

    const result = await exportUnlessBlocked(page, /^Para pôr um som novo, o som é refeito/, async (sheet) => {
      await expect(summary(sheet, 'Som')).toHaveText('musica.wav (no lugar do som do vídeo)')
    })
    if (!result) return
    expect(result.name).toBe('segundos-com-audio.mp4')
    await expect(exportSheet(page).getByText('Copiada, sem refazer')).toBeVisible()
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac' })
    expect(probe.duration).toBeCloseTo(4, 1)
    // 880 Hz (o som novo, não os 440 Hz do vídeo), também depois do primeiro segundo: repetido.
    const [first, repeated] = await soundAt(page, result.bytes, [
      [0.2, 0.8],
      [1.2, 1.8],
    ])
    expectTone(first?.frequency ?? 0, 880)
    expectTone(repeated?.frequency ?? 0, 880)
  })

  test('silenciar os trechos escritos, com bip: o resto do som continua; Devolver tira o trecho', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Áudio')
    const sound = panel(page, 'Áudio')
    await sound.getByLabel('Trechos').fill('0:01-0:02')
    await sound.getByRole('button', { name: 'Silenciar os trechos' }).click()
    await expect(sound.getByRole('list', { name: 'Trechos silenciados' }).getByRole('listitem')).toHaveCount(1)
    await sound.getByRole('radio', { name: 'Bip' }).click()

    const result = await exportUnlessBlocked(page, /^Para silenciar trechos, o som é refeito/, async (sheet) => {
      await expect(summary(sheet, 'Som')).toHaveText('Mudo em 1 trecho, com bip')
    })
    if (result) {
      expect(result.name).toBe('segundos-silenciado.mp4')
      await expect(exportSheet(page).getByText('Copiada, sem refazer')).toBeVisible()
      const [before, inside, after] = await soundAt(page, result.bytes, [
        [0.2, 0.8],
        [1.2, 1.8],
        [2.2, 3.8],
      ])
      expectTone(before?.frequency ?? 0, 440)
      expectTone(inside?.frequency ?? 0, 1000) // o bip
      expectTone(after?.frequency ?? 0, 440)
      await closeExport(page)
    }

    await openPanel(page, 'Áudio')
    await panel(page, 'Áudio').getByRole('button', { name: 'Devolver o som de 0:01,00 a 0:02,00' }).click()
    await expect(panel(page, 'Áudio').getByRole('list', { name: 'Trechos silenciados' })).toHaveCount(0)
  })
})

test.describe('Editar vídeo: textos', () => {
  const textField = (page: Page) => page.getByRole('textbox', { name: 'Texto', exact: true })
  /** Ponto dentro da bolha, acima das letras (a letra no maior tamanho tem 16% do lado menor do quadro, 240 px). */
  const aboveLetters = (centerY: number) => Math.round(centerY - 0.85 * 0.16 * 240)

  /** O "T" põe um texto no ponto da linha e abre o grupo Texto, já nele. */
  async function addBubble(page: Page) {
    await button(page, 'Adicionar texto').click()
    await expect(textField(page)).toBeFocused()
    await textField(page).fill('Oi')
    await page.getByRole('radio', { name: 'Bolha', exact: true }).click()
    await page.getByRole('tab', { name: 'Fonte' }).click()
    await page.getByRole('radio', { name: 'Cursiva', exact: true }).click()
    await expect(page.getByRole('radio', { name: 'Cursiva', exact: true })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('tab', { name: 'Cor' }).click()
    await page.getByRole('radio', { name: 'Verde', exact: true }).click()
    await page.getByRole('tab', { name: 'Ajustes' }).click()
    await page.getByRole('slider', { name: 'Tamanho' }).fill('100')
    await expect(page.getByText('De 0:00,00 a 0:03,00 do vídeo original', { exact: true })).toBeVisible()
  }

  /** Concluir o texto aberto (no celular, a folha do grupo fecha junto). */
  async function finishText(page: Page) {
    if (isWide(page)) await button(page, 'Concluir o texto').click()
    await closePanel(page)
    if (isWide(page)) await expect(textField(page)).toHaveCount(0)
  }

  test('o T põe um texto no ponto da linha; estilo, cor e lugar saem no vídeo, só no tempo dele, com o som copiado', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await addBubble(page)
    await closePanel(page)
    // O texto aparece no player e na faixa da barra, de 0 a 3 s.
    await expect(page.getByRole('button', { name: 'Texto: Oi' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Oi, texto de 0:00,00 a 0:03,00 do vídeo original' })).toBeVisible()

    // Pelo teclado, o texto sobe 10% do quadro (Shift + seta: 5% por vez).
    await page.getByRole('button', { name: 'Texto: Oi' }).focus()
    await page.keyboard.press('Shift+ArrowUp')
    await page.keyboard.press('Shift+ArrowUp')
    await finishText(page)

    // Um trecho só, com o som como está: só a imagem é refeita, e o som é copiado (também sem AAC, no Firefox).
    const result = await exportVideo(page, async (sheet) => {
      await expect(summary(sheet, 'Textos')).toHaveText('1')
    })
    expectVideoFormat(result.bytes, 'mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac' })
    expect(probe.duration).toBeCloseTo(4, 1)
    // A bolha verde ficou com o centro em 40% da altura (96 px), sobre o vermelho; depois de 3 s, sumiu.
    expect(await frameColors(page, result.bytes, 0.5, [[160, aboveLetters(96)], [10, 10]])).toEqual(['green', 'red'])
    expect(await frameColors(page, result.bytes, 3.5, [[160, aboveLetters(96)]])).toEqual(['yellow'])
  })

  test('as pontas do bloco na barra mudam quando o texto aparece; Desfazer tira o texto', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await button(page, 'Adicionar texto').click()
    await textField(page).fill('Olá')
    await closePanel(page)
    const end = page.getByRole('slider', { name: 'Fim do texto' })
    await end.focus()
    await page.keyboard.press('Shift+ArrowLeft') // 1 s antes
    await expect(end).toHaveAttribute('aria-valuetext', '0:02,00 do vídeo original')
    await openPanel(page, 'Texto')
    await page.getByRole('tab', { name: 'Ajustes' }).click()
    await expect(page.getByText('De 0:00,00 a 0:02,00 do vídeo original', { exact: true })).toBeVisible()

    // Escrever e mexer no texto aberto é um passo só: desfazer volta ao vídeo sem o texto.
    await closePanel(page)
    await button(page, 'Desfazer').click()
    await expect(page.getByRole('button', { name: /, texto de / })).toHaveCount(0)
    await expect(button(page, 'Desfazer')).toBeDisabled()
    await button(page, 'Refazer').click()
    await expect(page.getByRole('button', { name: 'Olá, texto de 0:00,00 a 0:02,00 do vídeo original' })).toBeVisible()
  })

  test('texto com corte: o texto acompanha o tempo do original e o arquivo sai com os dois', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    // Texto de 0 a 3 s; depois, tira o primeiro segundo (vermelho).
    await addBubble(page)
    await finishText(page)
    await splitAt(page, 1)
    await selectPiece(page, 1, 2)
    await button(page, 'Excluir').click()
    await expect(duration(page)).toHaveText('Duração: 0:03,01')
    const result = await exportVideo(page)
    expect((await probeVideo(result.bytes)).duration).toBeCloseTo(3, 1)
    // 0,5 s do resultado = 1,5 s do original (verde, com a bolha); 2,5 s = 3,5 s do original, sem texto.
    expect(await frameColors(page, result.bytes, 0.5, [[10, 10]])).toEqual(['green'])
    expect(await frameColors(page, result.bytes, 2.5, [[160, aboveLetters(120)]])).toEqual(['yellow'])
  })
})

test.describe('Editar vídeo: efeitos', () => {
  test('filtro P&B: a prévia muda na hora e o vídeo exportado sai em cinza', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Efeitos')
    const effects = panel(page, 'Efeitos')
    await effects.getByRole('radio', { name: 'P&B', exact: true }).click()
    await expect(effects.getByRole('radio', { name: 'P&B', exact: true })).toHaveAttribute('aria-checked', 'true')
    await expect(effects.getByRole('slider', { name: 'Força do filtro' })).toHaveValue('100')
    // A prévia: o player ganha o filtro de cor (os textos ficam fora dele).
    await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => getComputedStyle(video).filter)).toMatch(/^url\(/)

    const result = await exportVideo(page, async (sheet) => {
      await expect(summary(sheet, 'Filtro')).toHaveText('P&B')
      await expect(sheet.getByText(/^Com texto, filtro ou ajustes, o vídeo é refeito/)).toBeVisible()
    })
    expect(result.name).toBe('segundos-editado.mp4')
    expect((await probeVideo(result.bytes)).duration).toBeCloseTo(4, 1)
    expect(await frameColors(page, result.bytes, 0.5, [[160, 120]])).toEqual(['gray']) // era vermelho
    expect(await frameColors(page, result.bytes, 3.5, [[160, 120]])).toEqual(['gray']) // era amarelo
  })

  test('ajustes: mexer seguido no mesmo controle é um passo só de desfazer', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Efeitos')
    await page.getByRole('tab', { name: 'Ajustes' }).click()
    const brightness = page.getByRole('slider', { name: 'Brilho' })
    await brightness.focus()
    for (let step = 0; step < 5; step += 1) await page.keyboard.press('ArrowRight')
    await expect(brightness).toHaveValue('5')

    await closePanel(page)
    await button(page, 'Desfazer').click()
    await expect(button(page, 'Desfazer')).toBeDisabled()
    await button(page, 'Refazer').click()
    await openPanel(page, 'Efeitos')
    await page.getByRole('tab', { name: 'Ajustes' }).click()
    await expect(page.getByRole('slider', { name: 'Brilho' })).toHaveValue('5')
    const sheet = await openExport(page)
    await expect(summary(sheet, 'Ajustes')).toHaveText('Brilho')
  })
})

test.describe('Editar vídeo: acessibilidade e telas', () => {
  test('cada grupo e a exportação: sem violações de acessibilidade, sem rolagem lateral e com alvos de toque de 44 px', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'tablet', 'mobile'].includes(testInfo.project.name), 'o axe independe do motor: conferido no Chromium, nas três larguras')
    await openTool(page)
    await expectNoAxeViolations(page) // escolher o vídeo
    await load(page)
    const check = async (label: string) => {
      await expectNoAxeViolations(page)
      expect(await horizontalOverflow(page), label).toBe(0)
      if (testInfo.project.name !== 'desktop') expect(await smallTouchTargets(page), label).toEqual([])
    }
    await check('vídeo aberto')

    await splitAt(page, 1)
    await selectPiece(page, 2, 2)
    await check('pedaço marcado, com as alças')
    for (const name of ['Edição', 'Velocidade', 'Áudio', 'Texto', 'Efeitos']) {
      await openPanel(page, name)
      const group = panel(page, name)
      if (name === 'Edição') {
        await group.getByRole('switch', { name: 'Ao contrário' }).check()
        await group.getByLabel('Dividir em partes').selectOption('every')
      }
      if (name === 'Velocidade') await group.getByRole('radio', { name: 'Pedaço marcado' }).click()
      if (name === 'Áudio') await group.getByRole('button', { name: 'Silenciar a parte marcada' }).click()
      if (name === 'Efeitos') await group.getByRole('radio', { name: 'Vívido', exact: true }).click()
      await check(name)
    }
    await closePanel(page)
    await button(page, 'Adicionar texto').click()
    await expect(page.getByRole('textbox', { name: 'Texto', exact: true })).toBeFocused()
    await check('texto aberto')

    await closePanel(page)
    await openExport(page)
    await check('exportar')
  })

  test('celular a 320 px: sem rolagem lateral e alvos de toque de 44 px', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'reflow e toque conferidos no celular')
    await page.setViewportSize({ width: 320, height: 700 })
    await openTool(page)
    await load(page)
    expect(await horizontalOverflow(page)).toBe(0)
    expect(await smallTouchTargets(page)).toEqual([])
    await openPanel(page, 'Áudio')
    expect(await horizontalOverflow(page)).toBe(0)
    expect(await smallTouchTargets(page)).toEqual([])
  })
})
