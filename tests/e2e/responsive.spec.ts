import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { expectNoAxeViolations } from './image-tool.ts'
import { chooseFiles, errorsOf, makePdf, openTool, process } from './kit-tool.ts'
import { horizontalOverflow } from './video-tool.ts'

// As telas com arquivo aberto nos tamanhos fora de 360, 768 e 1280 px: o celular deitado e o de 320 px.

test.skip(({ isMobile }) => !isMobile, 'telas de celular')

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const sample = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url))

const EDITORS = [
  { path: '/imagens/editar', heading: 'Editar imagem', file: 'images/quadrantes.png', group: 'Ajustes' },
  { path: '/videos/editar', heading: 'Editar vídeo', file: 'videos/segundos.mp4', group: null },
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

/** Editar vídeo: a barra e as opções ficam em uma coluna ao lado da prévia, e um painel aberto não a cobre. */
async function phoneVideoLandscape(page: Page, size: { width: number; height: number }) {
  const shown = await boxOf(page, 'Prévia')
  const zone = await page.locator('[data-phone-zone]').boundingBox()
  if (!zone) throw new Error('a barra saiu da tela')
  expect(zone.x >= shown.x + shown.width - 1 || zone.x + zone.width <= shown.x + 1, 'ao lado da prévia').toBe(true)
  expect(zone.y + zone.height).toBeLessThanOrEqual(size.height + 1)
  for (const name of ['Cortar', 'Mais']) {
    await page.getByRole('toolbar').getByRole('button', { name, exact: true }).click()
    const panel = page.locator('[data-phone-panel]')
    // O painel entra subindo: confere onde ele para.
    await expect.poll(async () => { const box = await panel.boundingBox(); return box ? box.y + box.height : Infinity }).toBeLessThanOrEqual(size.height + 1)
    expect((await panel.boundingBox())?.x ?? 0).toBeGreaterThanOrEqual(zone.x - 1)
    expect(await horizontalOverflow(page)).toBe(0)
    await expectNoAxeViolations(page)
    await page.getByRole('button', { name: 'Pronto' }).click()
  }
}

for (const editor of EDITORS) {
  test(`${editor.heading}, deitado: a prévia fica à vista, e as opções do grupo tomam a coluna dos grupos`, async ({ page }) => {
    await page.setViewportSize(LANDSCAPE[0])
    await openEditor(page, editor)

    for (const size of LANDSCAPE) {
      await page.setViewportSize(size)
      await expect.poll(async () => (await boxOf(page, 'Prévia')).height, 'altura da prévia').toBeGreaterThanOrEqual(170)
      expect(await horizontalOverflow(page)).toBe(0)
      if (editor.group === null) {
        await phoneVideoLandscape(page, size)
        continue
      }

      const group = page.getByRole('group', { name: 'Grupos de edição' }).getByRole('button', { name: editor.group })
      expect((await group.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await group.click()
      const options = page.getByRole('group', { name: editor.group, exact: true }).and(page.locator('[data-editor-bar]'))
      await expect(options).toBeVisible()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      // As opções ficam ao lado da prévia, e o controle aberto, embaixo: nada passa por cima dela.
      const shown = await boxOf(page, 'Prévia')
      const column = await options.boundingBox()
      expect((column?.x ?? 0) + (column?.width ?? size.width)).toBeLessThanOrEqual(shown.x + 1)
      expect((column?.y ?? 0) + (column?.height ?? size.height)).toBeLessThanOrEqual(size.height + 1)
      expect(shown.height, 'altura da prévia com o grupo aberto').toBeGreaterThanOrEqual(130)
      const control = await page.locator('[data-dock-control]').boundingBox()
      if (control) expect(control.y).toBeGreaterThanOrEqual(shown.y + shown.height - 1)
      expect(await horizontalOverflow(page)).toBe(0)
      await expectNoAxeViolations(page)
      await options.getByRole('button', { name: 'Voltar aos grupos' }).click()
      await expect(page.getByRole('group', { name: 'Grupos de edição' })).toBeVisible()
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

test('em 320 px, os cinco botões de cada página têm pelo menos 24 px, em uma linha só', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openTool(page, '/documentos/organizar', 'Organizar páginas')
  await chooseFiles(page, [await makePdf(['A', 'B'], 'a.pdf')])
  const names = ['Mover a página 1 para trás', 'Mover a página 1 para a frente', 'Girar a página 1', 'Duplicar a página 1', 'Excluir a página 1']
  await expect(page.getByRole('button', { name: 'Excluir a página 1', exact: true })).toBeVisible({ timeout: 30_000 })
  const boxes = await Promise.all(names.map((name) => page.getByRole('button', { name, exact: true }).boundingBox()))
  for (const [index, box] of boxes.entries()) {
    expect(box?.width ?? 0, names[index]).toBeGreaterThanOrEqual(24)
    expect(box?.y).toBe(boxes[0]?.y)
  }
  expect(await horizontalOverflow(page)).toBe(0)
})

test('em 320 px, a lista de resultados mostra o nome inteiro de cada arquivo', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openTool(page, '/documentos/organizar?modo=dividir', 'Dividir PDF')
  await chooseFiles(page, [await makePdf(['A', 'B'], 'Contrato de prestação de serviços.pdf')])
  await process(page, 'Dividir PDF')
  const list = page.getByRole('list', { name: 'Arquivos prontos' })
  await expect(list.getByRole('listitem')).toHaveCount(2)
  for (const name of await list.getByText(/\.pdf$/).all()) expect(await name.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  expect(await horizontalOverflow(page)).toBe(0)
})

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
