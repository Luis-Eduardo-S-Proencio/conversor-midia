import { readFile } from 'node:fs/promises'
import { PDFDocument, PDFName, PDFDict, PDFArray } from '@cantoo/pdf-lib'
import { expect, test } from '@playwright/test'
import { fixture } from './image-tool.ts'
import { action, chooseFiles, documentFixture, errorsOf, expectPdf, loadPdf, makePdf, openTool, pdfText, process, unzip, zipText, type Payload } from './kit-tool.ts'

// As ferramentas de PDF, cada uma com o arquivo de verdade: escolher, processar, baixar e conferir o resultado
// com leitores independentes (pdf.js, pdf-lib e o XML do Office).

test.describe.configure({ timeout: 150_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

test.describe('Organizar PDF', () => {
  test('unir: junta na ordem da lista, e a ordem muda pelos botões', async ({ page }) => {
    await openTool(page, '/documentos/unir', 'Unir PDF')
    await chooseFiles(page, [await makePdf(['A1', 'A2'], 'a.pdf'), await makePdf(['B1'], 'b.pdf')])
    await page.getByRole('button', { name: 'Subir b.pdf' }).click()
    const file = await process(page, 'Unir PDFs')
    expectPdf(file)
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['B1', 'A1', 'A2'])
  })

  test('unir: pede pelo menos dois', async ({ page }) => {
    await openTool(page, '/documentos/unir', 'Unir PDF')
    await chooseFiles(page, [await makePdf(['A'], 'a.pdf')])
    await expect(page.getByText('Escolha pelo menos 2 PDFs.').filter({ visible: true })).toBeVisible()
    await expect(action(page, 'Unir PDFs')).toBeDisabled()
  })

  test('dividir: a cada página sai um arquivo, num ZIP', async ({ page }) => {
    await openTool(page, '/documentos/dividir', 'Dividir PDF')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3'])])
    const file = await process(page, 'Dividir PDF')
    const parts = unzip(file.bytes)
    expect(Object.keys(parts)).toHaveLength(3)
    const texts = await Promise.all(Object.values(parts).map((part) => pdfText(part)))
    expect(texts.flat().map((text) => text.trim())).toEqual(['P1', 'P2', 'P3'])
  })

  test('dividir por intervalos: confere os números antes', async ({ page }) => {
    await openTool(page, '/documentos/dividir', 'Dividir PDF')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3', 'P4'])])
    await page.getByLabel('Como dividir').selectOption('ranges')
    await page.getByLabel('Intervalos').fill('1-2, 9')
    await expect(page.getByText('Este PDF vai da página 1 à 4').filter({ visible: true })).toBeVisible()
    await page.getByLabel('Intervalos').fill('1-2, 3-')
    const parts = unzip((await process(page, 'Dividir PDF')).bytes)
    const texts = await Promise.all(Object.values(parts).map((part) => pdfText(part)))
    expect(texts.map((pages) => pages.map((text) => text.trim()))).toEqual([['P1', 'P2'], ['P3', 'P4']])
  })

  test('organizar: muda a ordem, gira, duplica e exclui', async ({ page }) => {
    await openTool(page, '/documentos/organizar', 'Organizar páginas')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3'])])
    await page.getByRole('button', { name: 'Mover a página 3 para trás' }).click()
    await page.getByRole('button', { name: 'Excluir a página 1' }).click()
    await page.getByRole('button', { name: 'Duplicar a página 2' }).click()
    await page.getByRole('button', { name: 'Girar a página 3' }).click()
    const file = await process(page, 'Salvar PDF')
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['P3', 'P2', 'P2'])
    const doc = await loadPdf(file.bytes)
    expect(doc.getPage(0).getRotation().angle).toBe(90)
    expect(doc.getPage(1).getRotation().angle).toBe(0)
  })

  test('organizar: arrastar pela alça muda a ordem', async ({ page, isMobile }) => {
    test.skip(isMobile, 'O gesto de arrastar é conferido com o mouse.')
    await openTool(page, '/documentos/organizar', 'Organizar páginas')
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
    await openTool(page, '/documentos/extrair-paginas', 'Extrair páginas')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3', 'P4'])])
    await page.getByRole('button', { name: 'Página 2', exact: true }).click()
    await page.getByRole('button', { name: 'Página 4', exact: true }).click()
    await expect(page.getByLabel('Páginas a extrair')).toHaveValue('2, 4')
    const file = await process(page, 'Extrair páginas')
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['P2', 'P4'])
  })

  test('excluir páginas: as outras ficam', async ({ page }) => {
    await openTool(page, '/documentos/excluir-paginas', 'Excluir páginas')
    await chooseFiles(page, [await makePdf(['P1', 'P2', 'P3'])])
    await page.getByRole('button', { name: 'Página 2', exact: true }).click()
    const file = await process(page, 'Excluir páginas')
    expect((await pdfText(file.bytes)).map((text) => text.trim())).toEqual(['P1', 'P3'])
  })

  test('girar: só a página pedida', async ({ page }) => {
    await openTool(page, '/documentos/girar', 'Girar PDF')
    await chooseFiles(page, [await makePdf(['P1', 'P2'])])
    await page.getByRole('button', { name: 'Girar a página 2 para a esquerda' }).click()
    const doc = await loadPdf((await process(page, 'Salvar PDF')).bytes)
    expect(doc.getPages().map((item) => item.getRotation().angle)).toEqual([0, 270])
  })
})

test.describe('Converter PDF', () => {
  test('PDF do Word para Excel: a tabela vira células, com moeda como número', async ({ page }) => {
    await openTool(page, '/documentos/pdf-para-excel', 'PDF para Excel')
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
    await chooseFiles(page, [fixture('foto.jpg'), fixture('quadrantes.png'), fixture('transparente.webp')])
    const doc = await loadPdf((await process(page, 'Criar PDF')).bytes)
    expect(doc.getPageCount()).toBe(3)
    const { width, height } = doc.getPage(0).getSize()
    expect([Math.round(Math.min(width, height)), Math.round(Math.max(width, height))]).toEqual([595, 842])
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
})

test.describe('Extrair do PDF', () => {
  test('texto: na tela e em TXT', async ({ page }) => {
    await openTool(page, '/documentos/extrair-texto', 'Extrair texto')
    await chooseFiles(page, [documentFixture('relatorio.pdf')])
    const text = Buffer.from((await process(page, 'Extrair texto')).bytes).toString('utf8')
    expect(text).toContain('Relatório de Vendas')
    expect(text).toContain('Caderno\t12\tR$ 1.234,56')
    expect(text).toContain('Conteúdo da segunda página.')
    await expect(page.getByLabel('Texto do resultado')).toHaveValue(/Relatório de Vendas/)
  })

  test('imagens de dentro do PDF', async ({ page }) => {
    await openTool(page, '/documentos/extrair-imagens', 'Extrair imagens')
    await chooseFiles(page, [documentFixture('relatorio.pdf')])
    await page.getByLabel('Tamanho mínimo').selectOption('1')
    const { bytes } = await process(page, 'Extrair imagens')
    expect(bytes.length).toBeGreaterThan(200)
  })

  test('tabelas em CSV', async ({ page }) => {
    await openTool(page, '/documentos/extrair-tabelas', 'Extrair tabelas')
    await chooseFiles(page, [documentFixture('relatorio.pdf')])
    const { name, bytes } = await process(page, 'Extrair tabelas')
    const csv = Buffer.from(name.endsWith('.zip') ? (Object.values(unzip(bytes))[0] as Uint8Array) : bytes).toString('utf8')
    expect(csv).toContain('Produto;Quantidade;Valor')
    expect(csv).toContain('Caneta;150;R$ 89,90')
  })
})

test.describe('Marcar páginas', () => {
  test('numerar: "Página 1 de 3" no pé, e a página girada também recebe', async ({ page }) => {
    const source = await PDFDocument.load((await makePdf(['A', 'B', 'C'])).buffer)
    const { degrees } = await import('@cantoo/pdf-lib')
    source.getPage(1).setRotation(degrees(90))
    const payload: Payload = { name: 'girada.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }
    await openTool(page, '/documentos/numerar', 'Numerar páginas')
    await chooseFiles(page, [payload])
    await page.getByLabel('Formato').selectOption('page-n-total')
    const pages = await pdfText((await process(page, 'Numerar páginas')).bytes)
    expect(pages.map((text) => /Página \d de 3/.exec(text)?.[0])).toEqual(['Página 1 de 3', 'Página 2 de 3', 'Página 3 de 3'])
  })

  test('cabeçalho e rodapé, com as marcas trocadas', async ({ page }) => {
    await openTool(page, '/documentos/cabecalho-rodape', 'Cabeçalho e rodapé')
    await chooseFiles(page, [await makePdf(['A', 'B'], 'contrato.pdf')])
    await page.getByLabel('Alto, no centro').fill('Relatório {arquivo}')
    await page.getByLabel('Pé, à direita').fill('{pagina}/{total}')
    const pages = await pdfText((await process(page, 'Aplicar')).bytes)
    expect(pages[1]).toContain('Relatório contrato')
    expect(pages[1]).toContain('2/2')
  })

  test('marca d’água de texto em todas as páginas, e de imagem', async ({ page }) => {
    await openTool(page, '/documentos/marca-dagua', 'Marca d’água no PDF')
    await chooseFiles(page, [await makePdf(['A', 'B'])])
    await page.getByLabel('Texto').fill('RASCUNHO ção')
    const pages = await pdfText((await process(page, 'Aplicar marca d’água')).bytes)
    expect(pages.every((text) => text.includes('RASCUNHO ção'))).toBe(true)

    await action(page, 'Alterar opções').click()
    await page.getByRole('radio', { name: 'Imagem' }).click()
    await page.locator('input[type="file"]').last().setInputFiles(fixture('quadrantes.png'))
    await page.getByRole('switch', { name: 'Atrás do conteúdo' }).check()
    const doc = await loadPdf((await process(page, 'Aplicar marca d’água')).bytes)
    const resources = doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict)
    expect(resources?.keys()).toHaveLength(1)
  })
})

test.describe('Editar e assinar', () => {
  test('editar: texto, forma, destaque e comentário entram no arquivo', async ({ page }) => {
    await openTool(page, '/documentos/editar', 'Editar PDF')
    await chooseFiles(page, [await makePdf(['Original'])])
    const sheet = page.getByRole('group', { name: 'Página 1' })
    const toolbar = page.getByRole('toolbar', { name: 'Ferramentas do editor' })
    await toolbar.getByRole('button', { name: 'Texto' }).click()
    await sheet.click({ position: { x: 60, y: 120 } })
    await page.getByRole('textbox', { name: 'Texto' }).fill('Olá, ação')
    await toolbar.getByRole('button', { name: 'Retângulo' }).click()
    await sheet.click({ position: { x: 60, y: 220 } })
    await toolbar.getByRole('button', { name: 'Comentário' }).click()
    await sheet.click({ position: { x: 200, y: 120 } })
    await page.getByRole('textbox', { name: 'Comentário' }).fill('Revisar')
    const { bytes } = await process(page, 'Salvar PDF')
    const [text] = await pdfText(bytes)
    expect(text).toContain('Original')
    expect(text).toContain('Olá, ação')
    const doc = await loadPdf(bytes)
    const annotations = doc.getPage(0).node.Annots()
    expect(annotations).toBeInstanceOf(PDFArray)
    expect(annotations?.size()).toBe(1)
  })

  test('editar: o teclado move e apaga; desfazer volta', async ({ page }) => {
    await openTool(page, '/documentos/editar', 'Editar PDF')
    await chooseFiles(page, [await makePdf(['Original'])])
    await page.getByRole('toolbar').getByRole('button', { name: 'Cobrir' }).click()
    await page.getByRole('group', { name: 'Página 1' }).click({ position: { x: 60, y: 120 } })
    const item = page.getByRole('group', { name: 'Página 1' }).getByRole('button', { name: 'Cobrir' })
    await item.focus()
    await page.keyboard.press('Delete')
    await expect(item).toHaveCount(0)
    await page.getByRole('button', { name: 'Desfazer' }).click()
    await expect(item).toHaveCount(1)
  })

  test('assinar: nome digitado vira assinatura na página', async ({ page }) => {
    await openTool(page, '/documentos/assinar', 'Assinar PDF')
    await chooseFiles(page, [await makePdf(['Contrato'])])
    await page.getByRole('toolbar').getByRole('button', { name: 'Assinatura' }).click()
    const dialog = page.getByRole('dialog', { name: 'Nova assinatura' })
    await dialog.getByRole('radio', { name: 'Digitar' }).click()
    await dialog.getByLabel('Nome').fill('Ana Souza')
    await dialog.getByRole('button', { name: 'Usar assinatura' }).click()
    await expect(dialog).toBeHidden()
    const doc = await loadPdf((await process(page, 'Salvar PDF assinado')).bytes)
    expect(doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict).keys()).toHaveLength(1)
  })

  test('formulário: preenche, marca e escolhe', async ({ page }) => {
    const source = await PDFDocument.create()
    const sheet = source.addPage([400, 400])
    const form = source.getForm()
    form.createTextField('nome').addToPage(sheet, { x: 40, y: 320, width: 200, height: 24 })
    form.createCheckBox('aceito').addToPage(sheet, { x: 40, y: 260, width: 16, height: 16 })
    const state = form.createDropdown('estado')
    state.addOptions(['SP', 'RJ'])
    state.addToPage(sheet, { x: 40, y: 200, width: 100, height: 24 })
    await openTool(page, '/documentos/formulario', 'Preencher formulário')
    await chooseFiles(page, [{ name: 'ficha.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }])
    await page.getByLabel('nome').fill('João da Silva')
    await page.getByRole('switch', { name: 'aceito' }).check()
    await page.getByLabel('estado').selectOption('RJ')
    const filled = (await loadPdf((await process(page, 'Salvar formulário')).bytes)).getForm()
    expect(filled.getTextField('nome').getText()).toBe('João da Silva')
    expect(filled.getCheckBox('aceito').isChecked()).toBe(true)
    expect(filled.getDropdown('estado').getSelected()).toEqual(['RJ'])
  })

  test('formulário: PDF sem campos é recusado com explicação', async ({ page }) => {
    await openTool(page, '/documentos/formulario', 'Preencher formulário')
    await chooseFiles(page, [await makePdf(['Sem campos'])])
    await expect(page.getByText('Este PDF não tem campos de formulário').first()).toBeVisible({ timeout: 30_000 })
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

    await openTool(page, '/documentos/desbloquear', 'Desbloquear PDF')
    await chooseFiles(page, [{ name: 'protegido.pdf', mimeType: 'application/pdf', buffer: Buffer.from(locked.bytes) }])
    await expect(action(page, 'Desbloquear PDF')).toBeDisabled()
    await page.getByRole('switch', { name: /Tenho autorização/ }).check()
    await page.getByLabel('Senha do PDF').fill('errada')
    await action(page, 'Desbloquear PDF').click()
    await expect(page.getByRole('alert')).toContainText('A senha não abre este PDF', { timeout: 30_000 })
    await page.getByLabel('Senha do PDF').fill('abc12345')
    const open = await process(page, 'Desbloquear PDF')
    expect((await pdfText(open.bytes))[0]).toContain('Segredo')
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
    await openTool(page, '/documentos/girar', 'Girar PDF')
    await chooseFiles(page, [{ name: 'trancado.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }])
    await expect(page.getByText('Este PDF pede senha para abrir').first()).toBeVisible({ timeout: 30_000 })
  })

  test('metadados: mostra e remove', async ({ page }) => {
    const source = await PDFDocument.create()
    source.addPage([300, 300])
    source.setAuthor('Maria Teste')
    source.setTitle('Documento interno')
    await openTool(page, '/documentos/metadados', 'Metadados do PDF')
    await chooseFiles(page, [{ name: 'autor.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }])
    await expect(page.getByText('Maria Teste')).toBeVisible({ timeout: 30_000 })
    const { bytes } = await process(page, 'Salvar PDF')
    const doc = await loadPdf(bytes)
    expect(doc.getAuthor()).toBeUndefined()
    expect(doc.getTitle()).toBeUndefined()
    expect(Buffer.from(bytes).toString('latin1')).not.toContain('Maria')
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
  })

  test('comprimir: PDF já enxuto é devolvido como estava', async ({ page }) => {
    await openTool(page, '/documentos/comprimir', 'Comprimir PDF')
    const payload = await makePdf(['x'])
    await chooseFiles(page, [payload])
    const { bytes } = await process(page, 'Comprimir PDF')
    expect(bytes.length).toBeLessThanOrEqual(payload.buffer.length)
  })

  test('reparar: PDF sem a tabela de objetos volta a abrir', async ({ page }) => {
    const whole = Buffer.from(await readFile(documentFixture('relatorio.pdf')))
    const broken = whole.subarray(0, whole.lastIndexOf('startxref'))
    await openTool(page, '/documentos/reparar', 'Reparar PDF')
    await chooseFiles(page, [{ name: 'quebrado.pdf', mimeType: 'application/pdf', buffer: broken }])
    const { bytes } = await process(page, 'Reparar PDF')
    expect((await pdfText(bytes))[0]).toContain('Vendas')
  })

  test('arquivo que não é PDF é recusado pelo conteúdo', async ({ page }) => {
    await openTool(page, '/documentos/unir', 'Unir PDF')
    await chooseFiles(page, [{ name: 'falso.pdf', mimeType: 'application/pdf', buffer: await readFile(fixture('foto.jpg')) }])
    await expect(page.getByText('Este arquivo é JPG, que esta ferramenta não abre').first()).toBeVisible()
  })

  test('PDF corrompido: explica e continua', async ({ page }) => {
    await openTool(page, '/documentos/girar', 'Girar PDF')
    await chooseFiles(page, [{ name: 'lixo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nisto não é um PDF de verdade') }])
    await expect(page.getByText('Não foi possível ler o PDF').first()).toBeVisible({ timeout: 30_000 })
  })
})

test.describe('Office para PDF', () => {
  test('Word: texto, tabela, figura, cabeçalho e número de página', async ({ page }) => {
    await openTool(page, '/documentos/word-para-pdf', 'Word para PDF')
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
    await openTool(page, '/documentos/ocr', 'OCR: PDF pesquisável')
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
    await openTool(page, '/documentos/escaneado-para-word', 'Escaneado para Word')
    await chooseFiles(page, [{ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(await scan(page)) }])
    const file = await process(page, 'Converter para Word')
    expect(file.name).toBe('foto.docx')
    const xml = zipText(file.bytes, 'word/document.xml').replace(/<[^>]+>/g, '')
    expect(xml).toContain('Contrato de Locação')
    expect(xml).toContain('conforme a cláusula terceira')
  })
})
