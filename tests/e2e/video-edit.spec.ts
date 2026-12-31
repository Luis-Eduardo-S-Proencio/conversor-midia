import { expect, test, type FileChooser, type Locator, type Page } from '@playwright/test'
import { closeSheet, expectPanel, isWide, openPanel, openVideoOption, panel, reveal } from './dock.ts'
import { makeWav } from './audio.ts'
import { button, download, expectNoAxeViolations, fileInput, fixture, pixelAt } from './image-tool.ts'
import { unzip, type Downloaded } from './kit-tool.ts'
import { centerOf, swipe } from './touch.ts'
import {
  OPEN_TIMEOUT,
  UNSUPPORTED_DECODING,
  canDecodeVideo,
  classify,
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
// som de 440 Hz. "quadrantes.mov" (320 × 240, 1 s, sem som): vermelho, verde, azul e amarelo nos quadrantes (em
// leitura), com título e localização nos metadados; "girado.mp4" foi gravado deitado e aparece em pé (240 × 320),
// vermelho em cima e azul embaixo. Os tempos são levados à linha pelo teclado (Shift + seta: 1 s; seta: 0,1 s), o
// mesmo caminho de quem não usa o mouse. O editor reúne Cortar, Dividir, Unir, Ao contrário, Congelar, Velocidade,
// Remover áudio, Adicionar ou trocar áudio, Silenciar trechos, Marca d'água, Legendas, Recortar, Mudar proporção,
// Girar e espelhar, Extrair quadros e Criar miniatura: cada função é conferida no arquivo exportado.

test.describe.configure({ timeout: 120_000 })

/** Refazer o vídeo com vários navegadores testando ao mesmo tempo passa dos 5 s padrão. */
const PROCESS_TIMEOUT = 60_000

const timeline = (page: Page) => page.getByRole('group', { name: 'Linha do tempo do vídeo editado', exact: true })
const piece = (page: Page, index: number, total: number) => page.getByRole('button', { name: new RegExp(`^Segmento ${index} de ${total}:`) })
/** No celular, um painel aberto fica por cima da barra: fecha para conferir os pedaços. */
const showPieces = async (page: Page) => {
  if (!isWide(page)) await closeSheet(page)
}
const player = (page: Page) => page.getByLabel('Vídeo segundos.mp4, editado', { exact: true })
/** A cópia leve, já invertida, que o player mostra nos pedaços ao contrário. */
const reversedPlayer = (page: Page) => page.locator('video[aria-hidden="true"]')
/** A duração do vídeo editado, no canto da barra. */
const duration = (page: Page) => page.getByText(/^Duração: \d/)
/** O que foi dito ao leitor de tela: no celular, o aviso que também aparece na tela. */
const said = (page: Page, text: string) => page.locator('[role="status"], [data-toast-region]').filter({ hasText: text }).first()
const exportSheet = (page: Page) => page.getByRole('dialog', { name: 'Exportar' })
const playerTime = (page: Page) => player(page).evaluate((video: HTMLVideoElement) => video.currentTime)

/** O áudio adicionado que está aberto. */
const openedSound = (page: Page) => panel(page, 'Áudio').getByRole('region', { name: 'Áudio aberto' })
/** O que o celular e o tablet fazem de outro jeito é conferido em video-phone.spec.ts, com o dedo. */
const COMPUTER_ONLY = 'no celular e no tablet, a tela é outra: conferida em video-phone.spec.ts'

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
  // No celular, um endereço que pede um grupo já abre o painel dele, por cima da barra.
  await expect(isWide(page) ? timeline(page) : page.locator('[data-phone-zone]')).toBeVisible({ timeout: OPEN_TIMEOUT })
}

/** Escolhe arquivos por um botão, como uma pessoa (o seletor do sistema é simulado). */
async function chooseBy(page: Page, trigger: Locator, files: Parameters<FileChooser['setFiles']>[0]) {
  const chooser = page.waitForEvent('filechooser')
  await trigger.click()
  await (await chooser).setFiles(files)
}

/** Leva a linha a um ponto do vídeo editado: segundos e décimos. */
async function lineAt(page: Page, seconds: number, tenths = 0) {
  await showPieces(page)
  await timeline(page).focus()
  await page.keyboard.press('Home')
  for (let second = 0; second < seconds; second += 1) await page.keyboard.press('Shift+ArrowRight')
  for (let tenth = 0; tenth < tenths; tenth += 1) await page.keyboard.press('ArrowRight')
}

async function splitAt(page: Page, seconds: number) {
  await lineAt(page, seconds)
  if (!isWide(page) && (await button(page, 'Dividir').count()) === 0) {
    // No celular, Dividir aparece com a parte que está na linha selecionada: um toque nela, no meio da barra.
    const bar = await timeline(page).boundingBox()
    if (!bar) throw new Error('barra do vídeo fora da tela')
    await page.mouse.click(bar.x + bar.width / 2 + 4, bar.y + 44)
  }
  await button(page, 'Dividir').click()
}

/** Toca num pedaço como uma pessoa, com a barra no meio da tela (senão o Playwright a rolaria de lado). */
async function selectPiece(page: Page, index: number, total: number) {
  const target = piece(page, index, total)
  if (!isWide(page)) {
    await closeSheet(page)
    // A parte pode estar fora da vista (a barra anda sob a linha), e tocar na já selecionada a larga.
    if ((await target.getAttribute('aria-pressed')) !== 'true') await target.press('Enter')
    return
  }
  await timeline(page).evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
  await target.click()
}

/** Congela a imagem no ponto da linha. */
async function freeze(page: Page) {
  if (isWide(page)) return button(page, 'Congelar').click()
  await page.getByRole('toolbar').getByRole('button', { name: 'Mais' }).click()
  await button(page, 'Congelar').click()
}

/** Uma aba do Enquadramento: no celular, um painel próprio. */
async function openFrameTab(page: Page, name: 'Proporção' | 'Zoom') {
  if (isWide(page)) await panel(page, 'Enquadramento').getByRole('tab', { name }).click()
  else await openVideoOption(page, name === 'Zoom' ? 'Zoom' : 'Formato')
}

async function openExport(page: Page): Promise<Locator> {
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

/** O filtro de cor que vale para o player: o dele ou o de um dos que o contêm. */
const filterAbove = (video: HTMLElement) => {
  for (let element: HTMLElement | null = video; element; element = element.parentElement) {
    const filter = getComputedStyle(element).filter
    if (filter !== 'none') return filter
  }
  return 'none'
}

const expectTone =(frequency: number, expected: number) => expect(Math.abs(frequency - expected)).toBeLessThan(expected * 0.05)

/** Duas falas, de 0 a 1 s e de 1 a 2 s do original, com uma etiqueta de itálico (que não aparece). */
const SRT = { name: 'fala.srt', mimeType: 'application/x-subrip', buffer: Buffer.from('1\n00:00:00,000 --> 00:00:01,000\nOlá, <i>ação</i>\n\n2\n00:00:01,000 --> 00:00:02,000\nSegunda\n') }

/** Cor de um ponto de uma imagem baixada (JPG ou PNG). */
const imageColor = async (page: Page, bytes: Uint8Array, x: number, y: number) => classify(await pixelAt(page, bytes, x, y))

/** Medidas de um PNG, pelo cabeçalho. */
const pngSize = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset)
  return { width: view.getUint32(16), height: view.getUint32(20) }
}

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
    await expectPanel(page, 'Áudio')
  })

  test('os endereços de Unir, Marca d’água, Legendas, Recortar, Proporção, Girar, Quadros e Miniatura abrem o grupo ou a saída certa', async ({ page }) => {
    const queries: Record<string, string> = {
      '/videos/unir': 'painel=edicao',
      '/videos/marca-dagua': 'painel=texto',
      '/videos/legendas': 'painel=texto',
      '/videos/recortar': 'painel=enquadramento',
      '/videos/girar': 'painel=enquadramento',
      '/videos/quadros': 'painel=exportar&saida=quadros',
      '/videos/miniatura': 'painel=exportar&saida=capa',
      '/videos/proporcao': 'painel=enquadramento&aba=proporcao',
    }
    for (const [path, query] of Object.entries(queries)) {
      await openTool(page, path)
      await expect(page).toHaveURL(new RegExp(`/videos/editar\\?${query}$`))
    }
    test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
    await load(page)
    // Proporção abre o Enquadramento já na aba dela.
    await expect(panel(page, 'Enquadramento').getByRole('tab', { name: 'Proporção' })).toHaveAttribute('aria-selected', 'true')
    await expect(await reveal(panel(page, 'Enquadramento').getByRole('radio', { name: 'Original' }))).toBeChecked()

    await openTool(page, '/videos/miniatura')
    await load(page)
    await expect(exportSheet(page).getByRole('radio', { name: 'Capa' })).toBeChecked()
  })

  test('arquivo que não abre: a explicação aparece, e o editor não começa', async ({ page }) => {
    await openWithDecoding(page)
    await fileInput(page).setInputFiles(videoFixture('cortado.mp4'))
    await expect(await reveal(page.getByText('Não foi possível ler o vídeo. O arquivo pode estar corrompido ou incompleto.').first())).toBeVisible({ timeout: OPEN_TIMEOUT })
    await expect(timeline(page)).toHaveCount(0)
  })

  test('MKV abre e sai em MKV, sem os metadados do original', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'quadrantes.mkv')
    await openPanel(page, 'Enquadramento')
    await panel(page, 'Enquadramento').getByRole('button', { name: 'Girar à direita' }).click()
    // Só a imagem é refeita (o som é copiado): funciona também sem AAC.
    const result = await exportVideo(page)
    expect(result.name).toBe('quadrantes-girado.mkv')
    expectVideoFormat(result.bytes, 'mkv')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac', width: 240, height: 320 })
    expect(probe.tags).not.toHaveProperty('title')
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

    const result = await exportUnlessBlocked(page, /^Para salvar mais de um segmento, o áudio também precisa ser recodificado/, async (sheet) => {
      await expect(summary(sheet, 'Vídeo final')).toHaveText('0:03,01')
      await expect(summary(sheet, 'Segmentos')).toHaveText('2')
      await expect(sheet.getByText(/^O vídeo é recodificado\. Em vídeos longos, pode levar alguns minutos\. As emendas/)).toBeVisible()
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
      await expect(sheet.getByText(/^Resta apenas um trecho/)).toBeVisible()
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
    await expect(await reveal(page.getByLabel('Vídeo segundos.mp4, original', { exact: true }))).toBeVisible()
    await expect(page.getByRole('group', { name: 'Linha do tempo do vídeo original' })).toBeVisible()
    await expect(duration(page)).toHaveText('Duração: 0:04,01')
    await expect(button(page, 'Dividir')).toHaveCount(0)
    await button(page, 'Original').click()
    await expect(duration(page)).toHaveText('Duração: 0:02,00')
  })

  test('marcar uma parte no meio com as alças e excluir, sem dividir', async ({ page }) => {
    test.skip(!isWide(page), COMPUTER_ONLY)
    await openWithDecoding(page)
    await load(page)
    await selectPiece(page, 1, 1) // marca o vídeo inteiro: as alças ficam nas pontas
    await expect(button(page, 'Excluir')).toBeDisabled() // tirar tudo não pode
    const start = page.getByRole('slider', { name: 'Início da parte selecionada' })
    const end = page.getByRole('slider', { name: 'Fim da parte selecionada' })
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

    const result = await exportUnlessBlocked(page, /^Para salvar mais de um segmento, o áudio também precisa ser recodificado/)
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
    await (await reveal(edit.getByLabel('Dividir em partes'))).selectOption('points')
    await (await reveal(edit.getByLabel('Tempos de corte'))).fill('0:09')
    await expect(await reveal(edit.getByText(/fica fora da duração/))).toBeVisible()
    await (await reveal(edit.getByLabel('Tempos de corte'))).fill('0:02')
    const result = await exportVideo(
      page,
      async (sheet) => {
        await expect(summary(sheet, 'Partes')).toHaveText('2 partes, em um ZIP')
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
    const replace = panel(page, 'Edição').getByRole('button', { name: 'Trocar de vídeo', exact: true })
    await chooseBy(page, await reveal(replace), videoFixture('segundos.webm'))
    const confirm = page.getByRole('alertdialog', { name: 'Trocar de vídeo?' })
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: 'Continuar editando' }).click()
    await expect(confirm).toHaveCount(0)
    await showPieces(page)
    await expect(piece(page, 2, 2)).toBeAttached()

    await openPanel(page, 'Edição')
    await chooseBy(page, await reveal(replace), videoFixture('segundos.webm'))
    await page.getByRole('alertdialog', { name: 'Trocar de vídeo?' }).getByRole('button', { name: 'Trocar', exact: true }).click()
    await expect(await reveal(page.getByLabel('Vídeo segundos.webm, editado', { exact: true }))).toBeVisible({ timeout: OPEN_TIMEOUT })
    await expect(piece(page, 1, 1)).toBeVisible()
  })
})

test.describe('Editar vídeo: ao contrário e congelar', () => {
  test('ao contrário: a prévia toca de trás para a frente, e o arquivo vai do amarelo ao vermelho', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Edição')
    const edit = panel(page, 'Edição')
    await expect(await reveal(edit.getByText('De 0:00,00 a 0:04,01 do vídeo original', { exact: true }))).toBeVisible()
    await (await reveal(edit.getByRole('switch', { name: 'Ao contrário' }))).check()
    await showPieces(page)
    await expect(piece(page, 1, 1)).toHaveAccessibleName(/, ao contrário$/)
    // A cópia leve, invertida no aparelho, toma o lugar do player; no começo do editado, o fim do original.
    await expect(reversedPlayer(page)).not.toHaveClass(/invisible/, { timeout: PROCESS_TIMEOUT })
    await expect.poll(() => playerTime(page)).toBeCloseTo(4, 0)

    const result = await exportUnlessBlocked(page, /^Para reproduzir ao contrário, o áudio também precisa ser recodificado/, async (sheet) => {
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
    await freeze(page)
    await expect(said(page, 'Quadro congelado por 2 segundos')).toBeAttached()
    await showPieces(page)
    await expect(piece(page, 2, 3)).toHaveAccessibleName('Segmento 2 de 3: quadro parado de 0:01,50 do vídeo original, por 2 s')
    await expect(piece(page, 2, 3)).toHaveAttribute('aria-pressed', 'true')
    if (isWide(page)) await openPanel(page, 'Edição')
    else await page.getByRole('toolbar').getByRole('button', { name: 'Duração' }).click()
    await page.getByRole('slider', { name: 'Tempo parado' }).fill('3')
    await expect(duration(page)).toHaveText('Duração: 0:07,01')

    const result = await exportUnlessBlocked(page, /^Para congelar um quadro, o áudio também precisa ser recodificado/, async (sheet) => {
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
    await (await reveal(speed.getByRole('radio', { name: '2×', exact: true }))).click()
    await expect(await reveal(speed.getByText('A 2×, o vídeo terá 0:02,01 (antes, 0:04,01). O áudio acompanha a velocidade sem alterar o tom.'))).toBeVisible()
    await expect(duration(page)).toHaveText('Duração: 0:02,01')
    await showPieces(page)
    await expect(piece(page, 1, 1)).toHaveAccessibleName(/, a 2×$/)
    await button(page, 'Tocar o vídeo editado').click()
    await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => video.playbackRate)).toBe(2)
    // Toca até o fim (2 s) e para.
    await expect(button(page, 'Tocar o vídeo editado')).toBeVisible({ timeout: 10_000 })

    const result = await exportUnlessBlocked(page, /^Para alterar a velocidade, o áudio também precisa ser recodificado/, async (sheet) => {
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

  test('um texto no finalzinho dura 3 s, com as alças separadas; e o resumo conta os segmentos da barra', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await splitAt(page, 2)
    await timeline(page).focus()
    await page.keyboard.press('End')
    await button(page, 'Adicionar texto').click()
    await (await reveal(page.getByRole('textbox', { name: 'Texto', exact: true }))).fill('Fim')
    if (!isWide(page)) await closeSheet(page)
    const block = timeline(page).getByRole('button', { name: /^Fim, texto de 0:01,0\d a 0:04,0\d do vídeo original$/ })
    await expect(block).toBeVisible()
    // Escrevendo, o texto está à vista no vídeo.
    await expect(page.getByRole('button', { name: 'Texto: Fim', exact: true })).toBeVisible()
    const [start, end] = [await timeline(page).getByRole('slider', { name: 'Início do texto' }).boundingBox(), await timeline(page).getByRole('slider', { name: 'Fim do texto' }).boundingBox()]
    expect((end?.x ?? 0) - (start?.x ?? 0)).toBeGreaterThanOrEqual(24)
    const sheet = await openExport(page)
    await expect(summary(sheet, 'Segmentos')).toHaveText('2')
  })

  test('só o pedaço marcado em câmera lenta; o resto na velocidade normal', async ({ page }) => {
    test.skip(!isWide(page), COMPUTER_ONLY)
    await openWithDecoding(page)
    await load(page)
    await splitAt(page, 2)
    await selectPiece(page, 2, 2)
    await openPanel(page, 'Velocidade')
    const speed = panel(page, 'Velocidade')
    // Com um segmento selecionado, a velocidade já vale só para ele.
    await expect(await reveal(speed.getByRole('radio', { name: 'Segmento selecionado' }))).toHaveAttribute('aria-checked', 'true')
    await (await reveal(speed.getByRole('radio', { name: '0,5×', exact: true }))).click()
    await expect(await reveal(speed.getByText(/^A 0,5×, o segmento terá 0:04,0\d \(antes, 0:02,0\d\)/))).toBeVisible()
    await expect(piece(page, 2, 2)).toHaveAccessibleName('Segmento 2 de 2: de 0:02,00 a 0:04,01 do vídeo original, a 0,5×')
    await expect(duration(page)).toHaveText(/^Duração: 0:06,0\d$/)

    const result = await exportUnlessBlocked(page, /^Para alterar a velocidade, o áudio também precisa ser recodificado/, async (sheet) => {
      await expect(summary(sheet, 'Velocidade')).toHaveText('Varia por segmento')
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
    await (await reveal(panel(page, 'Áudio').getByRole('switch', { name: 'Remover o áudio do vídeo' }))).check()
    await expect(await reveal(panel(page, 'Áudio').getByText('O áudio do vídeo foi removido.'))).toBeVisible()
    const result = await exportVideo(page, async (sheet) => {
      await expect(summary(sheet, 'Áudio')).toHaveText('Removido')
      await expect(sheet.getByText(/^O áudio é removido, e a imagem é copiada sem recodificação/)).toBeVisible()
    })
    expect(result.name).toBe('segundos-sem-audio.mp4')
    await expect(exportSheet(page).getByText('Copiada, sem recodificação')).toBeVisible()
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: null, width: 320, height: 240 })
    expect(probe.duration).toBeCloseTo(4, 1)
  })

  test('áudio no lugar do som do vídeo: repete até o fim, e a imagem é copiada', async ({ page }) => {
    test.skip(!isWide(page), COMPUTER_ONLY)
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Áudio')
    const sound = panel(page, 'Áudio')
    await sound.locator('input[type="file"]').setInputFiles(makeWav([[880, 1]], 'musica.wav'))
    // O áudio novo abre logo: entra na posição da linha (o começo) e vai até o fim do vídeo.
    const opened = openedSound(page)
    await expect(opened.getByRole('button', { name: /^(Remover áudio|Excluir)$/ })).toBeVisible({ timeout: OPEN_TIMEOUT })
    // Misturado, até a pessoa pedir para substituir.
    await expect(await reveal(opened.getByRole('radio', { name: 'Misturar' }))).toHaveAttribute('aria-checked', 'true')
    await (await reveal(opened.getByRole('radio', { name: 'Substituir' }))).click()
    await expect(await reveal(opened.getByRole('switch', { name: 'Repetir até preencher o trecho' }))).toBeChecked()
    await expect(await reveal(opened.getByRole('textbox', { name: 'Começar em' }))).toHaveValue('0')
    await expect(await reveal(opened.getByRole('textbox', { name: 'Terminar em' }))).toHaveValue('4')
    await (await reveal(opened.getByRole('button', { name: 'Concluir o áudio' }))).click()
    await expect((await reveal(sound.getByRole('list', { name: 'Áudios adicionados' }))).getByRole('button', { name: /musica\.wav/ })).toBeVisible()

    const result = await exportUnlessBlocked(page, /^Para adicionar um novo áudio, o áudio precisa ser recodificado/, async (sheet) => {
      await expect(summary(sheet, 'Áudio')).toHaveText('musica.wav (substituindo o áudio original)')
    })
    if (!result) return
    expect(result.name).toBe('segundos-com-audio.mp4')
    await expect(exportSheet(page).getByText('Copiada, sem recodificação')).toBeVisible()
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

  test('áudio só em um trecho: fora dele, o som do vídeo continua', async ({ page }) => {
    test.skip(!isWide(page), COMPUTER_ONLY)
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Áudio')
    const sound = panel(page, 'Áudio')
    await sound.locator('input[type="file"]').setInputFiles(makeWav([[880, 1]], 'musica.wav'))
    const opened = openedSound(page)
    await expect(opened.getByRole('button', { name: /^(Remover áudio|Excluir)$/ })).toBeVisible({ timeout: OPEN_TIMEOUT })
    await (await reveal(opened.getByRole('radio', { name: 'Substituir' }))).click()
    await (await reveal(opened.getByRole('textbox', { name: 'Terminar em' }))).fill('2')
    await expect(await reveal(opened.getByText('De 0:00,00 a 0:02,00 do vídeo editado'))).toBeVisible()

    const result = await exportUnlessBlocked(page, /^Para adicionar um novo áudio, o áudio precisa ser recodificado/, async (sheet) => {
      await expect(summary(sheet, 'Áudio')).toHaveText('musica.wav (substituindo o áudio original)')
    })
    if (!result) return
    // 880 Hz no trecho do áudio adicionado; depois, os 440 Hz do vídeo.
    const [inside, after] = await soundAt(page, result.bytes, [
      [0.2, 0.8],
      [2.6, 3.4],
    ])
    expectTone(inside?.frequency ?? 0, 880)
    expectTone(after?.frequency ?? 0, 440)
  })

  test('o áudio aparece como bloco na linha do tempo: tocar nele abre o painel, e as alças mudam o trecho', async ({ page }) => {
    test.skip(!isWide(page), COMPUTER_ONLY)
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Áudio')
    const sound = panel(page, 'Áudio')
    await sound.locator('input[type="file"]').setInputFiles(makeWav([[880, 1]], 'musica.wav'))
    const opened = openedSound(page)
    await expect(opened.getByRole('button', { name: /^(Remover áudio|Excluir)$/ })).toBeVisible({ timeout: OPEN_TIMEOUT })
    await (await reveal(opened.getByRole('textbox', { name: 'Terminar em' }))).fill('2')
    await expect(await reveal(opened.getByText('De 0:00,00 a 0:02,00 do vídeo editado'))).toBeVisible()
    await (await reveal(opened.getByRole('button', { name: 'Concluir o áudio' }))).click()

    // A faixa "Áudio do vídeo" mostra o trecho misturado; o áudio é um bloco embaixo.
    await expect(timeline(page).getByRole('img', { name: 'Áudio do vídeo: misturado com outro áudio em 1 trecho' })).toBeAttached()
    const block = timeline(page).getByRole('button', { name: 'musica.wav, áudio de 0:00,00 a 0:02,00 do vídeo editado' })
    await expect(block).toHaveAttribute('aria-pressed', 'false')
    await expect(timeline(page).getByRole('slider', { name: 'Fim do áudio' })).toHaveCount(0)
    await timeline(page).evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
    await block.click()
    await expect(block).toHaveAttribute('aria-pressed', 'true')
    // O grupo Áudio abre já nele.
    await expect(openedSound(page)).toBeVisible()
    await expectNoAxeViolations(page) // a faixa, o bloco selecionado e as alças

    // Arrastar a alça do fim 1 s para a esquerda (a distância entre as alças, centradas nas pontas, dá os pixels por segundo).
    const start = timeline(page).getByRole('slider', { name: 'Início do áudio' })
    const end = timeline(page).getByRole('slider', { name: 'Fim do áudio' })
    const [from, to] = [await start.boundingBox(), await end.boundingBox()]
    if (!from || !to) throw new Error('Alças do áudio sem caixa')
    const perSecond = (to.x - from.x) / 2
    const [x, y] = [to.x + to.width / 2, to.y + to.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - perSecond / 2, y, { steps: 4 })
    await page.mouse.move(x - perSecond, y, { steps: 4 })
    await page.mouse.up()
    await expect.poll(async () => Number(await end.getAttribute('aria-valuenow'))).toBeCloseTo(1, 1)

    // Pelo teclado: a seta leva o início 0,1 s para a frente.
    await start.focus()
    await page.keyboard.press('ArrowRight')
    await expect(start).toHaveAttribute('aria-valuetext', '0:00,10 do vídeo editado')
    await expect(timeline(page).getByRole('button', { name: /^musica\.wav, áudio de 0:00,10 a 0:0(0,9|1,0)/ })).toBeVisible()

    // Cada alça é um passo de desfazer.
    await button(page, 'Desfazer').click()
    await expect(start).toHaveAttribute('aria-valuetext', '0:00,00 do vídeo editado')
    await button(page, 'Desfazer').click()
    await expect(end).toHaveAttribute('aria-valuetext', '0:02,00 do vídeo editado')
  })

  test('silenciar os trechos escritos, com bip: o resto do som continua; Devolver tira o trecho', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Áudio')
    const sound = panel(page, 'Áudio')
    await (await reveal(sound.getByLabel('Trechos'))).fill('0:01-0:02')
    await sound.getByRole('button', { name: 'Silenciar os trechos' }).click()
    await expect((await reveal(sound.getByRole('list', { name: 'Trechos silenciados' }))).getByRole('listitem')).toHaveCount(1)
    await (await reveal(sound.getByRole('radio', { name: 'Bip' }))).click()

    const result = await exportUnlessBlocked(page, /^Para silenciar trechos, o áudio precisa ser recodificado/, async (sheet) => {
      await expect(summary(sheet, 'Áudio')).toHaveText('Silenciado em 1 trecho, com bip')
    })
    if (result) {
      expect(result.name).toBe('segundos-silenciado.mp4')
      await expect(exportSheet(page).getByText('Copiada, sem recodificação')).toBeVisible()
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
    await (await reveal(panel(page, 'Áudio').getByRole('button', { name: 'Restaurar o áudio de 0:01,00 a 0:02,00' }))).click()
    await expect(panel(page, 'Áudio').getByRole('list', { name: 'Trechos silenciados' })).toHaveCount(0)
  })
})

test.describe('Editar vídeo: textos', () => {
  const textField = (page: Page) => page.getByRole('textbox', { name: 'Texto', exact: true })
  /** Ponto dentro da bolha, acima das letras (o tamanho 58% dá uma letra de 16% do lado menor do quadro, 240 px). */
  const aboveLetters = (centerY: number) => Math.round(centerY - 0.85 * 0.16 * 240)

  /** O "T" põe um texto no ponto da linha e abre o grupo Texto, já nele. */
  async function addBubble(page: Page) {
    await button(page, 'Adicionar texto').click()
    await expect(await reveal(textField(page))).toBeFocused()
    await (await reveal(textField(page))).fill('Oi')
    if (!isWide(page)) await textTab(page, 'Estilo')
    await (await reveal(page.getByRole('radio', { name: 'Bolha', exact: true }))).click()
    await textTab(page, 'Fonte')
    await (await reveal(page.getByRole('radio', { name: 'Cursiva', exact: true }))).click()
    await expect(await reveal(page.getByRole('radio', { name: 'Cursiva', exact: true }))).toHaveAttribute('aria-checked', 'true')
    await textTab(page, 'Cor')
    // No celular, a cor da letra e a da bolha são separadas.
    if (!isWide(page)) await page.getByRole('group', { name: 'O que colorir' }).getByRole('button').last().click()
    await (await reveal(page.getByRole('radio', { name: 'Verde', exact: true }))).click()
    await textTab(page, 'Ajustes')
    await (await reveal(page.getByRole('slider', { name: 'Tamanho' }))).fill('58')
    if (isWide(page)) await expect(page.getByText('De 0:00,00 a 0:03,00 do vídeo original', { exact: true })).toBeVisible()
  }

  /** As abas do texto: no celular há mais delas, e o tamanho fica em Lugar. */
  const textTab = async (page: Page, name: 'Estilo' | 'Fonte' | 'Cor' | 'Ajustes') => {
    await page.getByRole('tab', { name: !isWide(page) && name === 'Ajustes' ? 'Lugar' : name, exact: !isWide(page) }).click()
  }

  async function finishText(page: Page) {
    if (!isWide(page)) return closeSheet(page)
    await (await reveal(button(page, 'Concluir o texto'))).click()
    await expect(textField(page)).toHaveCount(0)
  }

  test('o T põe um texto no ponto da linha; estilo, cor e lugar saem no vídeo, só no tempo dele, com o som copiado', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await addBubble(page)
    if (!isWide(page)) await finishText(page)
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
    test.skip(!isWide(page), COMPUTER_ONLY)
    await openWithDecoding(page)
    await load(page)
    await button(page, 'Adicionar texto').click()
    await (await reveal(textField(page))).fill('Olá')
    const end = page.getByRole('slider', { name: 'Fim do texto' })
    await end.focus()
    await page.keyboard.press('Shift+ArrowLeft') // 1 s antes
    await expect(end).toHaveAttribute('aria-valuetext', '0:02,00 do vídeo original')
    await openPanel(page, 'Texto e legendas')
    await textTab(page, 'Ajustes')
    await expect(await reveal(page.getByText('De 0:00,00 a 0:02,00 do vídeo original', { exact: true }))).toBeVisible()

    // Escrever e mexer no texto aberto é um passo só: desfazer volta ao vídeo sem o texto.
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
    await (await reveal(effects.getByRole('radio', { name: 'P&B', exact: true }))).click()
    await expect(await reveal(effects.getByRole('radio', { name: 'P&B', exact: true }))).toHaveAttribute('aria-checked', 'true')
    await expect(await reveal(effects.getByRole('slider', { name: 'Força do filtro' }))).toHaveValue('100')
    // A prévia: o quadro do player ganha o filtro de cor (os textos ficam fora dele).
    await expect.poll(() => player(page).evaluate(filterAbove)).toMatch(/^url\(/)

    const result = await exportVideo(page, async (sheet) => {
      await expect(summary(sheet, 'Filtro')).toHaveText('P&B')
      await expect(sheet.getByText(/^Com textos, legendas, imagens, marca d’água, zoom, filtro ou ajustes, o vídeo é recodificado/)).toBeVisible()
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
    const brightness = await reveal(page.getByRole('slider', { name: 'Brilho' }))
    await brightness.focus()
    for (let step = 0; step < 5; step += 1) await page.keyboard.press('ArrowRight')
    await expect(brightness).toHaveValue('5')
    await button(page, 'Desfazer').click()
    await expect(button(page, 'Desfazer')).toBeDisabled()
    await button(page, 'Refazer').click()
    await openPanel(page, 'Efeitos')
    await page.getByRole('tab', { name: 'Ajustes' }).click()
    await expect(await reveal(page.getByRole('slider', { name: 'Brilho' }))).toHaveValue('5')
    const sheet = await openExport(page)
    await expect(summary(sheet, 'Ajustes')).toHaveText('Brilho')
  })
})

test.describe('Editar vídeo: unir vídeos', () => {
  /** Um pedaço pelo vídeo de onde vem (com vários vídeos, o nome dele entra no rótulo). */
  const pieceOf = (page: Page, index: number, total: number, name: string) => page.getByRole('button', { name: new RegExp(`^Segmento ${index} de ${total}, de ${name.replace('.', '\\.')}:`) })

  test('dois vídeos de formatos diferentes, um depois do outro: o arquivo tem os dois, no formato e nas medidas do primeiro', async ({ page }) => {
    await openWithDecoding(page)
    await fileInput(page).setInputFiles([videoFixture('segundos.mp4'), videoFixture('segundos.webm')])
    await expect(timeline(page)).toBeVisible({ timeout: OPEN_TIMEOUT })
    await expect(duration(page)).toHaveText(/^Duração: 0:08,0\d$/)
    await expect(pieceOf(page, 1, 2, 'segundos.mp4')).toBeVisible()
    await expect(pieceOf(page, 2, 2, 'segundos.webm')).toBeAttached()
    await openPanel(page, 'Edição')
    await expect((await reveal(panel(page, 'Edição').getByRole('list', { name: 'Vídeos na edição' }))).getByRole('listitem')).toHaveCount(2)

    const result = await exportUnlessBlocked(page, /^Para unir vídeos, o áudio também precisa ser recodificado/, async (sheet) => {
      await expect(summary(sheet, 'Vídeos')).toHaveText('2 vídeos, unidos')
      await expect(summary(sheet, 'Medidas')).toHaveText('320 × 240')
    })
    if (!result) return
    expect(result.name).toBe('segundos-unido.mp4')
    expectVideoFormat(result.bytes, 'mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
    expect(probe.duration).toBeCloseTo(8, 0)
    // Cada vídeo vai do vermelho ao amarelo: o segundo começa vermelho de novo depois do amarelo do primeiro.
    expect(await frameColors(page, result.bytes, 3.5, [[160, 120]])).toEqual(['yellow'])
    expect(await frameColors(page, result.bytes, 4.5, [[160, 120]])).toEqual(['red'])
    expect(await frameColors(page, result.bytes, 7.5, [[160, 120]])).toEqual(['yellow'])
  })

  test('adicionar depois entra no fim; mover o pedaço muda a ordem; desfazer volta a ordem e tira o vídeo', async ({ page }) => {
    test.skip(!isWide(page), COMPUTER_ONLY)
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Edição')
    await chooseBy(page, panel(page, 'Edição').getByRole('button', { name: 'Adicionar vídeos' }), videoFixture('quadrantes.mov'))
    await expect(duration(page)).toHaveText(/^Duração: 0:05,0\d$/, { timeout: OPEN_TIMEOUT })
    await expect(pieceOf(page, 2, 2, 'quadrantes.mov')).toBeAttached()
    await timeline(page).evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
    await pieceOf(page, 2, 2, 'quadrantes.mov').click()
    await openPanel(page, 'Edição')
    const edit = panel(page, 'Edição')
    await expect(edit.getByRole('button', { name: 'Mover para a frente' })).toBeDisabled()
    await edit.getByRole('button', { name: 'Mover para trás' }).click()
    await expect(pieceOf(page, 1, 2, 'quadrantes.mov')).toBeAttached()
    await button(page, 'Desfazer').click()
    await expect(pieceOf(page, 2, 2, 'quadrantes.mov')).toBeAttached()
    await button(page, 'Desfazer').click()
    await expect(piece(page, 1, 1)).toBeVisible()
    await expect(duration(page)).toHaveText('Duração: 0:04,01')
  })
})

test.describe('Editar vídeo: enquadramento', () => {
  const field = (page: Page, name: string) => panel(page, 'Enquadramento').getByRole('textbox', { name, exact: true })

  test('recortar pelos campos: fica só a área, no mesmo formato, sem metadados e sem enviar nada', async ({ page, baseURL }) => {
    const requests = trackOutgoingRequests(page, baseURL)
    await openWithDecoding(page)
    await load(page, 'quadrantes.mov')
    await openPanel(page, 'Enquadramento')
    const frame = panel(page, 'Enquadramento')
    await expect(await reveal(field(page, 'Largura'))).toHaveValue('320')
    await expect(await reveal(field(page, 'Altura'))).toHaveValue('240')
    await (await reveal(frame.getByRole('radio', { name: '1:1' }))).click()
    await expect(await reveal(field(page, 'Margem esquerda'))).toHaveValue('40')
    await expect(await reveal(field(page, 'Largura'))).toHaveValue('240')
    await (await reveal(frame.getByRole('radio', { name: 'Livre' }))).click()
    await (await reveal(field(page, 'Largura'))).fill('160')
    await (await reveal(field(page, 'Altura'))).fill('120')
    await (await reveal(field(page, 'Margem esquerda'))).fill('160')
    await (await reveal(field(page, 'Margem superior'))).fill('0')
    await expect(await reveal(frame.getByText('160 × 120', { exact: true }).first())).toBeVisible()

    const result = await exportVideo(page, async (sheet) => {
      await expect(summary(sheet, 'Medidas')).toHaveText('160 × 120')
    })
    expect(result.name).toBe('quadrantes-recortado.mov')
    expectVideoFormat(result.bytes, 'mov')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ format: 'QuickTime File Format', videoCodec: 'avc', width: 160, height: 120 })
    expect(probe.tags).not.toHaveProperty('title')
    expect(JSON.stringify(probe.tags)).not.toContain('12.3456') // a localização do original não vai junto
    // Só o quadrante de cima à direita (verde).
    expect(await frameColors(page, result.bytes, 0.5, [[10, 10], [150, 10], [10, 110], [150, 110]])).toEqual(['green', 'green', 'green', 'green'])
    expect(requests).toEqual([])
  })

  test('vídeo girado: a área vale para o quadro como ele aparece; medida ímpar perde 1 px', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'girado.mp4')
    await openPanel(page, 'Enquadramento')
    await expect(await reveal(field(page, 'Largura'))).toHaveValue('240')
    await expect(await reveal(field(page, 'Altura'))).toHaveValue('320')
    await (await reveal(field(page, 'Altura'))).fill('161')
    await expect(await reveal(panel(page, 'Enquadramento').getByText('240 × 160', { exact: true }).first())).toBeVisible() // com lados pares
    if (isWide(page)) await expect(await reveal(panel(page, 'Enquadramento').getByText(/Os vídeos são gerados com largura e altura pares/))).toBeVisible()

    const result = await exportVideo(page)
    expect(result.name).toBe('girado-recortado.mp4')
    expect(await probeVideo(result.bytes)).toMatchObject({ videoCodec: 'avc', width: 240, height: 160 })
    const colors = await frameColors(page, result.bytes, 0.5, [[120, 10], [120, 150], [5, 80], [234, 80]])
    expect(colors).toEqual(['red', 'red', 'red', 'red']) // só a metade de cima, vermelha
  })

  test('proporção pronta, "Usar o vídeo inteiro" e o mínimo de 16 px, com o erro ligado ao campo', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'quadrantes.mov')
    await openPanel(page, 'Enquadramento')
    const frame = panel(page, 'Enquadramento')
    await (await reveal(frame.getByRole('radio', { name: '16:9' }))).click()
    await expect(await reveal(field(page, 'Altura'))).toHaveValue('180')
    await frame.getByRole('button', { name: 'Usar o vídeo inteiro' }).click()
    await expect(await reveal(field(page, 'Altura'))).toHaveValue('240')
    await expect(await reveal(frame.getByRole('radio', { name: 'Livre' }))).toBeChecked()

    await (await reveal(field(page, 'Largura'))).fill('8')
    await expect(frame.getByRole('alert')).toHaveText('Use um valor de 16 a 320 px.')
    await expect(await reveal(field(page, 'Largura'))).toHaveAttribute('aria-invalid', 'true')
    // O valor errado não entra no projeto: a área continua a de antes.
    await expect(await reveal(field(page, 'Altura'))).toHaveValue('240')
  })

  test('teclado: as setas movem a área sobre o vídeo e os campos acompanham', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'girado.mp4')
    await openPanel(page, 'Enquadramento')
    await (await reveal(panel(page, 'Enquadramento').getByRole('radio', { name: '1:1' }))).click() // quadrado de 240 no meio
    await expect(await reveal(field(page, 'Margem superior'))).toHaveValue('40')
    await page.getByRole('group', { name: /Área de recorte/ }).focus()
    await page.keyboard.press('ArrowDown')
    await expect.poll(async () => Number(await field(page, 'Margem superior').inputValue())).toBeGreaterThan(40)
  })

  test('girar à direita: medidas trocadas e cada canto no lugar certo, com o som como está', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'quadrantes.mov')
    await openPanel(page, 'Enquadramento')
    const frame = panel(page, 'Enquadramento')
    await frame.getByRole('button', { name: 'Girar à direita' }).click()
    await expect(await reveal(frame.getByText('Girado 90° para a direita.'))).toBeVisible()
    await expect(await reveal(field(page, 'Largura'))).toHaveValue('240')

    const result = await exportVideo(page)
    expect(result.name).toBe('quadrantes-girado.mov')
    expect(await probeVideo(result.bytes)).toMatchObject({ width: 240, height: 320 })
    // Girado no sentido do relógio: o canto de baixo à esquerda (azul) vai para o alto à esquerda.
    expect(await frameColors(page, result.bytes, 0.5, [[60, 80], [180, 80], [60, 240], [180, 240]])).toEqual(['blue', 'red', 'yellow', 'green'])
  })

  test('zoom em um trecho: aproxima pelo tempo escolhido e volta ao normal, na prévia e no arquivo', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'quadrantes.mov')
    await openPanel(page, 'Enquadramento')
    const frame = panel(page, 'Enquadramento')
    await openFrameTab(page, 'Zoom')
    await frame.getByRole('button', { name: 'Adicionar zoom neste ponto' }).click()
    await (await reveal(frame.getByRole('slider', { name: 'Duração' }))).fill('0.6')
    await (await reveal(frame.getByRole('slider', { name: 'Aproximação' }))).fill('4')
    await (await reveal(frame.getByRole('slider', { name: 'Posição horizontal' }))).fill('0')
    await (await reveal(frame.getByRole('slider', { name: 'Posição vertical' }))).fill('0')

    const result = await exportVideo(page)
    expect(result.name).toBe('quadrantes-zoom.mov')
    const corners: Array<[number, number]> = [[40, 30], [280, 30], [40, 210], [280, 210]]
    expect(await frameColors(page, result.bytes, 0.3, corners)).toEqual(['red', 'red', 'red', 'red'])
    expect(await frameColors(page, result.bytes, 0.8, corners)).toEqual(['red', 'green', 'blue', 'yellow'])
  })

  test('zoom: arrastar o vídeo com o dedo ou o mouse leva a parte ampliada; excluir volta ao normal', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'mobile'].includes(testInfo.project.name), 'o gesto é conferido no toque e no mouse do Chromium')
    await openWithDecoding(page)
    await load(page, 'quadrantes.mov')
    await openPanel(page, 'Enquadramento')
    const frame = panel(page, 'Enquadramento')
    await openFrameTab(page, 'Zoom')
    await frame.getByRole('button', { name: 'Adicionar zoom neste ponto' }).click()
    const video = page.getByLabel('Vídeo quadrantes.mov, editado', { exact: true })
    await expect(await reveal(page.getByText('Arraste o vídeo para escolher a parte ampliada.'))).toBeVisible()
    const before = await video.boundingBox()
    const from = await centerOf(page.locator('.absolute.cursor-grab'))
    if (testInfo.project.name === 'mobile') await swipe(page, from, { x: from.x + 40, y: from.y + 20 })
    else {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x + 40, from.y + 20, { steps: 5 })
      await page.mouse.up()
    }
    await expect.poll(async () => ((await video.boundingBox())?.x ?? 0) - (before?.x ?? 0)).toBeGreaterThan(30)
    await openPanel(page, 'Enquadramento')
    await expect(await reveal(frame.getByRole('slider', { name: 'Posição horizontal' }))).not.toHaveValue('50')
    await (await reveal(frame.getByRole('button', { name: 'Excluir zoom', exact: true }))).click()
    await expect(frame.getByRole('list', { name: 'Zooms do vídeo' })).toHaveCount(0)
  })

  test('proporção 9:16 com cor em volta: quadro em pé, par, com o vídeo inteiro no meio e o som copiado', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Enquadramento')
    const frame = panel(page, 'Enquadramento')
    await openFrameTab(page, 'Proporção')
    await (await reveal(frame.getByRole('radio', { name: '9:16' }))).click()
    await (await reveal(frame.getByRole('radio', { name: 'Cor', exact: true }))).click()
    await expect(await reveal(frame.getByText('O vídeo inteiro, com uma cor de fundo.'))).toBeVisible()

    const result = await exportVideo(page)
    expect(result.name).toBe('segundos-proporcao.mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe.width / probe.height).toBeCloseTo(9 / 16, 2)
    expect([probe.width % 2, probe.height % 2]).toEqual([0, 0])
    expect(probe.audioCodec).toBe('aac')
    const middle = Math.round(probe.height / 2)
    expect(await frameColors(page, result.bytes, 0.5, [[probe.width / 2, middle], [probe.width / 2, 10]])).toEqual(['red', 'gray'])
  })
})

test.describe('Editar vídeo: imagens, legendas e marca d’água', () => {
  test('imagem no canto (o logo da marca d’água), no vídeo todo, com o som copiado', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Texto e legendas')
    const group = panel(page, 'Texto e legendas')
    await chooseBy(page, await reveal(group.getByRole('button', { name: 'Adicionar imagem' })), fixture('quadrantes.png'))
    await (await reveal(group.getByLabel('Posição da imagem'))).selectOption('top-left')

    const result = await exportVideo(page, async (sheet) => {
      await expect(summary(sheet, 'Imagens')).toHaveText('1')
    })
    expect(result.name).toBe('segundos-editado.mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe.audioCodec).toBe('aac')
    expect(probe.duration).toBeCloseTo(4, 1)
    // 25% da largura (80 px), a 7 px do canto: o quarto vermelho e o verde do logo, sobre o vídeo.
    expect(await frameColors(page, result.bytes, 0.5, [[27, 27], [67, 27], [200, 160]])).toEqual(['red', 'green', 'red'])
    expect(await frameColors(page, result.bytes, 2.5, [[27, 27], [67, 27], [200, 160]])).toEqual(['red', 'green', 'blue'])
  })

  test('imagem e marca d’água começam em cantos diferentes, em qualquer ordem', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Texto e legendas')
    const group = panel(page, 'Texto e legendas')
    const add = () => reveal(group.getByRole('button', { name: 'Adicionar imagem' }))
    await chooseBy(page, await add(), fixture('quadrantes.png'))
    await expect(await reveal(group.getByLabel('Posição da imagem'))).toHaveValue('bottom-right')
    await (await reveal(group.getByRole('switch', { name: 'Adicionar marca d’água de texto' }))).check()
    await expect(await reveal(group.getByLabel('Posição da marca'))).toHaveValue('top-right')
    await chooseBy(page, await add(), fixture('quadrantes.png'))
    await expect((await reveal(group.getByLabel('Posição da imagem'))).last()).toHaveValue('top-left')
  })

  test('imagem só na parte marcada', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Texto e legendas')
    await chooseBy(page, await reveal(panel(page, 'Texto e legendas').getByRole('button', { name: 'Adicionar imagem' })), fixture('quadrantes.png'))
    await splitAt(page, 2)
    await selectPiece(page, 2, 2)
    await openPanel(page, 'Texto e legendas')
    const group = panel(page, 'Texto e legendas')
    await (await reveal(group.getByLabel('Posição da imagem'))).selectOption('top-left')
    await (await reveal(group.getByRole('radio', { name: 'Na parte selecionada' }))).click()

    const result = await exportVideo(page)
    // De 2 s em diante (o pedaço marcado), o logo; antes, só o vídeo.
    expect(await frameColors(page, result.bytes, 0.5, [[67, 27]])).toEqual(['red'])
    expect(await frameColors(page, result.bytes, 2.5, [[67, 27]])).toEqual(['green'])
  })

  test('legendas de um SRT, com tarja, nos tempos do arquivo', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Texto e legendas')
    const group = panel(page, 'Texto e legendas')
    await chooseBy(page, await reveal(group.getByRole('button', { name: 'Escolher SRT ou VTT' })), SRT)
    await expect(await reveal(group.getByText('2 legendas'))).toBeVisible()
    await (await reveal(group.getByRole('radio', { name: 'Tarja' }))).click()

    const result = await exportVideo(page, async (sheet) => {
      await expect(summary(sheet, 'Legendas')).toHaveText('fala.srt')
    })
    expect(result.name).toBe('segundos-legendado.mp4')
    expect((await probeVideo(result.bytes)).audioCodec).toBe('aac')
    // A linha de baixo, no meio: a tarja escura (ou a letra branca) enquanto há fala; depois, o vídeo.
    const line: [number, number] = [160, 216]
    expect(await frameColors(page, result.bytes, 0.5, [line])).not.toEqual(['red'])
    expect(await frameColors(page, result.bytes, 1.5, [line])).not.toEqual(['green'])
    expect(await frameColors(page, result.bytes, 2.5, [line])).toEqual(['blue'])
  })

  test('marca d’água de texto: sem texto, o erro; com texto, no canto de baixo à direita', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await openPanel(page, 'Texto e legendas')
    const group = panel(page, 'Texto e legendas')
    await (await reveal(group.getByRole('switch', { name: 'Adicionar marca d’água de texto' }))).check()
    const text = await reveal(group.getByRole('textbox', { name: 'Texto da marca' }))
    await text.fill('')
    await expect(await reveal(group.getByText('Digite o texto da marca.'))).toBeVisible()
    await text.fill('MARCA')
    await (await reveal(group.getByRole('slider', { name: 'Opacidade da marca' }))).fill('100')

    const result = await exportVideo(page, async (sheet) => {
      await expect(summary(sheet, 'Marca d’água')).toHaveText('MARCA')
    })
    expect(result.name).toBe('segundos-marca.mp4')
    expect((await probeVideo(result.bytes)).audioCodec).toBe('aac')
    // A marca ocupa 25% da largura (80 px) no canto: alguns pontos ali saem brancos; no canto oposto, só o vídeo.
    const corner = Array.from({ length: 40 }, (_, index) => [236 + (index % 10) * 8, 200 + Math.floor(index / 10) * 8] as const)
    const colors = await frameColors(page, result.bytes, 0.5, [...corner, [20, 20]])
    expect(colors.at(-1)).toBe('red')
    expect(colors.slice(0, -1).filter((color) => color === 'gray').length).toBeGreaterThan(0)
  })
})

test.describe('Editar vídeo: exportar quadros e capa', () => {
  test('quadros: a quantidade pedida, do vídeo editado, num ZIP de JPG', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await splitAt(page, 1)
    await selectPiece(page, 1, 2)
    await button(page, 'Excluir').click()
    const sheet = await openExport(page)
    await sheet.getByRole('radio', { name: 'Quadros' }).click()
    await sheet.getByLabel('Quantidade').fill('3')
    const result = await finishExport(page, sheet, 'Quadros prontos')
    expect(result.name).toBe('segundos-quadros.zip')
    const frames = Object.values(unzip(result.bytes))
    expect(frames).toHaveLength(3)
    for (const bytes of frames) expect([bytes[0], bytes[1]]).toEqual([0xff, 0xd8])
    // O vídeo editado começa no verde (o vermelho saiu).
    const [first] = frames
    if (!first) throw new Error('sem quadros')
    expect(await imageColor(page, first, 160, 120)).toBe('green')
  })

  test('quadros nos momentos escritos, contados no vídeo editado', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await splitAt(page, 1)
    await selectPiece(page, 1, 2)
    await button(page, 'Excluir').click()
    const sheet = await openExport(page)
    await sheet.getByRole('radio', { name: 'Quadros' }).click()
    await sheet.getByLabel('Quais quadros').selectOption('points')
    await sheet.getByLabel('Momentos').fill('0:00,5 0:02,5')
    await sheet.getByRole('radio', { name: 'PNG' }).click()
    const frames = Object.values(unzip((await finishExport(page, sheet, 'Quadros prontos')).bytes))
    expect(frames).toHaveLength(2)
    const colors = await Promise.all(frames.map((bytes) => imageColor(page, bytes, 160, 120)))
    expect(colors.toSorted()).toEqual(['green', 'yellow']) // 1,5 s e 3,5 s do original
  })

  test('capa no ponto da linha, em PNG, nas medidas do vídeo', async ({ page }) => {
    await openWithDecoding(page)
    await load(page)
    await lineAt(page, 2, 5)
    const sheet = await openExport(page)
    await sheet.getByRole('radio', { name: 'Capa' }).click()
    await expect(sheet.getByRole('textbox', { name: 'Momento' })).toHaveValue('0:02,50')
    await sheet.getByRole('radio', { name: 'PNG' }).click()
    const result = await finishExport(page, sheet, 'Capa pronta')
    expect(result.name).toBe('segundos-miniatura.png')
    expect(pngSize(result.bytes)).toEqual({ width: 320, height: 240 })
    expect(await imageColor(page, result.bytes, 160, 120)).toBe('blue')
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
    for (const name of ['Edição', 'Velocidade', 'Áudio', 'Texto e legendas', 'Efeitos', 'Enquadramento']) {
      await openPanel(page, name)
      const group = panel(page, name)
      if (name === 'Edição') {
        await (await reveal(group.getByRole('switch', { name: 'Ao contrário' }))).check()
        await (await reveal(group.getByLabel('Dividir em partes'))).selectOption('every')
        await chooseBy(page, await reveal(group.getByRole('button', { name: 'Adicionar vídeos' })), videoFixture('segundos.webm'))
        await expect((await reveal(group.getByRole('list', { name: 'Vídeos na edição' }))).getByRole('listitem')).toHaveCount(2, { timeout: OPEN_TIMEOUT })
      }
      if (name === 'Velocidade') await (await reveal(group.getByRole('radio', { name: 'Segmento selecionado' }))).click()
      if (name === 'Áudio') await (await reveal(group.getByRole('button', { name: 'Silenciar a parte selecionada' }))).click()
      if (name === 'Texto e legendas') {
        await chooseBy(page, await reveal(group.getByRole('button', { name: 'Adicionar imagem' })), fixture('quadrantes.png'))
        await expect(await reveal(group.getByRole('slider', { name: 'Tamanho da imagem' }))).toBeVisible()
        await chooseBy(page, await reveal(group.getByRole('button', { name: 'Escolher SRT ou VTT' })), SRT)
        await expect(await reveal(group.getByText('2 legendas'))).toBeVisible()
        await (await reveal(group.getByRole('switch', { name: 'Adicionar marca d’água de texto' }))).check()
      }
      if (name === 'Efeitos') await (await reveal(group.getByRole('radio', { name: 'Vívido', exact: true }))).click()
      if (name === 'Enquadramento') {
        await group.getByRole('button', { name: 'Girar à direita' }).click()
        await (await reveal(group.getByRole('radio', { name: '1:1' }))).click()
        await check('Recorte e giro')
        await openFrameTab(page, 'Proporção')
        await (await reveal(group.getByRole('radio', { name: '9:16' }))).click()
        await (await reveal(group.getByRole('radio', { name: 'Cor', exact: true }))).click()
        await check('Proporção')
        await openFrameTab(page, 'Zoom')
        await group.getByRole('button', { name: 'Adicionar zoom neste ponto' }).click()
      }
      await check(name)
    }
    await showPieces(page)
    await button(page, 'Adicionar texto').click()
    await expect(await reveal(page.getByRole('textbox', { name: 'Texto', exact: true }))).toBeFocused()
    await check('texto aberto')
    const sheet = await openExport(page)
    await check('exportar')
    await sheet.getByRole('radio', { name: 'Quadros' }).click()
    await check('exportar quadros')
    await sheet.getByRole('radio', { name: 'Capa' }).click()
    await check('exportar a capa')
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
