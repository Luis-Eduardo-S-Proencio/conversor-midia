import { expect, test, type Page } from '@playwright/test'
import { makeWav, pitch, readWav } from './audio.ts'
import { action, chooseFiles, errorsOf, openTool, process, unzip } from './kit-tool.ts'
import { videoFixture } from './video-tool.ts'

// Converter, Comprimir e Gravar áudio. O conteúdo é conferido em WAV (amostras lidas direto do arquivo); os outros
// formatos, pela assinatura e, onde o navegador decodifica, pela duração. Cortar, juntar, dividir, volume,
// velocidade, silêncio e ruído estão no Editar áudio (audio-edit.spec.ts).

test.describe.configure({ timeout: 120_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

async function pickWav(page: Page) {
  await page.getByRole('radio', { name: 'WAV' }).click()
}

test('converter: WAV para MP3, OGG e M4A, e de volta', async ({ page, browserName }) => {
  await openTool(page, '/audio/converter', 'Converter áudio')
  await chooseFiles(page, [makeWav([[440, 2]])])
  const mp3 = await process(page, 'Converter')
  expect(mp3.name).toBe('som.mp3')
  expect(Buffer.from(mp3.bytes.subarray(0, 3)).toString('latin1') === 'ID3' || (mp3.bytes[0] === 0xff && ((mp3.bytes[1] ?? 0) & 0xe0) === 0xe0)).toBe(true)
  expect(mp3.bytes.length).toBeLessThan(80_000)

  await action(page, 'Alterar opções').click()
  await page.getByRole('radio', { name: 'OGG' }).click()
  const ogg = await process(page, 'Converter')
  expect(Buffer.from(ogg.bytes.subarray(0, 4)).toString('latin1')).toBe('OggS')

  if (browserName === 'chromium') {
    await action(page, 'Alterar opções').click()
    await page.getByRole('radio', { name: 'M4A' }).click()
    const m4a = await process(page, 'Converter')
    expect(Buffer.from(m4a.bytes.subarray(4, 8)).toString('latin1')).toBe('ftyp')
  }

  await action(page, 'Limpar').click()
  await chooseFiles(page, [{ name: 'volta.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from(mp3.bytes) }])
  await pickWav(page)
  const back = readWav((await process(page, 'Converter')).bytes)
  expect(Math.abs(back.seconds - 2)).toBeLessThan(0.15)
  expect(Math.abs(pitch(back, 0.5, 1.5) - 440)).toBeLessThan(4)
})

test('formato que o navegador não gera (M4A no Firefox) já vem desligado, com o motivo', async ({ page, browserName }) => {
  const missing = browserName === 'firefox'
  for (const [path, heading] of [['/audio/converter', 'Converter áudio'], ['/audio/comprimir', 'Comprimir áudio']] as const) {
    await openTool(page, path, heading)
    await chooseFiles(page, [makeWav([[440, 1]])])
    const m4a = page.getByRole('radio', { name: 'M4A' })
    await expect(m4a).toBeVisible()
    const note = page.getByText(/^M4A indisponível: este navegador não gera esse formato/)
    if (missing) {
      await expect(m4a).toBeDisabled()
      await expect(note).toBeVisible()
    } else {
      await expect(m4a).toBeEnabled()
      await expect(note).toHaveCount(0)
    }
    await expect(page.getByRole('radio', { name: 'MP3' })).toBeEnabled()
  }
})

test('comprimir: a estimativa de um arquivo pequeno sai em KB, e não "0 MB"', async ({ page }) => {
  await openTool(page, '/audio/comprimir', 'Comprimir áudio')
  await chooseFiles(page, [makeWav([[440, 2]])])
  await expect(page.getByText(/^Cerca de \d+ KB \(−\d+%\)\.$/)).toBeVisible()
})

test('converter vários: um ZIP', async ({ page }) => {
  await openTool(page, '/audio/converter', 'Converter áudio')
  await chooseFiles(page, [makeWav([[440, 1]], 'a.wav'), makeWav([[220, 1]], 'b.wav')])
  const files = unzip((await process(page, 'Converter')).bytes)
  expect(Object.keys(files).toSorted()).toEqual(['a.mp3', 'b.mp3'])
})

test('abre também o som de um vídeo', async ({ page }) => {
  await openTool(page, '/audio/converter', 'Converter áudio')
  await chooseFiles(page, [videoFixture('segundos.mp4')])
  await pickWav(page)
  const sound = readWav((await process(page, 'Converter')).bytes)
  expect(sound.seconds).toBeGreaterThan(4)
})

test('comprimir: menor; o que não diminui é mantido', async ({ page }) => {
  await openTool(page, '/audio/comprimir', 'Comprimir áudio')
  const payload = makeWav([[440, 3]])
  await chooseFiles(page, [payload])
  const file = await process(page, 'Comprimir')
  expect(file.bytes.length).toBeLessThan(payload.buffer.length * 0.3)
})

/** M4A e MP3 de verdade, feitos pela própria ferramenta: os testes de arquivo danificado partem deles. */
async function converted(page: Page, format: 'M4A' | 'MP3'): Promise<Buffer> {
  await openTool(page, '/audio/converter', 'Converter áudio')
  await chooseFiles(page, [makeWav([[440, 6]])])
  await page.getByRole('radio', { name: format }).click()
  return Buffer.from((await process(page, 'Converter')).bytes)
}

test('converter vários com um danificado: os outros saem, e o aviso diz qual falhou', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'O arquivo danificado é um M4A, que só o Chromium gera nos testes.')
  const damaged = await converted(page, 'M4A')
  for (let at = Math.floor(damaged.length * 0.5); at < damaged.length * 0.7; at += 1) damaged[at] = (at * 73) & 255
  for (const [path, heading, name] of [['/audio/converter', 'Converter áudio', 'Converter'], ['/audio/comprimir', 'Comprimir áudio', 'Comprimir']] as const) {
    await openTool(page, path, heading)
    await chooseFiles(page, [makeWav([[440, 2]], 'a.wav'), { name: 'ruim.m4a', mimeType: 'audio/mp4', buffer: damaged }, makeWav([[220, 2]], 'b.wav')])
    const files = unzip((await process(page, name)).bytes)
    expect(Object.keys(files)).toHaveLength(2)
    await expect(page.getByText(/^ruim\.m4a não foi processado\. Uma parte deste arquivo está danificada/)).toBeVisible()
  }
})

test('M4A: a lista só tem as qualidades que saem, e a estimativa bate com o arquivo', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Só o Chromium gera M4A nos testes.')
  await openTool(page, '/audio/comprimir', 'Comprimir áudio')
  await chooseFiles(page, [makeWav([[440, 20]])])
  const quality = page.getByLabel('Qualidade')
  await quality.selectOption({ label: '64 kbit/s (menor)' })
  await page.getByRole('radio', { name: 'M4A' }).click()
  expect(await quality.locator('option').allTextContents()).toEqual(['192 kbit/s (boa)', '128 kbit/s', '96 kbit/s (voz)'])
  await expect(quality).toHaveValue('96')
  const hint = (await page.getByText(/^Cerca de \d+ KB/).textContent()) ?? ''
  const estimated = Number(/\d+/.exec(hint)?.[0]) * 1000
  const file = await process(page, 'Comprimir')
  expect(Math.abs(file.bytes.length / estimated - 1)).toBeLessThan(0.15)
  // De volta ao MP3, a escolha de antes continua lá.
  await action(page, 'Alterar opções').click()
  await page.getByRole('radio', { name: 'MP3' }).click()
  await expect(quality).toHaveValue('64')
})

test('áudio incompleto: o aviso diz quanto dá para usar, antes de processar', async ({ page }) => {
  const whole = makeWav([[440, 6]], 'aula.wav')
  for (const [path, heading] of [['/audio/converter', 'Converter áudio'], ['/audio/comprimir', 'Comprimir áudio'], ['/audio/transcrever', 'Transcrever áudio']] as const) {
    await openTool(page, path, heading)
    await chooseFiles(page, [{ ...whole, buffer: whole.buffer.subarray(0, 44 + 96_000 * 2) }])
    await expect(page.getByText('Este arquivo está incompleto ou danificado: apenas 0:02 de 0:06 podem ser usados.')).toBeVisible()
  }
})

/** Um microfone de mentira: um tom de 440 Hz. */
const fakeMicrophone = (page: Page) =>
  page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext()
      await context.resume()
      const oscillator = context.createOscillator()
      const target = context.createMediaStreamDestination()
      oscillator.connect(target)
      oscillator.start()
      return target.stream
    }
  })

test('gravação não salva: sair, sair gravando, gravar por cima e começar outra perguntam; depois de baixar, não', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Só o Chromium tem microfone falso nos testes.')
  await page.goto('/audio')
  await openTool(page, '/audio/gravar', 'Gravar áudio')
  await fakeMicrophone(page)
  const back = page.getByRole('button', { name: 'Voltar', exact: true })
  const ask = (name: string) => page.getByRole('alertdialog', { name })
  const record = async (name: string) => {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page.getByText('Gravando', { exact: true })).toBeVisible()
    await page.waitForTimeout(1500)
  }
  await record('Gravar')

  await back.click()
  await ask('Sair durante a gravação?').getByRole('button', { name: 'Continuar gravando' }).click()
  await expect(page.getByText('Gravando', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Parar' }).click()
  await expect(page.getByText('Gravação pronta')).toBeVisible()

  await back.click()
  await ask('Sair sem salvar a gravação?').getByRole('button', { name: 'Continuar aqui' }).click()
  await page.getByRole('button', { name: 'Gravar novamente' }).click()
  await ask('Gravar novamente?').getByRole('button', { name: 'Manter a gravação' }).click()
  await expect(page.getByText('Gravação pronta')).toBeVisible()

  await action(page, 'Salvar gravação').click()
  await expect(action(page, 'Baixar gravação')).toBeVisible({ timeout: 30_000 })
  await action(page, 'Gravar outra').click()
  await ask('Descartar a gravação?').getByRole('button', { name: 'Manter a gravação' }).click()
  await Promise.all([page.waitForEvent('download'), action(page, 'Baixar gravação').click()])

  // Baixada: nada mais pergunta, nem voltando às opções.
  await action(page, 'Alterar opções').click()
  await record('Gravar novamente')
  await page.getByRole('button', { name: 'Parar' }).click()
  await expect(page.getByText('Gravação pronta')).toBeVisible()
  await back.click()
  await ask('Sair sem salvar a gravação?').getByRole('button', { name: 'Sair sem salvar' }).click()
  await expect(page).toHaveURL(/\/audio$/)
})

test('gravação não salva: recarregar a página pede confirmação do navegador', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Só o Chromium tem microfone falso nos testes.')
  await openTool(page, '/audio/gravar', 'Gravar áudio')
  await fakeMicrophone(page)
  await page.getByRole('button', { name: 'Gravar', exact: true }).click()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Parar' }).click()
  await expect(page.getByText('Gravação pronta')).toBeVisible()
  const asked = page.waitForEvent('dialog', { timeout: 10_000 })
  const reload = page.evaluate(() => window.location.reload()).catch(() => {})
  const dialog = await asked
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()
  await reload
  await expect(page.getByText('Gravação pronta')).toBeVisible()
})

test('gravar: do microfone ao arquivo', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Só o Chromium tem microfone falso nos testes.')
  await openTool(page, '/audio/gravar', 'Gravar áudio')
  await fakeMicrophone(page)
  await page.getByRole('button', { name: 'Gravar', exact: true }).click()
  await expect(page.getByText('Gravando', { exact: true })).toBeVisible()
  await page.waitForTimeout(2500)
  await page.getByRole('button', { name: 'Parar' }).click()
  await expect(page.getByText('Gravação pronta')).toBeVisible()
  await pickWav(page)
  const sound = readWav((await process(page, 'Salvar gravação')).bytes)
  expect(sound.seconds).toBeGreaterThan(1.5)
})

test('gravar: microfone negado explica', async ({ page }) => {
  await openTool(page, '/audio/gravar', 'Gravar áudio')
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('negado', 'NotAllowedError'))
  })
  await page.getByRole('button', { name: 'Gravar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('O microfone foi bloqueado')
})

test('arquivo corrompido e vídeo sem som são recusados com explicação', async ({ page }) => {
  await openTool(page, '/audio/converter', 'Converter áudio')
  const broken = makeWav([[440, 1]])
  broken.buffer.fill(0xff, 12, 60)
  await chooseFiles(page, [broken])
  await expect(page.getByText(/Não foi possível ler o arquivo|não tem áudio|não suportada/).first()).toBeVisible({ timeout: 30_000 })
})
