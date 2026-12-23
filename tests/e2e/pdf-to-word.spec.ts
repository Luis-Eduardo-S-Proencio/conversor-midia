import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'
import { expect, test, type Page } from '@playwright/test'
import { PdfPage, buildPdf, courierWidth, flatImage, type PdfOptions } from '../../src/test/pdf-builder.ts'
import { download, expectNoAxeViolations, fileInput, fixture, hasOffscreenCanvas } from './image-tool.ts'
import { action, documentFixture, errorsOf, watchErrors } from './kit-tool.ts'
import { HOME_HEADING } from './routes.ts'
import { horizontalOverflow, trackCspViolations, trackOutgoingRequests } from './video-tool.ts'

// Converter PDF, na conversão para Word (era o PDF para Word): escolher, converter, ver como ficou e baixar. Os PDFs
// são montados aqui (pdf-builder) e o .docx baixado é lido pelo XML dele, sem usar o código que o gerou. Roda
// também no Firefox e no WebKit: a conversão para Word só precisa de Worker (sem OffscreenCanvas, as figuras
// vetoriais ficam de fora, com aviso).

// Com vários navegadores ao mesmo tempo, o WebKit demora a responder neste ambiente.
test.describe.configure({ timeout: 60_000 })

/** O endereço de antes (/documentos/pdf-para-word) leva para cá. */
const PATH = '/documentos/converter?para=word'
const HEADING = 'PDF para Word'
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

const scanned = () => pdf([A4().image(flatImage(8, 8, [180, 180, 180]), 0, 0, 595, 842)], 'escaneado.pdf')

async function openTool(page: Page, path = PATH) {
  watchErrors(page)
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: HEADING })).toBeVisible()
}

async function openPdf(page: Page, file = pdf([contract()])) {
  await fileInput(page).setInputFiles(file)
  await expect(action(page, 'Converter para Word')).toBeEnabled({ timeout: TIMEOUT })
}

async function convert(page: Page) {
  await action(page, 'Converter para Word').click()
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
  // Os dados do arquivo ficam numa linha só ("PDF · 1 página · 2 KB").
  await expect(page.getByRole('list', { name: 'Arquivos escolhidos' }).getByText(/\b1 página\b/)).toBeVisible()
  // Onde o Worker desenha, a primeira página aparece na lista (e no original, depois de converter).
  const drawn = await hasOffscreenCanvas(page)
  if (drawn) await expect(page.getByRole('list', { name: 'Arquivos escolhidos' }).locator('img')).toBeVisible()

  await convert(page)
  const preview = page.getByRole('region', { name: 'Resultado: contrato.docx' })
  await expect(preview).toContainText(`${SENTENCE} ${SENTENCE} preventiva e corretiva.`)
  await expect(preview.getByRole('cell', { name: 'Caneta' })).toBeVisible()
  await expect(preview.locator('img')).toHaveCount(1)
  // E o original, para comparar.
  await page.getByRole('radio', { name: 'Original' }).click()
  await expect(preview).toHaveCount(0)
  if (drawn) await expect(page.getByRole('img', { name: 'Primeira página de contrato.pdf' })).toBeVisible()

  const result = await download(page, action(page, 'Baixar Word'))
  expect(result.name).toBe('contrato.docx')
  const files = unzipSync(result.bytes)
  expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/media/image1.png']))
  expect(paragraphs(result.bytes)).toEqual(['Contrato', `${SENTENCE} ${SENTENCE} preventiva e corretiva.`, 'Valor: R$ 35,00', 'Produto', 'Quantidade', 'Caneta', '10'])
  const xml = strFromU8(files['word/document.xml'] ?? new Uint8Array())
  expect(xml).toContain('<w:tbl>')
  expect(xml).toMatch(/<w:b\/><w:bCs\/>.*?R\$ 35,00/)
  expect(outgoing).toEqual([])
  expect(violations).toEqual([])
  expect(errorsOf(page)).toEqual([])
})

test('a prévia não espreme os itens de lista, nem no celular', async ({ page }) => {
  // No relatório, os itens curtos têm um recuo grande à direita; no celular, a letra para de encolher antes da folha,
  // e o recuo em pontos deixava cerca de 5 px para o texto: uma letra por linha.
  await openTool(page)
  await openPdf(page, { name: 'relatorio.pdf', mimeType: 'application/pdf', buffer: await readFile(documentFixture('relatorio.pdf')) })
  await convert(page)
  const item = page.getByRole('region', { name: 'Resultado: relatorio.docx' }).locator('p', { hasText: 'Primeiro item' })
  await expect(item).toBeVisible()
  const lines = await item.evaluate((paragraph) => paragraph.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(paragraph).lineHeight))
  expect(lines).toBeLessThan(1.5)
})

test('o endereço de antes abre o Converter PDF já na conversão para Word', async ({ page }) => {
  await openTool(page, '/documentos/pdf-para-word')
  await expect(page).toHaveURL(/\/documentos\/converter\?para=word$/)
  await fileInput(page).setInputFiles(pdf([contract()]))
  await expect(page.getByRole('radio', { name: 'Word' })).toBeChecked({ timeout: TIMEOUT })
  await expect(action(page, 'Converter para Word')).toBeEnabled()
})

test('desenhos vetoriais entram como figura (onde o navegador desenha no Worker) ou são avisados', async ({ page }) => {
  await openTool(page)
  await openPdf(page, pdf([contract().blob(150, 500, 30, '00AA00').blob(215, 500, 30, 'AA00AA').blob(280, 500, 30, '0000AA')]))
  await convert(page)
  const result = await download(page, action(page, 'Baixar Word'))
  const media = Object.keys(unzipSync(result.bytes)).filter((path) => path.startsWith('word/media/'))
  if (await hasOffscreenCanvas(page)) expect(media).toHaveLength(2)
  else await expect(page.getByText(/Os desenhos de 1 página .* não foram incluídos/).first()).toBeVisible()
})

test.describe('recusas, com o motivo e sem travar', () => {
  const cases: ReadonlyArray<readonly [title: string, file: () => Parameters<ReturnType<typeof fileInput>['setInputFiles']>[0], message: RegExp]> = [
    ['arquivo vazio', () => ({ name: 'vazio.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) }), /O arquivo está vazio/],
    ['texto comum', () => ({ name: 'nota.pdf', mimeType: 'application/pdf', buffer: Buffer.from('só um texto') }), /Não foi possível abrir o arquivo: ele pode estar danificado ou não ser de um tipo aceito/],
    ['PDF corrompido', () => ({ name: 'quebrado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nlixo') }), /Não foi possível ler o PDF/],
    ['PDF com senha', () => pdf([contract()], 'senha.pdf', { locked: true }), /está protegido por senha.*Proteger PDF/],
    ['ZIP que não é documento do Office', () => ({ name: 'pacote.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004resto') }), /não (abre|é de um formato aceito)/],
  ]
  for (const [title, file, message] of cases) {
    test(title, async ({ page }) => {
      await openTool(page)
      await fileInput(page).setInputFiles(file())
      await expect(page.getByRole('listitem').filter({ hasText: message })).toBeVisible({ timeout: TIMEOUT })
      await expect(action(page, 'Converter para Word')).toBeDisabled()
      // Dá para escolher outro logo em seguida.
      await openPdf(page)
    })
  }
})

test('PDF escaneado: para o Word, explica e manda ao OCR; para o PowerPoint, converte', async ({ page }) => {
  await openTool(page)
  await fileInput(page).setInputFiles(scanned())
  await expect(page.getByText(/Este PDF não tem texto.*OCR e extrair conteúdo/).filter({ visible: true }).first()).toBeVisible({ timeout: TIMEOUT })
  await expect(action(page, 'Converter para Word')).toBeDisabled()
  // Os outros destinos desenham as páginas: sem OffscreenCanvas (WebKit do Playwright), ficam desligados e explicados.
  if (!(await hasOffscreenCanvas(page))) {
    await expect(page.getByRole('radio', { name: 'PowerPoint' })).toBeDisabled()
    await expect(page.getByText(/apenas a conversão para Word está disponível/).first()).toBeVisible()
    return
  }
  await page.getByRole('radio', { name: 'PowerPoint' }).click()
  await expect(action(page, 'Converter para PowerPoint')).toBeEnabled()
})

test('página escaneada no meio: avisa no resultado e entra como figura', async ({ page }) => {
  await openTool(page)
  await openPdf(page, pdf([contract(), A4().image(flatImage(8, 8, [180, 180, 180]), 0, 0, 595, 842)]))
  await convert(page)
  await expect(page.getByText(/1 página é uma imagem escaneada e foi incluída como figura/).first()).toBeVisible()
})

test('cancelar volta a poder converter; outro PDF toma o lugar do anterior', async ({ page }) => {
  await openTool(page)
  await openPdf(page, pdf(longDocument(150), 'longo.pdf'))
  await expect(page.getByRole('list', { name: 'Arquivos escolhidos' }).getByText(/\b150 páginas\b/)).toBeVisible()
  await action(page, 'Converter para Word').click()
  await action(page, 'Cancelar').click()
  await expect(action(page, 'Converter para Word')).toBeEnabled()

  await openPdf(page, pdf([contract()], 'outro.pdf'))
  const chosen = page.getByRole('list', { name: 'Arquivos escolhidos' })
  await expect(chosen.getByText('outro.pdf')).toBeVisible()
  await expect(chosen.getByText('longo.pdf')).toHaveCount(0)
  await convert(page)
  expect((await download(page, action(page, 'Baixar Word'))).name).toBe('outro.docx')

  await action(page, 'Escolher outro arquivo').click()
  await expect(page.getByRole('button', { name: 'Selecionar PDF', exact: true }).first()).toBeFocused()
  expect(errorsOf(page)).toEqual([])
})

test('sair no meio da conversão pede confirmação', async ({ page, browserName }) => {
  // O WebKit do Playwright no Windows cai ao voltar com transição de página (View Transitions), em qualquer tela.
  if (browserName === 'webkit') await page.addInitScript(() => Reflect.deleteProperty(Document.prototype, 'startViewTransition'))
  await page.goto('/')
  // No celular, aparece também nos destaques.
  await page.getByRole('main').getByRole('link', { name: /^PDF para Word/ }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: HEADING })).toBeVisible()
  await openPdf(page, pdf(longDocument(480), 'longo.pdf'))
  await action(page, 'Converter para Word').click()
  await expect(action(page, 'Cancelar')).toBeVisible()
  // No celular, a janela do andamento cobre a tela: quem volta é o gesto do aparelho.
  if (await page.locator('dialog.operation-dialog[open]').isVisible()) await page.evaluate(() => history.back())
  else await page.getByRole('button', { name: 'Voltar' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Cancelar o processamento?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Sair e cancelar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: HOME_HEADING })).toBeVisible()
})

test('um PDF aberto no Início vai para a ferramenta já aberto', async ({ page }) => {
  await page.goto('/')
  await fileInput(page).setInputFiles(pdf([contract()]))
  const sheet = page.getByRole('dialog', { name: 'O que fazer com este arquivo?' })
  await expect(sheet.getByText('contrato.pdf')).toBeVisible()
  // O tipo do arquivo; "PDF" também é o nome de um dos grupos.
  await expect(sheet.locator('span').getByText('PDF', { exact: true })).toBeVisible()
  await sheet.getByRole('link', { name: /^Converter PDF/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Converter PDF' })).toBeVisible()
  await expect(action(page, 'Converter para Word')).toBeEnabled({ timeout: TIMEOUT })
})

test('PDF junto com foto: pede um tipo só; dois PDFs: oferece o Juntar PDF, e não o Converter PDF', async ({ page }) => {
  await page.goto('/')
  const many = page.locator('input[type="file"][multiple]').first()
  await many.setInputFiles([pdf([contract()]), { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await readFile(fixture('foto.jpg')) }])
  await expect(page.getByRole('alert')).toContainText('Escolha arquivos de um tipo só')
  await many.setInputFiles([pdf([contract()]), pdf([contract()], 'b.pdf')])
  const sheet = page.getByRole('dialog', { name: 'O que fazer com estes arquivos?' })
  await expect(sheet.getByRole('link', { name: /^Juntar PDF/ })).toBeVisible()
  await expect(sheet.getByRole('link', { name: /^Converter PDF/ })).toHaveCount(0)
})

test('foto com extensão de PDF: é reconhecida pelo conteúdo e só pode virar PDF', async ({ page }) => {
  await openTool(page)
  await fileInput(page).setInputFiles({ name: 'foto.pdf', mimeType: 'application/pdf', buffer: await readFile(fixture('foto.jpg')) })
  if (!(await hasOffscreenCanvas(page))) {
    await expect(page.getByText(/não tem os recursos necessários/).first()).toBeVisible({ timeout: TIMEOUT })
    return
  }
  await expect(action(page, 'Criar PDF')).toBeEnabled({ timeout: TIMEOUT })
  await expect(page.getByRole('radiogroup', { name: 'Converter para' })).toHaveCount(0)
})

test('documento do Word: só vira PDF', async ({ page }) => {
  await openTool(page)
  await fileInput(page).setInputFiles(documentFixture('relatorio.docx'))
  if (!(await hasOffscreenCanvas(page))) {
    await expect(page.getByText(/não tem os recursos necessários/).first()).toBeVisible({ timeout: TIMEOUT })
    return
  }
  await expect(action(page, 'Converter para PDF')).toBeEnabled({ timeout: TIMEOUT })
  await expect(page.getByRole('radiogroup', { name: 'Converter para' })).toHaveCount(0)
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
  await page.getByRole('region', { name: 'Resultado: contrato.docx' }).focus()
  await expect(page.getByRole('region', { name: 'Resultado: contrato.docx' })).toBeFocused()
  expect(errorsOf(page)).toEqual([])
})
