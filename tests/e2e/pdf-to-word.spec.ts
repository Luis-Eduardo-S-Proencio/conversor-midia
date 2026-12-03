import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'
import { expect, test, type Page } from '@playwright/test'
import { PdfPage, buildPdf, courierWidth, flatImage, type PdfOptions } from '../../src/test/pdf-builder.ts'
import { button, download, expectNoAxeViolations, fileInput, fixture, hasOffscreenCanvas } from './image-tool.ts'
import { horizontalOverflow, trackCspViolations, trackOutgoingRequests } from './video-tool.ts'

// PDF para Word: escolher, converter, ver como ficou e baixar. Os PDFs são montados aqui (pdf-builder) e o
// .docx baixado é lido pelo XML dele, sem usar o código que o gerou.

// Com vários navegadores ao mesmo tempo, o WebKit demora a responder neste ambiente.
test.describe.configure({ timeout: 60_000 })

const PATH = '/documentos/pdf-para-word'
const TIMEOUT = 20_000

const A4 = () => new PdfPage(595, 842)
const pdf = (pages: readonly PdfPage[], name = 'contrato.pdf', options?: PdfOptions) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(buildPdf(pages, options)) })

const SENTENCE = 'O presente instrumento tem por objeto a prestacao de servicos de manutencao'

function contract(): PdfPage {
  const page = A4().text('Contrato', 72, 60, { font: 'Helvetica-Bold', size: 20 })
  page.text(SENTENCE, 72, 100).text(SENTENCE, 72, 112).text('preventiva e corretiva.', 72, 124)
  page.text('Valor:', 72, 150).text('R$ 35,00', 72 + courierWidth('Valor: '), 150, { font: 'Helvetica-Bold' })
  page.grid([72, 250, 522], [180, 200, 220]).text('Produto', 78, 194).text('Quantidade', 256, 194).text('Caneta', 78, 214).text('10', 256, 214)
  return page.image(flatImage(40, 20, [255, 0, 0], [0, 0, 255]), 200, 260, 360, 340)
}

/** Documento demorado: muitas páginas cheias de texto, para dar tempo de cancelar ou sair no meio. */
function longDocument(pages: number): PdfPage[] {
  return Array.from({ length: pages }, () => {
    const page = A4()
    for (let line = 0; line < 60; line += 1) page.text(SENTENCE, 72, 60 + line * 12)
    return page
  })
}

async function openTool(page: Page) {
  await page.goto(PATH)
  await expect(page.getByRole('heading', { level: 1, name: 'PDF para Word' })).toBeVisible()
}

async function openPdf(page: Page, file = pdf([contract()])) {
  await fileInput(page).setInputFiles(file)
  await expect(button(page, 'Converter')).toBeEnabled({ timeout: TIMEOUT })
}

async function convert(page: Page) {
  await button(page, 'Converter').click()
  await expect(page.getByRole('heading', { name: 'Documento convertido' })).toBeFocused({ timeout: TIMEOUT })
}

/** Texto de cada parágrafo do documento. */
function paragraphs(bytes: Uint8Array): string[] {
  const xml = strFromU8(unzipSync(bytes)['word/document.xml'] ?? new Uint8Array())
  return [...xml.matchAll(/<w:p>(.*?)<\/w:p>/gs)].map(([, body = '']) => [...body.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(([, text]) => text).join('')).filter((text) => text !== '')
}

test('converte, mostra como ficou e baixa um .docx editável, sem enviar nada', async ({ page, baseURL }) => {
  const outgoing = trackOutgoingRequests(page, baseURL)
  const violations = await trackCspViolations(page)
  await openTool(page)
  await openPdf(page)
  await expect(page.getByText('1 página', { exact: true })).toBeVisible()
  // Onde o Worker desenha, aparece a primeira página do PDF.
  if (await hasOffscreenCanvas(page)) await expect(page.getByRole('img', { name: 'Primeira página de contrato.pdf' })).toBeVisible()

  await convert(page)
  const preview = page.getByRole('region', { name: 'Como ficou: contrato.docx' })
  await expect(preview).toContainText(`${SENTENCE} ${SENTENCE} preventiva e corretiva.`)
  await expect(preview.getByRole('cell', { name: 'Caneta' })).toBeVisible()
  await expect(preview.locator('img')).toHaveCount(1)

  const result = await download(page, button(page, 'Baixar Word'))
  expect(result.name).toBe('contrato.docx')
  const files = unzipSync(result.bytes)
  expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/media/image1.png']))
  expect(paragraphs(result.bytes)).toEqual(['Contrato', `${SENTENCE} ${SENTENCE} preventiva e corretiva.`, 'Valor: R$ 35,00', 'Produto', 'Quantidade', 'Caneta', '10'])
  const xml = strFromU8(files['word/document.xml'] ?? new Uint8Array())
  expect(xml).toContain('<w:tbl>')
  expect(xml).toMatch(/<w:b\/><w:bCs\/>.*?R\$ 35,00/)
  expect(outgoing).toEqual([])
  expect(violations).toEqual([])
})

test('desenhos vetoriais entram como figura (onde o navegador desenha no Worker) ou são avisados', async ({ page }) => {
  await openTool(page)
  await openPdf(page, pdf([contract().blob(150, 500, 30, '00AA00').blob(215, 500, 30, 'AA00AA').blob(280, 500, 30, '0000AA')]))
  await convert(page)
  const result = await download(page, button(page, 'Baixar Word'))
  const media = Object.keys(unzipSync(result.bytes)).filter((path) => path.startsWith('word/media/'))
  if (await hasOffscreenCanvas(page)) expect(media).toHaveLength(2)
  else await expect(page.getByText(/Desenhos de 1 página .* ficaram de fora/).first()).toBeVisible()
})

test.describe('recusas, com o motivo e sem travar', () => {
  const cases: ReadonlyArray<readonly [title: string, file: () => Parameters<ReturnType<typeof fileInput>['setInputFiles']>[0], message: RegExp]> = [
    ['imagem com extensão de PDF', () => ({ name: 'foto.pdf', mimeType: 'application/pdf', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]) }), /Este arquivo é uma imagem \(PNG\)/],
    ['arquivo vazio', () => ({ name: 'vazio.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) }), /O arquivo está vazio/],
    ['texto comum', () => ({ name: 'nota.pdf', mimeType: 'application/pdf', buffer: Buffer.from('só um texto') }), /não é um PDF/],
    ['PDF corrompido', () => ({ name: 'quebrado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nlixo') }), /Não foi possível ler o PDF/],
    ['PDF com senha', () => pdf([contract()], 'senha.pdf', { locked: true }), /pede senha para abrir/],
    ['PDF escaneado', () => pdf([A4().image(flatImage(8, 8, [180, 180, 180]), 0, 0, 595, 842)], 'escaneado.pdf'), /não tem texto/],
    ['um documento do Word', () => ({ name: 'pronto.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004resto') }), /já é um documento do Word/],
  ]
  for (const [title, file, message] of cases) {
    test(title, async ({ page }) => {
      await openTool(page)
      await fileInput(page).setInputFiles(file())
      await expect(page.getByRole('listitem').filter({ hasText: message })).toBeVisible({ timeout: TIMEOUT })
      await expect(button(page, 'Converter')).toBeDisabled()
      // Dá para escolher outro logo em seguida.
      await openPdf(page)
    })
  }
})

test('página escaneada no meio: avisa no resultado e entra como figura', async ({ page }) => {
  await openTool(page)
  await openPdf(page, pdf([contract(), A4().image(flatImage(8, 8, [180, 180, 180]), 0, 0, 595, 842)]))
  await convert(page)
  await expect(page.getByText(/1 página é uma imagem \(escaneada\)/).first()).toBeVisible()
})

test('cancelar volta a poder converter; trocar de PDF recomeça', async ({ page }) => {
  await openTool(page)
  await openPdf(page, pdf(longDocument(150), 'longo.pdf'))
  await expect(page.getByText('150 páginas', { exact: true })).toBeVisible()
  await button(page, 'Converter').click()
  await button(page, 'Cancelar').click()
  await expect(button(page, 'Converter')).toBeEnabled()

  await openPdf(page, pdf([contract()], 'outro.pdf'))
  await convert(page)
  expect((await download(page, button(page, 'Baixar Word'))).name).toBe('outro.docx')

  await button(page, 'Converter outro PDF').click()
  await expect(button(page, 'Selecionar PDF')).toBeFocused()
})

test('sair no meio da conversão pede confirmação', async ({ page, browserName }) => {
  // O WebKit do Playwright no Windows cai ao voltar com transição de página (View Transitions), em qualquer tela.
  if (browserName === 'webkit') await page.addInitScript(() => Reflect.deleteProperty(Document.prototype, 'startViewTransition'))
  await page.goto('/')
  await page.getByRole('main').getByRole('link', { name: /^PDF para Word/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'PDF para Word' })).toBeVisible()
  await openPdf(page, pdf(longDocument(480), 'longo.pdf'))
  await button(page, 'Converter').click()
  await expect(button(page, 'Cancelar')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Parar a conversão?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Sair e cancelar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Todas as ferramentas para seus arquivos' })).toBeVisible()
})

test('um PDF aberto no Início vai para a ferramenta já aberto', async ({ page }) => {
  await page.goto('/')
  await fileInput(page).setInputFiles(pdf([contract()]))
  const sheet = page.getByRole('dialog', { name: 'O que fazer com este arquivo?' })
  await expect(sheet.getByText('contrato.pdf')).toBeVisible()
  await expect(sheet.getByText('PDF', { exact: true })).toBeVisible()
  await sheet.getByRole('link', { name: /^PDF para Word/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'PDF para Word' })).toBeVisible()
  await expect(button(page, 'Converter')).toBeEnabled({ timeout: TIMEOUT })
})

test('PDF junto com foto: pede um tipo só; dois PDFs: oferece o Organizar PDF (que os une), e não o PDF para Word', async ({ page }) => {
  await page.goto('/')
  const many = page.locator('input[type="file"][multiple]').first()
  await many.setInputFiles([pdf([contract()]), { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await readFile(fixture('foto.jpg')) }])
  await expect(page.getByRole('alert')).toContainText('Escolha arquivos de um tipo só')
  await many.setInputFiles([pdf([contract()]), pdf([contract()], 'b.pdf')])
  const sheet = page.getByRole('dialog', { name: 'O que fazer com estes arquivos?' })
  await expect(sheet.getByRole('link', { name: /^Organizar PDF/ })).toBeVisible()
  await expect(sheet.getByRole('link', { name: /^PDF para Word/ })).toHaveCount(0)
})

test('foto escolhida na ferramenta de PDF: diz o que é', async ({ page }) => {
  await openTool(page)
  await fileInput(page).setInputFiles(fixture('foto.jpg'))
  await expect(page.getByText('Este arquivo é uma imagem (JPG). Escolha um arquivo PDF.').first()).toBeVisible()
})

test('acessível e sem rolagem lateral, vazio, pronto e convertido', async ({ page }) => {
  await openTool(page)
  await expectNoAxeViolations(page)
  expect(await horizontalOverflow(page)).toBe(0)
  await openPdf(page)
  await expectNoAxeViolations(page)
  expect(await horizontalOverflow(page)).toBe(0)
  await convert(page)
  await expectNoAxeViolations(page)
  expect(await horizontalOverflow(page)).toBe(0)
  // A folha da prévia rola e recebe o foco pelo teclado.
  await page.getByRole('region', { name: 'Como ficou: contrato.docx' }).focus()
  await expect(page.getByRole('region', { name: 'Como ficou: contrato.docx' })).toBeFocused()
})
