import { expect, test, type Page } from '@playwright/test'
import { isWide } from './dock.ts'
import { button, fileInput, fixture, openImageTool, sideBySide } from './image-tool.ts'
import { OPEN_TIMEOUT, UNSUPPORTED_DECODING, canDecodeVideo, videoFixture } from './video-tool.ts'

// Depois de processar, a pessoa vê como ficou (e o original, para comparar) antes de baixar.

const naturalSize = (page: Page, name: string) =>
  page.getByRole('img', { name, exact: true }).evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])

const PROCESS_TIMEOUT = 30_000

test.describe('Ver como ficou', () => {
  test('imagem única: o resultado aparece no lugar da prévia; dá para ver o original e voltar', async ({ page }) => {
    await openImageTool(page, '/imagens/converter', 'Converter imagem')
    await fileInput(page).setInputFiles(fixture('foto.jpg')) // 64 × 48
    await page.getByRole('radio', { name: 'PNG' }).click()
    await button(page, 'Converter').click()
    await expect(page.getByRole('heading', { name: 'Imagem convertida' })).toBeFocused()

    await expect(page.getByRole('radio', { name: 'Resultado' })).toBeChecked()
    await expect.poll(() => naturalSize(page, 'Resultado: foto.png')).toEqual([64, 48])
    await page.getByRole('radio', { name: 'Original' }).click()
    await expect.poll(() => naturalSize(page, 'Pré-visualização de foto.jpg')).toEqual([64, 48])
    await expect(page.getByRole('img', { name: 'Resultado: foto.png' })).toHaveCount(0)

    // Com o painel abaixo da prévia, "Ver resultado" sobe até ela, volta ao resultado e leva o foco até a escolha.
    // Lado a lado (1024 px ou mais), o resultado já está à vista: o botão não aparece.
    if (sideBySide(page)) {
      await expect(button(page, 'Ver resultado')).toBeHidden()
      await page.getByRole('radio', { name: 'Resultado' }).click()
    } else {
      await button(page, 'Ver resultado').click()
      await expect(page.getByRole('radio', { name: 'Resultado' })).toBeFocused()
      await expect(page.getByRole('radio', { name: 'Resultado' })).toBeInViewport()
    }
    await expect(page.getByRole('radio', { name: 'Resultado' })).toBeChecked()
    await expect(page.getByRole('img', { name: 'Resultado: foto.png' })).toBeVisible()

    // Mudar as opções descarta o resultado: a comparação some e a prévia volta a ser a de antes de processar.
    await button(page, 'Alterar opções').click()
    await expect(page.getByRole('radiogroup', { name: 'Mostrar' })).toHaveCount(0)
    await expect(page.getByRole('img', { name: 'Pré-visualização de foto.jpg' })).toBeVisible()
  })

  test('lote: cada imagem pronta tem "Ver como ficou", que abre a comparação acima da lista', async ({ page }) => {
    await openImageTool(page, '/imagens/converter', 'Converter imagem')
    await fileInput(page).setInputFiles([fixture('quadrantes.png'), fixture('foto.jpg')])
    await page.getByRole('radio', { name: 'PNG' }).click()
    await button(page, 'Converter 2 imagens').click()
    await expect(page.getByRole('heading', { name: '2 imagens convertidas' })).toBeFocused()

    await button(page, 'Ver resultado de foto.png').click()
    await expect(page.getByRole('heading', { name: 'Resultado: foto.png' })).toBeFocused()
    await expect.poll(() => naturalSize(page, 'Resultado: foto.png')).toEqual([64, 48])
    await page.getByRole('radio', { name: 'Original' }).click()
    await expect(page.getByRole('img', { name: 'Pré-visualização de foto.jpg' })).toBeVisible()

    await button(page, 'Fechar a comparação').click()
    await expect(page.getByRole('heading', { name: 'Resultado: foto.png' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Resultado' })).toBeFocused()
  })

  test('formato que o navegador não mostra (TIFF): avisa para baixar, em vez de imagem quebrada', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'o Safari mostra TIFF')
    await openImageTool(page, '/imagens/converter', 'Converter imagem')
    await fileInput(page).setInputFiles(fixture('foto.jpg'))
    await page.getByRole('radio', { name: 'TIFF' }).click()
    await button(page, 'Converter').click()
    await expect(page.getByText('Este navegador não exibe este formato de arquivo. Baixe o arquivo para ver o resultado.')).toBeVisible()
    await expect(button(page, 'Baixar imagem')).toBeVisible()
  })

  test('vídeo: depois de exportar, o player mostra o resultado; no editor, o Original mostra o vídeo sem a edição', async ({ page }) => {
    await page.goto('/videos/editar')
    test.skip(!(await canDecodeVideo(page)), UNSUPPORTED_DECODING)
    await fileInput(page).setInputFiles(videoFixture('segundos.mp4')) // 4 s
    // Fica de 0 a 1 s: no computador, marca do 1 s até o fim e exclui; no celular, a ponta do fim já encurta o vídeo.
    const timeline = page.getByRole('group', { name: 'Linha do tempo do vídeo editado' })
    await expect(timeline).toBeVisible({ timeout: OPEN_TIMEOUT })
    await timeline.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
    await page.getByRole('button', { name: /^Segmento 1 de 1/ }).click()
    if (isWide(page)) {
      await page.getByRole('slider', { name: 'Início da parte selecionada' }).focus()
      await page.keyboard.press('Shift+ArrowRight')
      await button(page, 'Excluir').click()
    } else {
      await page.getByRole('slider', { name: 'Fim da parte selecionada' }).focus()
      for (let second = 0; second < 3; second += 1) await page.keyboard.press('Shift+ArrowLeft')
    }
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    const sheet = page.getByRole('dialog', { name: 'Exportar' })
    await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(sheet.getByRole('heading', { name: 'Vídeo pronto' })).toBeFocused({ timeout: PROCESS_TIMEOUT })

    const result = sheet.getByLabel('Resultado: segundos-editado.mp4')
    // O player toca o arquivo gerado: 1 s, e não os 4 s do original.
    await expect.poll(() => result.evaluate((video: HTMLVideoElement) => video.duration)).toBeCloseTo(1, 1)

    await sheet.getByRole('button', { name: 'Fechar', exact: true }).click()
    await button(page, 'Original').click()
    await expect(page.getByLabel('Vídeo segundos.mp4, original')).toBeVisible()
    await expect(result).toHaveCount(0)
    await button(page, 'Original').click()
    await expect(page.getByLabel('Vídeo segundos.mp4, editado')).toBeVisible()
  })
})
