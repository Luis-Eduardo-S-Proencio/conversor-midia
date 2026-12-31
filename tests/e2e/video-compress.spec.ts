import { readFile } from 'node:fs/promises'
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input } from 'mediabunny'
import { expect, test, type Page } from '@playwright/test'
import { button, download, expectNoAxeViolations, fileInput } from './image-tool.ts'
import { errorsOf, watchErrors } from './kit-tool.ts'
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

// Comprimir vídeo, com os modos Nível, Até X MB, Resolução (era Mudar resolução) e Avançado (era FPS e bitrate).
// Vídeos de teste (tests/fixtures/videos): "detalhado.mp4" (976 × 736, 1 s, com som) tem os quadrantes vermelho,
// verde, azul e amarelo com textura, em qualidade alta: comprimir reduz bastante. "ja-comprimido.mp4" tem textura
// numa taxa baixa: no nível Leve, o resultado não fica menor e o original é mantido. "quadrantes.webm" (640 × 480,
// 1 s, com som) e "quadrantes.mkv" (320 × 240, H.264 e AAC, com título e localização) têm os quadrantes;
// "segundos.mp4" (320 × 240, 4 s a 30 quadros por segundo) troca de cor a cada segundo.
const KEPT_ORIGINAL = 'A versão comprimida não ficou menor que o original, por isso o arquivo original foi mantido, sem alterações.'

/** Comprimir refaz o vídeo: com vários navegadores testando ao mesmo tempo, leva mais que o padrão de 5 s. */
const PROCESS_TIMEOUT = 30_000

async function openTool(page: Page, path = '/videos/comprimir') {
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: 'Comprimir vídeo' })).toBeVisible()
}

/** Comprimir sempre recodifica: onde não há decodificador de vídeo, o teste se pula com o motivo. */
async function openWithDecoding(page: Page, path?: string) {
  await openTool(page, path)
  test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
}

const UNAVAILABLE = /Compressão indisponível neste navegador/
const NO_SIZE_CONTROL = 'este motor refaz o vídeo sem respeitar a taxa pedida (ex.: H.264 do Firefox do Playwright): a página explica e não oferece comprimir'

const radio = (page: Page, label: string) => page.getByRole('radio', { name: label, exact: true })
const chooseMode = (page: Page, label: 'Nível' | 'Até X MB' | 'Resolução' | 'Avançado') => page.getByRole('radiogroup', { name: 'Modo' }).getByRole('radio', { name: label }).click()

/** Abre o vídeo: aparecem os níveis ou, onde não dá para comprimir, o aviso. */
async function load(page: Page, name: string) {
  await fileInput(page).setInputFiles(videoFixture(name))
  await expect(page.getByRole('radiogroup', { name: 'Nível' }).or(page.getByText(UNAVAILABLE))).toBeVisible({ timeout: OPEN_TIMEOUT })
}

/** Abre o vídeo e pula o teste onde o navegador não controla o tamanho ao refazer o vídeo. */
async function loadCompressible(page: Page, name: string) {
  await load(page, name)
  test.skip(await page.getByText(UNAVAILABLE).isVisible(), NO_SIZE_CONTROL)
}

const finalResolution = (page: Page) => page.getByRole('definition').filter({ hasText: '×' })
/** O valor de um termo das medidas ("Atual", "Resolução final"). */
const detail = (page: Page, term: string) => page.getByRole('term').filter({ hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::dd')

/** Quantos quadros e quanto dura o vídeo baixado (os quadros por segundo do modo Avançado). */
async function countFrames(bytes: Uint8Array) {
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error('sem faixa de vídeo')
    let packets = 0
    for await (const packet of new EncodedPacketSink(track).packets()) if (packet) packets += 1
    return { packets, duration: await input.computeDuration() }
  } finally {
    input.dispose()
  }
}

test.describe('Comprimir vídeo: Nível e Até X MB', () => {
  test('outro tamanho: o arquivo fica abaixo dos MB pedidos; valor inválido é explicado', async ({ page }) => {
    await openWithDecoding(page)
    await loadCompressible(page, 'detalhado.mp4')
    await chooseMode(page, 'Até X MB')
    await page.getByRole('radiogroup', { name: 'Para enviar por' }).getByRole('radio', { name: 'Outro tamanho' }).click()
    const field = page.getByRole('textbox', { name: 'Tamanho máximo (MB)' })
    await expect(button(page, 'Comprimir')).toBeDisabled()
    await field.fill('abc')
    await expect(page.getByText('Informe um tamanho entre 0,1 e 1024 MB.')).toBeVisible()
    await expect(button(page, 'Comprimir')).toBeDisabled()
    await field.fill('0,2')
    await expectNoAxeViolations(page)
    await button(page, 'Comprimir').click()
    await expect(page.getByRole('heading', { name: 'Vídeo comprimido' })).toBeVisible({ timeout: PROCESS_TIMEOUT })
    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.bytes.length).toBeLessThanOrEqual(0.2 * 1024 * 1024)
    expect(result.bytes.length).toBeGreaterThan(20_000)
  })

  test('para enviar por e-mail: abaixo de 20 MB, com o limite à vista', async ({ page }) => {
    await openWithDecoding(page)
    await loadCompressible(page, 'detalhado.mp4')
    await chooseMode(page, 'Até X MB')
    await page.getByRole('radiogroup', { name: 'Para enviar por' }).getByRole('radio', { name: 'E-mail' }).click()
    await expect(detail(page, 'Limite')).toHaveText('20 MB')
    await button(page, 'Comprimir').click()
    await expect(page.getByRole('heading', { name: 'Vídeo comprimido' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
  })

  test('Forte: menos resolução, arquivo bem menor, cores no lugar, som mantido e sem enviar nada', async ({ page, baseURL }) => {
    const requests = trackOutgoingRequests(page, baseURL)
    await openWithDecoding(page)
    await loadCompressible(page, 'detalhado.mp4')
    await expect(page.getByRole('radio', { name: 'Média' })).toBeChecked()
    await expect(finalResolution(page)).toHaveText('976 × 736') // Média vai até 1080p: este já cabe
    await page.getByRole('radio', { name: 'Forte' }).click()
    await expect(finalResolution(page)).toHaveText('954 × 720')
    await expect(page.getByText(/^\d+ KB · −\d+%$/)).toBeVisible() // tamanho estimado, menor que o original
    await button(page, 'Comprimir').click()

    await expect(page.getByRole('heading', { name: 'Vídeo comprimido' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
    await expect(page.getByRole('status')).toHaveText('Vídeo comprimido. Pronto para baixar.')
    const original = await readFile(videoFixture('detalhado.mp4'))
    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('detalhado-comprimido.mp4')
    expectVideoFormat(result.bytes, 'mp4')
    expect(result.bytes.length).toBeLessThan(original.length / 2)
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac', width: 954, height: 720 })
    expect(probe.duration).toBeCloseTo(1, 1)
    const colors = await frameColors(page, result.bytes, 0.5, [
      [240, 180],
      [715, 180],
      [240, 540],
      [715, 540],
    ])
    expect(colors).toEqual(['red', 'green', 'blue', 'yellow'])
    expect(requests).toEqual([])
  })

  test('vídeo já comprimido: avisa antes e, se não ficar menor, entrega o original intacto', async ({ page }) => {
    await openWithDecoding(page)
    await loadCompressible(page, 'ja-comprimido.mp4')
    await page.getByRole('radio', { name: 'Leve' }).click()
    await expect(page.getByText(/Neste nível, o tamanho quase não diminui/)).toBeVisible()
    // O original é o pior caso: a estimativa não promete um arquivo maior que ele (era "+124%").
    await expect(page.getByText('Tamanho estimado').locator('..')).toContainText('sem redução')
    await button(page, 'Comprimir').click()

    await expect(page.getByRole('heading', { name: 'Vídeo comprimido' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
    // Texto exato: o anúncio para leitor de tela repete a observação dentro de uma frase maior.
    await expect(page.getByText(KEPT_ORIGINAL, { exact: true })).toBeVisible()
    await expect(page.getByRole('status')).toHaveText(`${KEPT_ORIGINAL} Pronto para baixar.`)
    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('ja-comprimido.mp4')
    expect(Buffer.from(result.bytes).equals(await readFile(videoFixture('ja-comprimido.mp4')))).toBe(true)
  })

  test('cancelar no meio volta às opções, sem resultado', async ({ page }) => {
    await openWithDecoding(page)
    await loadCompressible(page, 'longo.mp4') // 30 s: dá tempo de cancelar
    await button(page, 'Comprimir').click()
    await expect(page.getByRole('progressbar', { name: 'Comprimindo o vídeo' })).toBeVisible()
    await button(page, 'Cancelar').click()
    await expect(page.getByRole('status')).toHaveText('Compressão cancelada.')
    await expect(button(page, 'Comprimir')).toBeEnabled()
    await expect(page.getByRole('heading', { name: 'Vídeo comprimido' })).toHaveCount(0)
  })

  test('navegador que ignora a taxa ao refazer o vídeo: explica, não oferece comprimir e aponta os modos que funcionam', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'detalhado.mp4')
    test.skip(!(await page.getByText(UNAVAILABLE).isVisible()), 'este motor respeita a taxa pedida')
    await expect(page.getByText(/Este navegador recodifica o vídeo sem controlar o tamanho do arquivo/)).toBeVisible()
    await expect(page.getByText(/Neste navegador, ainda é possível alterar a resolução ou a taxa de quadros, nos modos Resolução e Avançado\./)).toBeVisible()
    await expect(button(page, 'Comprimir')).toBeDisabled()
    await chooseMode(page, 'Até X MB')
    await expect(button(page, 'Comprimir')).toBeDisabled()
    await chooseMode(page, 'Resolução')
    await expect(button(page, 'Alterar resolução')).toBeEnabled()

    // No Avançado, a taxa escolhida vem com o aviso de que este navegador não a respeita.
    await chooseMode(page, 'Avançado')
    await page.getByRole('switch', { name: 'Escolher a taxa de bits' }).check()
    await expect(page.getByText(/^Este navegador recodifica o vídeo sem respeitar a taxa definida/)).toBeVisible()
  })

  test('sem decodificador de vídeo, a página explica que não dá para refazer o vídeo neste navegador, em cada modo', async ({ page }) => {
    await openTool(page)
    test.skip(await canDecodeVideo(page), 'este motor decodifica vídeo')
    await fileInput(page).setInputFiles(videoFixture('detalhado.mp4'))
    await expect(page.getByText(/A compressão exige recodificar o vídeo, e este navegador não processa vídeos H\.264/)).toBeVisible({
      timeout: OPEN_TIMEOUT,
    })
    await expect(button(page, 'Comprimir')).toBeDisabled()
    await chooseMode(page, 'Resolução')
    await expect(page.getByText(/A alteração de resolução exige recodificar o vídeo, e este navegador não processa vídeos H\.264/)).toBeVisible()
    await expect(button(page, 'Alterar resolução')).toBeDisabled()
    await chooseMode(page, 'Avançado')
    await expect(page.getByText(/A alteração da taxa de quadros e da taxa de bits exige recodificar o vídeo/)).toBeVisible()
    await expect(button(page, 'Aplicar')).toBeDisabled()
  })
})

test.describe('Comprimir vídeo: Resolução (era Mudar resolução)', () => {
  const ONLY_DOWNSCALE = /^Só é possível reduzir a resolução\. Aumentá-la não melhora a qualidade/
  const resolutions = (page: Page) => page.getByRole('radiogroup', { name: 'Resolução', exact: true })

  /** Abre pelo endereço antigo do Mudar resolução, que leva ao modo. */
  async function openResolution(page: Page) {
    await openWithDecoding(page, '/videos/resolucao')
    await expect(page).toHaveURL(/\/videos\/comprimir\?modo=resolucao$/)
  }

  /** Abre o vídeo: aparecem as resoluções ou o aviso. */
  async function loadResolution(page: Page, name: string) {
    await fileInput(page).setInputFiles(videoFixture(name))
    await expect(resolutions(page).or(page.getByRole('alert'))).toBeVisible({ timeout: OPEN_TIMEOUT })
  }

  async function resize(page: Page) {
    await button(page, 'Alterar resolução').click()
    await expect(page.getByRole('heading', { name: 'Vídeo redimensionado' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
  }

  test('MP4 para 720p: medidas certas, sem distorcer, com som, e sem enviar nada', async ({ page, baseURL }) => {
    const requests = trackOutgoingRequests(page, baseURL)
    await openResolution(page)
    await loadResolution(page, 'detalhado.mp4')
    await expect(page.getByRole('radiogroup', { name: 'Modo' }).getByRole('radio', { name: 'Resolução' })).toBeChecked()
    await expect(radio(page, '720p')).toBeChecked() // a maior abaixo da do vídeo (736 no lado menor)
    await expect(detail(page, 'Atual')).toHaveText('976 × 736')
    await expect(detail(page, 'Resolução final')).toHaveText('954 × 720')
    await resize(page)

    await expect(page.getByRole('status')).toHaveText('Vídeo redimensionado. Pronto para baixar.')
    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('detalhado-720p.mp4')
    expectVideoFormat(result.bytes, 'mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac', width: 954, height: 720 })
    expect(probe.duration).toBeCloseTo(1, 1)
    const colors = await frameColors(page, result.bytes, 0.5, [
      [240, 180],
      [715, 180],
      [240, 540],
      [715, 540],
    ])
    expect(colors).toEqual(['red', 'green', 'blue', 'yellow'])
    expect(requests).toEqual([])
  })

  test('não dá para aumentar: resoluções iguais ou maiores ficam desligadas, com a explicação', async ({ page }) => {
    await openResolution(page)
    await loadResolution(page, 'detalhado.mp4')
    await expect(radio(page, '1080p')).toBeDisabled()
    await expect(page.getByText(ONLY_DOWNSCALE)).toBeVisible()
    await radio(page, '480p').click()
    await expect(detail(page, 'Resolução final')).toHaveText('636 × 480')

    await loadResolution(page, 'quadrantes.webm') // 640 × 480: 480p é igual, não menor
    await expect(radio(page, '480p')).toBeDisabled()
    await expect(radio(page, '720p')).toBeDisabled()
  })

  test('WEBM para 360p: sai em VP9, com as cores no lugar e o som', async ({ page }) => {
    await openResolution(page)
    await loadResolution(page, 'quadrantes.webm')
    await expect(radio(page, '360p')).toBeChecked()
    await expect(detail(page, 'Resolução final')).toHaveText('480 × 360')
    await resize(page)

    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('quadrantes-360p.webm')
    expectVideoFormat(result.bytes, 'webm')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'vp9', audioCodec: 'opus', width: 480, height: 360 })
    const colors = await frameColors(page, result.bytes, 0.5, [
      [120, 90],
      [360, 90],
      [120, 270],
      [360, 270],
    ])
    expect(colors).toEqual(['red', 'green', 'blue', 'yellow'])
  })

  test('a resolução escolhida continua no próximo vídeo quando é menor que a dele; senão, vale a maior possível', async ({ page }) => {
    await openResolution(page)
    await loadResolution(page, 'detalhado.mp4')
    await radio(page, '480p').click()
    // "Trocar vídeo": espera as opções do vídeo novo (no WEBM 640 × 480, o 480p fica desligado).
    await fileInput(page).setInputFiles(videoFixture('quadrantes.webm'))
    await expect(radio(page, '480p')).toBeDisabled({ timeout: OPEN_TIMEOUT })
    await expect(radio(page, '360p')).toBeChecked()
    await fileInput(page).setInputFiles(videoFixture('detalhado.mp4'))
    await expect(radio(page, '720p')).toBeEnabled({ timeout: OPEN_TIMEOUT })
    await expect(radio(page, '480p')).toBeChecked()
  })

  test('vídeo de resolução baixa: explica que só dá para diminuir e não oferece mudar', async ({ page }) => {
    await openResolution(page)
    await loadResolution(page, 'segundos.mp4') // 320 × 240
    await expect(page.getByRole('alert')).toContainText('Este vídeo já tem resolução baixa')
    await expect(page.getByRole('alert')).toContainText('O vídeo tem 320 × 240, e a menor resolução disponível é 360p. Só é possível reduzir a resolução')
    await expect(resolutions(page)).toHaveCount(0)
    await expect(button(page, 'Alterar resolução')).toBeDisabled()
  })

  test('teclado: as setas escolhem a resolução e Enter muda', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'teclado conferido no computador')
    await openResolution(page)
    await loadResolution(page, 'detalhado.mp4')
    await tabTo(page, radio(page, '720p'))
    await page.keyboard.press('ArrowRight')
    await expect(radio(page, '480p')).toBeChecked()
    await expect(radio(page, '480p')).toBeFocused()
    await tabTo(page, button(page, 'Alterar resolução'))
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Vídeo redimensionado' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
  })
})

test.describe('Comprimir vídeo: Avançado (era FPS e bitrate)', () => {
  /** Abre pelo endereço antigo do FPS e bitrate, que leva ao modo. */
  async function openAdvanced(page: Page) {
    await openWithDecoding(page, '/videos/fps')
    await expect(page).toHaveURL(/\/videos\/comprimir\?modo=avancado$/)
  }

  async function loadAdvanced(page: Page, name: string) {
    await fileInput(page).setInputFiles(videoFixture(name))
    await expect(page.getByLabel('Quadros por segundo')).toBeVisible({ timeout: OPEN_TIMEOUT })
  }

  test('15 quadros por segundo: o vídeo tem a metade dos quadros, a mesma duração e o som', async ({ page }) => {
    await openAdvanced(page)
    await loadAdvanced(page, 'segundos.mp4')
    await expect(page.getByText(/^Original: 30 quadros por segundo e [\d.]+ kbit\/s\.$/)).toBeVisible()
    await page.getByLabel('Quadros por segundo').selectOption('15')
    await button(page, 'Aplicar').click()
    await expect(page.getByRole('heading', { name: 'Vídeo recodificado' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
    await expect(detail(page, 'Quadros por segundo')).toHaveText('15')

    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('segundos-fps.mp4')
    expectVideoFormat(result.bytes, 'mp4')
    const info = await countFrames(result.bytes)
    expect(Math.abs(info.packets / info.duration - 15)).toBeLessThan(1.5)
    expect(info.duration).toBeCloseTo(4, 0)
    expect(await probeVideo(result.bytes)).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
  })

  test('"Manter" sem escolher a taxa não muda nada: o botão fica desligado, com o motivo', async ({ page }) => {
    await openAdvanced(page)
    await loadAdvanced(page, 'segundos.mp4')
    await page.getByLabel('Quadros por segundo').selectOption('0')
    await expect(page.getByText('Mude os quadros por segundo ou a taxa.')).toBeVisible()
    await expect(button(page, 'Aplicar')).toBeDisabled()
    await page.getByRole('switch', { name: 'Escolher a taxa de bits' }).check()
    await expect(page.getByRole('textbox', { name: 'Taxa do vídeo' }).or(page.getByRole('spinbutton', { name: 'Taxa do vídeo' }))).toBeVisible()
    await expect(button(page, 'Aplicar')).toBeEnabled()
  })

  test('cancelar no meio volta às opções, sem resultado', async ({ page }) => {
    await openAdvanced(page)
    await loadAdvanced(page, 'longo.mp4') // 30 s: dá tempo de cancelar
    await button(page, 'Aplicar').click()
    await expect(page.getByRole('progressbar', { name: 'Recodificando o vídeo' })).toBeVisible()
    await button(page, 'Cancelar').click()
    await expect(page.getByRole('status')).toHaveText('Processamento cancelado.')
    await expect(button(page, 'Aplicar')).toBeEnabled()
    await expect(page.getByRole('heading', { name: 'Vídeo recodificado' })).toHaveCount(0)
  })

  // Cada navegador descreve o defeito com outras palavras: a mensagem não pode depender delas.
  test('vídeo danificado no meio: diz que o arquivo está danificado', async ({ page }) => {
    await openAdvanced(page)
    test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
    const buffer = await readFile(videoFixture('segundos.mp4'))
    buffer.fill(0x55, Math.floor(buffer.length * 0.4), Math.floor(buffer.length * 0.6))
    await fileInput(page).setInputFiles({ name: 'danificado.mp4', mimeType: 'video/mp4', buffer })
    await page.getByLabel('Quadros por segundo').selectOption('15', { timeout: OPEN_TIMEOUT })
    await button(page, 'Aplicar').click()
    await expect(page.getByRole('alert').filter({ hasText: 'Uma parte deste arquivo está danificada' })).toBeVisible({ timeout: PROCESS_TIMEOUT })
  })

  test('MKV: aceito, sai em MKV, sem metadados (título, localização)', async ({ page }) => {
    await openAdvanced(page)
    await loadAdvanced(page, 'quadrantes.mkv')
    await page.getByLabel('Quadros por segundo').selectOption('15')
    await button(page, 'Aplicar').click()
    await expect(page.getByRole('heading', { name: 'Vídeo recodificado' })).toBeFocused({ timeout: PROCESS_TIMEOUT })

    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('quadrantes-fps.mkv')
    expectVideoFormat(result.bytes, 'mkv')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ format: 'Matroska', videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
    expect(probe.tags).not.toHaveProperty('title')
    expect(Buffer.from(result.bytes).toString('latin1')).not.toContain('Viagem de teste')
  })
})

test.describe('Comprimir vídeo: arquivos, telas e acessibilidade', () => {
  test('arquivo que não é vídeo ou vazio: recusado com a explicação (MKV entre os aceitos)', async ({ page }) => {
    await openTool(page)
    await expect(page.getByText('MP4, MOV, WEBM ou MKV.', { exact: true })).toBeVisible()
    await fileInput(page).setInputFiles(videoFixture('texto.mp4'))
    // Texto exato: o anúncio para leitor de tela repete a mensagem dentro de uma frase maior.
    await expect(page.getByText('Não foi possível abrir o arquivo: ele pode estar danificado ou não ser um vídeo. Use MP4, MOV, WEBM ou MKV.', { exact: true })).toBeVisible({ timeout: OPEN_TIMEOUT })
    await fileInput(page).setInputFiles(videoFixture('vazio.mp4'))
    await expect(page.getByText('O arquivo está vazio.', { exact: true })).toBeVisible({ timeout: OPEN_TIMEOUT })
  })

  test('360, 768 e 1280 px: sem rolagem lateral, sem violações do axe e sem erros no console, em cada modo', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'firefox', 'webkit'].includes(testInfo.project.name), 'as três larguras em cada motor (no Chromium, uma vez)')
    watchErrors(page)
    await openTool(page)
    await load(page, 'detalhado.mp4')
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      for (const mode of ['Nível', 'Até X MB', 'Resolução', 'Avançado'] as const) {
        await chooseMode(page, mode)
        // Espera o indicador do "Modo" terminar de deslizar: logo depois de mudar a largura, ele passa da borda por um instante.
        await expect.poll(() => horizontalOverflow(page), { message: `${mode}, ${width} px` }).toBe(0)
        // O axe em todos os modos no computador; nas larguras menores, no modo com mais campos.
        if (width === 1280 || mode === 'Avançado') await expectNoAxeViolations(page)
      }
    }
    expect(errorsOf(page)).toEqual([])
  })

  test('estados sem violações automáticas de acessibilidade nem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'mobile'].includes(testInfo.project.name), 'o axe independe do motor: conferido no Chromium em duas larguras')
    await openTool(page)
    await expectNoAxeViolations(page) // seleção do vídeo
    await loadCompressible(page, 'ja-comprimido.mp4')
    await page.getByRole('radio', { name: 'Leve' }).click()
    await expect(page.getByText(/Neste nível, o tamanho quase não diminui/)).toBeVisible()
    await expectNoAxeViolations(page) // player, níveis, estimativa e aviso
    expect(await horizontalOverflow(page)).toBe(0)

    await button(page, 'Comprimir').click()
    await expect(page.getByRole('heading', { name: 'Vídeo comprimido' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
    await expectNoAxeViolations(page) // resultado, com a observação
    expect(await horizontalOverflow(page)).toBe(0)

    await chooseModeAfterResult(page, 'Resolução')
    await fileInput(page).setInputFiles(videoFixture('segundos.mp4'))
    await expect(page.getByRole('alert')).toContainText('Este vídeo já tem resolução baixa', { timeout: OPEN_TIMEOUT })
    await expectNoAxeViolations(page) // aviso de resolução baixa
  })

  test('celular a 320 px: sem rolagem lateral e alvos de toque de 44 px', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'reflow e toque conferidos no celular')
    await page.setViewportSize({ width: 320, height: 700 })
    await openTool(page)
    await load(page, 'detalhado.mp4')
    for (const mode of ['Nível', 'Até X MB', 'Resolução', 'Avançado'] as const) {
      await chooseMode(page, mode)
      expect(await horizontalOverflow(page), mode).toBe(0)
      expect(await smallTouchTargets(page), mode).toEqual([])
    }
  })
})

/** Do resultado, "Alterar opções" volta às opções; lá, troca o modo. */
async function chooseModeAfterResult(page: Page, mode: 'Resolução') {
  await button(page, 'Alterar opções').click()
  await chooseMode(page, mode)
}
