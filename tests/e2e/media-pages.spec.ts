import { expect, test, type Page } from '@playwright/test'
import { expectNoAxeViolations, fileInput, fixture } from './image-tool.ts'
import { PHONE_HOME } from '../../src/pages/home/home-layout.ts'
import { horizontalOverflow, videoFixture } from './video-tool.ts'

// Páginas das categorias: o botão de abrir leva a "O que fazer com este arquivo?", as ferramentas principais vêm
// primeiro (em Utilitários, em dois grupos) e as que ainda são separadas, compactas, pelo editor em que vão entrar.

const document = (name: string) => `tests/fixtures/documents/${name}`

/** A página em formato de aplicativo, só no celular; a mesma regra do site. */
const isPhone = (page: Page) => page.evaluate((query) => matchMedia(query).matches, PHONE_HOME)

const toolLinks = (page: Page) => page.getByRole('main').getByRole('listitem').getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))

for (const page_ of [
  { path: '/imagens', heading: 'Imagens', open: 'Abrir imagens', groups: ['Principais'], file: () => fixture('foto.jpg'), tool: 'Melhorar imagem' },
  { path: '/videos', heading: 'Vídeos', open: 'Abrir vídeo', groups: ['Principais'], file: () => videoFixture('segundos.mp4'), tool: 'Criar GIF' },
  { path: '/documentos', heading: 'PDF e documentos', open: 'Abrir PDF', groups: ['Principais', 'Planilhas', 'PDF', 'Converter PDF'], file: () => document('relatorio.pdf'), tool: 'Assinar PDF' },
  { path: '/audio', heading: 'Áudio', open: 'Abrir áudio', groups: ['Principais', 'Mais ferramentas'], file: undefined, tool: 'Editar áudio' },
  { path: '/utilitarios', heading: 'Utilitários', open: undefined, groups: ['Gerar e calcular', 'Arquivos'], file: undefined, tool: 'Gerador de senhas' },
] as const) {
  test.describe(page_.heading, () => {
    const { file, open } = page_
    if (file && open) {
      test('o botão de abrir leva ao painel com as ferramentas do tipo', async ({ page }) => {
        await page.goto(page_.path)
        await expect(page.getByRole('heading', { level: 1, name: page_.heading })).toBeVisible()
        await expect(page.getByRole('button', { name: open })).toBeVisible()
        await fileInput(page).setInputFiles(file())
        const dialog = page.getByRole('dialog', { name: 'O que fazer com este arquivo?' })
        await expect(dialog).toBeVisible()
        await expect(dialog.getByRole('link', { name: new RegExp(`^${page_.tool}`) })).toBeVisible()
        await expectNoAxeViolations(page)
      })
    }

    test('principais primeiro, as outras pelo editor em que vão entrar, sem rolagem lateral', async ({ page }) => {
      await page.goto(page_.path)
      test.skip(await isPhone(page), 'no celular, as ferramentas como aplicativos')
      await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([...page_.groups])
      await expect(page.getByRole('main').getByRole('link', { name: new RegExp(`^${page_.tool}`) })).toBeVisible()
      expect(await horizontalOverflow(page)).toBe(0)

      const heightsIn = (name: string) => page.getByRole('region', { name, exact: true }).getByRole('link').evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height))
      for (const name of page_.groups) {
        // As principais em cartões com a descrição (em Utilitários, os dois grupos); as outras, compactas.
        const least = name === 'Principais' || page_.path === '/utilitarios' ? 72 : 52
        expect((await heightsIn(name)).every((height) => height >= least), name).toBe(true)
      }
    })

    test('celular: emblema, botão de abrir na largura toda e, como aplicativos, as mesmas ferramentas do computador', async ({ page, browser }) => {
      await page.goto(page_.path)
      test.skip(!(await isPhone(page)), 'no computador e no tablet, os cartões')
      await expect(page.getByRole('heading', { level: 1, name: page_.heading })).toBeVisible()
      // Com título, os grupos dos Utilitários e os de PDF e documentos; o resto, em um painel só.
      await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText(page_.path === '/utilitarios' ? [...page_.groups] : page_.path === '/documentos' ? ['Planilhas', 'PDF', 'Converter PDF'] : [])
      if (open) {
        const button = await page.getByRole('button', { name: open }).boundingBox()
        expect(button?.width).toBeGreaterThanOrEqual((page.viewportSize()?.width ?? 0) - 34)
        // Os formatos aceitos vêm depois das ferramentas.
        const formats = await page.getByText(/^Formatos aceitos: .+\.$/).boundingBox()
        const last = await page.getByRole('main').getByRole('listitem').last().boundingBox()
        expect(formats?.y).toBeGreaterThan((last?.y ?? 0) + (last?.height ?? 0))
      }
      expect(await horizontalOverflow(page)).toBe(0)
      await expectNoAxeViolations(page)

      const computer = await browser.newPage({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 })
      await computer.goto(new URL(page_.path, page.url()).href)
      await expect(computer.getByRole('heading', { level: 1, name: page_.heading })).toBeVisible()
      const expected = await toolLinks(computer)
      await computer.close()
      expect(expected.length).toBeGreaterThan(3)
      expect(await toolLinks(page)).toEqual(expected)
    })

    test('a página é curta: até três telas no celular', async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'mobile', 'a medida do plano é a do celular')
      await page.goto(page_.path)
      await expect(page.getByRole('heading', { level: 1, name: page_.heading })).toBeVisible()
      expect(await page.evaluate(() => window.document.documentElement.scrollHeight)).toBeLessThan(780 * 3)
    })
  })
}

test('PDF e documentos: Planilhas e PDF, cada ferramenta com nome próprio, na ordem pedida', async ({ page }) => {
  await page.goto('/documentos')
  const names = async (group: string) => (await page.getByRole('region', { name: group, exact: true }).getByRole('link').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim())
  await expect(page.getByRole('region', { name: 'Planilhas', exact: true })).toBeVisible()
  expect(await names('Planilhas')).toEqual(['Juntar planilhas', 'Remover linhas duplicadas'])
  expect(await names('PDF')).toEqual(['Juntar PDF', 'Dividir PDF', 'Girar PDF', 'Organizar páginas', 'Extrair páginas', 'Adicionar marca-d’água', 'Numerar páginas'])
  await page.getByRole('link', { name: /^Dividir PDF/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Dividir PDF', exact: true })).toBeVisible()
})

/** Conversões entre PDF e Office, em pares com o nome do programa, sempre lado a lado. */
test('PDF e documentos: as conversões do Office em pares, lado a lado em qualquer largura', async ({ page }) => {
  // Sem a entrada em cascata, que move os cartões enquanto são medidos.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/documentos')
  const section = page.getByRole('region', { name: 'Converter PDF', exact: true })
  await expect(section.getByRole('heading', { level: 3 })).toHaveText(['Word', 'Excel', 'PowerPoint', 'Imagens'])
  const places: number[] = []
  for (const program of ['Word', 'Excel', 'PowerPoint']) {
    const links = section.getByRole('list', { name: program, exact: true }).getByRole('link')
    await expect(links).toHaveCount(2)
    await expect(links.nth(0)).toHaveAccessibleName(new RegExp(`^PDF para ${program}`))
    await expect(links.nth(1)).toHaveAccessibleName(new RegExp(`^${program} para PDF`))
    const [first, second] = [await links.nth(0).boundingBox(), await links.nth(1).boundingBox()]
    expect(second?.y).toBeCloseTo(first?.y ?? -1, 0)
    expect(second?.x).toBeGreaterThanOrEqual((first?.x ?? 0) + (first?.width ?? 0))
    places.push(first?.y ?? 0)
  }
  expect(places).toEqual([...places].sort((a, b) => a - b))
  await section.getByRole('link', { name: /^Word para PDF/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Word para PDF', exact: true })).toBeVisible()
})
