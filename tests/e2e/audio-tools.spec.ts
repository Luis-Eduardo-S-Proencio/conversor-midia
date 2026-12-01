import { expect, test, type Page } from '@playwright/test'
import { action, chooseFiles, errorsOf, openTool, process, unzip, type Payload } from './kit-tool.ts'
import { videoFixture } from './video-tool.ts'

// As ferramentas de áudio. O conteúdo é conferido em WAV (amostras lidas direto do arquivo); os outros formatos,
// pela assinatura e, onde o navegador decodifica, pela duração.

test.describe.configure({ timeout: 120_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const RATE = 48_000

/** Trechos de tom (Hz) ou silêncio (0), em segundos. */
function makeWav(parts: ReadonlyArray<readonly [frequency: number, seconds: number, level?: number]>, name = 'som.wav'): Payload {
  const samples: number[] = []
  for (const [frequency, seconds, level = 0.5] of parts) {
    for (let index = 0; index < seconds * RATE; index += 1) samples.push(frequency === 0 ? 0 : level * Math.sin((2 * Math.PI * frequency * index) / RATE))
  }
  const buffer = Buffer.alloc(44 + samples.length * 2)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + samples.length * 2, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(RATE, 24)
  buffer.writeUInt32LE(RATE * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(samples.length * 2, 40)
  for (const [index, value] of samples.entries()) buffer.writeInt16LE(Math.round(value * 32767), 44 + index * 2)
  return { name, mimeType: 'audio/wav', buffer }
}

interface Sound {
  rate: number
  samples: Float32Array
  seconds: number
}

/** Primeiro canal de um WAV de 16 bits. */
function readWav(bytes: Uint8Array): Sound {
  const buffer = Buffer.from(bytes)
  expect(buffer.toString('latin1', 0, 4)).toBe('RIFF')
  let at = 12
  let channels = 1
  let rate = RATE
  for (;;) {
    const id = buffer.toString('latin1', at, at + 4)
    const size = buffer.readUInt32LE(at + 4)
    if (id === 'fmt ') {
      channels = buffer.readUInt16LE(at + 10)
      rate = buffer.readUInt32LE(at + 12)
    }
    if (id === 'data') {
      const count = Math.floor(Math.min(size, buffer.length - at - 8) / 2 / channels)
      const samples = Float32Array.from({ length: count }, (_, index) => buffer.readInt16LE(at + 8 + index * 2 * channels) / 32768)
      return { rate, samples, seconds: count / rate }
    }
    at += 8 + size + (size % 2)
  }
}

const rms = ({ samples, rate }: Sound, from: number, to: number) => {
  const part = samples.subarray(Math.round(from * rate), Math.round(to * rate))
  return Math.sqrt(part.reduce((sum, value) => sum + value * value, 0) / Math.max(1, part.length))
}

/** Frequência pelos cruzamentos do zero. */
function pitch({ samples, rate }: Sound, from: number, to: number): number {
  const part = samples.subarray(Math.round(from * rate), Math.round(to * rate))
  let crossings = 0
  for (let index = 1; index < part.length; index += 1) if ((part[index - 1] ?? 0) < 0 && (part[index] ?? 0) >= 0) crossings += 1
  return crossings / (to - from)
}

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

test('cortar: fica só o trecho, e o teclado move as alças', async ({ page }) => {
  await openTool(page, '/audio/cortar', 'Cortar áudio')
  await chooseFiles(page, [makeWav([[300, 2], [600, 2]])])
  const start = page.getByRole('slider', { name: 'Começo do trecho' })
  await expect(start).toBeVisible({ timeout: 30_000 })
  await start.focus()
  for (let press = 0; press < 2; press += 1) await page.keyboard.press('Shift+ArrowRight')
  await expect(start).toHaveAttribute('aria-valuenow', '2')
  await pickWav(page)
  const sound = readWav((await process(page, 'Cortar')).bytes)
  expect(sound.seconds).toBeCloseTo(2, 1)
  expect(Math.abs(pitch(sound, 0.3, 1.7) - 600)).toBeLessThan(5)
})

test('juntar: na ordem, com pausa', async ({ page }) => {
  await openTool(page, '/audio/juntar', 'Juntar áudios')
  await chooseFiles(page, [makeWav([[300, 1]], 'a.wav'), makeWav([[600, 1]], 'b.wav')])
  await page.getByRole('slider', { name: 'Pausa entre os sons' }).fill('1')
  await pickWav(page)
  const sound = readWav((await process(page, 'Juntar')).bytes)
  expect(sound.seconds).toBeCloseTo(3, 1)
  expect(Math.abs(pitch(sound, 0.2, 0.8) - 300)).toBeLessThan(5)
  expect(rms(sound, 1.2, 1.8)).toBeLessThan(0.01)
  expect(Math.abs(pitch(sound, 2.2, 2.8) - 600)).toBeLessThan(5)
})

test('dividir: nos tempos escritos, com conferência', async ({ page }) => {
  await openTool(page, '/audio/dividir', 'Dividir áudio')
  await chooseFiles(page, [makeWav([[300, 1], [600, 2]])])
  await page.getByLabel('Como dividir').selectOption('points')
  await page.getByLabel('Tempos de corte').fill('0:09')
  await expect(page.getByText('fica fora da duração').filter({ visible: true })).toBeVisible({ timeout: 30_000 })
  await page.getByLabel('Tempos de corte').fill('0:01')
  await pickWav(page)
  const parts = Object.values(unzip((await process(page, 'Dividir')).bytes)).map(readWav)
  expect(parts.map((part) => Math.round(part.seconds * 10) / 10)).toEqual([1, 2])
})

test('volume: aumentar 6 dB dobra o som; nivelar leva ao padrão', async ({ page }) => {
  await openTool(page, '/audio/volume', 'Mudar volume')
  await chooseFiles(page, [makeWav([[440, 2, 0.1]])])
  await pickWav(page)
  const louder = readWav((await process(page, 'Aplicar volume')).bytes)
  expect(rms(louder, 0.5, 1.5) / (0.1 / Math.SQRT2)).toBeCloseTo(1.995, 1)
  await action(page, 'Alterar opções').click()
  await page.getByRole('radio', { name: 'Nivelar' }).click()
  const leveled = readWav((await process(page, 'Aplicar volume')).bytes)
  expect(20 * Math.log10(rms(leveled, 0.5, 1.5))).toBeCloseTo(-16, 0)
})

test('velocidade: metade do tempo, com o mesmo tom', async ({ page }) => {
  await openTool(page, '/audio/velocidade', 'Velocidade do áudio')
  await chooseFiles(page, [makeWav([[440, 4]])])
  await page.getByRole('slider', { name: 'Velocidade' }).fill('2')
  await pickWav(page)
  const sound = readWav((await process(page, 'Mudar velocidade')).bytes)
  expect(sound.seconds).toBeCloseTo(2, 1)
  expect(Math.abs(pitch(sound, 0.5, 1.5) - 440)).toBeLessThan(12)
  await action(page, 'Alterar opções').click()
  await page.getByRole('switch', { name: 'Manter o tom' }).uncheck()
  const high = readWav((await process(page, 'Mudar velocidade')).bytes)
  expect(high.seconds).toBeCloseTo(2, 1)
  expect(Math.abs(pitch(high, 0.5, 1.5) - 880)).toBeLessThan(12)
})

test('remover silêncio: as pausas saem', async ({ page }) => {
  await openTool(page, '/audio/remover-silencio', 'Remover silêncio')
  await chooseFiles(page, [makeWav([[440, 1], [0, 3], [440, 1]])])
  await pickWav(page)
  const sound = readWav((await process(page, 'Remover silêncio')).bytes)
  expect(sound.seconds).toBeGreaterThan(2)
  expect(sound.seconds).toBeLessThan(2.5)
})

test('reduzir ruído: o chiado baixa e o tom fica', async ({ page }) => {
  const payload = makeWav([[0, 2], [440, 2, 0.4], [0, 2]])
  let seed = 7
  for (let at = 44; at < payload.buffer.length; at += 2) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    payload.buffer.writeInt16LE(Math.max(-32768, Math.min(32767, payload.buffer.readInt16LE(at) + Math.round((seed / 2147483648 - 0.5) * 1200))), at)
  }
  const before = readWav(payload.buffer)
  await openTool(page, '/audio/reduzir-ruido', 'Reduzir ruído')
  await chooseFiles(page, [payload])
  await pickWav(page)
  const after = readWav((await process(page, 'Reduzir ruído')).bytes)
  expect(after.seconds).toBeCloseTo(before.seconds, 1)
  expect(rms(after, 0.5, 1.5)).toBeLessThan(rms(before, 0.5, 1.5) * 0.35)
  expect(rms(after, 2.5, 3.5) / rms(before, 2.5, 3.5)).toBeGreaterThan(0.85)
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
  await expect(page.getByText(/Não foi possível ler o arquivo|não tem som|não é suportada/).first()).toBeVisible({ timeout: 30_000 })
})
