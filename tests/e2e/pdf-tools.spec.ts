import { readFile } from 'node:fs/promises'
import { PDFDocument, PDFName, PDFDict } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { fixture } from './image-tool.ts'
import { action, chooseFiles, documentFixture, errorsOf, expectPdf, loadPdf, makePdf, openTool, pdfText, process, unzip, zipText } from './kit-tool.ts'

// As ferramentas de PDF, cada uma com o arquivo de verdade: escolher, processar, baixar e conferir o resultado
// com leitores independentes (pdf.js, pdf-lib e o XML do Office). O Editar PDF fica em pdf-edit.spec.ts.

test.describe.configure({ timeout: 150_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const SHEET_NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

/** Planilha mínima (uma aba), montada aqui: o que vai dentro de `<worksheet>`. */
function spreadsheet(name: string, sheet: string) {
  const parts = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook ${SHEET_NS}><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8"?><worksheet ${SHEET_NS}>${sheet}</worksheet>`,
  }
  const files = Object.fromEntries(Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)]))
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(zipSync(files)) }
}

const inlineCell = (ref: string, text: string) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`

const ORGANIZE = { organizar: 'Organizar páginas', unir: 'Juntar PDF', dividir: 'Dividir PDF', extrair: 'Extrair páginas', excluir: 'Excluir páginas', girar: 'Girar PDF' } as const

/** Organizar páginas já no modo pedido: cada um é uma função com nome próprio. */
const openOrganize = (page: Page, mode: keyof typeof ORGANIZE = 'organizar') => openTool(page, mode === 'organizar' ? '/documentos/organizar' : `/documentos/organizar?modo=${mode}`, ORGANIZE[mode])

test.describe('Organizar páginas', () => {
  test('unir: junta na ordem da lista, e a ordem muda pelos botões', async ({ page }) => {
    await openOrganize(page, 'unir')
    await chooseFiles(page, [await makePdf(['A1', 'A2'], 'a.pdf'), await makePdf(['B1'], 'b.pdf')])
    await page.getByRole('button', { name: 'Subir b.pdf' }).click()
    const file = await process(page, 'Juntar PDFs')
    expectPdf(file)
    expect(file.name).toBe('b-unido.pdf')
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['B1', 'A1', 'A2'])
  })

  test('unir: pede pelo menos dois', async ({ page }) => {
    await openOrganize(page, 'unir')
    await chooseFiles(page, [await makePdf(['A'], 'a.pdf')])
    await expect(page.getByText('Escolha pelo menos 2 PDFs.').filter({ visible: true })).toBeVisible()
    await expect(action(page, 'Juntar PDFs')).toBeDisabled()
  })

  test('unir: no quadro, as páginas dos dois mudam de lugar entre si', async ({ page }) => {
    await openOrganize(page, 'unir')
    await chooseFiles(page, [await makePdf(['A1', 'A2'], 'a.pdf'), await makePdf(['B1'], 'b.pdf')])
    await page.getByRole('button', { name: 'Mover a página 1 de b.pdf para trás' }).click()
    await page.getByRole('button', { name: 'Excluir a página 1 de a.pdf' }).click()
    const file = await process(page, 'Juntar PDFs')
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['B1', 'A2'])
  })

  test('dividir: a cada página sai um arquivo, num ZIP', async ({ page }) => {
    await openOrganize(page, 'dividir')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3'])])
    const file = await process(page, 'Dividir PDF')
    expect(file.name).toBe('teste-dividido.zip')
    const parts = unzip(file.bytes)
    expect(Object.keys(parts).toSorted()).toEqual(['teste-1.pdf', 'teste-2.pdf', 'teste-3.pdf'])
    const texts = await Promise.all(Object.values(parts).map((part) => pdfText(part)))
    expect(texts.flat().map((text) => text.trim())).toEqual(['P1', 'P2', 'P3'])
  })

  test('dividir por intervalos: confere os números antes', async ({ page }) => {
    await openOrganize(page, 'dividir')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3', 'P4'])])
    await page.getByLabel('Como dividir').selectOption('ranges')
    await page.getByLabel('Intervalos').fill('1-2, 9')
    await expect(page.getByText('Este PDF tem páginas de 1 a 4').filter({ visible: true })).toBeVisible()
    await page.getByLabel('Intervalos').fill('1-2, 3-')
    const parts = unzip((await process(page, 'Dividir PDF')).bytes)
    const texts = await Promise.all(Object.values(parts).map((part) => pdfText(part)))
    expect(texts.map((pages) => pages.map((text) => text.trim()))).toEqual([['P1', 'P2'], ['P3', 'P4']])
  })

  test('dividir ao meio, depois de mudar a ordem: vale a ordem do quadro', async ({ page }) => {
    await openOrganize(page, 'dividir')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3', 'P4'])])
    await page.getByRole('button', { name: 'Mover a página 4 para trás' }).click()
    await page.getByLabel('Como dividir').selectOption('half')
    const parts = unzip((await process(page, 'Dividir PDF')).bytes)
    const texts = await Promise.all(Object.values(parts).map((part) => pdfText(part)))
    expect(texts.map((pages) => pages.map((text) => text.trim()))).toEqual([['P1', 'P2'], ['P4', 'P3']])
  })

  test('organizar: muda a ordem, gira, duplica e exclui', async ({ page }) => {
    await openOrganize(page)
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3'])])
    await page.getByRole('button', { name: 'Mover a página 3 para trás' }).click()
    await page.getByRole('button', { name: 'Excluir a página 1' }).click()
    await page.getByRole('button', { name: 'Duplicar a página 2' }).click()
    await page.getByRole('button', { name: 'Girar a página 3' }).click()
    const file = await process(page, 'Salvar PDF')
    expect(file.name).toBe('teste-organizado.pdf')
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['P3', 'P2', 'P2'])
    const doc = await loadPdf(file.bytes)
    expect(doc.getPage(0).getRotation().angle).toBe(90)
    expect(doc.getPage(1).getRotation().angle).toBe(0)
  })

  test('organizar: arrastar pela alça muda a ordem', async ({ page, isMobile }) => {
    test.skip(isMobile, 'O gesto de arrastar é conferido com o mouse.')
    await openOrganize(page)
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3'])])
    const cards = page.getByRole('list', { name: 'Páginas' }).getByRole('listitem')
    await expect(cards).toHaveCount(3)
    const from = await cards.nth(0).locator('span[aria-hidden="true"].cursor-grab').boundingBox()
    const to = await cards.nth(1).boundingBox()
    if (!from || !to) throw new Error('sem cartões')
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })
    await page.mouse.up()
    const file = await process(page, 'Salvar PDF')
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['P2', 'P1', 'P3'])
  })

  test('extrair páginas: marcadas nas miniaturas ou escritas', async ({ page }) => {
    await openOrganize(page, 'extrair')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3', 'P4'])])
    await page.getByRole('button', { name: 'Página 2', exact: true }).click()
    await page.getByRole('button', { name: 'Página 4', exact: true }).click()
    await expect(page.getByLabel('Páginas a extrair')).toHaveValue('2, 4')
    const file = await process(page, 'Extrair páginas')
    expect(file.name).toBe('teste-paginas.pdf')
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['P2', 'P4'])
  })

  test('extrair páginas escritas, um PDF para cada', async ({ page }) => {
    await openOrganize(page, 'extrair')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3', 'P4'])])
    await page.getByLabel('Páginas a extrair').fill('1, 3-')
    await page.getByLabel('Páginas a extrair').blur()
    await expect(page.getByRole('button', { name: 'Página 3', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('switch', { name: 'Um PDF para cada página' }).check()
    const parts = unzip((await process(page, 'Extrair páginas')).bytes)
    expect(Object.keys(parts).toSorted()).toEqual(['teste-pagina-1.pdf', 'teste-pagina-3.pdf', 'teste-pagina-4.pdf'])
  })

  test('excluir páginas: as outras ficam', async ({ page }) => {
    await openOrganize(page, 'excluir')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3'])])
    await page.getByRole('button', { name: 'Página 2', exact: true }).click()
    const file = await process(page, 'Excluir páginas')
    expect(file.name).toBe('teste-sem-paginas.pdf')
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['P1', 'P3'])
  })

  test('excluir todas não pode', async ({ page }) => {
    await openOrganize(page, 'excluir')
    await chooseFiles(page, [await makePdf(['P1', 'P2'])])
    await page.getByRole('button', { name: 'Marcar todas' }).click()
    await expect(page.getByText('Pelo menos uma página precisa ser mantida.').filter({ visible: true })).toBeVisible()
    await expect(action(page, 'Excluir páginas')).toBeDisabled()
  })

  test('girar: só a página pedida', async ({ page }) => {
    await openOrganize(page, 'girar')
    await chooseFiles(page, [await makePdf(['P1', 'P2'])])
    await expect(action(page, 'Salvar PDF')).toBeDisabled()
    await page.getByRole('button', { name: 'Girar a página 2 para a esquerda' }).click()
    const file = await process(page, 'Salvar PDF')
    expect(file.name).toBe('teste-girado.pdf')
    const doc = await loadPdf(file.bytes)
    expect(doc.getPages().map((item) => item.getRotation().angle)).toEqual([0, 270])
  })

  test('o modo muda na tela, com os mesmos arquivos', async ({ page }) => {
    await openOrganize(page)
    await chooseFiles(page, [await makePdf(['A1'], 'a.pdf'), await makePdf(['B1', 'B2'], 'b.pdf')])
    await page.getByLabel('O que fazer').selectOption('unir')
    await expect(action(page, 'Juntar PDFs')).toBeEnabled()
    await page.getByLabel('O que fazer').selectOption('extrair')
    await page.getByRole('button', { name: 'Página 2 de b.pdf', exact: true }).click()
    const file = await process(page, 'Extrair páginas')
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['B2'])
  })

  test('PDF com formulário: os campos da página extraída continuam preenchíveis', async ({ page }) => {
    const source = await PDFDocument.create()
    source.getForm().createTextField('nome').addToPage(source.addPage([300, 300]), { x: 40, y: 200, width: 200, height: 24 })
    source.addPage([300, 300])
    await openOrganize(page, 'extrair')
    await chooseFiles(page, [{ name: 'ficha.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }])
    await page.getByRole('button', { name: 'Página 1', exact: true }).click()
    const { bytes } = await process(page, 'Extrair páginas')
    const doc = await loadPdf(bytes)
    expect(doc.getPageCount()).toBe(1)
    expect(doc.getForm().getFields().map((field) => field.getName())).toEqual(['nome'])
  })
})

/** Os endereços de antes (PDF para Excel, Word para PDF...) levam ao Converter PDF, já no destino ou na origem deles. */
test.describe('Converter PDF', () => {
  test('o destino muda na tela, e só um PDF mostra os destinos', async ({ page }) => {
    await openTool(page, '/documentos/converter', 'Converter PDF')
    await chooseFiles(page, [documentFixture('relatorio.pdf')])
    await expect(action(page, 'Converter para Word')).toBeEnabled({ timeout: 30_000 })
    await page.getByRole('radio', { name: 'Excel' }).click()
    await expect(page.getByLabel('Como montar a planilha')).toBeVisible()
    await page.getByRole('radio', { name: 'Imagem' }).click()
    await expect(page.getByRole('textbox', { name: 'Páginas' })).toBeVisible()
    await expect(action(page, 'Converter em imagens')).toBeEnabled()
    // Um documento do Office toma o lugar do PDF: só há um destino, e os campos dele.
    await chooseFiles(page, [documentFixture('vendas.xlsx')])
    await expect(action(page, 'Converter para PDF')).toBeEnabled({ timeout: 30_000 })
    await expect(page.getByRole('radiogroup', { name: 'Converter para' })).toHaveCount(0)
    await expect(page.getByRole('switch', { name: 'Linhas de grade' })).toBeVisible()
  })

  test('PDF do Word para Excel: a tabela vira células, com moeda como número', async ({ page }) => {
    await openTool(page, '/documentos/pdf-para-excel', 'PDF para Excel')
    await expect(page).toHaveURL(/\/documentos\/converter\?para=excel$/)
    await chooseFiles(page, [documentFixture('relatorio.pdf')])
    const file = await process(page, 'Converter para Excel')
    expect(file.name).toBe('relatorio.xlsx')
    const sheet = zipText(file.bytes, 'xl/worksheets/sheet1.xml')
    expect(sheet).toContain('Caderno')
    expect(sheet).toContain('<v>1234.56</v>')
    expect(sheet).toContain('Relatório de Vendas')
    expect(zipText(file.bytes, 'xl/styles.xml')).toContain('#,##0.00')
  })

  test('PDF do Excel, só as tabelas: datas e porcentagens são valores', async ({ page }) => {
    await openTool(page, '/documentos/pdf-para-excel', 'PDF para Excel')
    await chooseFiles(page, [documentFixture('vendas.pdf')])
    await page.getByLabel('Como montar a planilha').selectOption('tables')
    const file = await process(page, 'Converter para Excel')
    const sheet = zipText(file.bytes, 'xl/worksheets/sheet1.xml')
    expect(sheet).toContain('<v>98765.43</v>')
    expect(sheet).toContain('<v>45900</v>')
    expect(sheet).toContain('<v>0.82</v>')
  })

  test('PDF do PowerPoint para PPTX: um slide por página, com texto e tabela editáveis', async ({ page }) => {
    await openTool(page, '/documentos/pdf-para-powerpoint', 'PDF para PowerPoint')
    await chooseFiles(page, [documentFixture('slides.pdf')])
    const file = await process(page, 'Converter para PowerPoint')
    const names = Object.keys(unzip(file.bytes))
    expect(names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))).toHaveLength(3)
    expect(zipText(file.bytes, 'ppt/slides/slide1.xml')).toContain('Apresentação de teste')
    expect(zipText(file.bytes, 'ppt/slides/slide2.xml')).toContain('Primeiro tópico')
    expect(zipText(file.bytes, 'ppt/slides/slide3.xml')).toContain('<a:tbl>')
    expect(names.some((name) => name.startsWith('ppt/media/'))).toBe(true)
  })

  test('PDF para imagem: JPG e PNG nas medidas da nitidez pedida', async ({ page }) => {
    await openTool(page, '/documentos/pdf-para-imagem', 'PDF para imagem')
    await chooseFiles(page, [documentFixture('relatorio.pdf')])
    const jpg = unzip((await process(page, 'Converter em imagens')).bytes)
    expect(Object.keys(jpg)).toEqual(['relatorio-pagina-1.jpg', 'relatorio-pagina-2.jpg'])
    for (const bytes of Object.values(jpg)) expect([bytes[0], bytes[1]]).toEqual([0xff, 0xd8])

    await action(page, 'Alterar opções').click()
    await page.getByRole('radio', { name: 'PNG' }).click()
    await page.getByRole('radio', { name: 'Tela' }).click()
    await page.getByRole('textbox', { name: 'Páginas' }).fill('1')
    const png = (await process(page, 'Converter em imagens')).bytes
    expect(Buffer.from(png.subarray(1, 4)).toString()).toBe('PNG')
    const view = new DataView(png.buffer, png.byteOffset)
    expect(Math.abs(view.getUint32(16) - (595.3 * 96) / 72)).toBeLessThanOrEqual(8)
  })

  test('imagens para PDF: várias fotos, na ordem, num PDF só', async ({ page }) => {
    await openTool(page, '/documentos/imagens-para-pdf', 'Imagens para PDF')
    await expect(page).toHaveURL(/\/documentos\/converter\?de=imagens$/)
    await chooseFiles(page, [fixture('foto.jpg'), fixture('quadrantes.png'), fixture('transparente.webp')])
    const doc = await loadPdf((await process(page, 'Criar PDF')).bytes)
    expect(doc.getPageCount()).toBe(3)
    const { width, height } = doc.getPage(0).getSize()
    expect([Math.round(Math.min(width, height)), Math.round(Math.max(width, height))]).toEqual([595, 842])
  })

  test('imagens para PDF: a prévia da página muda com as opções, e o PDF sai igual a ela', async ({ page }) => {
    await openTool(page, '/documentos/imagens-para-pdf', 'Imagens para PDF')
    const photos = [fixture('foto.jpg'), fixture('quadrantes.png'), fixture('foto.jpg'), fixture('quadrantes.png'), fixture('foto.jpg')]
    await chooseFiles(page, photos)
    const counter = page.getByText(/^Página \d+ de \d+$/).filter({ visible: true })
    await expect(counter).toHaveText('Página 1 de 5', { timeout: 30_000 })
    await page.getByRole('radio', { name: '4', exact: true }).click()
    await expect(counter).toHaveText('Página 1 de 2')
    await expect(page.getByRole('img', { name: /^Página 1 de 2: 4 imagens, A4/ })).toBeVisible()
    await page.getByRole('switch', { name: 'Números das páginas' }).click()
    await page.getByRole('radio', { name: 'Preencher' }).click()
    await page.getByLabel('Página', { exact: true }).selectOption('a5')
    await page.getByRole('button', { name: 'Próxima página' }).click()
    await expect(counter).toHaveText('Página 2 de 2')
    await expect(page.getByRole('img', { name: /^Página 2 de 2: 1 imagem, A5/ })).toBeVisible()
    const doc = await loadPdf((await process(page, 'Criar PDF')).bytes)
    expect(doc.getPageCount()).toBe(2)
    // O resultado mostra as páginas pelo mesmo plano (sem desenhar o PDF, que decodificaria cada foto inteira).
    await expect(page.getByRole('img', { name: /^Página 1 de 2: 4 imagens, A5/ })).toBeVisible()
    const { width, height } = doc.getPage(0).getSize()
    expect([Math.round(Math.min(width, height)), Math.round(Math.max(width, height))]).toEqual([420, 595])
  })

  test('imagens para PDF: o número da página aparece na prévia, no resultado e no arquivo', async ({ page }) => {
    await openTool(page, '/documentos/imagens-para-pdf', 'Imagens para PDF')
    await chooseFiles(page, [fixture('foto.jpg'), fixture('quadrantes.png')])
    await page.getByRole('switch', { name: 'Números das páginas' }).click()
    for (const size of ['a4', 'image']) {
      await page.getByLabel('Página', { exact: true }).selectOption(size)
      const number = page.locator('[data-page-number]').filter({ visible: true })
      await expect(number).toHaveText('1')
      // Dá para ler: antes, no celular, era um ponto de 3 px.
      expect(await number.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(11)
      const { bytes } = await process(page, 'Criar PDF')
      expect((await pdfText(bytes)).map((text) => text.trim())).toEqual(['1', '2'])
      await expect(number).toHaveText('1')
      await page.getByRole('button', { name: 'Alterar opções' }).click()
    }
  })

  test('imagens para PDF: no toque, arrastar a prévia para o lado passa as páginas', async ({ page, browserName }, testInfo) => {
    test.skip(browserName !== 'chromium' || testInfo.project.name !== 'mobile', 'Toque de verdade só pelo protocolo do Chromium.')
    await openTool(page, '/documentos/imagens-para-pdf', 'Imagens para PDF')
    await chooseFiles(page, [fixture('foto.jpg'), fixture('quadrantes.png'), fixture('foto.jpg')])
    const counter = page.getByText(/^Página \d+ de \d+$/).filter({ visible: true })
    await expect(counter).toHaveText('Página 1 de 3', { timeout: 30_000 })

    const cdp = await page.context().newCDPSession(page)
    /** Um dedo que parte do meio da prévia e anda `[dx, dy]`, em dez passos. */
    async function swipe(dx: number, dy: number) {
      const box = await page.getByRole('img', { name: /^Página \d de 3/ }).boundingBox()
      if (!box) throw new Error('sem prévia')
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (let step = 1; step <= 10; step += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * step) / 10, y: y + (dy * step) / 10 }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }

    await swipe(-140, 6)
    await expect(counter).toHaveText('Página 2 de 3')
    await swipe(-140, -6)
    await expect(counter).toHaveText('Página 3 de 3')
    await expect(page.getByRole('button', { name: 'Próxima página' })).toBeDisabled()
    // Depois da última não há para onde ir.
    await swipe(-140, 0)
    await expect(page.getByRole('img', { name: /^Página 3 de 3/ })).toBeVisible()
    await swipe(140, 0)
    await expect(counter).toHaveText('Página 2 de 3')

    // Para cima, a partir da prévia, é a tela que rola, e a página continua a mesma.
    const scrolled = await page.evaluate(() => scrollY)
    await swipe(10, -110)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scrolled + 40)
    await expect(counter).toHaveText('Página 2 de 3')

    // No resultado, a mesma prévia.
    await process(page, 'Criar PDF')
    await expect(page.getByRole('img', { name: /^Página 1 de 3/ })).toBeVisible()
    await page.getByRole('img', { name: /^Página 1 de 3/ }).scrollIntoViewIfNeeded()
    await swipe(-140, 0)
    await expect(counter).toHaveText('Página 2 de 3')
    await expect(page.getByRole('img', { name: /^Página 2 de 3/ })).toBeVisible()
  })

  test('imagens para PDF: o lugar e o aparelho guardados na foto não vão para o PDF', async ({ page }) => {
    const photo = await readFile(fixture('foto.jpg'))
    const secret = Buffer.from('\xff\xe1\x00\x20Exif\0\0MM\0*SEGREDO-DO-GPS-0000', 'latin1')
    secret.writeUInt16BE(secret.length - 2, 2)
    const buffer = Buffer.concat([photo.subarray(0, 2), secret, photo.subarray(2), Buffer.from('SEGREDO-NO-FIM')])
    await openTool(page, '/documentos/imagens-para-pdf', 'Imagens para PDF')
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer })
    const { bytes } = await process(page, 'Criar PDF')
    expect(Buffer.from(bytes).includes('SEGREDO')).toBe(false)
  })

  test('imagens e PDF juntos: pede um tipo só', async ({ page }) => {
    await openTool(page, '/documentos/converter', 'Converter PDF')
    await chooseFiles(page, [fixture('foto.jpg'), documentFixture('relatorio.pdf')])
    await expect(page.getByText('Converta um tipo de arquivo por vez').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })
  })
})

/** Extrair texto, imagens e tabelas: modos do OCR e extrair conteúdo (os endereços de antes levam a eles). */
test.describe('Extrair do PDF', () => {
  test('texto: na tela e em TXT', async ({ page }) => {
    await openTool(page, '/documentos/extrair-texto', 'OCR e extrair conteúdo')
    await expect(page).toHaveURL(/\/documentos\/ocr\?modo=texto$/)
    await chooseFiles(page, [documentFixture('relatorio.pdf')])
    const text = Buffer.from((await process(page, 'Extrair texto')).bytes).toString('utf8')
    expect(text).toContain('Relatório de Vendas')
    expect(text).toContain('Caderno\t12\tR$ 1.234,56')
    expect(text).toContain('Conteúdo da segunda página.')
    await expect(page.getByLabel('Texto do resultado')).toHaveValue(/Relatório de Vendas/)
  })

  test('PDF sem texto: a mensagem leva à opção certa desta mesma tela', async ({ page }) => {
    await openTool(page, '/documentos/ocr?modo=texto', 'OCR e extrair conteúdo')
    await chooseFiles(page, [await makePdf([''], 'vazio.pdf')])
    await action(page, 'Extrair texto').click()
    await expect(page.getByText('selecione "PDF pesquisável" em "O que fazer"').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })
  })

  test('imagens de dentro do PDF', async ({ page }) => {
    await openTool(page, '/documentos/extrair-imagens', 'OCR e extrair conteúdo')
    await chooseFiles(page, [documentFixture('relatorio.pdf')])
    await page.getByLabel('Tamanho mínimo').selectOption('1')
    const { bytes } = await process(page, 'Extrair imagens')
    expect(bytes.length).toBeGreaterThan(200)
  })

  test('tabelas em CSV', async ({ page }) => {
    await openTool(page, '/documentos/extrair-tabelas', 'OCR e extrair conteúdo')
    await chooseFiles(page, [documentFixture('relatorio.pdf')])
    const { name, bytes } = await process(page, 'Extrair tabelas')
    const csv = Buffer.from(name.endsWith('.zip') ? (Object.values(unzip(bytes))[0] as Uint8Array) : bytes).toString('utf8')
    expect(csv).toContain('Produto;Quantidade;Valor')
    expect(csv).toContain('Caneta;150;R$ 89,90')
  })

  test('o que fazer muda na tela; foto não tem o que extrair', async ({ page }) => {
    await openTool(page, '/documentos/ocr?modo=texto', 'OCR e extrair conteúdo')
    await chooseFiles(page, [documentFixture('relatorio.pdf')])
    await expect(action(page, 'Extrair texto')).toBeEnabled({ timeout: 30_000 })
    await page.getByLabel('O que fazer').selectOption('tabelas')
    await expect(page.getByLabel('Separador')).toBeVisible()
    await expect(action(page, 'Extrair tabelas')).toBeEnabled()
    // A foto toma o lugar do PDF: os modos de extrair ficam desligados, e o reconhecimento vale.
    await chooseFiles(page, [fixture('foto.jpg')])
    await expect(action(page, 'Reconhecer texto')).toBeEnabled({ timeout: 30_000 })
    await expect(page.getByLabel('O que fazer')).toHaveValue('pesquisavel')
    await expect(page.getByRole('option', { name: 'Extrair tabelas' })).toBeDisabled()
  })
})

test.describe('Proteger e otimizar', () => {
  test('proteger com senha e desbloquear com ela', async ({ page }) => {
    await openTool(page, '/documentos/proteger', 'Proteger PDF')
    await chooseFiles(page, [await makePdf(['Segredo'])])
    await page.getByLabel('Senha para abrir').fill('abc12345')
    await page.getByLabel('Repita a senha').fill('abc12345')
    const locked = await process(page, 'Proteger PDF')
    await expect(pdfText(locked.bytes)).rejects.toThrow(/password/i)
    expect((await pdfText(locked.bytes, 'abc12345'))[0]).toContain('Segredo')

    // O PDF com senha, aberto no Proteger PDF, vai direto para o Desbloquear.
    await action(page, 'Escolher outro PDF').click()
    await chooseFiles(page, [{ name: 'protegido.pdf', mimeType: 'application/pdf', buffer: Buffer.from(locked.bytes) }])
    await expect(page.getByRole('radio', { name: 'Desbloquear' })).toBeChecked({ timeout: 30_000 })
    await expect(page.getByRole('list', { name: 'Arquivos escolhidos' }).getByText(/\bProtegido por senha\b/)).toBeVisible()
    await expect(action(page, 'Desbloquear PDF')).toBeDisabled()
    await page.getByRole('switch', { name: /Tenho autorização/ }).check()
    await page.getByLabel('Senha do PDF').fill('errada')
    await action(page, 'Desbloquear PDF').click()
    await expect(page.getByRole('alert')).toContainText('Senha incorreta para este PDF', { timeout: 30_000 })
    await page.getByLabel('Senha do PDF').fill('abc12345')
    const open = await process(page, 'Desbloquear PDF')
    expect((await pdfText(open.bytes))[0]).toContain('Segredo')
  })

  test('proteger: PDF de índice quebrado, que os leitores abrem, é reconstruído e sai protegido', async ({ page }) => {
    const source = await makePdf(['Primeira', 'Segunda'])
    const text = source.buffer.toString('latin1')
    const broken = Buffer.from(text.slice(0, text.lastIndexOf('startxref')), 'latin1')
    await openTool(page, '/documentos/proteger', 'Proteger PDF')
    await chooseFiles(page, [{ ...source, buffer: broken }])
    await page.getByLabel('Senha para abrir').fill('senha123')
    await page.getByLabel('Repita a senha').fill('senha123')
    const { bytes } = await process(page, 'Proteger PDF')
    await expect(pdfText(bytes)).rejects.toThrow(/password/i)
    expect((await pdfText(bytes, 'senha123')).map((item) => item.trim())).toEqual(['Primeira', 'Segunda'])
    await expect(page.getByText(/foi reconstruída antes da proteção/)).toBeVisible()
  })

  test('proteger: senha que começa com "-" ou "@" vale; longa demais para o PDF guardar, a tela avisa antes', async ({ page }) => {
    await openTool(page, '/documentos/proteger', 'Proteger PDF')
    await chooseFiles(page, [await makePdf(['Segredo'])])
    for (const password of ['-abc123', '@abc123']) {
      await page.getByLabel('Senha para abrir').fill(password)
      await page.getByLabel('Repita a senha').fill(password)
      const { bytes } = await process(page, 'Proteger PDF')
      await expect(pdfText(bytes)).rejects.toThrow(/password/i)
      expect((await pdfText(bytes, password))[0]).toContain('Segredo')
      await action(page, 'Alterar opções').click()
    }
    await page.getByLabel('Senha para abrir').fill('ã'.repeat(64))
    await page.getByLabel('Repita a senha').fill('ã'.repeat(64))
    await expect(page.getByText('Use uma senha mais curta.').filter({ visible: true }).first()).toBeVisible()
    await expect(action(page, 'Proteger PDF')).toBeDisabled()
  })

  test('proteger: a senha nunca é cortada em silêncio; com 127 letras abre fora do site, com mais a tela recusa', async ({ page }) => {
    await openTool(page, '/documentos/proteger', 'Proteger PDF')
    await chooseFiles(page, [await makePdf(['Segredo'])])
    // Antes, o campo guardava só as 120 primeiras, e o arquivo não abria com a senha digitada.
    for (const long of ['a'.repeat(200), 'a'.repeat(128)]) {
      await page.getByLabel('Senha para abrir').fill(long)
      await page.getByLabel('Repita a senha').fill(long)
      await expect(page.getByLabel('Senha para abrir')).toHaveValue(long)
      await expect(page.getByText(/^O PDF aceita senhas de até 127 caracteres/)).toBeVisible()
      await expect(page.getByLabel('Senha para abrir')).toHaveAttribute('aria-invalid', 'true')
      await expect(action(page, 'Proteger PDF')).toBeDisabled()
    }
    const password = 'b'.repeat(127)
    await page.getByLabel('Senha para abrir').fill(password)
    await page.getByLabel('Repita a senha').fill(password)
    const { bytes } = await process(page, 'Proteger PDF')
    expect((await pdfText(bytes, password))[0]).toContain('Segredo')
    await expect(pdfText(bytes, password.slice(0, 120))).rejects.toThrow(/password/i)
  })

  test('desbloquear: o arquivo protegido quando o campo cortava a senha em 120 letras ainda abre com a senha digitada', async ({ page }) => {
    const source = await PDFDocument.create()
    source.addPage([300, 300]).drawText('Antigo', { x: 40, y: 150, size: 18 })
    source.encrypt({ userPassword: 'a'.repeat(120), ownerPassword: 'dono' })
    await openTool(page, '/documentos/proteger?modo=desbloquear', 'Proteger PDF')
    await chooseFiles(page, [{ name: 'antigo.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }])
    await page.getByRole('switch', { name: /Tenho autorização/ }).check()
    await page.getByLabel('Senha do PDF').fill('b'.repeat(200))
    await action(page, 'Desbloquear PDF').click()
    await expect(page.getByRole('alert')).toContainText('Senha incorreta para este PDF', { timeout: 30_000 })
    await page.getByLabel('Senha do PDF').fill('a'.repeat(200))
    expect((await pdfText((await process(page, 'Desbloquear PDF')).bytes))[0]).toContain('Antigo')
  })

  test('Converter PDF: trocar o destino muda o endereço sem perder o arquivo, e recarregar abre no mesmo', async ({ page }) => {
    await openTool(page, '/documentos/converter?para=excel', 'PDF para Excel')
    await chooseFiles(page, [await makePdf(['Texto'])])
    await page.getByRole('radio', { name: 'Word' }).click()
    await expect(page).toHaveURL(/\/documentos\/converter\?para=word$/)
    await expect(action(page, 'Converter para Word')).toBeEnabled()
    // Recomeçar volta ao que o endereço pedia.
    await action(page, 'Limpar').click()
    await expect(page).toHaveURL(/\?para=excel$/)
    await chooseFiles(page, [await makePdf(['Texto'])])
    await page.getByRole('radio', { name: 'PowerPoint' }).click()
    await expect(page).toHaveURL(/\?para=powerpoint$/)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'PDF para PowerPoint' })).toBeVisible()
  })

  test('o endereço do Desbloquear abre o Proteger PDF no Desbloquear; PDF sem proteção avisa', async ({ page }) => {
    await openTool(page, '/documentos/desbloquear', 'Proteger PDF')
    await expect(page).toHaveURL(/\/documentos\/proteger\?modo=desbloquear$/)
    await chooseFiles(page, [await makePdf(['Aberto'])])
    await expect(page.getByRole('radio', { name: 'Desbloquear' })).toBeChecked({ timeout: 30_000 })
    await page.getByRole('switch', { name: /Tenho autorização/ }).check()
    const { name } = await process(page, 'Desbloquear PDF')
    expect(name).toBe('teste-desbloqueado.pdf')
    await expect(page.getByText('Este PDF não tinha nenhuma proteção.').first()).toBeVisible()
  })

  test('PDF com senha não pode ser protegido de novo sem tirar a senha', async ({ page }) => {
    const source = await PDFDocument.create()
    source.addPage([300, 300])
    source.encrypt({ userPassword: 'x1y2z3', ownerPassword: 'dono' })
    await openTool(page, '/documentos/proteger', 'Proteger PDF')
    await chooseFiles(page, [{ name: 'trancado.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }])
    await expect(page.getByRole('radio', { name: 'Desbloquear' })).toBeChecked({ timeout: 30_000 })
    await page.getByRole('radio', { name: 'Proteger' }).click()
    await expect(page.getByText('Este PDF já está protegido por senha. Para protegê-lo novamente, remova a senha antes, em Desbloquear.').filter({ visible: true }).first()).toBeVisible()
    await expect(action(page, 'Proteger PDF')).toBeDisabled()
  })

  test('PDF que o leitor não abre: o Proteger explica; o Desbloquear tenta mesmo assim (quem abre é o qpdf)', async ({ page }) => {
    await openTool(page, '/documentos/proteger', 'Proteger PDF')
    await chooseFiles(page, [{ name: 'lixo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nisto não é um PDF de verdade') }])
    await expect(page.getByText('Não foi possível ler o PDF').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })
    await expect(action(page, 'Proteger PDF')).toBeDisabled()
    await page.getByRole('radio', { name: 'Desbloquear' }).click()
    await page.getByRole('switch', { name: /Tenho autorização/ }).check()
    await action(page, 'Desbloquear PDF').click()
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('heading', { level: 1, name: 'Proteger PDF' })).toBeVisible()
  })

  test('proteger só com permissões: abre sem senha, sem impressão', async ({ page }) => {
    await openTool(page, '/documentos/proteger', 'Proteger PDF')
    await chooseFiles(page, [await makePdf(['Livre'])])
    await page.getByRole('switch', { name: 'Limitar impressão e edição' }).check()
    await page.getByLabel('Imprimir').selectOption('none')
    const { bytes } = await process(page, 'Proteger PDF')
    expect((await pdfText(bytes))[0]).toContain('Livre')
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const permissions = await (await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise).getPermissions()
    expect(permissions).not.toBeNull()
    expect(permissions).not.toContain(4)
  })

  test('PDF com senha é recusado nas outras ferramentas, com o caminho', async ({ page }) => {
    const source = await PDFDocument.create()
    source.addPage([300, 300])
    source.encrypt({ userPassword: 'x1y2z3', ownerPassword: 'dono' })
    await openOrganize(page, 'girar')
    await chooseFiles(page, [{ name: 'trancado.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }])
    await expect(page.getByText('Este PDF está protegido por senha. Remova a senha em Proteger PDF, na opção Desbloquear').first()).toBeVisible({ timeout: 30_000 })
  })

  test('comprimir: fotos de dentro diminuem, o texto continua', async ({ page }) => {
    await openTool(page, '/documentos/comprimir', 'Comprimir PDF')
    const photo = await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(2600, 1800)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      const image = context.createImageData(2600, 1800)
      for (let index = 0; index < image.data.length; index += 4) {
        const x = (index / 4) % 2600
        image.data[index] = (x / 10) % 255
        image.data[index + 1] = (Math.random() * 60 + x / 20) % 255
        image.data[index + 2] = 120
        image.data[index + 3] = 255
      }
      context.putImageData(image, 0, 0)
      return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer()))
    })
    const source = await PDFDocument.create()
    const sheet = source.addPage([595, 842])
    sheet.drawImage(await source.embedJpg(new Uint8Array(photo)), { x: 40, y: 300, width: 500, height: 346 })
    sheet.drawText('Texto nítido', { x: 60, y: 760, size: 18 })
    const before = Buffer.from(await source.save())
    await chooseFiles(page, [{ name: 'pesado.pdf', mimeType: 'application/pdf', buffer: before }])
    const { bytes } = await process(page, 'Comprimir PDF')
    expect(bytes.length).toBeLessThan(before.length * 0.5)
    expect((await pdfText(bytes))[0]).toContain('Texto nítido')

    // Antes e depois na resolução de impressão: o mesmo pedaço da foto, do original e do comprimido.
    await page.getByRole('radio', { name: 'Comparar' }).click()
    const compare = page.getByRole('group', { name: 'Antes e depois na resolução de impressão' })
    await expect(page.getByRole('img', { name: 'Página 1 de pesado.pdf', exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(compare).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
    const difference = () =>
      compare.evaluate((group) => {
        const [first, second] = [...group.querySelectorAll('canvas')].map((canvas) => canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data)
        if (!first || !second || first.length !== second.length || first.length === 0) return -1
        let total = 0
        for (let index = 0; index < first.length; index += 4) total += Math.abs((first[index] ?? 0) - (second[index] ?? 0))
        return total / (first.length / 4)
      })
    // O centro da página cai na foto, que perdeu detalhe; o texto de cima fica igual.
    expect(await difference()).toBeGreaterThan(1)
    await page.getByRole('button', { name: 'Parte mostrada: mova com as setas' }).focus()
    await page.keyboard.press('ArrowUp')
    await expect(compare).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
    expect(await difference()).toBeGreaterThanOrEqual(0)
  })

  test('comprimir: PDF já enxuto é devolvido como estava', async ({ page }) => {
    await openTool(page, '/documentos/comprimir', 'Comprimir PDF')
    const payload = await makePdf(['x'])
    await chooseFiles(page, [payload])
    const first = await process(page, 'Comprimir PDF')
    expect(first.bytes.length).toBeLessThanOrEqual(payload.buffer.length)
    // Comprimido de novo, não tem mais o que diminuir: volta o mesmo arquivo, com o aviso e sem antes e depois.
    await action(page, 'Escolher outro PDF').click()
    await chooseFiles(page, [{ name: 'enxuto.pdf', mimeType: 'application/pdf', buffer: Buffer.from(first.bytes) }])
    const again = await process(page, 'Comprimir PDF')
    expect(again.name).toBe('enxuto.pdf')
    expect(Buffer.from(again.bytes).equals(Buffer.from(first.bytes))).toBe(true)
    await expect(page.getByText('O arquivo original foi mantido', { exact: false }).first()).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Comparar' })).toHaveCount(0)
  })

  test('reparar: PDF sem a tabela de objetos volta a abrir', async ({ page }) => {
    const whole = Buffer.from(await readFile(documentFixture('relatorio.pdf')))
    const broken = whole.subarray(0, whole.lastIndexOf('startxref'))
    await openTool(page, '/documentos/reparar', 'Reparar PDF')
    await chooseFiles(page, [{ name: 'quebrado.pdf', mimeType: 'application/pdf', buffer: broken }])
    const { bytes } = await process(page, 'Reparar PDF')
    expect((await pdfText(bytes))[0]).toContain('Vendas')
    await expect(page.getByText(/em branco/)).toHaveCount(0)
  })

  /** PDF com as páginas no começo e os conteúdos no fim, como muitos programas gravam. */
  function pagesFirst(texts: readonly string[]): { bytes: Buffer; contentAt: number[] } {
    const first = 4 + texts.length
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${texts.map((_, index) => `${index + 4} 0 R`).join(' ')}] /Count ${texts.length} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    for (const index of texts.keys()) objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /Resources << /Font << /F1 3 0 R >> >> /Contents ${first + index} 0 R >>`)
    for (const text of texts) {
      const content = `BT /F1 24 Tf 40 200 Td (${text}) Tj ET`
      objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    }
    let file = '%PDF-1.4\n'
    const offsets = objects.map((body, index) => {
      const at = file.length
      file += `${index + 1} 0 obj\n${body}\nendobj\n`
      return at
    })
    const table = file.length
    file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`
    return { bytes: Buffer.from(file, 'latin1'), contentAt: offsets.slice(first - 1) }
  }

  test('reparar: PDF cortado antes do conteúdo avisa que as páginas voltaram em branco', async ({ page }) => {
    const { bytes: whole, contentAt } = pagesFirst(['Um', 'Dois', 'Tres'])
    await openTool(page, '/documentos/reparar', 'Reparar PDF')
    const upload = (buffer: Buffer) => chooseFiles(page, [{ name: 'cortado.pdf', mimeType: 'application/pdf', buffer }])
    const note = (text: string | RegExp) => page.getByRole('listitem').filter({ hasText: text })

    await upload(whole.subarray(0, contentAt[0]))
    expect((await pdfText((await process(page, 'Reparar PDF')).bytes)).join('').trim()).toBe('')
    await expect(note('O conteúdo não foi recuperado: o PDF abre, mas todas as páginas estão em branco.')).toBeVisible()
    await expect(note('O final deste arquivo se perdeu')).toBeVisible()

    await action(page, 'Escolher outro PDF').click()
    await upload(whole.subarray(0, contentAt[1]))
    expect((await pdfText((await process(page, 'Reparar PDF')).bytes)).map((text) => text.trim())).toEqual(['Um', '', ''])
    await expect(note('As páginas 2 a 3 estão em branco: se havia conteúdo no original, ele não foi recuperado.')).toBeVisible()

    // Só o índice se perdeu: tudo volta, e o aviso não fala em página em branco nem em arquivo cortado.
    await action(page, 'Escolher outro PDF').click()
    await upload(Buffer.from(whole.toString('latin1').replace(/startxref\n\d+/, 'startxref\n7'), 'latin1'))
    expect((await pdfText((await process(page, 'Reparar PDF')).bytes)).map((text) => text.trim())).toEqual(['Um', 'Dois', 'Tres'])
    await expect(note('O arquivo tinha erros, que foram corrigidos.')).toBeVisible()
    await expect(page.getByText(/em branco|se perdeu/)).toHaveCount(0)

    // Inteiro, com uma página vazia de propósito: nada a avisar.
    await action(page, 'Escolher outro PDF').click()
    await upload(pagesFirst(['Um', '']).bytes)
    await process(page, 'Reparar PDF')
    await expect(note('Nenhum erro de estrutura foi encontrado')).toBeVisible()
    await expect(page.getByText(/em branco/)).toHaveCount(0)
  })

  test('arquivo que não é PDF é recusado pelo conteúdo', async ({ page }) => {
    await openOrganize(page, 'unir')
    await chooseFiles(page, [{ name: 'falso.pdf', mimeType: 'application/pdf', buffer: await readFile(fixture('foto.jpg')) }])
    await expect(page.getByText('Este arquivo é JPG, que esta ferramenta não abre').first()).toBeVisible()
  })

  test('PDF corrompido: explica e continua', async ({ page }) => {
    await openOrganize(page, 'girar')
    await chooseFiles(page, [{ name: 'lixo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nisto não é um PDF de verdade') }])
    await expect(page.getByText('Não foi possível ler o PDF').first()).toBeVisible({ timeout: 30_000 })
  })
})

test.describe('Office para PDF', () => {
  test('Word: texto, tabela, figura, cabeçalho e número de página', async ({ page }) => {
    await openTool(page, '/documentos/word-para-pdf', 'Word para PDF')
    await expect(page).toHaveURL(/\/documentos\/converter\?de=word$/)
    await chooseFiles(page, [documentFixture('relatorio.docx')])
    const file = await process(page, 'Converter para PDF')
    expect(file.name).toBe('relatorio.pdf')
    const pages = await pdfText(file.bytes)
    expect(pages).toHaveLength(2)
    expect(pages[0]).toContain('Relatório de Vendas')
    expect(pages[0]).toContain('R$ 1.234,56')
    expect(pages[0]).toMatch(/1\.\s+Passo um/)
    expect(pages[1]).toContain('Empresa Exemplo')
    const doc = await loadPdf(file.bytes)
    expect(doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict).keys()).toHaveLength(1)
    // Só as letras usadas entram no PDF: com as fontes inteiras, eram 253 KB.
    expect(file.bytes.length).toBeLessThan(60_000)
  })

  test('Excel: formatos de moeda, data e porcentagem como no Excel', async ({ page }) => {
    await openTool(page, '/documentos/excel-para-pdf', 'Excel para PDF')
    await chooseFiles(page, [documentFixture('vendas.xlsx')])
    const pages = await pdfText((await process(page, 'Converter para PDF')).bytes)
    expect(pages[0]).toContain('R$ 98.765,43')
    expect(pages[0]).toContain('31/08/2025')
    expect(pages[0]).toContain('115%')
    expect(pages[0]).toContain('Vendas por região')
    expect(pages[1]).toContain('Segunda planilha')
  })

  test('PowerPoint: um slide por página, com o que vem do layout', async ({ page }) => {
    await openTool(page, '/documentos/powerpoint-para-pdf', 'PowerPoint para PDF')
    await chooseFiles(page, [documentFixture('slides.pptx')])
    const pages = await pdfText((await process(page, 'Converter para PDF')).bytes)
    expect(pages).toHaveLength(3)
    expect(pages[0]).toContain('Apresentação de teste')
    expect(pages[1]).toContain('Forma com texto')
    expect(pages[2]).toMatch(/Alfa\s+10/)
  })

  // Formatos de antes do Office 2007: o mesmo documento, no formato antigo, dá o mesmo PDF que o novo.
  test('Word antigo (DOC): texto, tabela, figura, listas e cabeçalho', async ({ page }) => {
    await openTool(page, '/documentos/word-para-pdf', 'Word para PDF')
    await chooseFiles(page, [documentFixture('relatorio.doc')])
    const file = await process(page, 'Converter para PDF')
    expect(file.name).toBe('relatorio.pdf')
    const pages = await pdfText(file.bytes)
    expect(pages).toHaveLength(2)
    expect(pages[0]).toContain('Relatório de Vendas')
    expect(pages[0]).toContain('R$ 1.234,56')
    expect(pages[0]).toMatch(/1\.\s+Passo um/)
    expect(pages[1]).toContain('Empresa Exemplo')
    const doc = await loadPdf(file.bytes)
    expect(doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict).keys()).toHaveLength(1)
  })

  test('Excel antigo (XLS): formatos de moeda, data e porcentagem', async ({ page }) => {
    await openTool(page, '/documentos/excel-para-pdf', 'Excel para PDF')
    await chooseFiles(page, [documentFixture('vendas.xls')])
    const pages = await pdfText((await process(page, 'Converter para PDF')).bytes)
    expect(pages[0]).toContain('R$ 98.765,43')
    expect(pages[0]).toContain('31/08/2025')
    expect(pages[0]).toContain('115%')
    expect(pages[1]).toContain('Segunda planilha')
  })

  test('PowerPoint antigo (PPT): um slide por página, com as formas e as tabelas', async ({ page }) => {
    await openTool(page, '/documentos/powerpoint-para-pdf', 'PowerPoint para PDF')
    await chooseFiles(page, [documentFixture('slides.ppt')])
    const pages = await pdfText((await process(page, 'Converter para PDF')).bytes)
    expect(pages).toHaveLength(3)
    expect(pages[0]).toContain('Apresentação de teste')
    expect(pages[1]).toContain('Forma com texto')
    expect(pages[2]).toMatch(/Alfa\s+10/)
  })

  test('documento com senha: explica o que fazer', async ({ page }) => {
    await openTool(page, '/documentos/excel-para-pdf', 'Excel para PDF')
    await chooseFiles(page, [documentFixture('com-senha.xls')])
    await action(page, 'Converter para PDF').click()
    await expect(page.getByRole('alert')).toContainText(/está protegido por senha.*remova a senha/, { timeout: 30_000 })
  })

  test('cada conversão pede o arquivo dela, e a troca em Outras ferramentas muda a página', async ({ page }) => {
    await openTool(page, '/documentos/word-para-pdf', 'Word para PDF')
    const input = page.locator('input[type="file"]').first()
    await expect(input).toHaveAttribute('accept', /\.docx?\b/)
    await expect(input).not.toHaveAttribute('accept', /\.pdf/)
    await page.getByRole('button', { name: 'Outras ferramentas' }).click()
    await page.getByRole('dialog').getByRole('link', { name: /^PDF para Excel/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'PDF para Excel', exact: true })).toBeVisible()
    await expect(page.locator('input[type="file"]').first()).toHaveAttribute('accept', /\.pdf/)
    await chooseFiles(page, [documentFixture('vendas.pdf')])
    await expect(action(page, 'Converter para Excel')).toBeEnabled({ timeout: 30_000 })
    // O PDF aberto vai junto para outra conversão de PDF.
    await page.getByRole('button', { name: 'Outras ferramentas' }).click()
    await page.getByRole('dialog').getByRole('link', { name: /^PDF para PowerPoint/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'PDF para PowerPoint', exact: true })).toBeVisible()
    await expect(action(page, 'Converter para PowerPoint')).toBeEnabled({ timeout: 30_000 })
  })

  // Antes, a planilha com uma célula em A1 e outra na última (XFD1048576) travava a conversão (o retângulo entre
  // elas era percorrido célula por célula), e a que passava de 1000 páginas era recusada.
  test('Excel com células nos dois cantos da planilha: só as páginas com algo, sem travar', async ({ page }) => {
    await openTool(page, '/documentos/excel-para-pdf', 'Excel para PDF')
    await chooseFiles(page, [spreadsheet('cantos.xlsx', `<sheetData><row r="1">${inlineCell('A1', 'Começo')}</row><row r="1048576">${inlineCell('XFD1048576', 'Fim')}</row></sheetData>`)])
    const pages = await pdfText((await process(page, 'Converter para PDF')).bytes)
    expect(pages).toHaveLength(2)
    expect(pages[0]).toContain('Começo')
    expect(pages[1]).toContain('Fim')
  })

  test('Excel de mais de 1000 páginas vira PDF inteiro', async ({ page }) => {
    // Linhas de 400 pontos: uma por página.
    const rows = Array.from({ length: 1005 }, (_, index) => `<row r="${index + 1}">${inlineCell(`A${index + 1}`, `Linha${index + 1}`)}</row>`).join('')
    await openTool(page, '/documentos/excel-para-pdf', 'Excel para PDF')
    await chooseFiles(page, [spreadsheet('longa.xlsx', `<sheetFormatPr defaultRowHeight="400" customHeight="1"/><sheetData>${rows}</sheetData>`)])
    const doc = await loadPdf((await process(page, 'Converter para PDF')).bytes)
    expect(doc.getPageCount()).toBe(1005)
  })

  test('arquivo do Office corrompido: explica', async ({ page }) => {
    const whole = await readFile(documentFixture('relatorio.docx'))
    await openTool(page, '/documentos/word-para-pdf', 'Word para PDF')
    const broken = Buffer.from(whole)
    broken.fill(0x41, 200, 9000)
    await chooseFiles(page, [{ name: 'ruim.docx', mimeType: 'application/octet-stream', buffer: broken }])
    await action(page, 'Converter para PDF').click()
    await expect(page.getByRole('alert')).toContainText('danificado', { timeout: 30_000 })
  })
})

test.describe('OCR', () => {
  /** Página "escaneada": uma imagem com texto, sem texto de verdade. */
  async function scan(page: import('@playwright/test').Page): Promise<Uint8Array> {
    const bytes = await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(1700, 1100)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('sem canvas')
      context.fillStyle = '#f7f6f2'
      context.fillRect(0, 0, 1700, 1100)
      context.fillStyle = '#1a1a1a'
      context.font = '64px Arial, sans-serif'
      context.fillText('Contrato de Locação', 160, 220)
      context.font = '42px Arial, sans-serif'
      context.fillText('O locatário pagará o aluguel até o dia dez de cada mês,', 160, 360)
      context.fillText('conforme a cláusula terceira deste documento.', 160, 430)
      return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()))
    })
    return new Uint8Array(bytes)
  }

  test('PDF escaneado vira pesquisável, com a imagem intacta', async ({ page }) => {
    await openTool(page, '/documentos/ocr', 'OCR e extrair conteúdo')
    const source = await PDFDocument.create()
    const image = await source.embedPng(await scan(page))
    source.addPage([850, 550]).drawImage(image, { x: 0, y: 0, width: 850, height: 550 })
    await chooseFiles(page, [{ name: 'escaneado.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }])
    const parts = unzip((await process(page, 'Reconhecer texto')).bytes)
    const pdf = parts['escaneado-pesquisavel.pdf'] as Uint8Array
    const [text = ''] = await pdfText(pdf)
    expect(text.replace(/\s+/g, ' ')).toContain('Contrato de Locação')
    expect(text.replace(/\s+/g, ' ')).toContain('cláusula terceira')
    expect(Buffer.from(parts['escaneado.txt'] as Uint8Array).toString('utf8')).toContain('locatário')
  })

  test('foto de documento vira Word editável', async ({ page }) => {
    await openTool(page, '/documentos/escaneado-para-word', 'OCR e extrair conteúdo')
    await expect(page).toHaveURL(/\/documentos\/ocr\?modo=word$/)
    await chooseFiles(page, [{ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(await scan(page)) }])
    const file = await process(page, 'Converter para Word')
    expect(file.name).toBe('foto.docx')
    const xml = zipText(file.bytes, 'word/document.xml').replace(/<[^>]+>/g, '')
    expect(xml).toContain('Contrato de Locação')
    expect(xml).toContain('conforme a cláusula terceira')
  })
})
