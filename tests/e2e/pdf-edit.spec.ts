import { readFile } from 'node:fs/promises'
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream, degrees, type PDFPage } from '@cantoo/pdf-lib'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectPanel, isWide, openPanel, openSection, panel, reveal } from './dock.ts'
import { OPS, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { expectNoAxeViolations, fixture } from './image-tool.ts'
import { chooseFiles, documentFixture, documentPayload, errorsOf, loadPdf, makePdf, openTool, pdfText, watchErrors, type Downloaded, type Payload } from './kit-tool.ts'
import { horizontalOverflow } from './video-tool.ts'

// Editar PDF: cada função que era uma ferramenta (editar, assinar, preencher formulário, numerar, cabeçalho e
// rodapé, marca-d'água), conferida no arquivo por leitores independentes (pdf.js e pdf-lib), e o que só o editor
// faz: as páginas na faixa e no grupo Páginas, várias mudanças numa exportação só, desfazer e refazer, cancelar.

test.describe.configure({ timeout: 120_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const EXPORT_TIMEOUT = 60_000
const stage = (page: Page, number: number) => page.getByRole('group', { name: `Página ${number}`, exact: true })
const strip = (page: Page) => page.getByRole('group', { name: 'Páginas do PDF' })
const exportSheet = (page: Page) => page.getByRole('dialog', { name: 'Exportar' })
const hasOffscreenCanvas = (page: Page) => page.evaluate(() => typeof OffscreenCanvas !== 'undefined')

/** Abre o editor (no endereço pedido) com o PDF; espera a página aparecer. */
async function openEditor(page: Page, file: Payload, path = '/documentos/editar', heading = 'Editar PDF') {
  await openTool(page, path, heading)
  await chooseFiles(page, [file])
  await expect(stage(page, 1)).toBeVisible({ timeout: 30_000 })
}


/** Como assinar: uma escolha do painel; na barra do celular, um botão para cada jeito. */
async function signBy(sign: Locator, way: 'Desenhar' | 'Digitar') {
  if (isWide(sign.page())) return sign.getByRole('radio', { name: way }).click()
  const chip = sign.getByRole('button', { name: way, exact: true })
  if ((await chip.getAttribute('aria-expanded')) === 'false') await chip.click()
}

/** Mostra uma página pela faixa de baixo. */
async function showPage(page: Page, number: number) {
  await strip(page).getByRole('button', { name: new RegExp(`^Mostrar a página ${number}\\b`) }).click()
  await expect(stage(page, number)).toBeVisible()
}

async function boxOf(item: Locator) {
  const box = await item.boundingBox()
  if (!box) throw new Error('fora da tela')
  return box
}

/** Exporta e baixa o PDF. Fecha a folha no fim. */
async function exportPdf(page: Page): Promise<Downloaded> {
  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  const sheet = exportSheet(page)
  await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(sheet.getByRole('heading', { name: 'PDF pronto' })).toBeFocused({ timeout: EXPORT_TIMEOUT })
  const [file] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Baixar', exact: true }).click()])
  const downloaded = { name: file.suggestedFilename(), bytes: new Uint8Array(await readFile(await file.path())) }
  await sheet.getByRole('button', { name: 'Fechar', exact: true }).click()
  await expect(sheet).toHaveCount(0)
  return downloaded
}

/** O motivo de exportar estar desligado. */
async function expectExportBlocked(page: Page, reason: string) {
  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  const sheet = exportSheet(page)
  await expect(sheet.getByRole('button', { name: 'Exportar', exact: true })).toBeDisabled()
  await expect(sheet.getByText(reason)).toBeVisible()
  await sheet.getByRole('button', { name: 'Fechar', exact: true }).click()
  await expect(sheet).toHaveCount(0)
}

const save = async (doc: PDFDocument, name: string): Promise<Payload> => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) })

/** Ficha com um campo de texto, uma caixa de marcar e uma lista, na primeira de duas páginas. */
async function formPdf(): Promise<Payload> {
  const source = await PDFDocument.create()
  const sheet = source.addPage([400, 400])
  sheet.drawText('Ficha', { x: 40, y: 360, size: 18 })
  source.addPage([400, 400]).drawText('Verso', { x: 40, y: 360, size: 18 })
  const form = source.getForm()
  form.createTextField('nome').addToPage(sheet, { x: 40, y: 320, width: 200, height: 24 })
  form.createCheckBox('aceito').addToPage(sheet, { x: 40, y: 260, width: 16, height: 16 })
  const state = form.createDropdown('estado')
  state.addOptions(['SP', 'RJ'])
  state.addToPage(sheet, { x: 40, y: 200, width: 100, height: 24 })
  return save(source, 'ficha.pdf')
}

const xObjects = (sheet: PDFPage) => sheet.node.Resources()?.lookup(PDFName.of('XObject'), PDFDict).keys() ?? []
const trimmed = (texts: readonly string[]) => texts.map((text) => text.replace(/\s+/g, ' ').trim())

/** Quantos caminhos (traços, formas) a página desenha, pelo pdf.js. */
async function pathCount(bytes: Uint8Array, number = 1): Promise<number> {
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise
  const { fnArray } = await (await doc.getPage(number)).getOperatorList()
  await doc.loadingTask.destroy()
  return fnArray.filter((fn) => fn === OPS.constructPath).length
}

/** Os traços retos da primeira página ("x y m x y l"), na ordem em que são desenhados, em pontos do PDF. */
function segments(doc: PDFDocument): number[][] {
  const contents = doc.getPage(0).node.Contents()
  const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents]
  const text = streams.map((stream) => (stream instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode()) : '')).join('\n')
  return [...text.matchAll(/(-?[\d.]+) (-?[\d.]+) m\s+(-?[\d.]+) (-?[\d.]+) l/g)].map((match) => match.slice(1, 5).map(Number))
}

test.describe('inserir, marcar e assinar', () => {
  test('texto, retângulo, comentário e destaque entram no arquivo', async ({ page }) => {
    await openEditor(page, await makePdf(['Original']))
    const insert = await openPanel(page, 'Inserir')
    await insert.getByRole('button', { name: 'Adicionar texto' }).click()
    await (await reveal(insert.getByRole('textbox', { name: 'Texto', exact: true }))).fill('Olá, ação')
    await insert.getByRole('button', { name: 'Adicionar retângulo' }).click()
    await insert.getByRole('button', { name: 'Adicionar comentário' }).click()
    await (await reveal(insert.getByRole('textbox', { name: 'Comentário', exact: true }))).fill('Revisar')
    await expect((await reveal(insert.getByRole('list', { name: 'Itens desta página' }))).getByRole('listitem')).toHaveCount(3)
    const mark = await openPanel(page, 'Marcar')
    await mark.getByRole('button', { name: 'Adicionar destaque' }).click()
    for (const name of ['Texto: Olá, ação', 'Retângulo', 'Comentário', 'Destaque']) await expect(stage(page, 1).getByRole('button', { name, exact: true })).toBeVisible()

    const { name, bytes } = await exportPdf(page)
    expect(name).toBe('teste-editado.pdf')
    const [text] = await pdfText(bytes)
    expect(text).toContain('Original')
    expect(text).toContain('Olá, ação')
    // O comentário vira nota do PDF; o resto é desenhado na página.
    expect((await loadPdf(bytes)).getPage(0).node.Annots()?.size()).toBe(1)
  })

  test('seta e linha: a direção escolhida vai para o arquivo', async ({ page }) => {
    await openEditor(page, await makePdf(['Original']))
    const insert = await openPanel(page, 'Inserir')
    await insert.getByRole('button', { name: 'Adicionar seta' }).click()
    const direction = insert.getByRole('radiogroup', { name: 'Direção' })
    await expect(await reveal(direction.getByRole('radio', { name: 'Para cima e para a direita' }))).toBeChecked()
    await (await reveal(direction.getByRole('radio', { name: 'Para baixo e para a esquerda' }))).click()
    await expect(await reveal(direction.getByRole('radio', { name: 'Para baixo e para a esquerda' }))).toBeChecked()
    await insert.getByRole('button', { name: 'Adicionar linha' }).click()
    const slope = insert.getByRole('radiogroup', { name: 'Inclinação' })
    await expect(await reveal(slope.getByRole('radio', { name: 'Subindo' }))).toBeChecked()
    await (await reveal(slope.getByRole('radio', { name: 'Descendo' }))).click()

    const { bytes } = await exportPdf(page)
    // A seta é o traço e as duas pontas, que saem da ponta dela; depois vem a linha. No PDF, y cresce para cima.
    const [arrow, wing, , line] = segments(await loadPdf(bytes))
    expect(arrow && wing && line).toBeTruthy()
    const [fromX = 0, fromY = 0, toX = 0, toY = 0] = arrow ?? []
    expect([wing?.[0], wing?.[1]]).toEqual([toX, toY])
    expect(toX).toBeLessThan(fromX)
    expect(toY).toBeLessThan(fromY)
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = line ?? []
    expect((x1 - x0) * (y1 - y0)).toBeLessThan(0)
  })

  test('o teclado move e apaga; desfazer e refazer, pelos botões e pelo teclado', async ({ page }) => {
    await openEditor(page, await makePdf(['Original']), '/documentos/editar?painel=marcar')
    const mark = panel(page, 'Marcar')
    await expectPanel(page, 'Marcar')
    await mark.getByRole('button', { name: 'Adicionar cobertura' }).click()
    const item = stage(page, 1).getByRole('button', { name: 'Cobertura' })
    const before = await item.boundingBox()
    await item.focus()
    await page.keyboard.press('Shift+ArrowRight')
    await expect.poll(async () => (await item.boundingBox())?.x ?? 0).toBeGreaterThan(before?.x ?? Infinity)
    await page.keyboard.press('Delete')
    await expect(item).toHaveCount(0)
    await page.getByRole('button', { name: 'Desfazer' }).click()
    await expect(item).toHaveCount(1)
    await page.keyboard.press('Control+z')
    await expect.poll(async () => (await item.boundingBox())?.x ?? 0).toBeCloseTo(before?.x ?? 0, 0)
    await page.keyboard.press('Control+y')
    await page.getByRole('button', { name: 'Refazer' }).click()
    await expect(item).toHaveCount(0)
  })

  test('desenhar com a caneta e arrastar um item com o mouse', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'firefox'].includes(testInfo.project.name), 'gestos de mouse: conferidos no computador')
    const source = await makePdf(['Original'])
    await openEditor(page, source, '/documentos/editar?painel=marcar')
    const mark = panel(page, 'Marcar')
    await mark.getByRole('button', { name: 'Desenhar', exact: true }).click()
    await expect(mark.getByRole('button', { name: 'Desenhar', exact: true })).toHaveAttribute('aria-pressed', 'true')
    const box = await stage(page, 1).boundingBox()
    if (!box) throw new Error('sem a página')
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6, { steps: 8 })
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.4, { steps: 8 })
    await page.mouse.up()
    await expect(stage(page, 1).getByRole('button', { name: 'Desenho' })).toHaveCount(1)
    await mark.getByRole('button', { name: 'Desenhar', exact: true }).click()

    const insert = await openPanel(page, 'Inserir')
    await insert.getByRole('button', { name: 'Adicionar texto' }).click()
    const horizontal = insert.getByRole('slider', { name: 'Posição horizontal' })
    const start = Number(await horizontal.inputValue())
    const text = stage(page, 1).getByRole('button', { name: 'Texto: Texto' })
    const at = await text.boundingBox()
    if (!at) throw new Error('sem o texto')
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
    await page.mouse.down()
    await page.mouse.move(at.x + at.width / 2 + box.width * 0.2, at.y + at.height / 2, { steps: 8 })
    await page.mouse.up()
    await expect.poll(async () => Number(await horizontal.inputValue())).toBeGreaterThan(start + 10)

    const { bytes } = await exportPdf(page)
    expect(await pathCount(bytes)).toBeGreaterThan(await pathCount(new Uint8Array(source.buffer)))
    expect((await pdfText(bytes))[0]).toContain('Texto')
  })

  test('Inserir imagem de assinatura: a tela de abrir avisa que a assinatura é só visual', async ({ page }) => {
    const text = 'Esta ferramenta insere uma representação visual da sua assinatura. Ela não emite certificado digital nem garante, por si só, a autenticidade ou integridade do documento.'
    await openTool(page, '/documentos/assinar', 'Inserir imagem de assinatura')
    const note = page.getByText(text, { exact: true })
    await expect(note).toBeInViewport({ ratio: 1 })
    const [area, box] = [await boxOf(page.locator('[data-open-area]')), await boxOf(note)]
    expect(box.y).toBeGreaterThanOrEqual(area.y + area.height)
    expect(await horizontalOverflow(page)).toBe(0)
    await expectNoAxeViolations(page)
    await openTool(page, '/documentos/editar', 'Editar PDF')
    await expect(page.getByText(text)).toHaveCount(0)
  })

  for (const size of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
    test(`Inserir imagem de assinatura, em ${size.width} × ${size.height}: o aviso e o botão de abrir aparecem sem rolar`, async ({ page }) => {
      test.skip(test.info().project.name !== 'mobile', 'telas de celular')
      await page.setViewportSize(size)
      await openTool(page, '/documentos/assinar', 'Inserir imagem de assinatura')
      await expect(page.locator('[data-open-note]')).toBeInViewport({ ratio: 1 })
      await expect(page.locator('[data-open-area]').getByRole('button')).toBeInViewport({ ratio: 1 })
      expect(await horizontalOverflow(page)).toBe(0)
      await expectNoAxeViolations(page)
    })
  }

  test('Inserir imagem de assinatura: abre na assinatura; o nome digitado e o desenho vão para a página', async ({ page }) => {
    await openEditor(page, await makePdf(['Contrato'], 'contrato.pdf'), '/documentos/assinar', 'Inserir imagem de assinatura')
    const sign = panel(page, 'Assinar')
    await expectPanel(page, 'Assinar')
    await expectExportBlocked(page, 'Coloque a assinatura na página antes de exportar.')

    await openPanel(page, 'Assinar')
    await signBy(sign, 'Digitar')
    await sign.getByRole('button', { name: 'Colocar na página' }).click()
    await expect(sign.getByRole('alert')).toHaveText('Digite o nome.')
    await (await reveal(sign.getByLabel('Nome', { exact: true }))).fill('Ana Souza')
    await sign.getByRole('button', { name: 'Colocar na página' }).click()
    await expect(stage(page, 1).getByRole('button', { name: 'Assinatura', exact: true })).toBeVisible()

    await signBy(sign, 'Desenhar')
    const pad = await sign.getByRole('img', { name: 'Área para desenhar a assinatura' }).boundingBox()
    if (!pad) throw new Error('sem a área de desenhar')
    await page.mouse.move(pad.x + 30, pad.y + pad.height / 2)
    await page.mouse.down()
    await page.mouse.move(pad.x + pad.width / 2, pad.y + 30, { steps: 6 })
    await page.mouse.move(pad.x + pad.width - 30, pad.y + pad.height / 2, { steps: 6 })
    await page.mouse.up()
    await sign.getByRole('button', { name: 'Colocar na página' }).click()
    await expect((await reveal(sign.getByRole('list', { name: 'Assinaturas desta página' }))).getByRole('listitem')).toHaveCount(2)

    const { name, bytes } = await exportPdf(page)
    expect(name).toBe('contrato-assinado.pdf')
    const doc = await loadPdf(bytes)
    expect(xObjects(doc.getPage(0))).toHaveLength(1)
    expect((await pdfText(bytes))[0]).toContain('Contrato')
  })

  test('assinatura digitada: a letra se escolhe antes e se troca depois, sem mudar o lugar', async ({ page }) => {
    await openEditor(page, await makePdf(['Contrato']), '/documentos/assinar', 'Inserir imagem de assinatura')
    const sign = await openPanel(page, 'Assinar')
    await signBy(sign, 'Digitar')
    await expect(sign.getByRole('radiogroup', { name: 'Letra' })).toHaveCount(0)
    await (await reveal(sign.getByLabel('Nome', { exact: true }))).fill('Ana Souza')
    await sign.getByRole('radio', { name: 'Convite' }).click()
    await expectNoAxeViolations(page)
    await sign.getByRole('button', { name: 'Colocar na página' }).click()
    const item = stage(page, 1).getByRole('button', { name: 'Assinatura', exact: true })
    await expect(item.locator('img')).toBeVisible()
    await expect(await reveal(sign.getByRole('radio', { name: 'Convite' }))).toBeChecked()

    const before = await item.locator('img').getAttribute('src')
    const from = await boxOf(item)
    await (await reveal(sign.getByRole('radio', { name: 'Caneta' }))).click()
    await expect(await reveal(sign.getByRole('radio', { name: 'Caneta' }))).toBeChecked()
    await expect(item.locator('img')).not.toHaveAttribute('src', before ?? '')
    const to = await boxOf(item)
    expect(Math.abs(to.x + to.width / 2 - (from.x + from.width / 2))).toBeLessThan(1.5)
    expect(Math.abs(to.y + to.height / 2 - (from.y + from.height / 2))).toBeLessThan(1.5)
    await expectNoAxeViolations(page)
    // Trocar a letra é um passo de desfazer.
    await page.getByRole('button', { name: 'Desfazer', exact: true }).click()
    await expect(item.locator('img')).toHaveAttribute('src', before ?? '')
    expect(xObjects((await loadPdf((await exportPdf(page)).bytes)).getPage(0))).toHaveLength(1)
  })

  test('assinatura: estica pelo lado, e Ctrl+C e Ctrl+V copiam para esta página e para outra', async ({ page }) => {
    test.skip(!isWide(page), 'mouse e teclado')
    await openEditor(page, await makePdf(['Contrato', 'Anexo']), '/documentos/assinar', 'Inserir imagem de assinatura')
    const sign = await openPanel(page, 'Assinar')
    await signBy(sign, 'Digitar')
    await sign.getByLabel('Nome', { exact: true }).fill('Ana Souza')
    await sign.getByRole('button', { name: 'Colocar na página' }).click()
    const item = stage(page, 1).getByRole('button', { name: /^Assinatura/ })
    await expect(item.locator('img')).toBeVisible()
    const from = await boxOf(item)
    await page.mouse.move(from.x + from.width / 2, from.y + from.height)
    await page.mouse.down()
    await page.mouse.move(from.x + from.width / 2 + 25, from.y + from.height + 60, { steps: 5 })
    await page.mouse.up()
    const to = await boxOf(item)
    expect(Math.abs(to.width - from.width)).toBeLessThan(1.5)
    expect(Math.abs(to.height - from.height - 60)).toBeLessThan(2.5)

    // Um texto do painel que ficou selecionado não toma o lugar da assinatura no Ctrl+C.
    await sign.getByText('Esta é uma assinatura visual').selectText()
    await item.click()
    await page.keyboard.press('ControlOrMeta+c')
    await page.keyboard.press('ControlOrMeta+v')
    await expect(item).toHaveCount(2)
    await page.keyboard.press('ControlOrMeta+v')
    await expect(item).toHaveCount(3)
    await showPage(page, 2)
    await page.keyboard.press('ControlOrMeta+v')
    const other = stage(page, 2).getByRole('button', { name: 'Assinatura', exact: true })
    await expect(other).toHaveAttribute('aria-pressed', 'true')
    const pasted = await boxOf(other)
    expect(Math.abs(pasted.height - to.height)).toBeLessThan(1.5)

    // No campo do nome, colar continua sendo do texto.
    await sign.getByLabel('Nome', { exact: true }).click()
    await page.keyboard.press('ControlOrMeta+v')
    await expect(other).toHaveCount(1)

    const doc = await loadPdf((await exportPdf(page)).bytes)
    expect(xObjects(doc.getPage(0)).length).toBeGreaterThan(0)
    expect(xObjects(doc.getPage(1)).length).toBeGreaterThan(0)
  })
})

test.describe('formulário', () => {
  test('preenche, marca e escolhe; o campo continua campo; travar faz dele texto', async ({ page }) => {
    // O endereço antigo do Preencher formulário abre o editor no grupo do formulário.
    await openTool(page, '/documentos/formulario', 'Editar PDF')
    await expect(page).toHaveURL(/\/documentos\/editar\?painel=formulario$/)
    await chooseFiles(page, [await formPdf()])
    const form = panel(page, 'Formulário')
    await expect(form.getByRole('region', { name: 'Campos do formulário' })).toBeVisible({ timeout: 30_000 })
    await (await reveal(form.getByLabel('nome', { exact: true }))).fill('João da Silva')
    await (await reveal(form.getByRole('switch', { name: 'aceito' }))).check()
    await (await reveal(form.getByLabel('estado', { exact: true }))).selectOption('RJ')
    const filled = await exportPdf(page)
    expect(filled.name).toBe('ficha-preenchido.pdf')
    const fields = (await loadPdf(filled.bytes)).getForm()
    expect(fields.getTextField('nome').getText()).toBe('João da Silva')
    expect(fields.getCheckBox('aceito').isChecked()).toBe(true)
    expect(fields.getDropdown('estado').getSelected()).toEqual(['RJ'])

    await openPanel(page, 'Formulário')
    await (await reveal(form.getByRole('switch', { name: 'Bloquear as respostas' }))).check()
    const locked = await exportPdf(page)
    expect((await loadPdf(locked.bytes)).getForm().getFields()).toHaveLength(0)
    expect((await pdfText(locked.bytes))[0]).toContain('João da Silva')
  })

  test('lista que aceita várias: mostra as marcadas, e todas as escolhidas vão para o arquivo', async ({ page }) => {
    const source = await PDFDocument.create()
    const sheet = source.addPage([400, 400])
    const areas = source.getForm().createOptionList('áreas')
    areas.addOptions(['Obras', 'Saúde', 'Educação'])
    areas.enableMultiselect()
    areas.select(['Obras', 'Educação'])
    areas.addToPage(sheet, { x: 40, y: 200, width: 200, height: 80 })
    await openEditor(page, await save(source, 'lista.pdf'), '/documentos/editar?painel=formulario')
    const form = panel(page, 'Formulário')
    const option = (name: string) => form.getByRole('switch', { name, exact: true })
    await expect(form.getByRole('region', { name: 'Campos do formulário' })).toBeVisible({ timeout: 30_000 })
    await expect(await reveal(option('Obras'))).toBeChecked()
    await expect(option('Educação')).toBeChecked()
    await expect(option('Saúde')).not.toBeChecked()
    await option('Saúde').click()
    await option('Obras').click()
    await expectNoAxeViolations(page)
    const { bytes } = await exportPdf(page)
    expect((await loadPdf(bytes)).getForm().getOptionList('áreas').getSelected()).toEqual(['Saúde', 'Educação'])
  })

  test('letra que o PDF não tem: o aviso aparece ao digitar, no texto e no formulário', async ({ page }) => {
    const warning = 'Alguns caracteres não existem nas fontes do PDF e serão substituídos por "?".'
    await openEditor(page, await formPdf(), '/documentos/editar?painel=formulario')
    const form = panel(page, 'Formulário')
    await expect(form.getByRole('region', { name: 'Campos do formulário' })).toBeVisible({ timeout: 30_000 })
    const field = await reveal(form.getByLabel('nome', { exact: true }))
    await field.fill('Ação nº 1')
    await expect(page.getByText(warning)).toHaveCount(0)
    await field.fill('Ação ✅')
    await expect(page.getByText(warning)).toBeVisible()
    const insert = await openPanel(page, 'Inserir')
    await insert.getByRole('button', { name: 'Adicionar texto' }).click()
    const text = await reveal(insert.getByRole('textbox', { name: 'Texto', exact: true }))
    await text.fill('Olá')
    await expect(page.getByText(warning)).toHaveCount(0)
    await text.fill('Olá 😀')
    await expect(page.getByText(warning)).toBeVisible()
    await expectNoAxeViolations(page)
  })

  test('PDF sem campos: o grupo explica, e o resto do editor funciona', async ({ page }) => {
    await openEditor(page, await makePdf(['Sem campos']), '/documentos/editar?painel=formulario')
    await expect(await reveal(panel(page, 'Formulário').getByText('Este PDF não tem campos de formulário'))).toBeVisible()
  })
})

test.describe('em todas as páginas', () => {
  test('números, cabeçalho e marca d’água juntos, também na página girada', async ({ page }) => {
    const source = await PDFDocument.load((await makePdf(['A', 'B', 'C'])).buffer)
    source.getPage(1).setRotation(degrees(90))
    // O endereço antigo do Cabeçalho e rodapé abre o grupo.
    await openTool(page, '/documentos/cabecalho-rodape', 'Editar PDF')
    await expect(page).toHaveURL(/\/documentos\/editar\?painel=todas-as-paginas$/)
    await chooseFiles(page, [await save(source, 'girada.pdf')])
    const numbers = await openSection(page, 'Em todas as páginas', 'Números nas páginas')
    await (await reveal(numbers.getByRole('switch', { name: 'Numerar as páginas' }))).check()
    await (await reveal(numbers.getByLabel('Formato'))).selectOption('page-n-total')
    const header = await openSection(page, 'Em todas as páginas', 'Cabeçalho e rodapé')
    await (await reveal(header.getByRole('switch', { name: 'Adicionar cabeçalho e rodapé' }))).check()
    await (await reveal(header.getByLabel('Superior, no centro'))).fill('Relatório {arquivo}')
    await (await reveal(header.getByLabel('Inferior, à direita'))).fill('{pagina}/{total}')
    const watermark = await openSection(page, 'Em todas as páginas', 'Marca-d’água')
    await (await reveal(watermark.getByRole('switch', { name: 'Adicionar marca-d’água' }))).check()
    await (await reveal(watermark.getByLabel('Texto da marca'))).fill('RASCUNHO ção')

    const { name, bytes } = await exportPdf(page)
    expect(name).toBe('girada-editado.pdf')
    const pages = await pdfText(bytes)
    expect(pages.map((text) => /Página \d de 3/.exec(text)?.[0])).toEqual(['Página 1 de 3', 'Página 2 de 3', 'Página 3 de 3'])
    expect(pages[1]).toContain('Relatório girada')
    expect(pages[1]).toContain('2/3')
    expect(pages.every((text) => text.includes('RASCUNHO ção'))).toBe(true)
  })

  test('cabeçalho sem texto não deixa exportar, com o motivo', async ({ page }) => {
    await openEditor(page, await makePdf(['A']), '/documentos/cabecalho-rodape')
    await expect(page).toHaveURL(/\/documentos\/editar\?painel=todas-as-paginas$/)
    await (await reveal(panel(page, 'Em todas as páginas').getByRole('switch', { name: 'Adicionar cabeçalho e rodapé' }))).check()
    await expectExportBlocked(page, 'Cabeçalho e rodapé: digite pelo menos um texto.')
  })

  test('marca d’água de imagem, atrás do conteúdo', async ({ page }) => {
    // Adicionar marca-d'água: o editor só com ela, já ligada; o endereço antigo leva para lá.
    await openEditor(page, await makePdf(['A', 'B']), '/documentos/marca-dagua', 'Adicionar marca-d’água')
    await expect(page).toHaveURL(/\/documentos\/editar\?painel=marca-dagua$/)
    const watermark = panel(page, 'Marca-d’água')
    await (await reveal(watermark.getByRole('radio', { name: 'Imagem' }))).click()
    const choose = await reveal(watermark.getByRole('button', { name: 'Escolher imagem' }))
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose.click()])
    await chooser.setFiles(fixture('quadrantes.png'))
    await expect(await reveal(watermark.getByText('quadrantes.png', { exact: true }))).toBeVisible()
    await (await reveal(watermark.getByRole('switch', { name: 'Atrás do conteúdo' }))).check()
    const { name, bytes } = await exportPdf(page)
    expect(name).toBe('teste-marca.pdf')
    const doc = await loadPdf(bytes)
    expect(doc.getPages().map((sheet) => xObjects(sheet).length)).toEqual([1, 1])
  })

  test('marca-d’água de texto só nas páginas pedidas, sem mexer no texto do documento', async ({ page }) => {
    await openEditor(page, await makePdf(['Cláusula 1', 'Cláusula 2', 'Cláusula 3']), '/documentos/editar?painel=marca-dagua', 'Adicionar marca-d’água')
    const watermark = panel(page, 'Marca-d’água')
    await (await reveal(watermark.getByLabel('Texto da marca'))).fill('RASCUNHO')
    await (await reveal(watermark.getByLabel('Páginas'))).fill('2-')
    const { name, bytes } = await exportPdf(page)
    expect(name).toBe('teste-marca.pdf')
    const pages = await pdfText(bytes)
    expect(pages.map((text) => text.includes('RASCUNHO'))).toEqual([false, true, true])
    expect(pages.map((text) => /Cláusula \d/.exec(text)?.[0])).toEqual(['Cláusula 1', 'Cláusula 2', 'Cláusula 3'])
  })

  test('numerar: formato escrito pela pessoa, sem a primeira página e a partir de outro número', async ({ page }) => {
    await openEditor(page, await makePdf(['A', 'B', 'C']), '/documentos/numerar', 'Numerar páginas')
    const numbers = panel(page, 'Numeração')
    await (await reveal(numbers.getByLabel('Formato'))).selectOption('custom')
    await (await reveal(numbers.getByLabel('Texto da numeração'))).fill('Folha {pagina} de {total}')
    await (await reveal(numbers.getByRole('switch', { name: 'Não numerar a primeira página' }))).check()
    await (await reveal(numbers.getByLabel('Primeiro número'))).fill('5')
    await (await reveal(numbers.getByLabel('Primeiro número'))).blur()
    await expect(await reveal(numbers.getByText('A página 2 recebe o número 5.'))).toBeVisible()
    const { name, bytes } = await exportPdf(page)
    expect(name).toBe('teste-numerado.pdf')
    expect((await pdfText(bytes)).map((text) => /Folha \d de \d/.exec(text)?.[0])).toEqual([undefined, 'Folha 5 de 6', 'Folha 6 de 6'])
  })

  test('numerar: onde o rodapé já tem algo, o número muda de lugar e a pessoa é avisada', async ({ page }) => {
    await openEditor(page, await documentPayload('relatorio.pdf'), '/documentos/editar?painel=numerar', 'Numerar páginas')
    if (!isWide(page)) await expect(page.getByRole('button', { name: 'Aviso', exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(await reveal(panel(page, 'Numeração').getByText('a distância da borda mudou para não cobrir o conteúdo'))).toBeVisible({ timeout: 30_000 })
  })
})

test.describe('páginas', () => {
  test('girar, duplicar, mudar de lugar, pôr em branco e excluir, levando o que está nelas', async ({ page }) => {
    await openEditor(page, await makePdf(['P1', 'P2', 'P3']))
    const insert = await openPanel(page, 'Inserir')
    await insert.getByRole('button', { name: 'Adicionar texto' }).click()
    await (await reveal(insert.getByRole('textbox', { name: 'Texto', exact: true }))).fill('Nota')

    const pages = await openPanel(page, 'Páginas')
    await pages.getByRole('button', { name: 'Girar à direita' }).click()
    await pages.getByRole('button', { name: 'Duplicar' }).click()
    await expect(await reveal(pages.getByText('Página 2 de 4'))).toBeVisible()
    await pages.getByRole('button', { name: 'Para a frente' }).click()
    await expect(await reveal(pages.getByText('Página 3 de 4'))).toBeVisible()
    await showPage(page, 4)
    await (await openPanel(page, 'Páginas')).getByRole('button', { name: 'Nova página' }).click()
    await expect(strip(page).getByRole('button', { name: 'Mostrar a página 5, em branco' })).toBeVisible()
    await showPage(page, 2)
    await (await openPanel(page, 'Páginas')).getByRole('button', { name: 'Excluir a página' }).click()
    await expect(strip(page).getByRole('button')).toHaveCount(4)

    const { name, bytes } = await exportPdf(page)
    expect(name).toBe('teste-editado.pdf')
    const texts = trimmed(await pdfText(bytes))
    expect(texts).toHaveLength(4)
    expect(texts[0]).toMatch(/P1.*Nota|Nota.*P1/)
    expect(texts[1]).toMatch(/P1.*Nota|Nota.*P1/)
    expect(texts.slice(2)).toEqual(['P3', ''])
    const doc = await loadPdf(bytes)
    expect(doc.getPages().map((sheet) => sheet.getRotation().angle)).toEqual([90, 90, 0, 0])
  })

  test('arrastar uma miniatura muda a ordem', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'firefox'].includes(testInfo.project.name), 'gesto de mouse: conferido no computador')
    await openEditor(page, await makePdf(['P1', 'P2', 'P3']))
    const thumbnails = strip(page).getByRole('button')
    const from = await thumbnails.nth(0).boundingBox()
    const to = await thumbnails.nth(2).boundingBox()
    if (!from || !to) throw new Error('sem miniaturas')
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width * 0.8, to.y + to.height / 2, { steps: 10 })
    await page.mouse.up()
    const { name, bytes } = await exportPdf(page)
    expect(name).toBe('teste-organizado.pdf')
    expect(trimmed(await pdfText(bytes))).toEqual(['P2', 'P3', 'P1'])
  })
})

test.describe('o editor', () => {
  test('tudo numa exportação só: texto, giro, formulário e números; com as páginas mudadas, o formulário continua formulário', async ({ page }) => {
    await openEditor(page, await formPdf())
    const form = await openPanel(page, 'Formulário')
    await (await reveal(form.getByLabel('nome', { exact: true }))).fill('Ana')
    const insert = await openPanel(page, 'Inserir')
    await insert.getByRole('button', { name: 'Adicionar texto' }).click()
    await (await reveal(insert.getByRole('textbox', { name: 'Texto', exact: true }))).fill('Aprovado')
    await showPage(page, 2)
    await (await openPanel(page, 'Páginas')).getByRole('button', { name: 'Girar à esquerda' }).click()
    await (await reveal((await openPanel(page, 'Em todas as páginas')).getByRole('switch', { name: 'Numerar as páginas' }))).check()

    const kept = await exportPdf(page)
    expect(kept.name).toBe('ficha-editado.pdf')
    const keptDoc = await loadPdf(kept.bytes)
    expect(keptDoc.getForm().getTextField('nome').getText()).toBe('Ana')
    expect(keptDoc.getPages().map((sheet) => sheet.getRotation().angle)).toEqual([0, 270])
    const keptTexts = await pdfText(kept.bytes)
    expect(keptTexts[0]).toContain('Aprovado')
    expect(keptTexts.map((text) => /\b[12]\b/.exec(text.replace('Ficha', ''))?.[0])).toEqual(['1', '2'])

    await (await openPanel(page, 'Páginas')).getByRole('button', { name: 'Duplicar' }).click()
    const remade = await exportPdf(page)
    const remadeDoc = await loadPdf(remade.bytes)
    expect(remadeDoc.getPageCount()).toBe(3)
    expect(remadeDoc.getForm().getFields().map((field) => field.getName())).toEqual(['nome', 'aceito', 'estado'])
    expect(remadeDoc.getForm().getTextField('nome').getText()).toBe('Ana')
    expect((await pdfText(remade.bytes))[0]).toContain('Aprovado')
  })

  test('desfazer e refazer valem para tudo: item, página e marca', async ({ page }) => {
    await openEditor(page, await makePdf(['P1', 'P2']))
    await (await openPanel(page, 'Inserir')).getByRole('button', { name: 'Adicionar texto' }).click()
    await (await openPanel(page, 'Páginas')).getByRole('button', { name: 'Girar à direita' }).click()
    await (await reveal((await openPanel(page, 'Em todas as páginas')).getByRole('switch', { name: 'Numerar as páginas' }))).check()
    const undo = page.getByRole('button', { name: 'Desfazer' })
    for (let step = 0; step < 3; step += 1) await undo.click()
    await expect(undo).toBeDisabled()
    await expect(stage(page, 1).getByRole('button', { name: 'Texto: Texto' })).toHaveCount(0)
    await expectExportBlocked(page, 'Faça alguma alteração no PDF antes de exportar.')

    for (let step = 0; step < 3; step += 1) await page.getByRole('button', { name: 'Refazer' }).click()
    await expect(stage(page, 1).getByRole('button', { name: 'Texto: Texto' })).toBeVisible()
    const { bytes } = await exportPdf(page)
    const doc = await loadPdf(bytes)
    expect(doc.getPages().map((sheet) => sheet.getRotation().angle)).toEqual([90, 0])
    const texts = await pdfText(bytes)
    expect(texts[0]).toContain('Texto')
    expect(texts[1]).toMatch(/\b2\b/)
  })

  test('o original mostra a página sem as mudanças', async ({ page }) => {
    await openEditor(page, await makePdf(['P1']))
    await (await openPanel(page, 'Inserir')).getByRole('button', { name: 'Adicionar retângulo' }).click()
    const original = page.getByRole('button', { name: 'Original' })
    await original.click()
    await expect(original).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('group', { name: 'Página 1, original' }).getByRole('button')).toHaveCount(0)
    await original.click()
    await expect(stage(page, 1).getByRole('button', { name: 'Retângulo' })).toBeVisible()
  })

  test('trocar de PDF com mudanças pede confirmação', async ({ page }) => {
    await openEditor(page, await makePdf(['P1'], 'a.pdf'))
    await (await openPanel(page, 'Inserir')).getByRole('button', { name: 'Adicionar texto' }).click()
    const replace = async (file: Payload) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Trocar PDF' }).click()])
      await chooser.setFiles(file)
    }
    const confirm = page.getByRole('alertdialog', { name: 'Trocar de PDF?' })
    await replace(await makePdf(['Q1', 'Q2'], 'b.pdf'))
    await confirm.getByRole('button', { name: 'Continuar editando' }).click()
    await expect(stage(page, 1).getByRole('button', { name: 'Texto: Texto' })).toBeVisible()
    await replace(await makePdf(['Q1', 'Q2'], 'b.pdf'))
    await confirm.getByRole('button', { name: 'Trocar' }).click()
    await expect(strip(page).getByRole('button')).toHaveCount(2, { timeout: 30_000 })
    await expect(stage(page, 1).getByRole('button')).toHaveCount(0)
    await expect(await reveal(page.getByText('b.pdf').first())).toBeVisible()
  })

  test('cancelar no meio volta às opções, e a tentativa seguinte funciona', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'precisa de um processamento longo e previsível: conferido no Chromium desktop')
    const long = await makePdf(Array.from({ length: 400 }, (_, index) => `P${index + 1}`), 'longo.pdf')
    await openEditor(page, long, '/documentos/editar?painel=todas-as-paginas')
    const all = panel(page, 'Em todas as páginas')
    await (await reveal(all.getByRole('switch', { name: 'Numerar as páginas' }))).check()
    await (await reveal(all.getByRole('switch', { name: 'Adicionar marca-d’água' }))).check()
    // A marca pequena, repetida na página toda: muitas por página, para a exportação demorar o bastante.
    await (await reveal(all.getByRole('radio', { name: 'Em toda a página' }))).click()
    await (await reveal(all.getByRole('slider', { name: 'Tamanho da marca' }))).fill('5')
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    const sheet = exportSheet(page)
    await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(sheet.getByRole('progressbar', { name: 'Exportando' })).toBeVisible()
    await sheet.getByRole('button', { name: 'Cancelar' }).click()
    await expect(sheet.getByRole('button', { name: 'Exportar', exact: true })).toBeEnabled()
    await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(sheet.getByRole('heading', { name: 'PDF pronto' })).toBeVisible({ timeout: 90_000 })
  })

  test('arquivo que não é PDF, PDF estragado e PDF com senha: cada um explica; depois um bom abre', async ({ page }) => {
    await openTool(page, '/documentos/editar', 'Editar PDF')
    const input = page.locator('input[type="file"]').first()
    await input.setInputFiles([{ name: 'falso.pdf', mimeType: 'application/pdf', buffer: await readFile(fixture('foto.jpg')) }])
    await expect(page.getByRole('alert')).toContainText('Este arquivo é JPG, que esta ferramenta não abre')
    await expectNoAxeViolations(page)
    await input.setInputFiles([{ name: 'lixo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nisto não é um PDF de verdade') }])
    await expect(page.getByRole('alert')).toContainText('Não foi possível ler o PDF', { timeout: 30_000 })
    const locked = await PDFDocument.create()
    locked.addPage([300, 300])
    locked.encrypt({ userPassword: 'x1y2z3', ownerPassword: 'dono' })
    await input.setInputFiles([await save(locked, 'trancado.pdf')])
    await expect(page.getByRole('alert')).toContainText('Este PDF está protegido por senha', { timeout: 30_000 })
    await expectNoAxeViolations(page)
    await input.setInputFiles([await makePdf(['Bom'])])
    await expect(stage(page, 1)).toBeVisible({ timeout: 30_000 })
  })

  test('PDF cortado ao meio ou com lixo no meio: abre ou explica, sem travar nem quebrar a página', async ({ page }) => {
    const whole = await readFile(documentFixture('relatorio.pdf'))
    const noisy = Buffer.from(whole)
    for (let at = Math.floor(whole.length * 0.3); at < whole.length * 0.6; at += 3) noisy[at] = (at * 37) & 255
    for (const buffer of [whole.subarray(0, Math.floor(whole.length / 2)), noisy]) {
      await openTool(page, '/documentos/editar', 'Editar PDF')
      await chooseFiles(page, [{ name: 'relatorio.pdf', mimeType: 'application/pdf', buffer }])
      await expect(stage(page, 1).or(page.getByRole('alert')).first()).toBeVisible({ timeout: 60_000 })
      expect(errorsOf(page)).toEqual([])
    }
  })

  test('cada grupo: sem violações de acessibilidade, sem rolagem lateral e com alvos de toque de 44 px', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'tablet', 'mobile'].includes(testInfo.project.name), 'o axe independe do motor: conferido no Chromium, nas três larguras')
    await openEditor(page, await formPdf())
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)

    const check = async (label: string) => {
      await expectNoAxeViolations(page)
      expect(await horizontalOverflow(page), label).toBe(0)
      if (testInfo.project.name === 'desktop') return
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('a, button, input, select, [role="radio"], [role="tab"]')]
          .filter((element) => !element.closest('p, [inert]') && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
          .map((element) => ({ text: element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '', height: (element.closest('label') ?? element).getBoundingClientRect().height }))
          .filter(({ height }) => height > 1 && height < 43.5),
      )
      expect(small, label).toEqual([])
    }

    await check('editor aberto')
    const insert = await openPanel(page, 'Inserir')
    // Cada item num lugar: itens empilhados (que a pessoa pode criar) deixam pouca área livre ao de baixo, e o
    // equivalente deles, com alvo de 44 px, é a lista de itens do grupo (exceção do WCAG 2.5.8).
    await insert.getByRole('button', { name: 'Adicionar texto' }).click()
    await (await reveal(insert.getByRole('slider', { name: 'Posição vertical' }))).fill('15')
    await check('Inserir, com o texto')
    await insert.getByRole('button', { name: 'Adicionar retângulo' }).click()
    await check('Inserir, com a forma')
    await insert.getByRole('button', { name: 'Adicionar seta' }).click()
    await (await reveal(insert.getByRole('slider', { name: 'Posição vertical' }))).fill('30')
    await check('Inserir, com a seta')
    const mark = await openPanel(page, 'Marcar')
    await mark.getByRole('button', { name: 'Desenhar', exact: true }).click()
    await check('Marcar, desenhando')
    await mark.getByRole('button', { name: 'Desenhar', exact: true }).click()
    await mark.getByRole('button', { name: 'Adicionar cobertura' }).click()
    await (await reveal(mark.getByRole('slider', { name: 'Posição vertical' }))).fill('80')
    await check('Marcar, com a cobertura')
    const sign = await openPanel(page, 'Assinar')
    await signBy(sign, 'Digitar')
    await check('Assinar')
    await openPanel(page, 'Formulário')
    await check('Formulário')
    await openPanel(page, 'Páginas')
    await check('Páginas')
    const all = await openPanel(page, 'Em todas as páginas')
    for (const name of ['Numerar as páginas', 'Adicionar cabeçalho e rodapé', 'Adicionar marca-d’água']) await (await reveal(all.getByRole('switch', { name }))).check()
    await check('Em todas as páginas')
    await check('sem grupo aberto')
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(exportSheet(page)).toBeVisible()
    await check('Exportar')
  })

  test('navegador sem os recursos: explica em vez de quebrar', async ({ page }) => {
    watchErrors(page)
    await page.goto('/documentos/editar')
    test.skip(await hasOffscreenCanvas(page), 'só onde falta o OffscreenCanvas (WebKit do Playwright no Windows)')
    await expect(await reveal(page.getByText('Navegador sem suporte'))).toBeVisible()
    await expectNoAxeViolations(page)
  })
})
