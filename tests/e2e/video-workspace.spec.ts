import { expect, test, type Page } from '@playwright/test'
import { closeToolSheet, toolLink } from './tool-nav.ts'
import { fileInput } from './image-tool.ts'
import { OPEN_TIMEOUT, UNSUPPORTED_DECODING, canDecodeVideo, videoFixture } from './video-tool.ts'

// O editor de vídeo: trocar de ferramenta ("Outras ferramentas") leva o vídeo aberto, sem escolher de novo.

async function open(page: Page, path: string, heading: string) {
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
}

test.describe('Editor de vídeo', () => {
  test('trocar de ferramenta leva o vídeo aberto, e a atual fica marcada', async ({ page }) => {
    await open(page, '/videos/converter', 'Converter vídeo')
    await expect(await toolLink(page, 'video', 'Converter vídeo')).toHaveAttribute('aria-current', 'page')
    await closeToolSheet(page, 'video')
    await fileInput(page).setInputFiles(videoFixture('segundos.mp4'))
    await expect(page.getByRole('radiogroup', { name: 'Formato final' })).toBeVisible({ timeout: OPEN_TIMEOUT })

    const compress = await toolLink(page, 'video', 'Comprimir vídeo')
    // Mudar resolução, FPS e bitrate e Extrair áudio são modos do Comprimir e do Converter, não ferramentas à parte.
    await expect(page.getByRole('dialog', { name: 'Ferramentas de vídeo' }).getByRole('link', { name: /^(Extrair áudio|Mudar resolução|FPS e bitrate)/ })).toHaveCount(0)
    await compress.click()
    await expect(page.getByRole('heading', { level: 1, name: 'Comprimir vídeo' })).toBeVisible()
    await expect(page.getByText('segundos.mp4', { exact: true }).first()).toBeVisible({ timeout: OPEN_TIMEOUT })
    await expect(page.getByRole('radiogroup', { name: 'Modo' })).toBeVisible({ timeout: OPEN_TIMEOUT })
  })

  test('do editor para o GIF e de volta, com o mesmo vídeo', async ({ page }, testInfo) => {
    // No celular, a barra do editor não tem lugar para "Outras ferramentas" (como nos outros editores).
    test.skip(testInfo.project.name === 'mobile', 'no celular, o editor não tem "Outras ferramentas"')
    await open(page, '/videos/editar', 'Editar vídeo')
    test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
    await fileInput(page).setInputFiles(videoFixture('segundos.mp4'))
    await expect(page.getByLabel('Vídeo segundos.mp4, como está ficando')).toBeVisible({ timeout: OPEN_TIMEOUT })

    await (await toolLink(page, 'video', 'Criar GIF')).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Criar GIF' })).toBeVisible()
    await expect(page.getByText('segundos.mp4', { exact: true }).first()).toBeVisible({ timeout: OPEN_TIMEOUT })

    await (await toolLink(page, 'video', 'Editar vídeo')).click()
    await expect(page.getByLabel('Vídeo segundos.mp4, como está ficando')).toBeVisible({ timeout: OPEN_TIMEOUT })
  })

  test('sem vídeo aberto, trocar de ferramenta só muda de tela', async ({ page }) => {
    await open(page, '/videos/comprimir', 'Comprimir vídeo')
    await (await toolLink(page, 'video', 'Recortar vídeo')).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Recortar vídeo' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Selecionar vídeo' })).toBeVisible()
  })
})
