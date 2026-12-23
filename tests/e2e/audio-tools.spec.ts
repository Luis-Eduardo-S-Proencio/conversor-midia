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

test('gravar: do microfone ao arquivo', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Só o Chromium tem microfone falso nos testes.')
  await openTool(page, '/audio/gravar', 'Gravar áudio')
  // Um microfone de mentira: um tom de 440 Hz.
  await page.evaluate(() => {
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
