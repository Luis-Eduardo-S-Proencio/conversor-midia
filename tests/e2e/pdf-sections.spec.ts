import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib'
import { expect, test } from '@playwright/test'
import { chooseFiles, errorsOf, loadPdf, makePdf, openTool, pdfText, process, type Payload } from './kit-tool.ts'

// O grupo PDF de PDF e documentos: o que cada ferramenta precisa manter do arquivo original (tamanhos, giros, links,
// marcadores, campos, dados do documento). Numerar páginas e Adicionar marca-d'água ficam em pdf-edit.spec.ts.

test.describe.configure({ timeout: 90_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

/** Páginas de tamanhos e giros diferentes, com link entre elas, link para fora, marcador, campo e dados do documento. */
async function richPdf(): Promise<Payload> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.TimesRoman)
  doc.setTitle('Contrato de teste')
  doc.setAuthor('Autora de teste')
  const sizes: Array<[number, number]> = [[595, 842], [842, 595], [300, 500], [595, 842]]
  const pages = sizes.map((size, index) => {
    const page = doc.addPage(size)
    page.drawText(`Página número ${index + 1}`, { x: 40, y: size[1] - 80, size: 16, font })
    page.drawRectangle({ x: 40, y: 100, width: 120, height: 60, borderColor: rgb(0, 0, 0), borderWidth: 1 })
    return page
  })
  pages[2]?.setRotation(degrees(90))
  const [first, , third] = pages
  if (!first || !third) throw new Error('sem páginas')
  const { context } = doc
  const link = (entries: Record<string, unknown>) => context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [40, 700, 200, 720], Border: [0, 0, 0], ...entries } as never))
  first.node.set(PDFName.of('Annots'), context.obj([link({ Dest: [third.ref, 'Fit'] }), link({ A: { Type: 'Action', S: 'URI', URI: PDFString.of('https://exemplo.com.br/') } })]))
  const outline = context.nextRef()
  const item = context.register(context.obj({ Title: PDFString.of('Terceira'), Parent: outline, Dest: [third.ref, 'Fit'] } as never))
  context.assign(outline, context.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 } as never))
  doc.catalog.set(PDFName.of('Outlines'), outline)
  doc.getForm().createTextField('nome').addToPage(first, { x: 40, y: 300, width: 200, height: 24 })
  return { name: 'rico.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }
}

const sizesOf = (doc: PDFDocument) => doc.getPages().map((page) => [Math.round(page.getWidth()), Math.round(page.getHeight()), page.getRotation().angle])
const linksOf = (doc: PDFDocument, index: number) => {
  const list = doc.getPage(index).node.lookupMaybe(PDFName.of('Annots'), PDFArray)
  return (list?.asArray() ?? []).flatMap((ref) => {
    const node = doc.context.lookupMaybe(ref, PDFDict)
    return node?.lookup(PDFName.of('Subtype')) === PDFName.of('Link') ? [node] : []
  })
}

test('juntar: tamanhos, giros, links, marcadores, campos e título continuam; nada vira imagem', async ({ page }) => {
  await openTool(page, '/documentos/organizar?modo=unir', 'Juntar PDF')
  await chooseFiles(page, [await richPdf(), await makePdf(['Fim'], 'fim.pdf')])
  const { bytes } = await process(page, 'Juntar PDFs')
  const doc = await loadPdf(bytes)
  expect(sizesOf(doc)).toEqual([[595, 842, 0], [842, 595, 0], [300, 500, 90], [595, 842, 0], [595, 842, 0]])
  expect((await pdfText(bytes)).map((text) => text.trim())).toEqual(['Página número 1', 'Página número 2', 'Página número 3', 'Página número 4', 'Fim'])
  const links = linksOf(doc, 0)
  expect(links).toHaveLength(2)
  // O link de dentro leva à terceira página do arquivo novo.
  expect(links[0]?.lookup(PDFName.of('Dest'), PDFArray).get(0)).toBe(doc.getPage(2).ref)
  expect(doc.catalog.has(PDFName.of('Outlines'))).toBe(true)
  expect(doc.getForm().getFields().map((field) => field.getName())).toEqual(['nome'])
  expect(doc.getTitle()).toBe('Contrato de teste')
  expect(doc.getAuthor()).toBe('Autora de teste')
})

test('extrair: o que não é da página não vai junto, e o link sem destino é avisado', async ({ page }) => {
  await openTool(page, '/documentos/organizar?modo=extrair', 'Extrair páginas')
  await chooseFiles(page, [await richPdf()])
  await page.getByLabel('Páginas a extrair').fill('1-2')
  await page.getByLabel('Páginas a extrair').blur()
  const { bytes } = await process(page, 'Extrair páginas')
  const doc = await loadPdf(bytes)
  expect(sizesOf(doc)).toEqual([[595, 842, 0], [842, 595, 0]])
  expect(linksOf(doc, 0)).toHaveLength(1)
  // As páginas de fora não ficam escondidas dentro do arquivo.
  expect(Buffer.from(await doc.save({ useObjectStreams: false })).toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(2)
  await expect(page.getByText('Os links para páginas que não fazem parte do novo PDF foram removidos.').filter({ visible: true })).toBeVisible()
})

test('girar: soma ao giro que a página já tinha, sem cortar', async ({ page }) => {
  await openTool(page, '/documentos/organizar?modo=girar', 'Girar PDF')
  await chooseFiles(page, [await richPdf()])
  await page.getByRole('button', { name: 'Girar todas à direita' }).click()
  const { bytes } = await process(page, 'Salvar PDF')
  expect(sizesOf(await loadPdf(bytes))).toEqual([[595, 842, 90], [842, 595, 90], [300, 500, 180], [595, 842, 90]])
})

test('dividir: a prévia diz em que arquivo fica cada página', async ({ page }) => {
  await openTool(page, '/documentos/organizar?modo=dividir', 'Dividir PDF')
  await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3', 'P4', 'P5'])])
  await page.getByLabel('Como dividir').selectOption('every')
  await expect(page.getByRole('heading', { level: 3, name: /^Arquivo \d/ })).toHaveText(['Arquivo 1: páginas 1 a 2', 'Arquivo 2: páginas 3 a 4', 'Arquivo 3: página 5'])
  await expect(page.getByRole('list', { name: 'Páginas do arquivo 2' }).getByRole('listitem')).toHaveCount(2)
  // Por intervalos, a página que ficou de fora aparece à parte.
  await page.getByLabel('Como dividir').selectOption('ranges')
  await page.getByLabel('Intervalos').fill('1-2, 4-')
  await expect(page.getByRole('heading', { level: 3, name: 'Fora da divisão: página 3' })).toBeVisible()
})
