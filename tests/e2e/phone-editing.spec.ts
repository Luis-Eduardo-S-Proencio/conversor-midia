import { readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { fixture } from './image-tool.ts'
import { openPanel } from './dock.ts'
import { errorsOf, makePdf, watchErrors } from './kit-tool.ts'
import { centerOf, swipe } from './touch.ts'
import { canDecodeVideo, videoFixture } from './video-tool.ts'

// O uso real no celular (28/12/2026): a foto que o Android só entrega uma vez, a aba que ele descarta, o dedo que rola.

test.beforeEach(({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'Só no celular.')
  watchErrors(page)
})

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const preview = (page: Page) => page.getByRole('img', { name: /^Prévia: / })
const onPhoto = (page: Page, name: string) => page.getByRole('group', { name: 'Foto editada' }).getByRole('button', { name, exact: true })
const group = (page: Page, name: string) => page.getByRole('group', { name: 'Grupos de edição' }).getByRole('button', { name, exact: true })

async function openPhoto(page: Page, files: string | string[] = fixture('foto.jpg')) {
  await page.goto('/imagens/editar')
  await page.locator('input[type="file"]').first().setInputFiles(files)
  await expect(preview(page)).toBeAttached({ timeout: 30_000 })
}

/** Uma cor da prévia, no meio da foto. */
const previewPixel = (page: Page) =>
  preview(page).evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    return [...(canvas.getContext('2d')?.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data ?? [])]
  })

async function addRectangle(page: Page) {
  await group(page, 'Texto e elementos').click()
  await page.getByRole('button', { name: 'Adicionar retângulo', exact: true }).click()
  await expect(onPhoto(page, 'Retângulo')).toBeVisible()
}

for (const [name, path] of [['Editar', '/imagens/editar'], ['Converter', '/imagens/converter']] as const) {
  test(`${name}: a foto que o aparelho recusa depois da primeira leitura continua funcionando`, async ({ page }, info) => {
    const file = info.outputPath('1000257945.jpg')
    writeFileSync(file, readFileSync(fixture('foto.jpg')))
    await page.goto(path)
    await page.locator('input[type="file"]').first().setInputFiles(file)
    if (name === 'Editar') await expect(preview(page)).toBeAttached({ timeout: 30_000 })
    else await expect(page.getByRole('button', { name: /^Converter/ }).last()).toBeEnabled({ timeout: 30_000 })
    // O arquivo mudou de data no aparelho: daqui em diante o Chrome recusa qualquer leitura do original.
    utimesSync(file, new Date(0), new Date(0))
    if (name === 'Converter') {
      await page.getByRole('button', { name: /^Converter/ }).last().click()
      await expect(page.getByRole('button', { name: /^Baixar/ }).first()).toBeVisible({ timeout: 30_000 })
      return
    }
    await addRectangle(page)
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    await page.getByRole('dialog', { name: 'Exportar' }).getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Imagem pronta' })).toBeVisible({ timeout: 30_000 })
  })
}

test('a foto volta sozinha quando o celular apaga a imagem da tela em segundo plano', async ({ page }) => {
  await openPhoto(page)
  const before = await previewPixel(page)
  await preview(page).evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
  })
  expect((await previewPixel(page))[3]).toBe(0)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => previewPixel(page)).toEqual(before)
})

test('a aba descartada pelo celular volta com a foto e a edição, e sair do editor apaga o rascunho', async ({ page }) => {
  await openPhoto(page, [fixture('foto.jpg'), fixture('paisagem.png')].slice(0, 1))
  await addRectangle(page)
  await page.waitForTimeout(700)
  page.on('dialog', (dialog) => void dialog.accept())
  await page.reload()
  await expect(preview(page)).toBeAttached({ timeout: 30_000 })
  await expect(page.getByText('Sua edição foi recuperada.').first()).toBeVisible()
  await expect(onPhoto(page, 'Retângulo')).toBeVisible()
  // Uma segunda vez, a partir do que voltou.
  await page.waitForTimeout(4500)
  await page.reload()
  await expect(onPhoto(page, 'Retângulo')).toBeVisible({ timeout: 30_000 })
  await page.waitForTimeout(4500)
  // O voltar pergunta; descartado, não sobra nada no aparelho.
  await page.getByRole('button', { name: 'Voltar', exact: true }).click()
  await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  await expect(page).toHaveURL(/\/imagens$/)
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            const request = indexedDB.open('media-tools-rascunhos')
            request.onsuccess = () => {
              const all = request.result.transaction(['files', 'states']).objectStore('files').count()
              all.onsuccess = () => {
                resolve(all.result)
                request.result.close()
              }
            }
          }),
      ),
    )
    .toBe(0)
})

test('em outra aba, a edição que ficou é oferecida, e pode ser descartada', async ({ page, context }) => {
  await openPhoto(page)
  await addRectangle(page)
  await page.waitForTimeout(700)
  const other = await context.newPage()
  // Enquanto o editor está aberto, a edição é só dele.
  await other.goto('/imagens/editar')
  await expect(other.getByRole('button', { name: 'Selecionar imagens' })).toBeVisible()
  await other.waitForTimeout(500)
  await expect(other.getByText('Continuar a edição anterior?')).toHaveCount(0)
  await page.close()
  // A aba fechada leva um instante para soltar a edição.
  await expect(async () => {
    await other.reload()
    await expect(other.getByRole('heading', { name: 'Continuar a edição anterior?' })).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 15_000 })
  await other.getByRole('button', { name: 'Continuar edição' }).click()
  await expect(onPhoto(other, 'Retângulo')).toBeVisible({ timeout: 30_000 })
})

test('arrastar para baixo na foto não puxa a página para atualizar', async ({ page }) => {
  await openPhoto(page)
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY)).toBe('none')
  await group(page, 'Privacidade').click()
  const [from, to] = [await centerOf(preview(page), 0.3, 0.2), await centerOf(preview(page), 0.6, 0.9)]
  await swipe(page, from, to)
  const area = page.getByRole('button', { name: 'Área 1', exact: true })
  await expect(area).toBeVisible()
  // A marca de seleção não fica tracejada em branco quando a área não está escolhida.
  await page.getByRole('button', { name: 'Voltar aos grupos' }).click()
  await expect(area).toHaveCount(0)
  // Fora do editor, a página volta ao normal.
  await page.goto('/imagens')
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY)).toBe('auto')
})

test('passar o dedo por cima do controle não mexe nele; arrastar para o lado mexe, e a barra rola até as outras opções', async ({ page }) => {
  await openPhoto(page)
  await group(page, 'Ajustes').click()
  const slider = page.getByRole('slider', { name: 'Brilho' })
  await expect(slider).toBeVisible()
  await page.waitForTimeout(400)
  const start = await centerOf(slider, 0.8)
  // Sobe com o dedo em cima do controle, um pouco torto, como o polegar faz.
  await swipe(page, start, { x: start.x - 14, y: start.y - 160 })
  await expect(slider).toHaveValue('0')
  // Encostar também não muda.
  await page.waitForTimeout(500)
  await page.touchscreen.tap(start.x, start.y)
  await expect(slider).toHaveValue('0')
  const thumb = await centerOf(slider)
  await swipe(page, thumb, { x: thumb.x + 90, y: thumb.y + 6 })
  expect(Number(await slider.inputValue())).toBeGreaterThan(0)

  const bar = page.locator('[data-dock-row]')
  const last = page.getByRole('button', { name: 'Sépia', exact: true })
  await expect(last).not.toBeInViewport()
  const middle = await centerOf(bar, 0.85)
  await swipe(page, middle, { x: middle.x - 260, y: middle.y })
  await expect.poll(() => bar.evaluate((element) => element.scrollLeft)).toBeGreaterThan(100)
  await expect(last).toBeInViewport()
  await last.tap()
  await expect(page.getByRole('slider', { name: 'Sépia' })).toBeVisible()
  await expect(slider).toHaveCount(0)
})

test('com um grupo aberto, nada cobre a foto: dá para mover o texto e recortar sem fechar nada', async ({ page }) => {
  await openPhoto(page)
  const overBar = async () => {
    const photo = await preview(page).boundingBox()
    const line = await page.locator('[data-dock-control]').locator('..').boundingBox()
    expect(photo && line && photo.y + photo.height).toBeLessThanOrEqual((line?.y ?? 0) + 1)
  }
  await group(page, 'Recorte e tamanho').tap()
  const area = page.getByRole('group', { name: /Área de recorte/ })
  const before = await area.boundingBox()
  await page.waitForTimeout(400)
  await overBar()
  const corner = page.getByRole('button', { name: /canto superior esquerdo/i }).or(page.locator('.ReactCrop__drag-handle.ord-nw')).first()
  const from = await centerOf(corner)
  await swipe(page, from, { x: from.x + 70, y: from.y + 50 })
  expect((await area.boundingBox())?.width).toBeLessThan((before?.width ?? 0) - 40)
  await expect(page.getByRole('group', { name: 'Recorte e tamanho', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Voltar aos grupos' }).tap()
  await group(page, 'Texto e elementos').tap()
  await page.getByRole('button', { name: 'Adicionar elipse' }).tap()
  await page.getByRole('button', { name: 'Opacidade', exact: true }).tap()
  await expect(page.getByRole('slider', { name: 'Opacidade' })).toBeVisible()
  await page.waitForTimeout(400)
  await overBar()
  const ellipse = onPhoto(page, 'Elipse')
  const at = await centerOf(ellipse)
  await swipe(page, at, { x: at.x + 40, y: at.y + 30 })
  expect((await centerOf(ellipse)).x).toBeGreaterThan(at.x + 25)
  // O controle continua aberto: nada foi fechado para mover.
  await expect(page.getByRole('slider', { name: 'Opacidade' })).toBeVisible()
})

for (const editor of [
  { name: 'Editar PDF', path: '/documentos/editar', panel: 'Inserir', add: 'Adicionar texto', item: /^Texto/, area: 'Página 1' },
  { name: 'Editar vídeo', path: '/videos/editar', panel: 'Texto e legendas', add: 'Novo texto', item: /Oi/, area: 'Linha do tempo do vídeo editado' },
] as const) {
  test(`${editor.name}: Copiar vira Colar e, ao colar, volta a Copiar`, async ({ page }) => {
    await page.goto(editor.path)
    if (editor.name === 'Editar vídeo') test.skip(!(await canDecodeVideo(page)), 'o navegador de teste não lê vídeo')
    await page.locator('input[type="file"]').first().setInputFiles(editor.name === 'Editar PDF' ? await makePdf(['Contrato'], 'contrato.pdf') : videoFixture('segundos.mp4'))
    await openPanel(page, editor.panel)
    await page.locator('[data-dock-row]').getByRole('button', { name: editor.add, exact: true }).tap()
    await page.keyboard.type('Oi')
    await page.getByRole('button', { name: 'Voltar às ações' }).tap()
    const actions = page.getByRole('group', { name: /^Ações: / })
    const items = page.getByRole('group', { name: editor.area, exact: true }).getByRole('button', { name: editor.item })
    await expect(items).toHaveCount(1)
    for (const total of [2, 3]) {
      await actions.getByRole('button', { name: 'Copiar', exact: true }).tap()
      await actions.getByRole('button', { name: 'Colar', exact: true }).tap()
      await expect(items).toHaveCount(total)
      await expect(actions.getByRole('button', { name: 'Copiar', exact: true })).toBeVisible()
      await expect(actions.getByRole('button', { name: 'Colar', exact: true })).toHaveCount(0)
    }
  })
}
