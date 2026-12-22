import { readFile } from 'node:fs/promises'
import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { fixture } from './image-tool.ts'
import { documentFixture, errorsOf, loadPdf, makePdf, openTool, pdfText, process, type Payload } from './kit-tool.ts'
import { PUBLIC_ROUTES } from './routes.ts'
import { videoFixture } from './video-tool.ts'

// Arquivos estragados em todas as ferramentas, e arquivos grandes nas que mais sofrem com eles: nada trava,
// nada quebra a página, e a pessoa sempre recebe uma explicação ou um resultado.

// A gravação do Playwright tenta baixar a miniatura estragada por fetch, e a CSP (com razão) acusa.
test.use({ trace: 'off' })
test.describe.configure({ timeout: 150_000 })
test.skip(({ browserName }) => browserName !== 'chromium')
test.skip(({ viewport }) => viewport?.width !== 1280, 'não depende da largura')

/** Ferramentas com tela própria, já cobertas pelos testes delas. */
const OWN_PAGE = /^\/(imagens\/(converter|comprimir|melhorar|colagem)|videos\/(editar|recortar|comprimir|converter|gif)|documentos\/(editar|assinar)|audio\/editar)$/
/** Sem arquivo de entrada. */
const NO_INPUT = /^\/(utilitarios\/(qr-code|codigo-de-barras|senhas|unidades)|audio\/gravar)$/
/** O Converter PDF abre PDF, documentos do Office e fotos: cada origem, estragada, também (eram ferramentas separadas). */
const CONVERTER_SOURCES: ReadonlyArray<{ path: string; heading: string; source?: string }> = [
  { path: '/documentos/converter?de=word', heading: 'Word para PDF' },
  { path: '/documentos/converter?de=excel', heading: 'Excel para PDF' },
  { path: '/documentos/converter?de=powerpoint', heading: 'PowerPoint para PDF' },
  { path: '/documentos/converter?de=imagens', heading: 'Imagens para PDF' },
  // Os formatos antigos têm leitor próprio.
  { path: '/documentos/converter?de=word', heading: 'Word para PDF', source: 'relatorio.doc' },
  { path: '/documentos/converter?de=excel', heading: 'Excel para PDF', source: 'graficos.xls' },
  { path: '/documentos/converter?de=powerpoint', heading: 'PowerPoint para PDF', source: 'slides.ppt' },
]
/** As ferramentas, todas com o título escrito (só o do Início muda com a largura). */
const isTool = (route: (typeof PUBLIC_ROUTES)[number]): route is Extract<(typeof PUBLIC_ROUTES)[number], { heading: string }> =>
  typeof route.heading === 'string' && /^\/(imagens|videos|documentos|audio|utilitarios)\/./.test(route.path) && !OWN_PAGE.test(route.path) && !NO_INPUT.test(route.path)
const TOOLS: typeof CONVERTER_SOURCES = [...PUBLIC_ROUTES.filter(isTool).map(({ path, heading }) => ({ path, heading })), ...CONVERTER_SOURCES]

function sourceFor(path: string): string {
  if (path === '/documentos/converter?de=word') return documentFixture('relatorio.docx')
  if (path === '/documentos/converter?de=excel') return documentFixture('vendas.xlsx')
  if (path === '/documentos/converter?de=powerpoint') return documentFixture('slides.pptx')
  if (path.startsWith('/imagens') || path === '/documentos/converter?de=imagens') return fixture('foto.jpg')
  if (path.startsWith('/documentos') || path.startsWith('/utilitarios')) return documentFixture('relatorio.pdf')
  return videoFixture('segundos.mp4')
}

/** Cortado na metade e com um pedaço trocado por lixo. */
async function broken(path: string): Promise<{ cut: Payload; noisy: Payload }> {
  const bytes = await readFile(path)
  const name = path.split(/[\\/]/).at(-1) ?? 'arquivo'
  const noisy = Buffer.from(bytes)
  for (let at = Math.floor(bytes.length * 0.3); at < bytes.length * 0.6; at += 3) noisy[at] = (at * 37) & 255
  return { cut: { name, mimeType: '', buffer: bytes.subarray(0, Math.floor(bytes.length / 2)) }, noisy: { name, mimeType: '', buffer: noisy } }
}

/** Espera o arquivo ser aceito ou recusado; aceito, processa e espera acabar, de um jeito ou de outro. */
async function settle(page: Page) {
  const status = page.getByRole('status').first()
  const panel = page.getByRole('main').locator('section').filter({ has: page.getByRole('heading', { level: 2, name: /^(Opções|Começar)$/ }) })
  await expect(page.getByText('Abrindo…')).toHaveCount(0, { timeout: 60_000 })
  await expect(status).not.toBeEmpty({ timeout: 60_000 })
  const start = panel.locator('div.hidden.gap-2 button').first()
  if ((await start.count()) === 0 || !(await start.isEnabled())) return
  await start.click()
  const ended = page.getByRole('alert').or(page.getByRole('region', { name: 'Baixar o resultado' }))
  // Ferramenta que pergunta antes de começar (Transcrever áudio: baixar o modelo) recebe o sim, o último botão da janela.
  const question = page.getByRole('alertdialog')
  await expect(ended.or(question).first()).toBeVisible({ timeout: 90_000 })
  if (await question.isVisible()) await question.getByRole('button').last().click()
  await expect(ended.first()).toBeVisible({ timeout: 90_000 })
}

for (const { path, heading, source } of TOOLS) {
  test(`${path}${source ? ` (${source})` : ''}: arquivo estragado não trava nem quebra a página`, async ({ page }) => {
    const { cut, noisy } = await broken(source ? documentFixture(source) : sourceFor(path))
    for (const file of [cut, noisy]) {
      await openTool(page, path, heading)
      await page.locator('input[type="file"]').first().setInputFiles(file)
      await settle(page)
      expect(errorsOf(page)).toEqual([])
      await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible()
    }
  })
}

test.describe('arquivos grandes', () => {
  test('501 páginas: unir e abrir, sem limite de páginas', async ({ page }) => {
    const pages = Array.from({ length: 500 }, (_, index) => `P${index + 1}`)
    await openTool(page, '/documentos/organizar?modo=unir', 'Organizar PDF')
    await page.locator('input[type="file"]').first().setInputFiles([await makePdf(pages, 'a.pdf'), await makePdf(['X'], 'b.pdf')])
    const merged = await process(page, 'Unir PDFs')
    expect((await loadPdf(merged.bytes)).getPageCount()).toBe(501)

    await openTool(page, '/documentos/organizar?modo=girar', 'Organizar PDF')
    await page.locator('input[type="file"]').first().setInputFiles(await makePdf([...pages, 'X'], 'grande.pdf'))
    // Abre inteiro: a última página está no quadro.
    await expect(page.getByRole('button', { name: 'Girar a página 501 para a direita' })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('status').filter({ hasText: 'grande.pdf pronto.' })).toBeAttached()
    expect(errorsOf(page)).toEqual([])
  })

  test('300 páginas: numerar no editor e comprimir', async ({ page }) => {
    const file = await makePdf(Array.from({ length: 300 }, (_, index) => `Texto ${index + 1}`), 'longo.pdf')
    await openTool(page, '/documentos/editar?painel=todas-as-paginas', 'Editar PDF')
    await page.locator('input[type="file"]').first().setInputFiles(file)
    await page.getByRole('tabpanel', { name: 'Em todas as páginas' }).getByRole('switch', { name: 'Numerar as páginas' }).check({ timeout: 60_000 })
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    const sheet = page.getByRole('dialog', { name: 'Exportar' })
    await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(sheet.getByRole('heading', { name: 'PDF pronto' })).toBeVisible({ timeout: 90_000 })
    const [numbered] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Baixar', exact: true }).click()])
    expect((await pdfText(new Uint8Array(await readFile(await numbered.path()))))[299]).toContain('300')

    await openTool(page, '/documentos/comprimir', 'Comprimir PDF')
    await page.locator('input[type="file"]').first().setInputFiles(file)
    expect((await PDFDocument.load((await process(page, /^Comprimir/)).bytes)).getPageCount()).toBe(300)
    expect(errorsOf(page)).toEqual([])
  })

  test('imagem de 48 megapixels: remover fundo termina', async ({ page }) => {
    await page.goto('/')
    const data = await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(8000, 6000)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      context.fillStyle = '#fff'
      context.fillRect(0, 0, 8000, 6000)
      context.fillStyle = '#c00'
      context.fillRect(2000, 2000, 3000, 2000)
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    })
    const payload = { name: 'grande.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(data) }
    await openTool(page, '/imagens/remover-fundo', 'Remover fundo')
    await page.locator('input[type="file"]').first().setInputFiles(payload)
    await settle(page)
    await expect(page.getByRole('region', { name: 'Baixar o resultado' })).toBeVisible()
    expect(errorsOf(page)).toEqual([])
  })
})
