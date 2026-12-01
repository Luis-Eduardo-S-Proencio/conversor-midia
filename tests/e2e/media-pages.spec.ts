import { expect, test } from '@playwright/test'
import { expectNoAxeViolations, fileInput, fixture } from './image-tool.ts'
import { horizontalOverflow, videoFixture } from './video-tool.ts'

// Páginas das categorias: o botão de abrir leva a "O que fazer com este arquivo?", e as ferramentas ficam
// em grupos pela finalidade, com atalhos para cada um.

const document = (name: string) => `tests/fixtures/documents/${name}`

for (const page_ of [
  { path: '/imagens', heading: 'Imagens', open: 'Abrir imagens', groups: ['Converter', 'Editar', 'Comprimir', 'Melhorar', 'Ferramentas adicionais'], file: () => fixture('foto.jpg'), tool: 'Remover fundo' },
  { path: '/videos', heading: 'Vídeos', open: 'Abrir vídeo', groups: ['Editar', 'Converter', 'Comprimir', 'Áudio e legendas'], file: () => videoFixture('segundos.mp4'), tool: 'Adicionar legendas' },
  { path: '/documentos', heading: 'PDF e documentos', open: 'Abrir PDF', groups: ['Converter', 'Organizar', 'Editar', 'Otimizar', 'Proteger', 'OCR e extração'], file: () => document('relatorio.pdf'), tool: 'Assinar PDF' },
  { path: '/audio', heading: 'Áudio', open: 'Abrir áudio', groups: ['Converter', 'Editar', 'Comprimir', 'Gravar'], file: undefined, tool: 'Cortar áudio' },
  { path: '/utilitarios', heading: 'Utilitários', open: undefined, groups: ['Gerar', 'Consultar e comparar', 'Arquivos ZIP'], file: undefined, tool: 'Gerador de senhas' },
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

    test('ferramentas em grupos, com atalhos, sem rolagem lateral', async ({ page }) => {
      await page.goto(page_.path)
      await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([...page_.groups])
      await expect(page.getByRole('navigation', { name: `Grupos de ${page_.heading}` }).getByRole('link')).toHaveText([...page_.groups])
      await expect(page.getByRole('main').getByRole('link', { name: new RegExp(`^${page_.tool}`) })).toBeVisible()
      expect(await horizontalOverflow(page)).toBe(0)

      const heights = await page.getByRole('main').locator('section').getByRole('link').evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height))
      expect(heights.every((height) => height >= 64)).toBe(true)
    })

    test('o atalho leva ao grupo', async ({ page }) => {
      await page.goto(page_.path)
      const last = page_.groups.at(-1) ?? ''
      await page.getByRole('navigation', { name: `Grupos de ${page_.heading}` }).getByRole('link', { name: last }).click()
      await expect(page.getByRole('main').getByRole('heading', { level: 2, name: last })).toBeInViewport()
    })
  })
}
