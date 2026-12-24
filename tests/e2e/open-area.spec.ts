import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { expectNoAxeViolations } from './image-tool.ts'
import { errorsOf, openTool } from './kit-tool.ts'
import { horizontalOverflow } from './video-tool.ts'

// A área de abrir no computador e no tablet ("Cena da categoria"). A do celular está em responsive.spec.ts.

test.skip(({ isMobile }) => isMobile, 'telas do computador e do tablet')

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const PHOTO = fileURLToPath(new URL('../fixtures/images/foto.jpg', import.meta.url))

const TOOLS = [
  { path: '/imagens/editar', heading: 'Editar imagem', drag: 'Arraste imagens para cá', touch: 'Abra imagens', paste: true },
  { path: '/videos/comprimir', heading: 'Comprimir vídeo', drag: 'Arraste um vídeo para cá', touch: 'Abra um vídeo', paste: true },
  { path: '/documentos/editar', heading: 'Editar PDF', drag: 'Arraste um PDF para cá', touch: 'Abra um PDF', paste: false },
  { path: '/audio/editar', heading: 'Editar áudio', drag: 'Arraste áudios para cá', touch: 'Abra áudios', paste: false },
  { path: '/utilitarios/compactar', heading: 'Compactar e extrair ZIP', drag: 'Arraste arquivos para cá', touch: 'Abra arquivos', paste: false },
] as const

test('a frase e o botão de um lado e o desenho da categoria do outro, em um painel que cabe na janela', async ({ page, hasTouch }) => {
  const size = page.viewportSize()
  if (!size) throw new Error('sem janela')
  for (const tool of TOOLS) {
    await page.setViewportSize(size)
    await openTool(page, tool.path, tool.heading)
    const area = page.locator('[data-open-area]')
    const button = area.getByRole('button')
    const scene = area.locator('svg.scene')
    await expect(area.getByText(hasTouch ? tool.touch : tool.drag, { exact: true }), tool.heading).toBeVisible()
    await expect(area.getByText('ou cole com'), tool.heading).toBeVisible({ visible: tool.paste && !hasTouch })
    const [panel, action, drawing] = [await area.boundingBox(), await button.boundingBox(), await scene.boundingBox()]
    if (!panel || !action || !drawing) throw new Error(tool.heading)
    expect(panel.y + panel.height, tool.heading).toBeLessThan(size.height)
    expect(drawing.x, tool.heading).toBeGreaterThan(action.x + action.width)
    await expectNoAxeViolations(page)

    // Janela estreita (o desenho vai para cima) e janela baixa: o botão continua à vista. No toque, seriam um celular.
    if (hasTouch) continue
    await page.setViewportSize({ width: 600, height: 700 })
    await expect(button, tool.heading).toBeInViewport({ ratio: 1 })
    expect((await scene.boundingBox())?.y ?? Infinity, tool.heading).toBeLessThan((await button.boundingBox())?.y ?? 0)
    expect(await horizontalOverflow(page), tool.heading).toBe(0)
    await page.setViewportSize({ width: 1045, height: 440 })
    await expect(button, tool.heading).toBeInViewport({ ratio: 1 })
    expect(await horizontalOverflow(page), tool.heading).toBe(0)
  }
})

test('com o arquivo aberto, a luz sai e o fundo volta a ser neutro', async ({ page }) => {
  await openTool(page, '/imagens/comprimir', 'Comprimir imagem')
  await expect(page.locator('.tool-stage .ambient')).toHaveCount(1)
  await page.locator('input[type="file"]').first().setInputFiles(PHOTO)
  await expect(page.locator('[data-open-area]')).toHaveCount(0)
  await expect(page.locator('.tool-stage, .ambient')).toHaveCount(0)
  await page.getByRole('button', { name: 'Limpar' }).click()
  await expect(page.locator('.tool-stage .ambient')).toHaveCount(1)
})

for (const tool of [
  { path: '/imagens/comprimir', heading: 'Comprimir imagem' },
  { path: '/imagens/editar', heading: 'Editar imagem' },
  { path: '/imagens/colagem', heading: 'Criar colagem' },
]) {
  test(`${tool.heading}: colar uma imagem (Ctrl+V) abre, como a tela diz`, async ({ page }) => {
    await openTool(page, tool.path, tool.heading)
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(64, 48)
      canvas.getContext('2d')?.fillRect(0, 0, 32, 48)
      const data = new DataTransfer()
      data.items.add(new File([await canvas.convertToBlob()], 'image.png', { type: 'image/png' }))
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await expect(page.locator('[data-open-area]')).toHaveCount(0)
  })
}
