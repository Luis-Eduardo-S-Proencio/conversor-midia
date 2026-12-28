import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { OPEN_TIMEOUT, videoFixture } from './video-tool.ts'

// Adicionar áudio no Editar vídeo, a partir do gravador (28/12/2026): o arquivo que o gravador do celular entrega (um M4A
// com a marca de MP4 comum, recusado até então) e a gravação feita dentro do editor.

test.describe.configure({ timeout: 90_000 })

const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024

async function openAudioPanel(page: Page) {
  await page.goto('/videos/editar')
  await page.locator('input[type="file"]').first().setInputFiles(videoFixture('quadrantes.webm'))
  await expect(page.getByRole('group', { name: 'Linha do tempo do vídeo editado', exact: true })).toBeVisible({ timeout: OPEN_TIMEOUT })
  if (isWide(page)) await page.getByRole('tab', { name: 'Áudio', exact: true }).click()
  else await page.getByRole('group', { name: 'Grupos de edição' }).getByRole('button', { name: 'Áudio', exact: true }).click()
}

/** Exporta e mede o som do arquivo: a frequência (cruzamentos do zero) e o volume. */
async function exportedSound(page: Page) {
  if (!isWide(page)) await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click()
  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Exportar' })
  await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
  const save = sheet.getByRole('button', { name: /^Baixar/ })
  await expect(save).toBeVisible({ timeout: 60_000 })
  const [file] = await Promise.all([page.waitForEvent('download'), save.click()])
  const bytes = [...(await readFile(await file.path()))]
  return page.evaluate(async (data) => {
    const context = new OfflineAudioContext(1, 48_000, 48_000)
    const sound = await context.decodeAudioData(new Uint8Array(data).buffer)
    const samples = sound.getChannelData(0).subarray(9600, 28_800)
    let crossings = 0
    for (let index = 1; index < samples.length; index += 1) if ((samples[index - 1] ?? 0) < 0 !== (samples[index] ?? 0) < 0) crossings += 1
    return { pitch: (crossings / 2 / samples.length) * sound.sampleRate, peak: Math.max(...samples.map(Math.abs)) }
  }, bytes)
}

test('a gravação do gravador do celular (M4A com marca de MP4) entra no vídeo exportado', async ({ page }) => {
  await openAudioPanel(page)
  const bytes = await readFile(videoFixture('so-audio.mp4'))
  await page.locator('input[type="file"][accept^="audio/*"]').last().setInputFiles({ name: 'Gravação de voz.m4a', mimeType: 'audio/mp4', buffer: bytes })
  await expect(page.getByRole('region', { name: 'Áudio aberto' })).toContainText('Gravação de voz.m4a')
  const { peak } = await exportedSound(page)
  expect(peak).toBeGreaterThan(0.05)
})

test('gravar dentro do editor: a voz entra no vídeo exportado', async ({ page }) => {
  await openAudioPanel(page)
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext()
      await context.resume()
      const oscillator = context.createOscillator()
      oscillator.frequency.value = 880
      const target = context.createMediaStreamDestination()
      oscillator.connect(target)
      oscillator.start()
      return target.stream
    }
  })
  await page.getByRole('button', { name: 'Gravar', exact: true }).click()
  await expect(page.getByText('Gravando', { exact: true })).toBeVisible()
  await page.waitForTimeout(2000)
  await page.getByRole('button', { name: 'Parar', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Áudio aberto' })).toContainText('Gravação 1', { timeout: 15_000 })
  const { pitch, peak } = await exportedSound(page)
  expect(peak).toBeGreaterThan(0.05)
  expect(Math.abs(pitch - 880)).toBeLessThan(25)
})

test('cancelar a gravação não acrescenta nada, e o microfone negado explica', async ({ page }) => {
  await openAudioPanel(page)
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream
  })
  await page.getByRole('button', { name: 'Gravar', exact: true }).click()
  await page.getByRole('group', { name: 'Gravação', exact: true }).getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('button', { name: 'Gravar', exact: true })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Áudios adicionados' })).toHaveCount(0)
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('negado', 'NotAllowedError'))
  })
  await page.getByRole('button', { name: 'Gravar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('O microfone foi bloqueado')
})
