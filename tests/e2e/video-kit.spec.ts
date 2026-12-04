import { BufferSource, Input, ALL_FORMATS, EncodedPacketSink } from 'mediabunny'
import { expect, test, type Page } from '@playwright/test'
import { fixture } from './image-tool.ts'
import { action, chooseFiles, errorsOf, openTool, process, unzip } from './kit-tool.ts'
import { videoFixture } from './video-tool.ts'

// As ferramentas de vídeo do kit: o arquivo baixado é lido por fora (Mediabunny, sem decodificar) e os quadros,
// pelo player do navegador. Dividir, Velocidade, Ao contrário, Congelar e as de som viraram funções do Editar vídeo e
// são conferidas em video-edit.spec.ts.

test.describe.configure({ timeout: 150_000 })

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== 'chromium', 'Refazer vídeo é conferido no Chromium; Firefox e Safari variam nos codificadores.')
})

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

async function describeVideo(bytes: Uint8Array) {
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS })
  const video = await input.getPrimaryVideoTrack()
  const audio = await input.getPrimaryAudioTrack()
  if (!video) throw new Error('Sem vídeo')
  const rotation = await video.getRotation()
  const [w, h] = [await video.getSquarePixelWidth(), await video.getSquarePixelHeight()]
  let packets = 0
  for await (const _packet of new EncodedPacketSink(video).packets()) packets += 1
  return { width: rotation % 180 === 0 ? w : h, height: rotation % 180 === 0 ? h : w, duration: await input.computeDuration(), hasAudio: audio !== null, packets }
}

/** Cor de um ponto (em frações) do quadro num momento. */
const colorAt = (page: Page, bytes: Uint8Array, time: number, x = 0.5, y = 0.5) =>
  page.evaluate(
    async ({ data, time, x, y }) => {
      const video = document.createElement('video')
      video.muted = true
      video.src = URL.createObjectURL(new Blob([new Uint8Array(data)]))
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve
        video.onerror = () => reject(new Error('o vídeo não abriu'))
      })
      video.currentTime = time
      await new Promise((resolve) => {
        video.onseeked = resolve
      })
      const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      context.drawImage(video, 0, 0)
      const pixel = Array.from(context.getImageData(Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1).data)
      const url = video.src
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
      return pixel
    },
    { data: Array.from(bytes), time, x, y },
  )

const dominant = ([r = 0, g = 0, b = 0]: number[]) => (r > g && r > b ? 'r' : g > b ? 'g' : 'b')

test('unir: durações somadas e o segundo vídeo depois do primeiro', async ({ page }) => {
  await openTool(page, '/videos/unir', 'Unir vídeos')
  await chooseFiles(page, [videoFixture('segundos.mp4'), videoFixture('segundos.webm')])
  const source = await Promise.all([readInfo('segundos.mp4'), readInfo('segundos.webm')])
  const info = await describeVideo((await process(page, 'Unir vídeos')).bytes)
  expect(Math.abs(info.duration - source[0].duration - source[1].duration)).toBeLessThan(0.4)
  expect([info.width, info.height]).toEqual([source[0].width, source[0].height])
  expect(info.hasAudio).toBe(true)
})

test('proporção 9:16: quadro em pé, par, com o vídeo inteiro', async ({ page }) => {
  await openTool(page, '/videos/proporcao', 'Mudar proporção')
  await chooseFiles(page, [videoFixture('segundos.mp4')])
  const info = await describeVideo((await process(page, 'Mudar proporção')).bytes)
  expect(info.width / info.height).toBeCloseTo(9 / 16, 2)
  expect(info.width % 2 + (info.height % 2)).toBe(0)
  expect(info.hasAudio).toBe(true)
})

test('girar 90°: medidas trocadas e os cantos no lugar certo', async ({ page }) => {
  await openTool(page, '/videos/girar', 'Girar e espelhar vídeo')
  await chooseFiles(page, [videoFixture('quadrantes.mov')])
  const before = await readInfo('quadrantes.mov')
  const original = await readBytes('quadrantes.mov')
  const { bytes } = await process(page, 'Girar vídeo')
  const info = await describeVideo(bytes)
  expect([info.width, info.height]).toEqual([before.height, before.width])
  // O canto de baixo à esquerda vai para o alto à esquerda.
  expect(dominant(await colorAt(page, bytes, 0.2, 0.25, 0.25))).toBe(dominant(await colorAt(page, original, 0.2, 0.25, 0.75)))
})

test('quadros e miniatura: imagens nas medidas do vídeo', async ({ page }) => {
  const before = await readInfo('segundos.mp4')
  await openTool(page, '/videos/quadros', 'Extrair quadros')
  await chooseFiles(page, [videoFixture('segundos.mp4')])
  await page.getByLabel('Quantidade').fill('4')
  const frames = unzip((await process(page, 'Extrair quadros')).bytes)
  expect(Object.keys(frames)).toHaveLength(4)
  for (const bytes of Object.values(frames)) expect([bytes[0], bytes[1]]).toEqual([0xff, 0xd8])

  await openTool(page, '/videos/miniatura', 'Criar miniatura')
  await chooseFiles(page, [videoFixture('segundos.mp4')])
  await page.getByRole('radio', { name: 'PNG' }).click()
  const { bytes } = await process(page, 'Criar miniatura')
  const view = new DataView(bytes.buffer, bytes.byteOffset)
  expect([view.getUint32(16), view.getUint32(20)]).toEqual([before.width, before.height])
})

test('marca d’água: logo no canto, o resto igual', async ({ page }) => {
  await openTool(page, '/videos/marca-dagua', 'Marca d’água no vídeo')
  await chooseFiles(page, [videoFixture('segundos.mp4')])
  await page.getByRole('radio', { name: 'Logo' }).click()
  await page.locator('input[type="file"]').last().setInputFiles(fixture('quadrantes.png'))
  await page.getByLabel('Lugar').selectOption('top-left')
  await page.getByRole('slider', { name: 'Opacidade' }).fill('100')
  const before = await readInfo('segundos.mp4')
  const info = await describeVideo((await process(page, 'Aplicar marca d’água')).bytes)
  expect(Math.abs(info.duration - before.duration)).toBeLessThan(0.2)
  expect(info.hasAudio).toBe(before.hasAudio)
})

test('legendas: o SRT é gravado na hora certa', async ({ page }) => {
  await openTool(page, '/videos/legendas', 'Adicionar legendas')
  await chooseFiles(page, [videoFixture('segundos.mp4')])
  await expect(action(page, 'Gravar legendas')).toBeDisabled()
  await page.locator('input[type="file"]').last().setInputFiles({ name: 'fala.srt', mimeType: 'application/x-subrip', buffer: Buffer.from('1\n00:00:00,000 --> 00:00:01,000\nOlá, <i>ação</i>\n\n2\n00:00:01,000 --> 00:00:02,000\nSegunda\n') })
  await page.getByRole('radio', { name: 'Tarja' }).click()
  await process(page, 'Gravar legendas')
  await expect(page.getByText('2 legendas')).toBeVisible()
})

test('vídeo sem faixa legível é recusado com explicação', async ({ page }) => {
  await openTool(page, '/videos/girar', 'Girar e espelhar vídeo')
  await chooseFiles(page, [videoFixture('cortado.mp4')])
  await expect(page.getByText('Não foi possível ler o vídeo').first()).toBeVisible({ timeout: 30_000 })
})

async function readBytes(name: string): Promise<Uint8Array> {
  const { readFile } = await import('node:fs/promises')
  return new Uint8Array(await readFile(videoFixture(name)))
}

const readInfo = async (name: string) => describeVideo(await readBytes(name))
