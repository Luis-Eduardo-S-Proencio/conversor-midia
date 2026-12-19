import { expect, test, type Page } from '@playwright/test'
import { expectNoAxeViolations, fileInput, fixture } from './image-tool.ts'
import { PHONE_HOME } from '../../src/pages/home/home-layout.ts'
import { horizontalOverflow, videoFixture } from './video-tool.ts'

// Páginas das categorias: o botão de abrir leva a "O que fazer com este arquivo?", as ferramentas principais vêm
// primeiro (em Utilitários, em três grupos) e as que ainda são separadas, compactas, pelo editor em que vão entrar.

const document = (name: string) => `tests/fixtures/documents/${name}`

/** A página em formato de aplicativo, só no celular; a mesma regra do site. */
const isPhone = (page: Page) => page.evaluate((query) => matchMedia(query).matches, PHONE_HOME)

const toolLinks = (page: Page) => page.getByRole('main').getByRole('listitem').getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))

for (const page_ of [
  { path: '/imagens', heading: 'Imagens', open: 'Abrir imagens', groups: ['Principais', 'Mais ferramentas'], file: () => fixture('foto.jpg'), tool: 'Melhorar imagem' },
  { path: '/videos', heading: 'Vídeos', open: 'Abrir vídeo', groups: ['Principais'], file: () => videoFixture('segundos.mp4'), tool: 'Criar GIF' },
  { path: '/documentos', heading: 'PDF e documentos', open: 'Abrir PDF', groups: ['Principais', 'Converter PDF', 'Mais ferramentas'], file: () => document('relatorio.pdf'), tool: 'Assinar PDF' },
  { path: '/audio', heading: 'Áudio', open: 'Abrir áudio', groups: ['Principais', 'Mais ferramentas'], file: undefined, tool: 'Editar áudio' },
  { path: '/utilitarios', heading: 'Utilitários', open: undefined, groups: ['Gerar e calcular', 'Arquivos', 'Imagens'], file: undefined, tool: 'Gerador de senhas' },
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
        // As principais em cartões com a descrição (em Utilitários, os três grupos); as outras, compactas.
        const least = name === 'Principais' || page_.path === '/utilitarios' ? 72 : 52
        expect((await heightsIn(name)).every((height) => height >= least), name).toBe(true)
      }
    })

    test('celular: emblema, botão de abrir na largura toda e, como aplicativos, as mesmas ferramentas do computador', async ({ page, browser }) => {
      await page.goto(page_.path)
      test.skip(!(await isPhone(page)), 'no computador e no tablet, os cartões')
      await expect(page.getByRole('heading', { level: 1, name: page_.heading })).toBeVisible()
      // Só nos Utilitários os grupos têm título; nas outras, um painel só.
      await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText(page_.path === '/utilitarios' ? [...page_.groups] : [])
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
