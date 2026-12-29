import { PDFDocument, PDFName, PDFString } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { openPanel, reveal } from './dock.ts'
import { expectNoAxeViolations, fixture } from './image-tool.ts'
import { action, chooseFiles, errorsOf, loadPdf, makePdf, openTool, process, watchErrors, type Payload } from './kit-tool.ts'
import { horizontalOverflow } from './video-tool.ts'

// Auditoria de conformidade de 29/12/2026: o que a pessoa precisa saber antes de usar, e o que fica guardado.

test.describe.configure({ timeout: 90_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

/** Um PDF com o dicionário de uma assinatura digital, como o GOV.BR e os certificados gravam (sem criptografia de verdade). */
async function signedPdf(name = 'assinado.pdf'): Promise<Payload> {
  const doc = await PDFDocument.create()
  for (const text of ['Contrato', 'Anexo']) doc.addPage([595, 842]).drawText(text, { x: 60, y: 760, size: 18 })
  const [page] = doc.getPages()
  if (!page) throw new Error('sem página')
  const { context } = doc
  const value = context.register(context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached', ByteRange: [0, 100, 200, 300] }))
  const field = context.register(context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('assinatura'), Rect: [0, 0, 0, 0], F: 132, P: page.ref, V: value }))
  page.node.set(PDFName.of('Annots'), context.obj([field]))
  doc.catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [field], SigFlags: 3 }))
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save({ useObjectStreams: false })) }
}

const warning = (page: Page) => page.getByText('Este PDF tem assinatura digital', { exact: true })

for (const { path, title, button } of [
  { path: '/documentos/comprimir', title: 'Comprimir PDF', button: 'Comprimir PDF' },
  { path: '/documentos/organizar?modo=girar', title: 'Girar PDF', button: null },
  { path: '/documentos/converter?para=word', title: 'PDF para Word', button: 'Converter para Word' },
  { path: '/documentos/proteger', title: 'Proteger PDF', button: null },
  { path: '/documentos/ocr', title: 'OCR e extrair conteúdo', button: null },
]) {
  test(`PDF já assinado: ${title} avisa antes de processar, e só nele`, async ({ page }) => {
    await openTool(page, path, title)
    await chooseFiles(page, [await signedPdf()])
    await expect(warning(page)).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(/O original não é modificado: guarde-o\./)).toBeVisible()
    await expectNoAxeViolations(page)
    expect(await horizontalOverflow(page)).toBe(0)
    if (button) {
      // O aviso não impede: a pessoa continua podendo processar.
      await process(page, button)
      await expect(warning(page)).toHaveCount(0)
    }
    await openTool(page, path, title)
    await chooseFiles(page, [await makePdf(['Comum'])])
    await expect(page.getByText('teste.pdf').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Lendo o arquivo')).toHaveCount(0)
    await expect(warning(page)).toHaveCount(0)
  })
}

test('PDF já assinado: o editor avisa na janela de exportar', async ({ page }) => {
  await openTool(page, '/documentos/editar', 'Editar PDF')
  await chooseFiles(page, [await signedPdf()])
  await expect(page.getByRole('group', { name: 'Página 1', exact: true })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(warning(page)).toBeVisible()
  await expectNoAxeViolations(page)
})

test('assinatura: a tela de abrir diz que não é GOV.BR nem ICP-Brasil e leva ao serviço oficial', async ({ page }) => {
  await openTool(page, '/documentos/assinar', 'Inserir imagem de assinatura')
  await expect(page.getByText(/não equivale à assinatura eletrônica do GOV\.BR nem à assinatura com certificado ICP-Brasil/)).toBeVisible()
  const link = page.getByRole('link', { name: /serviço oficial e gratuito do GOV\.BR/ })
  await expect(link).toHaveAttribute('href', 'https://www.gov.br/pt-br/servicos/assinatura-eletronica')
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  expect(await horizontalOverflow(page)).toBe(0)
  await expectNoAxeViolations(page)
})

test('Proteger PDF: diz que os limites não são segurança, e a senha usa AES de 256 bits', async ({ page }) => {
  await openTool(page, '/documentos/proteger', 'Proteger PDF')
  await chooseFiles(page, [await makePdf(['Segredo'])])
  await page.getByRole('switch', { name: 'Limitar impressão e edição' }).check()
  await expect(page.getByText(/Não é uma proteção de segurança/)).toBeVisible()
  await page.getByLabel('Senha para abrir', { exact: true }).fill('uma frase longa de teste')
  await page.getByLabel('Repita a senha').fill('uma frase longa de teste')
  const { bytes } = await process(page, 'Proteger PDF')
  const text = Buffer.from(bytes).toString('latin1')
  expect(text).toMatch(/\/CFM\s*\/AESV3/)
  expect(text).toMatch(/\/R\s+6\b/)
  expect(text).toMatch(/\/V\s+5\b/)
  await expect(loadPdf(bytes)).rejects.toThrow()
  expect((await loadPdf(bytes, 'uma frase longa de teste')).getPageCount()).toBe(1)
})

test('Proteger PDF só com limites: o resultado não diz que está protegido', async ({ page }) => {
  await openTool(page, '/documentos/proteger', 'Proteger PDF')
  await chooseFiles(page, [await makePdf(['Livre'])])
  await page.getByRole('switch', { name: 'Limitar impressão e edição' }).check()
  await action(page, 'Proteger PDF').click()
  await expect(page.getByRole('heading', { name: 'Limites aplicados ao PDF' })).toBeVisible({ timeout: 30_000 })
})

test('Sobre: apaga o rascunho do Editar imagem e a lista de ferramentas', async ({ page }) => {
  await openTool(page, '/imagens/editar', 'Editar imagem')
  await chooseFiles(page, [fixture('foto.jpg')])
  await expect(page.getByRole('img', { name: /^Prévia: / })).toBeAttached({ timeout: 30_000 })
  const elements = await openPanel(page, 'Texto e elementos')
  await (await reveal(elements.getByRole('button', { name: 'Adicionar retângulo', exact: true }))).click()
  const stored = () =>
    page.evaluate(async () => {
      const names = await indexedDB.databases()
      if (!names.some(({ name }) => name === 'media-tools-rascunhos')) return { drafts: 0, tools: localStorage.getItem('media-tools:ferramentas') }
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('media-tools-rascunhos')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(new Error('IndexedDB'))
      })
      const drafts = await new Promise<number>((resolve, reject) => {
        const request = db.transaction('files').objectStore('files').count()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(new Error('IndexedDB'))
      })
      db.close()
      return { drafts, tools: localStorage.getItem('media-tools:ferramentas') }
    })
  await expect.poll(async () => (await stored()).drafts).toBe(1)
  expect((await stored()).tools).toContain('image-edit')

  // Sair pelo endereço não desmonta o editor: é o caso da aba que o celular fecha, em que o rascunho fica.
  page.on('dialog', (dialog) => void dialog.accept())
  await page.goto('/sobre')
  watchErrors(page)
  await expect(page.getByText('O que fica neste navegador')).toBeVisible()
  await expect(page.getByText('Nada fica guardado')).toHaveCount(0)
  expect((await stored()).drafts).toBe(1)

  const erase = page.getByRole('button', { name: 'Apagar rascunho e histórico' })
  const question = page.getByRole('alertdialog', { name: 'Apagar rascunho e histórico?' })
  await erase.click()
  await expectNoAxeViolations(page)
  await question.getByRole('button', { name: 'Cancelar' }).click()
  await expect(question).toHaveCount(0)
  expect((await stored()).drafts).toBe(1)

  await erase.click()
  await question.getByRole('button', { name: 'Apagar', exact: true }).click()
  await expect(page.getByText('Rascunho e histórico apagados.')).toBeVisible()
  expect(await stored()).toEqual({ drafts: 0, tools: null })
  expect(await horizontalOverflow(page)).toBe(0)
})

test('licenças: versão, código-fonte e como trocar as bibliotecas MPL e LGPL', async ({ page }) => {
  watchErrors(page)
  await page.goto('/sobre/licencas')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 2, name: /Código-fonte e troca de bibliotecas/ })).toBeVisible()
  for (const [name, href] of [
    [/^Mediabunny \d/, 'https://github.com/Vanilagy/mediabunny/tree/v'],
    [/^LAME \d/, 'https://sourceforge.net/projects/lame/files/lame/'],
    [/^libheif \d/, 'https://github.com/strukturag/libheif/releases/tag/v'],
    [/^libde265 \d/, 'https://github.com/strukturag/libde265/releases/tag/v'],
  ] as const) expect(await main.getByRole('link', { name }).getAttribute('href')).toContain(href)
  expect(await horizontalOverflow(page)).toBe(0)
  await expectNoAxeViolations(page)
})
