import { expect, test, type Page } from '@playwright/test'
import { button, download, expectNoAxeViolations, fileInput, sideBySide } from './image-tool.ts'
import { errorsOf, watchErrors } from './kit-tool.ts'
import {
  OPEN_TIMEOUT,
  UNSUPPORTED_DECODING,
  audioSignature,
  canDecodeVideo,
  canPlayMedia,
  expectVideoFormat,
  frameColors,
  horizontalOverflow,
  probeAudio,
  probeVideo,
  smallTouchTargets,
  tabTo,
  trackCspViolations,
  trackOutgoingRequests,
  videoFixture,
} from './video-tool.ts'

// Converter vídeo, com as saídas "Vídeo" e "Apenas áudio" (era o Extrair áudio).
// Vídeos de teste (tests/fixtures/videos): "com-som.mov" (160 × 120, H.264 e AAC, com título e localização), "som-pcm.mov"
// (H.264 com som PCM de câmera), "segundos.mp4" (4 s, uma cor por segundo, H.264 e AAC, tom de 440 Hz), "segundos.webm"
// (4 s, VP9 e Opus), "quadrantes.webm" (640 × 480, 1 s, VP9 e Opus), "quadrantes.mkv" (320 × 240, H.264 e AAC, com
// título e localização) e "girado.mp4" (sem som). Os pacotes copiados byte a byte e o tom do som são conferidos nos
// testes do Worker; aqui, o fluxo da página e o arquivo baixado. HEVC (iPhone) não existe nos navegadores de teste: a
// escolha "compatível" ou "rápido" é conferida no teste do painel (ConvertOptions.test.tsx) e no aparelho.

/** Refazer o vídeo ou o som: com vários navegadores testando ao mesmo tempo, leva mais que o padrão de 5 s. */
const PROCESS_TIMEOUT = 30_000

async function openTool(page: Page, path = '/videos/converter', heading = 'Converter vídeo') {
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
}

/** Refazer o vídeo exige decodificador: onde não há, o teste se pula com o motivo. */
async function openWithDecoding(page: Page) {
  await openTool(page)
  test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
}

const targets = (page: Page) => page.getByRole('radiogroup', { name: 'Formato de saída' })
const radio = (page: Page, label: string) => page.getByRole('radio', { name: label, exact: true })
/** Detalhe das opções ("Vídeo", "Som"): o que é copiado e o que é refeito. */
const detail = (page: Page, term: string) =>
  page
    .getByRole('term')
    .filter({ hasText: new RegExp(`^${term}$`) })
    .first()
    .locator('xpath=following-sibling::dd')

/** Abre o vídeo: aparecem os formatos ou o aviso. */
async function load(page: Page, name: string) {
  await fileInput(page).setInputFiles(videoFixture(name))
  await expect(targets(page).or(page.getByRole('alert'))).toBeVisible({ timeout: OPEN_TIMEOUT })
}

/** Escolhe um formato; onde este navegador não consegue gerá-lo, o teste se pula com o motivo. */
async function chooseTarget(page: Page, label: 'MP4' | 'MOV' | 'WEBM' | 'MKV') {
  const option = radio(page, label)
  test.skip(!(await option.isVisible()) || (await option.isDisabled()), `este motor não consegue gerar ${label} a partir deste vídeo (a página explica)`)
  await option.click()
}

async function convert(page: Page) {
  await button(page, 'Converter').click()
  await expect(page.getByRole('heading', { name: 'Vídeo convertido' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
}

test.describe('Converter vídeo: saída Vídeo', () => {
  test('MOV para MP4: só troca o formato, copiando, com o mesmo nome, sem metadados e sem enviar nada', async ({ page, baseURL }) => {
    const requests = trackOutgoingRequests(page, baseURL)
    await openTool(page)
    await load(page, 'com-som.mov')
    await expect(radio(page, 'Vídeo')).toBeChecked()
    await expect(radio(page, 'MP4')).toBeChecked()
    await expect(radio(page, 'WEBM')).toBeVisible()
    await expect(radio(page, 'MKV')).toBeVisible()
    await expect(radio(page, 'MOV')).toHaveCount(0) // o formato do próprio vídeo não é oferecido
    await expect(page.getByText(/^Apenas o formato do arquivo muda: a conversão é rápida, mesmo em arquivos longos/)).toBeVisible()
    await expect(detail(page, 'Vídeo')).toHaveText('Copiado sem perda de qualidade')
    await expect(detail(page, 'Áudio')).toHaveText('Copiado sem perda de qualidade')
    await convert(page)

    await expect(page.getByRole('status')).toHaveText('Vídeo convertido. Pronto para baixar.')
    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('com-som.mp4')
    expectVideoFormat(result.bytes, 'mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac', width: 160, height: 120 })
    expect(probe.tags).not.toHaveProperty('title')
    expect(JSON.stringify(probe.tags)).not.toContain('12.3456')
    expect(requests).toEqual([])
  })

  test('MP4 para WEBM: refeito em VP9 e Opus, com as cores no lugar', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'segundos.mp4')
    await chooseTarget(page, 'WEBM')
    await expect(page.getByText(/^O vídeo será recodificado, o que pode levar alguns minutos em arquivos longos.*iPhones e Macs mais antigos podem não reproduzir WEBM/)).toBeVisible()
    await expect(detail(page, 'Vídeo')).toHaveText('Recodificado em VP9')
    // Perto da taxa do som original (cerca de 96 kbit/s), não nos 192 padrão: o arquivo não cresce à toa.
    await expect(detail(page, 'Áudio')).toHaveText(/^Recodificado em Opus a (96|128) kbit\/s$/)
    await convert(page)

    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('segundos.webm')
    expectVideoFormat(result.bytes, 'webm')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'vp9', audioCodec: 'opus', width: 320, height: 240 })
    expect(probe.duration).toBeCloseTo(4, 1)
    expect(await frameColors(page, result.bytes, 0.5, [[160, 120]])).toEqual(['red'])
    expect(await frameColors(page, result.bytes, 2.5, [[160, 120]])).toEqual(['blue'])
  })

  test('WEBM para MP4: refeito em H.264 e AAC, que tocam em todo lugar', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'quadrantes.webm')
    await chooseTarget(page, 'MP4')
    await expect(detail(page, 'Vídeo')).toHaveText('Recodificado em H.264')
    await expect(detail(page, 'Áudio')).toHaveText(/^Recodificado em AAC a (96|128|160|192) kbit\/s$/)
    await convert(page)

    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('quadrantes.mp4')
    expectVideoFormat(result.bytes, 'mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac', width: 640, height: 480 })
    const colors = await frameColors(page, result.bytes, 0.5, [
      [160, 120],
      [480, 120],
      [160, 360],
      [480, 360],
    ])
    expect(colors).toEqual(['red', 'green', 'blue', 'yellow'])
  })

  test('som PCM de câmera para MP4: a imagem é copiada e só o som é refeito em AAC', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'som-pcm.mov')
    await chooseTarget(page, 'MP4')
    await expect(page.getByText(/^O vídeo é copiado e apenas o áudio é recodificado/)).toBeVisible()
    await expect(detail(page, 'Vídeo')).toHaveText('Copiado sem perda de qualidade')
    await expect(detail(page, 'Áudio')).toHaveText('Recodificado em AAC a 192 kbit/s')
    await convert(page)

    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('som-pcm.mp4')
    expect(await probeVideo(result.bytes)).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac' })
  })

  test('navegador que não gera AAC (Firefox): MP4 e MOV ficam indisponíveis quando o som precisa ser refeito, com explicação', async ({
    page,
  }) => {
    await openWithDecoding(page)
    await load(page, 'som-pcm.mov')
    test.skip(await radio(page, 'MP4').isEnabled(), 'este motor gera AAC')
    await expect(radio(page, 'MP4')).toBeDisabled()
    await expect(page.getByText(/^MP4 indisponível: seria necessário recodificar o áudio em AAC, e este navegador não oferece esse codificador/)).toBeVisible()
    await expect(radio(page, 'WEBM')).toBeChecked() // o WEBM (VP9 e Opus) continua

    // WEBM com som: MP4 e MOV precisariam de AAC; o MKV copia o VP9 e o Opus.
    await load(page, 'quadrantes.webm')
    await expect(radio(page, 'MP4')).toBeDisabled()
    await expect(radio(page, 'MOV')).toBeDisabled()
    await expect(page.getByText(/^MOV indisponível: seria necessário recodificar o áudio em AAC/)).toBeVisible()
    await expect(radio(page, 'MKV')).toBeChecked()
    await convert(page)
    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('quadrantes.mkv')
    expect(await probeVideo(result.bytes)).toMatchObject({ format: 'Matroska', videoCodec: 'vp9', audioCodec: 'opus' })
  })

  test('navegador que não refaz vídeo nem som (WebKit do Windows): explica os motivos e ainda converte para MKV, copiando', async ({ page }) => {
    await openTool(page)
    test.skip(await canDecodeVideo(page), 'este motor refaz vídeo')
    await load(page, 'som-pcm.mov')
    await expect(radio(page, 'MP4')).toBeDisabled()
    await expect(radio(page, 'WEBM')).toBeDisabled()
    await expect(page.getByText('MP4 indisponível: seria necessário recodificar o áudio em AAC, e este navegador não oferece esse codificador. Use o Chrome, o Edge ou o Safari.')).toBeVisible()
    await expect(page.getByText('WEBM indisponível: seria necessário recodificar o vídeo em VP9, e este navegador não processa vídeos H.264. Use o Chrome, o Edge ou o Safari.')).toBeVisible()
    // O MKV comporta o H.264 e o som PCM: só troca o formato, sem refazer nada.
    await expect(radio(page, 'MKV')).toBeChecked()
    await convert(page)
    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('som-pcm.mkv')
    expectVideoFormat(result.bytes, 'mkv')
    expect(await probeVideo(result.bytes)).toMatchObject({ format: 'Matroska', videoCodec: 'avc', audioCodec: 'pcm-s16' })
  })

  test('o formato escolhido continua no próximo vídeo quando existe para ele', async ({ page }) => {
    await openTool(page)
    await load(page, 'segundos.mp4')
    await chooseTarget(page, 'WEBM')
    // "Trocar vídeo": espera as opções do vídeo novo (MOV não oferece MOV).
    await fileInput(page).setInputFiles(videoFixture('com-som.mov'))
    await expect(radio(page, 'MP4')).toBeVisible({ timeout: OPEN_TIMEOUT })
    await expect(radio(page, 'WEBM')).toBeChecked()
  })

  test('teclado: as setas escolhem o formato e Enter converte', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'teclado conferido no computador')
    await openTool(page)
    await load(page, 'segundos.mp4')
    await tabTo(page, radio(page, 'MOV'))
    await page.keyboard.press('ArrowRight')
    await expect(radio(page, 'WEBM')).toBeChecked()
    await page.keyboard.press('ArrowLeft')
    await expect(radio(page, 'MOV')).toBeFocused()
    await tabTo(page, button(page, 'Converter'))
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Vídeo convertido' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
  })
})

test.describe('Converter vídeo: MKV', () => {
  test('MP4 para MKV: só troca o formato, copiando, e avisa onde o MKV pode não abrir', async ({ page }) => {
    await openTool(page)
    await load(page, 'segundos.mp4')
    await chooseTarget(page, 'MKV')
    await expect(page.getByText(/^Apenas o formato do arquivo muda.*No iPhone e em muitos celulares, arquivos MKV só abrem em aplicativos como o VLC\.$/)).toBeVisible()
    await expect(detail(page, 'Vídeo')).toHaveText('Copiado sem perda de qualidade')
    await convert(page)

    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('segundos.mkv')
    expectVideoFormat(result.bytes, 'mkv')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ format: 'Matroska', videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
    expect(probe.duration).toBeCloseTo(4, 1)
  })

  test('MKV para MP4: aceito, copiado e sem metadados (título, localização)', async ({ page }) => {
    await openTool(page)
    await expect(page.getByText('MP4, MOV, WEBM ou MKV.', { exact: true })).toBeVisible()
    await load(page, 'quadrantes.mkv')
    await expect(radio(page, 'MKV')).toHaveCount(0) // o formato do próprio vídeo não é oferecido
    await expect(radio(page, 'MP4')).toBeChecked()
    await expect(detail(page, 'Vídeo')).toHaveText('Copiado sem perda de qualidade')
    await convert(page)

    const result = await download(page, button(page, 'Baixar vídeo'))
    expect(result.name).toBe('quadrantes.mp4')
    expectVideoFormat(result.bytes, 'mp4')
    const probe = await probeVideo(result.bytes)
    expect(probe).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
    expect(probe.tags).not.toHaveProperty('title')
    expect(Buffer.from(result.bytes).toString('latin1')).not.toContain('Viagem de teste')
  })
})

test.describe('Converter vídeo: saída Apenas áudio (era Extrair áudio)', () => {
  const formats = (page: Page) => page.getByRole('radiogroup', { name: 'Formato do áudio' })

  /** Abre pelo endereço antigo do Extrair áudio, que leva à saída "Apenas áudio". */
  async function openAudio(page: Page) {
    await openTool(page, '/videos/extrair-audio', 'Extrair áudio')
    await expect(page).toHaveURL(/\/videos\/converter\?saida=som$/)
  }

  /** Abre o vídeo: aparecem os formatos do áudio ou, sem som, o aviso. */
  async function loadAudio(page: Page, name: string) {
    await fileInput(page).setInputFiles(videoFixture(name))
    await expect(formats(page).or(page.getByRole('alert'))).toBeVisible({ timeout: OPEN_TIMEOUT })
  }

  /** Escolhe um formato que precisa refazer o som; onde o navegador não consegue, o teste se pula com o motivo. */
  async function chooseReencoded(page: Page, label: 'M4A' | 'MP3') {
    const option = page.getByRole('radio', { name: label })
    test.skip(await option.isDisabled(), `este motor não consegue gerar ${label} a partir deste som (a página explica)`)
    await option.click()
  }

  async function extract(page: Page) {
    await button(page, 'Extrair áudio').click()
    await expect(page.getByRole('heading', { name: 'Áudio extraído' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
  }

  const UNPLAYABLE_AUDIO = 'Este navegador não consegue reproduzir este áudio. Baixe o arquivo para ouvir o resultado.'

  /** O player de som de "Como ficou" abre o arquivo gerado; num motor que não toca som, o aviso no lugar dele. */
  async function expectPlayableResult(page: Page, duration: number) {
    const player = page.locator('audio')
    if (!(await canPlayMedia(page))) {
      await expect(page.getByText(UNPLAYABLE_AUDIO)).toBeVisible()
      await expect(player).toHaveCount(0)
      return
    }
    await expect.poll(() => player.evaluate((audio: HTMLAudioElement) => audio.readyState)).toBeGreaterThanOrEqual(1)
    expect(await player.evaluate((audio: HTMLAudioElement) => audio.duration)).toBeCloseTo(duration, 0)
  }

  test('MP4: o som é copiado em M4A, dá para ouvir antes e o arquivo baixado é só som, sem enviar nada', async ({ page, baseURL }) => {
    const requests = trackOutgoingRequests(page, baseURL)
    await openAudio(page)
    await loadAudio(page, 'segundos.mp4')
    await expect(radio(page, 'Apenas áudio')).toBeChecked()
    await expect(page.getByRole('radio', { name: 'M4A' })).toBeChecked()
    await expect(page.getByRole('radio', { name: 'MP3' })).toBeVisible()
    await expect(page.getByText(/^Cópia exata do áudio original/)).toBeVisible()
    await extract(page)

    await expect(page.getByRole('status')).toHaveText('Áudio extraído. Pronto para baixar.')
    await expect(page.getByText('Copiado sem perda de qualidade')).toBeVisible()
    // O som não se compara ao vídeo de onde saiu: só o tamanho dele, sem "Antes" e "Depois".
    await expect(page.getByRole('term').filter({ hasText: 'Tamanho' })).toBeVisible()
    await expect(page.getByText('Antes', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('radio', { name: 'Resultado' })).toBeChecked()
    await expectPlayableResult(page, 4)
    // O original continua a um toque, para comparar.
    const plays = await canPlayMedia(page)
    await page.getByRole('radio', { name: 'Original' }).click()
    await expect(plays ? page.locator('video') : page.getByText('Este navegador não consegue exibir este vídeo.')).toBeVisible()
    await expect(page.locator('audio')).toHaveCount(0)
    // Lado a lado, o resultado já está à vista, e "Ouvir resultado" não aparece.
    if (sideBySide(page)) {
      await expect(button(page, 'Ouvir resultado')).toBeHidden()
      await page.getByRole('radio', { name: 'Resultado' }).click()
    } else await button(page, 'Ouvir resultado').click()
    await expect(plays ? page.locator('audio') : page.getByText(UNPLAYABLE_AUDIO)).toBeVisible()

    const result = await download(page, button(page, 'Baixar áudio'))
    expect(result.name).toBe('segundos-audio.m4a')
    expect(audioSignature(result.bytes)).toBe('m4a')
    const probe = await probeAudio(result.bytes)
    expect(probe).toMatchObject({ format: 'MP4', videoTracks: 0, audioTracks: 1, codec: 'aac' })
    expect(probe.duration).toBeCloseTo(4, 1)
    expect(requests).toEqual([])
  })

  test('MP3: refeito pelo codificador próprio, sem violar a CSP; mudar o formato descarta o resultado anterior', async ({ page, baseURL }) => {
    const violations = await trackCspViolations(page)
    // O codificador (WebAssembly) vem embutido no pacote carregado do próprio site: nada sai do aparelho.
    const requests = trackOutgoingRequests(page, baseURL)
    await openAudio(page)
    await loadAudio(page, 'segundos.mp4')
    await extract(page) // M4A primeiro
    await button(page, 'Alterar opções').click()
    await chooseReencoded(page, 'MP3')
    await expect(page.getByText(/^O áudio é recodificado em MP3 a 192 kbit\/s/)).toBeVisible()
    await extract(page)

    await expect(page.getByText('Recodificado a 192 kbit/s')).toBeVisible()
    await expectPlayableResult(page, 4)
    const result = await download(page, button(page, 'Baixar áudio'))
    expect(result.name).toBe('segundos-audio.mp3')
    expect(audioSignature(result.bytes)).toBe('mp3')
    const probe = await probeAudio(result.bytes)
    expect(probe).toMatchObject({ format: 'MP3', videoTracks: 0, codec: 'mp3' })
    expect(probe.duration).toBeCloseTo(4, 1)
    expect(violations).toEqual([])
    expect(requests).toEqual([])
  })

  test('o aviso de licença do LAME (gerador de MP3) está em Licenças de código aberto e o texto da licença abre', async ({ page, request }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'página estática: conferida uma vez')
    await page.goto('/sobre/licencas')
    const license = page.getByRole('link', { name: 'licença LGPL', exact: true })
    await expect(license).toHaveAttribute('href', '/licencas/lame-lgpl.txt')
    await expect(page.getByRole('link', { name: 'lame.sourceforge.io' })).toHaveAttribute('href', 'https://lame.sourceforge.io')
    const response = await request.get('/licencas/lame-lgpl.txt')
    expect(response.headers()['content-type']).toContain('text/plain')
    expect(await response.text()).toContain('GNU LIBRARY GENERAL PUBLIC LICENSE')
  })

  test('WEBM: o som Opus é copiado em WEBM', async ({ page }) => {
    await openAudio(page)
    await loadAudio(page, 'segundos.webm')
    await expect(page.getByRole('radio', { name: 'WEBM' })).toBeChecked()
    await expect(page.getByText(/iPhones mais antigos podem não reproduzir WEBM/)).toBeVisible()
    await extract(page)

    await expectPlayableResult(page, 4)
    const result = await download(page, button(page, 'Baixar áudio'))
    expect(result.name).toBe('segundos-audio.webm')
    expect(audioSignature(result.bytes)).toBe('webm')
    const probe = await probeAudio(result.bytes)
    expect(probe).toMatchObject({ format: 'WebM', videoTracks: 0, audioTracks: 1, codec: 'opus' })
    expect(probe.duration).toBeCloseTo(4, 1)
  })

  test('WEBM para M4A: o som é refeito em AAC', async ({ page }) => {
    await openAudio(page)
    await loadAudio(page, 'segundos.webm')
    await chooseReencoded(page, 'M4A')
    await expect(page.getByText(/^O áudio é recodificado em AAC/)).toBeVisible()
    await extract(page)

    const result = await download(page, button(page, 'Baixar áudio'))
    expect(result.name).toBe('segundos-audio.m4a')
    const probe = await probeAudio(result.bytes)
    expect(probe).toMatchObject({ format: 'MP4', videoTracks: 0, codec: 'aac' })
    expect(probe.duration).toBeCloseTo(4, 1)
  })

  test('MKV: o som AAC é copiado em M4A', async ({ page }) => {
    await openAudio(page)
    await loadAudio(page, 'quadrantes.mkv')
    await expect(page.getByRole('radio', { name: 'M4A' })).toBeChecked()
    await extract(page)

    const result = await download(page, button(page, 'Baixar áudio'))
    expect(result.name).toBe('quadrantes-audio.m4a')
    expect(await probeAudio(result.bytes)).toMatchObject({ format: 'MP4', videoTracks: 0, audioTracks: 1, codec: 'aac' })
  })

  test('navegador que não gera AAC (Firefox): M4A fica indisponível para WEBM, com explicação', async ({ page }) => {
    await openAudio(page)
    test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
    await loadAudio(page, 'segundos.webm')
    const m4a = page.getByRole('radio', { name: 'M4A' })
    test.skip(await m4a.isEnabled(), 'este motor gera AAC')
    await expect(m4a).toBeDisabled()
    await expect(page.getByText(/^M4A indisponível: este navegador não gera esse formato/)).toBeVisible()
    await expect(button(page, 'Extrair áudio')).toBeEnabled() // a cópia em WEBM continua
  })

  test('navegador que não lê som (WebKit do Windows): M4A e MP3 ficam indisponíveis, com explicação', async ({ page }) => {
    await openAudio(page)
    test.skip(await canDecodeVideo(page), 'este motor lê som')
    await loadAudio(page, 'segundos.webm')
    await expect(page.getByRole('radio', { name: 'M4A' })).toBeDisabled()
    await expect(page.getByRole('radio', { name: 'MP3' })).toBeDisabled()
    await expect(page.getByText('Este navegador não consegue decodificar o áudio deste vídeo, por isso M4A e MP3 ficam indisponíveis. Use o Chrome, o Edge ou o Safari.')).toBeVisible()
    await expect(page.getByRole('radio', { name: 'WEBM' })).toBeChecked()
    await expect(button(page, 'Extrair áudio')).toBeEnabled() // a cópia em WEBM continua
  })

  test('o formato escolhido continua no próximo vídeo quando existe para ele; senão, volta à cópia', async ({ page }) => {
    await openAudio(page)
    await loadAudio(page, 'segundos.mp4')
    await chooseReencoded(page, 'MP3')
    // "Trocar vídeo": espera as opções do vídeo novo (só o WEBM tem a cópia em WEBM).
    await fileInput(page).setInputFiles(videoFixture('segundos.webm'))
    await expect(page.getByRole('radio', { name: 'WEBM' })).toBeVisible({ timeout: OPEN_TIMEOUT })
    await expect(page.getByRole('radio', { name: 'MP3' })).toBeChecked()
    await page.getByRole('radio', { name: 'WEBM' }).click()
    // MP4 não tem WEBM: volta à cópia em M4A.
    await fileInput(page).setInputFiles(videoFixture('segundos.mp4'))
    await expect(page.getByRole('radio', { name: 'WEBM' })).toHaveCount(0)
    await expect(page.getByRole('radio', { name: 'M4A' })).toBeChecked({ timeout: OPEN_TIMEOUT })
  })

  test('vídeo sem som: a página explica e não oferece extrair', async ({ page }) => {
    await openAudio(page)
    await loadAudio(page, 'girado.mp4')
    await expect(page.getByRole('alert')).toContainText('Este vídeo não tem áudio')
    await expect(page.getByText('Não há áudio para extrair. Escolha um vídeo com áudio.')).toBeVisible()
    await expect(button(page, 'Extrair áudio')).toBeDisabled()
    // Na saída "Vídeo", o mesmo vídeo converte normalmente.
    await radio(page, 'Vídeo').click()
    await expect(targets(page)).toBeVisible()
    await expect(button(page, 'Converter')).toBeEnabled()
  })

  test('arquivo só de áudio é recusado com a explicação', async ({ page }) => {
    await openAudio(page)
    await fileInput(page).setInputFiles(videoFixture('so-audio.mp4'))
    // Texto exato: o anúncio para leitor de tela repete a mensagem dentro de uma frase maior.
    await expect(page.getByText('Não há vídeo neste arquivo. Escolha um vídeo MP4, MOV, WEBM ou MKV.', { exact: true })).toBeVisible({
      timeout: OPEN_TIMEOUT,
    })
  })

  test('da saída Vídeo para Apenas áudio, no mesmo vídeo: o resultado anterior sai e o som é extraído', async ({ page }) => {
    await openTool(page)
    await load(page, 'segundos.mp4')
    await chooseTarget(page, 'MOV')
    await convert(page)
    await button(page, 'Alterar opções').click()
    await radio(page, 'Apenas áudio').click()
    await expect(formats(page)).toBeVisible()
    await extract(page)
    const result = await download(page, button(page, 'Baixar áudio'))
    expect(result.name).toBe('segundos-audio.m4a')
  })

  test('o atalho "Extrair o áudio em MP3", antes de abrir o vídeo, já deixa tudo escolhido', async ({ page }) => {
    await openTool(page)
    await page.getByRole('group', { name: 'Extrair o áudio em' }).getByRole('button', { name: 'MP3' }).click()
    await loadAudio(page, 'segundos.mp4')
    await expect(radio(page, 'Apenas áudio')).toBeChecked()
    const mp3 = page.getByRole('radio', { name: 'MP3' })
    test.skip(await mp3.isDisabled(), 'este navegador não gera MP3')
    await expect(mp3).toBeChecked()
  })

  test('o atalho "Converter para", antes de abrir o vídeo, mostra todos os formatos e já deixa um escolhido', async ({ page }) => {
    await openTool(page)
    const shortcuts = page.getByRole('group', { name: 'Converter para' })
    await expect(shortcuts.getByRole('button')).toHaveText(['MP4', 'MOV', 'WEBM', 'MKV'])
    await page.getByRole('group', { name: 'Extrair o áudio em' }).getByRole('button', { name: 'MP3' }).click()
    await shortcuts.getByRole('button', { name: 'MKV' }).click()
    await expect(page.getByRole('group', { name: 'Extrair o áudio em' }).getByRole('button', { name: 'MP3' })).toHaveAttribute('aria-pressed', 'false')
    await load(page, 'segundos.mp4')
    await expect(radio(page, 'Vídeo')).toBeChecked()
    await expect(radio(page, 'MKV')).toBeChecked()
  })

  test('teclado: as setas escolhem o formato e Enter extrai', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'teclado conferido no computador')
    await openAudio(page)
    await loadAudio(page, 'segundos.mp4')
    await tabTo(page, page.getByRole('radio', { name: 'M4A' }))
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('radio', { name: 'MP3' })).toBeChecked()
    await expect(page.getByRole('radio', { name: 'MP3' })).toBeFocused()
    await tabTo(page, button(page, 'Extrair áudio'))
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Áudio extraído' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
  })

  test('estados sem violações automáticas de acessibilidade nem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'mobile'].includes(testInfo.project.name), 'o axe independe do motor: conferido no Chromium em duas larguras')
    await openAudio(page)
    await loadAudio(page, 'segundos.webm')
    await expectNoAxeViolations(page) // player e formatos
    expect(await horizontalOverflow(page)).toBe(0)

    await extract(page)
    await expectNoAxeViolations(page) // resultado, com o player de som
    expect(await horizontalOverflow(page)).toBe(0)

    await loadAudio(page, 'girado.mp4')
    await expectNoAxeViolations(page) // aviso de vídeo sem som
  })
})

test.describe('Converter vídeo: telas e acessibilidade', () => {
  test('arquivo que não é vídeo ou vazio: recusado com a explicação (MKV entre os aceitos)', async ({ page }) => {
    await openTool(page)
    await fileInput(page).setInputFiles(videoFixture('texto.mp4'))
    // Texto exato: o anúncio para leitor de tela repete a mensagem dentro de uma frase maior.
    await expect(page.getByText('Não foi possível abrir o arquivo: ele pode estar danificado ou não ser um vídeo. Use MP4, MOV, WEBM ou MKV.', { exact: true })).toBeVisible({ timeout: OPEN_TIMEOUT })
    await fileInput(page).setInputFiles(videoFixture('vazio.mp4'))
    await expect(page.getByText('O arquivo está vazio.', { exact: true })).toBeVisible({ timeout: OPEN_TIMEOUT })
  })

  test('cancelar no meio volta às opções, sem resultado', async ({ page }) => {
    await openWithDecoding(page)
    await load(page, 'longo.mp4') // 30 s, sem som: para WEBM, o vídeo é refeito e dá tempo de cancelar
    await chooseTarget(page, 'WEBM')
    await button(page, 'Converter').click()
    await expect(page.getByRole('progressbar', { name: 'Convertendo o vídeo' })).toBeVisible()
    await button(page, 'Cancelar').click()
    await expect(page.getByRole('status')).toHaveText('Conversão cancelada.')
    await expect(button(page, 'Converter')).toBeEnabled()
    await expect(page.getByRole('heading', { name: 'Vídeo convertido' })).toHaveCount(0)
  })

  test('360, 768 e 1280 px: sem rolagem lateral, sem violações do axe e sem erros no console, nas duas saídas', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'firefox', 'webkit'].includes(testInfo.project.name), 'as três larguras em cada motor (no Chromium, uma vez)')
    watchErrors(page)
    await openTool(page)
    await expectNoAxeViolations(page) // seleção do vídeo, com o atalho do som
    await load(page, 'som-pcm.mov')
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      for (const output of ['Vídeo', 'Apenas áudio'] as const) {
        await radio(page, output).click()
        // Espera o indicador da "Saída" terminar de deslizar: logo depois de mudar a largura, ele passa da borda por um instante.
        await expect.poll(() => horizontalOverflow(page), { message: `${output}, ${width} px` }).toBe(0)
        await expectNoAxeViolations(page)
      }
    }
    expect(errorsOf(page)).toEqual([])
  })

  test('estados sem violações automáticas de acessibilidade nem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'mobile'].includes(testInfo.project.name), 'o axe independe do motor: conferido no Chromium em duas larguras')
    await openTool(page)
    await expectNoAxeViolations(page) // seleção do vídeo
    await load(page, 'som-pcm.mov')
    await expectNoAxeViolations(page) // player, formatos e o que é copiado ou refeito
    expect(await horizontalOverflow(page)).toBe(0)

    await convert(page)
    await expectNoAxeViolations(page) // resultado
    expect(await horizontalOverflow(page)).toBe(0)
  })

  test('celular a 320 px: sem rolagem lateral e alvos de toque de 44 px, nas duas saídas', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'reflow e toque conferidos no celular')
    await page.setViewportSize({ width: 320, height: 700 })
    await openTool(page)
    expect(await smallTouchTargets(page)).toEqual([]) // atalho do som, na tela vazia
    await load(page, 'som-pcm.mov')
    expect(await horizontalOverflow(page)).toBe(0)
    expect(await smallTouchTargets(page)).toEqual([])
    await radio(page, 'Apenas áudio').click()
    await expect(page.getByRole('radiogroup', { name: 'Formato do áudio' })).toBeVisible()
    expect(await horizontalOverflow(page)).toBe(0)
    expect(await smallTouchTargets(page)).toEqual([])
    await button(page, 'Extrair áudio').click()
    await expect(page.getByRole('heading', { name: 'Áudio extraído' })).toBeFocused({ timeout: PROCESS_TIMEOUT })
    expect(await horizontalOverflow(page)).toBe(0)
    expect(await smallTouchTargets(page)).toEqual([])
  })
})
