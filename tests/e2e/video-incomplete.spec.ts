import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { decodeGif } from '../../src/test/format-readers'
import { openPanel, panel, reveal } from './dock.ts'
import { button, download, fileInput } from './image-tool.ts'
import { OPEN_TIMEOUT, UNSUPPORTED_DECODING, canDecodeVideo, videoFixture } from './video-tool.ts'

// Um vídeo que não veio inteiro (o download parou no meio): o índice anuncia 4 s, e só há imagem até 2,5 s (na tela, 0:02, como na linha do arquivo). Cada
// ferramenta diz isso antes de processar e entrega só o que existe, sem prometer a duração anunciada.

test.describe.configure({ timeout: 90_000 })

const NOTICE = /está incompleto: apenas os primeiros 0:02 de 0:04 podem ser usados/

async function openCut(page: Page, path: string) {
  await page.goto(path)
  test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
  const whole = readFileSync(videoFixture('segundos.mp4'))
  await fileInput(page).setInputFiles({ name: 'pela-metade.mp4', mimeType: 'video/mp4', buffer: whole.subarray(0, Math.floor(whole.length * 0.6)) })
}

for (const path of ['/videos/comprimir', '/videos/converter']) {
  test(`${path}: o vídeo incompleto é avisado ao abrir`, async ({ page }) => {
    await openCut(page, path)
    await expect(page.getByText(NOTICE).first()).toBeVisible({ timeout: OPEN_TIMEOUT })
  })
}

test('Criar GIF: o aviso aparece, e o GIF tem só o trecho que existe', async ({ page }) => {
  await openCut(page, '/videos/gif')
  await expect(page.getByText(NOTICE).first()).toBeVisible({ timeout: OPEN_TIMEOUT })
  await button(page, 'Criar GIF').click()
  await expect(page.getByRole('heading', { name: 'GIF criado' })).toBeVisible({ timeout: 30_000 })
  const gif = decodeGif((await download(page, page.getByRole('button', { name: /^Baixar/ }).filter({ visible: true }).first())).bytes)
  const seconds = gif.frames.reduce((sum, frame) => sum + frame.delay, 0) / 100
  expect(seconds).toBeGreaterThan(1.5)
  expect(seconds).toBeLessThan(2.7)
})

test('Editar vídeo: avisa ao abrir e na lista dos vídeos, e a linha do tempo tem só o que existe', async ({ page }) => {
  await openCut(page, '/videos/editar')
  const toast = page.locator('[data-toast-region]')
  await expect(toast.getByText(NOTICE)).toBeVisible({ timeout: OPEN_TIMEOUT })
  await toast.getByRole('button', { name: 'Entendi' }).click()
  await expect(toast.getByText(NOTICE)).toHaveCount(0)
  await expect(page.getByText(/^Duração: \d/)).toHaveText(/^Duração: 0:02,[45]\d$/)
  await openPanel(page, 'Edição')
  await expect(await reveal(panel(page, 'Edição').getByText(NOTICE))).toBeVisible()
})
