import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { expectNoAxeViolations } from './image-tool.ts'
import { errorsOf, openTool } from './kit-tool.ts'
import { horizontalOverflow } from './video-tool.ts'

// As telas com arquivo aberto nos tamanhos fora de 360, 768 e 1280 px: o celular deitado e o de 320 px.

test.skip(({ isMobile }) => !isMobile, 'telas de celular')

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const sample = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url))

const EDITORS = [
  { path: '/imagens/editar', heading: 'Editar imagem', file: 'images/quadrantes.png', group: 'Ajustes' },
  { path: '/videos/editar', heading: 'Editar vídeo', file: 'videos/segundos.mp4', group: 'Velocidade' },
  { path: '/documentos/editar', heading: 'Editar PDF', file: 'documents/relatorio.pdf', group: 'Inserir' },
  { path: '/audio/editar', heading: 'Editar áudio', file: 'audio/fala-curta.wav', group: 'Volume' },
] as const

const LANDSCAPE = [
  { width: 667, height: 375 },
  { width: 844, height: 390 },
] as const

async function openEditor(page: Page, editor: (typeof EDITORS)[number]) {
  await openTool(page, editor.path, editor.heading)
  await page.locator('input[type="file"]').first().setInputFiles(sample(editor.file))
  await expect(page.getByRole('button', { name: 'Exportar' })).toBeVisible()
}

async function boxOf(page: Page, label: string) {
  const box = await page.locator(`section[aria-label="${label}"]`).boundingBox()
  if (!box) throw new Error(`${label} ausente`)
  return box
}

for (const editor of EDITORS) {
  test(`${editor.heading}, deitado: a prévia fica à vista, e o grupo abre ao lado dela`, async ({ page }) => {
    await page.setViewportSize(LANDSCAPE[0])
    await openEditor(page, editor)

    for (const size of LANDSCAPE) {
      await page.setViewportSize(size)
      await expect.poll(async () => (await boxOf(page, 'Prévia')).height, 'altura da prévia').toBeGreaterThanOrEqual(170)
      expect(await horizontalOverflow(page)).toBe(0)

      const group = page.getByRole('group', { name: 'Grupos de edição' }).getByRole('button', { name: editor.group })
      expect((await group.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await group.click()
      const sheet = page.getByRole('dialog', { name: editor.group })
      await expect(sheet).toBeVisible()
      // O conteúdo da prévia termina onde o painel começa.
      await expect
        .poll(async () => {
          const shown = await page.locator('[data-beside-sheet]').boundingBox()
          const panel = await sheet.boundingBox()
          return shown && panel ? shown.x + shown.width <= panel.x + 1 && shown.width > 200 && panel.y + panel.height <= size.height + 1 : false
        })
        .toBe(true)
      await expectNoAxeViolations(page)
      await sheet.getByRole('button', { name: 'Fechar' }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
  })

  test(`${editor.heading}, em 320 px: voltar e exportar cabem inteiros`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await openEditor(page, editor)
    const back = await page.getByRole('button', { name: 'Voltar' }).boundingBox()
    expect(back?.width ?? 0).toBeGreaterThanOrEqual(44)
    const save = await page.getByRole('button', { name: 'Exportar' }).boundingBox()
    expect((save?.x ?? 0) + (save?.width ?? 0)).toBeLessThanOrEqual(320)
    expect(await horizontalOverflow(page)).toBe(0)
  })
}

const OPEN_AREAS = [
  { path: '/imagens/editar', heading: 'Editar imagem', category: 'image' },
  { path: '/videos/comprimir', heading: 'Comprimir vídeo', category: 'video' },
  { path: '/documentos/editar', heading: 'Editar PDF', category: 'document' },
  { path: '/audio/editar', heading: 'Editar áudio', category: 'audio' },
  { path: '/utilitarios/compactar', heading: 'Compactar e extrair ZIP', category: 'utility' },
] as const

test('sem arquivo: a área de abrir é um painel de vidro no meio da tela, sobre a luz da categoria', async ({ page }) => {
  for (const tool of OPEN_AREAS) {
    await page.setViewportSize({ width: 412, height: 860 })
    await openTool(page, tool.path, tool.heading)
    const area = page.locator('[data-open-area]')
    await expect(page.locator(`[data-ambient="${tool.category}"]`), tool.heading).toHaveAttribute('data-lit', 'true')
    const box = await area.boundingBox()
    const header = await page.locator('header').boundingBox()
    if (!box || !header) throw new Error(tool.heading)
    expect(Math.round(box.height), tool.heading).toBe(420)
    // O que vem depois da área (os destinos do Comprimir vídeo) conta no meio: ali, ela sobe.
    if (tool.category !== 'video') {
      const above = box.y - (header.y + header.height)
      expect(Math.abs(above - (860 - box.y - box.height)), tool.heading).toBeLessThanOrEqual(12)
    }
    // O botão ocupa a largura do painel, embaixo.
    const button = await area.getByRole('button').boundingBox()
    expect(button?.width ?? 0, tool.heading).toBeGreaterThan(box.width - 40)
    expect((button?.y ?? 0) + (button?.height ?? 0), tool.heading).toBeGreaterThan(box.y + box.height - 24)
    await expectNoAxeViolations(page)

    // Deitado e em 320 px, o painel cabe embaixo da barra do alto, com o botão à vista.
    for (const size of [...LANDSCAPE, { width: 320, height: 568 }]) {
      await page.setViewportSize(size)
      await expect(area.getByRole('button'), `${tool.heading} em ${size.width} px`).toBeInViewport({ ratio: 1 })
      expect(await horizontalOverflow(page), tool.heading).toBe(0)
    }
  }
})

test('com o arquivo aberto, a luz sai e o fundo volta a ser neutro', async ({ page }) => {
  await openTool(page, '/imagens/comprimir', 'Comprimir imagem')
  await expect(page.locator('[data-ambient]')).toHaveCount(1)
  await page.locator('input[type="file"]').first().setInputFiles(sample('images/foto.jpg'))
  await expect(page.locator('[data-open-area]')).toHaveCount(0)
  await expect(page.locator('[data-ambient]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Limpar' }).click()
  await expect(page.locator('[data-ambient]')).toHaveCount(1)
})

test('sobre a luz, os painéis da barra continuam com as cores do tema', async ({ page }) => {
  await openTool(page, '/imagens/editar', 'Editar imagem')
  await page.getByRole('button', { name: 'Outras ferramentas' }).click()
  const [inside, theme] = await page.getByRole('dialog').evaluate((dialog) => {
    const names = ['--color-fg-muted', '--color-fg-subtle', '--color-surface-1', '--color-surface-2']
    const read = (element: Element) => names.map((name) => getComputedStyle(element).getPropertyValue(name).trim())
    return [read(dialog), read(document.documentElement)]
  })
  expect(inside).toEqual(theme)
})

for (const tool of [
  { path: '/imagens/comprimir', heading: 'Comprimir imagem' },
  { path: '/imagens/converter', heading: 'Converter imagem' },
  { path: '/imagens/melhorar', heading: 'Melhorar imagem' },
  { path: '/imagens/remover-fundo', heading: 'Remover fundo' },
]) {
  test(`${tool.heading}, deitado: as partes fixas deixam mais da metade da tela livre`, async ({ page }) => {
    await page.setViewportSize(LANDSCAPE[0])
    await openTool(page, tool.path, tool.heading)
    await page.locator('input[type="file"]').first().setInputFiles(sample('images/foto.jpg'))
    await expect(page.locator('[data-sticky-stage]')).toBeVisible()
    const pinned = await page.evaluate(() =>
      ['header', '[data-sticky-stage]', '[data-action-bar]']
        .map((selector) => document.querySelector<HTMLElement>(selector))
        .filter((element) => element !== null && getComputedStyle(element).position === 'sticky')
        .reduce((sum, element) => sum + (element?.offsetHeight ?? 0), 0),
    )
    expect(pinned).toBeGreaterThan(0)
    expect(pinned).toBeLessThan(LANDSCAPE[0].height / 2)
    expect(await horizontalOverflow(page)).toBe(0)
  })
}

test('em 320 px, o nome da ferramenta aparece inteiro', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  for (const [path, heading] of [
    ['/documentos/remover-linhas-duplicadas', 'Remover linhas duplicadas'],
    ['/utilitarios/informacoes', 'Informações do arquivo'],
    ['/utilitarios/compactar', 'Compactar e extrair ZIP'],
  ] as const) {
    await openTool(page, path, heading)
    const title = page.getByRole('heading', { level: 1, name: heading })
    expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight + 1), heading).toBe(true)
  }
})
