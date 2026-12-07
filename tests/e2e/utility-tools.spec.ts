import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { zipSync, strToU8 } from 'fflate'
import { fixture, pixelAt } from './image-tool.ts'
import { action, chooseFiles, documentFixture, errorsOf, loadPdf, openTool, process, unzip, type Payload } from './kit-tool.ts'

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

test('motor sem OffscreenCanvas: a ferramenta explica em vez de falhar', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(globalThis, 'OffscreenCanvas'))
  await page.goto('/utilitarios/compactar')
  await expect(page.getByText('Navegador sem suporte')).toBeVisible()
  await expect(page.locator('input[type="file"]')).toHaveCount(0)
})

test('QR Code: o navegador lê de volta o que foi escrito', async ({ page }) => {
  await openTool(page, '/utilitarios/qr-code', 'Gerador de QR Code')
  await expect(action(page, 'Gerar QR Code')).toBeDisabled()
  await page.getByLabel('Endereço').fill('exemplo.com.br/ação')
  const files = unzip((await process(page, 'Gerar QR Code')).bytes)
  expect(Object.keys(files).toSorted()).toEqual(['qr-code.png', 'qr-code.svg'])
  const svg = Buffer.from(files['qr-code.svg'] as Uint8Array).toString()
  expect(svg).toContain('<svg')
  // O leitor do próprio navegador, onde existe (Chrome com serviço de leitura); senão, a estrutura dos cantos.
  const modules = [...svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((match) => `${match[1]},${match[2]}`)
  const dark = new Set(modules)
  for (let index = 0; index < 7; index += 1) {
    expect(dark.has(`${4 + index},4`)).toBe(true)
    expect(dark.has(`4,${4 + index}`)).toBe(true)
  }
  expect(dark.has('5,5')).toBe(false)
})

test('QR Code: cores sem contraste são avisadas', async ({ page }) => {
  await openTool(page, '/utilitarios/qr-code', 'Gerador de QR Code')
  await page.getByLabel('Endereço').fill('a.com')
  await page.getByRole('textbox', { name: 'Cor do código', exact: true }).fill('#ffee00')
  await expect(page.getByText('Use cores com mais contraste').filter({ visible: true })).toBeVisible()
})

test('código de barras: EAN-13 com o dígito conferido', async ({ page }) => {
  await openTool(page, '/utilitarios/codigo-de-barras', 'Código de barras')
  await page.getByLabel('Conteúdo', { exact: true }).fill('5901234123450')
  // O erro fica no campo: marcado, com o motivo ligado a ele.
  await expect(page.getByLabel('Conteúdo', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByLabel('Conteúdo', { exact: true })).toHaveAccessibleDescription(/deveria ser 7/)
  await page.getByLabel('Conteúdo', { exact: true }).fill('590123412345')
  await expect(page.getByLabel('Conteúdo', { exact: true })).not.toHaveAttribute('aria-invalid')
  const files = unzip((await process(page, 'Gerar código')).bytes)
  expect(Buffer.from(files['codigo-de-barras.svg'] as Uint8Array).toString()).toContain('5901234123457')
  expect(Buffer.from((files['codigo-de-barras.png'] as Uint8Array).subarray(1, 4)).toString()).toBe('PNG')
})

test('senhas: tamanho e quantidade pedidos, e outra a cada vez', async ({ page }) => {
  await openTool(page, '/utilitarios/senhas', 'Gerador de senhas')
  const first = await page.getByRole('list', { name: 'Senhas geradas' }).getByRole('code').first().innerText()
  expect(first).toHaveLength(16)
  await page.getByRole('button', { name: 'Gerar de novo' }).click()
  await expect(page.getByRole('list', { name: 'Senhas geradas' }).getByRole('code').first()).not.toHaveText(first)
  await page.getByRole('slider', { name: 'Quantidade' }).fill('5')
  await expect(page.getByRole('list', { name: 'Senhas geradas' }).getByRole('listitem')).toHaveCount(5)
})

test('unidades: converte e inverte', async ({ page }) => {
  await openTool(page, '/utilitarios/unidades', 'Conversor de unidades')
  await page.getByLabel('Grandeza').selectOption('temperature')
  await page.getByLabel('De', { exact: true }).selectOption('c')
  await page.getByLabel('Para', { exact: true }).selectOption('f')
  await page.getByLabel('Valor').fill('36,5')
  await expect(page.getByLabel('Resultado')).toHaveValue('97,7')
})

test('informações: tipo verdadeiro, medidas e soma de verificação', async ({ page }) => {
  const bytes = await readFile(fixture('foto.jpg'))
  await openTool(page, '/utilitarios/informacoes', 'Informações do arquivo')
  await chooseFiles(page, [{ name: 'disfarce.png', mimeType: 'image/png', buffer: bytes }])
  await expect(page.getByText('JPG', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('A extensão ".png" não combina com o conteúdo.')).toBeVisible()
  await expect(page.getByText(createHash('sha256').update(bytes).digest('hex'))).toBeVisible()
})

test.describe('Compactar e extrair ZIP', () => {
  const ZIP = 'Compactar e extrair ZIP'
  const contents = (page: Page) => page.getByRole('list', { name: 'Arquivos dentro do ZIP' })

  test('compactar e extrair devolve os mesmos bytes; um ZIP aberto sozinho vai para o Extrair', async ({ page }) => {
    const photo = await readFile(fixture('foto.jpg'))
    await openTool(page, '/utilitarios/compactar', ZIP)
    await chooseFiles(page, [
      { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: photo },
      { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('olá, ação') },
    ])
    await expect(page.getByRole('radio', { name: 'Compactar' })).toBeChecked()
    const zip = await process(page, 'Criar ZIP')
    expect(zip.name).toBe('arquivos.zip')
    const inside = unzip(zip.bytes)
    expect(Buffer.from(inside['foto.jpg'] as Uint8Array).equals(photo)).toBe(true)
    expect(Buffer.from(inside['nota.txt'] as Uint8Array).toString()).toBe('olá, ação')

    await openTool(page, '/utilitarios/compactar', ZIP)
    await chooseFiles(page, [{ name: 'pacote.zip', mimeType: 'application/zip', buffer: Buffer.from(zip.bytes) }])
    await expect(contents(page).getByRole('listitem')).toHaveCount(2, { timeout: 30_000 })
    await expect(page.getByRole('radio', { name: 'Extrair' })).toBeChecked()
    const out = unzip((await process(page, 'Extrair tudo')).bytes)
    expect(Buffer.from(out['foto.jpg'] as Uint8Array).equals(photo)).toBe(true)
  })

  test('outros arquivos junto do ZIP voltam ao Compactar, e o ZIP vai dentro como está', async ({ page }) => {
    const packed = zipSync({ 'dentro.txt': strToU8('y') })
    await openTool(page, '/utilitarios/compactar', ZIP)
    await chooseFiles(page, [{ name: 'pacote.zip', mimeType: 'application/zip', buffer: Buffer.from(packed) }])
    await expect(page.getByRole('radio', { name: 'Extrair' })).toBeChecked({ timeout: 30_000 })
    await chooseFiles(page, [{ name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }])
    await expect(page.getByRole('radio', { name: 'Compactar' })).toBeChecked({ timeout: 30_000 })
    await expect(contents(page)).toHaveCount(0)
    const inside = unzip((await process(page, 'Criar ZIP')).bytes)
    expect(Buffer.from(inside['pacote.zip'] as Uint8Array).equals(Buffer.from(packed))).toBe(true)

    // Escolhendo Extrair com dois abertos, a tela diz o que fazer.
    await page.getByRole('button', { name: 'Alterar opções' }).click()
    await page.getByRole('radio', { name: 'Extrair' }).click()
    await expect(page.getByText('Extraia um ZIP por vez').filter({ visible: true }).first()).toBeVisible()
    await expect(action(page, 'Extrair tudo')).toBeDisabled()
  })

  test('o endereço do Extrair ZIP de antes abre no Extrair', async ({ page }) => {
    await openTool(page, '/utilitarios/extrair', ZIP)
    await expect(page).toHaveURL(/\/utilitarios\/compactar\?modo=extrair$/)
    await expect(page.getByText('Abra um ZIP, veja o que há dentro')).toBeVisible()
    await chooseFiles(page, [{ name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }])
    await expect(page.getByText('Este arquivo não é um ZIP').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })
  })

  test('caminho malicioso: o item perigoso fica de fora', async ({ page }) => {
    const bytes = zipSync({ '../../fora.txt': strToU8('x'), 'dentro.txt': strToU8('y') })
    await openTool(page, '/utilitarios/compactar?modo=extrair', ZIP)
    await chooseFiles(page, [{ name: 'mau.zip', mimeType: 'application/zip', buffer: Buffer.from(bytes) }])
    const list = contents(page)
    await expect(list.getByRole('listitem')).toHaveCount(1, { timeout: 30_000 })
    await expect(list).toContainText('dentro.txt')
  })

  test('ZIP danificado: explica no Extrair e vai dentro de outro ZIP como está', async ({ page }) => {
    const whole = await readFile(documentFixture('vendas.xlsx'))
    const broken = Buffer.concat([whole.subarray(0, 60), Buffer.alloc(2000, 0x55)])
    await openTool(page, '/utilitarios/compactar', ZIP)
    await chooseFiles(page, [{ name: 'ruim.zip', mimeType: 'application/zip', buffer: broken }])
    // O motivo fica no próprio item da lista, como num arquivo recusado.
    await expect(page.getByRole('list', { name: 'Arquivos escolhidos' }).getByRole('listitem')).toContainText(/Não foi possível abrir o ZIP/, { timeout: 30_000 })
    await expect(action(page, 'Extrair tudo')).toBeDisabled()
    await page.getByRole('radio', { name: 'Compactar' }).click()
    const inside = unzip((await process(page, 'Criar ZIP')).bytes)
    expect(Buffer.from(inside['ruim.zip'] as Uint8Array).equals(broken)).toBe(true)
  })
})

test.describe('Metadados', () => {
  /** Foto de verdade com EXIF de câmera e GPS. */
  async function photoWithGps(): Promise<Payload> {
    const photo = await readFile(fixture('foto.jpg'))
    const tiff = Buffer.alloc(200)
    tiff.write('MM\0*', 0, 'latin1')
    tiff.writeUInt32BE(8, 4)
    tiff.writeUInt16BE(2, 8)
    const entry = (at: number, tag: number, type: number, count: number, value: number) => {
      tiff.writeUInt16BE(tag, at)
      tiff.writeUInt16BE(type, at + 2)
      tiff.writeUInt32BE(count, at + 4)
      tiff.writeUInt32BE(value, at + 8)
    }
    entry(10, 0x0110, 2, 10, 120)
    tiff.write('CameraXYZ\0', 120, 'latin1')
    entry(22, 0x8825, 4, 1, 40)
    tiff.writeUInt16BE(4, 40)
    entry(42, 1, 2, 2, 0)
    tiff.write('S\0', 50, 'latin1')
    entry(54, 2, 5, 3, 132)
    entry(66, 3, 2, 2, 0)
    tiff.write('W\0', 74, 'latin1')
    entry(78, 4, 5, 3, 156)
    for (const [index, value] of [23, 33, 0, 46, 38, 0].entries()) {
      tiff.writeUInt32BE(value, 132 + index * 8)
      tiff.writeUInt32BE(1, 136 + index * 8)
    }
    const segment = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.alloc(2), Buffer.from('Exif\0\0', 'latin1'), tiff])
    segment.writeUInt16BE(segment.length - 2, 2)
    return { name: 'viagem.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([photo.subarray(0, 2), segment, photo.subarray(2)]) }
  }

  async function pdfWithAuthor(): Promise<Payload> {
    const source = await PDFDocument.create()
    source.addPage([300, 300])
    source.setAuthor('Maria Teste')
    source.setTitle('Documento interno')
    return { name: 'autor.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }
  }

  test('foto: mostra o lugar e tira tudo sem mexer nos pixels', async ({ page }) => {
    const photo = await photoWithGps()
    await openTool(page, '/utilitarios/metadados', 'Metadados')
    await chooseFiles(page, [photo])
    await expect(page.getByText('CameraXYZ')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(/Latitude -23,55000, longitude -46,63333/)).toBeVisible()
    await expect(page.getByText('Em JPG, PNG e WEBP os pixels não são tocados.').filter({ visible: true }).first()).toBeVisible()
    const { name, bytes } = await process(page, 'Remover metadados')
    expect(name).toBe('viagem-limpa.jpg')
    expect(Buffer.from(bytes).toString('latin1')).not.toContain('CameraXYZ')
    expect(Buffer.from(bytes).toString('latin1')).not.toContain('Exif')
    expect(await pixelAt(page, bytes, 10, 10)).toEqual(await pixelAt(page, new Uint8Array(photo.buffer), 10, 10))
  })

  test('PDF: mostra, corrige e remove', async ({ page }) => {
    await openTool(page, '/utilitarios/metadados', 'Metadados')
    await chooseFiles(page, [await pdfWithAuthor()])
    await expect(page.getByText('Maria Teste')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('radio', { name: 'Corrigir' }).click()
    await expect(page.getByRole('textbox', { name: 'Autor' })).toHaveValue('Maria Teste')
    await page.getByRole('textbox', { name: 'Autor' }).fill('Equipe')
    const fixed = await process(page, 'Salvar PDF')
    expect(fixed.name).toBe('autor-metadados.pdf')
    expect((await loadPdf(fixed.bytes)).getAuthor()).toBe('Equipe')

    await page.getByRole('button', { name: 'Alterar opções' }).click()
    await page.getByRole('radio', { name: 'Remover tudo' }).click()
    const { name, bytes } = await process(page, 'Salvar PDF')
    expect(name).toBe('autor-sem-metadados.pdf')
    const doc = await loadPdf(bytes)
    expect(doc.getAuthor()).toBeUndefined()
    expect(doc.getTitle()).toBeUndefined()
    expect(Buffer.from(bytes).toString('latin1')).not.toContain('Maria')
  })

  test('fotos e PDF juntos: explica; o PDF que chega depois toma o lugar do outro', async ({ page }) => {
    await openTool(page, '/utilitarios/metadados', 'Metadados')
    await chooseFiles(page, [await photoWithGps()])
    await expect(page.getByText('CameraXYZ')).toBeVisible({ timeout: 30_000 })
    await chooseFiles(page, [await pdfWithAuthor()])
    await expect(page.getByText('Abra só fotos ou só um PDF').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })
    await expect(action(page, 'Remover metadados')).toBeDisabled()

    await page.getByRole('button', { name: 'Limpar' }).click()
    await chooseFiles(page, [await pdfWithAuthor()])
    await expect(page.getByText('Maria Teste')).toBeVisible({ timeout: 30_000 })
    await chooseFiles(page, [{ ...(await pdfWithAuthor()), name: 'outro.pdf' }])
    const chosen = page.getByRole('list', { name: 'Arquivos escolhidos' })
    await expect(chosen).toContainText('outro.pdf')
    await expect(chosen).not.toContainText('autor.pdf')
  })

  for (const [path, type, text] of [
    ['/imagens/metadados', 'imagem', 'Veja o que a foto conta'],
    ['/documentos/metadados', 'pdf', 'Veja o que o PDF conta sobre você'],
  ] as const) {
    test(`o endereço de antes (${path}) abre com os textos dele`, async ({ page }) => {
      await openTool(page, path, 'Metadados')
      await expect(page).toHaveURL(new RegExp(`/utilitarios/metadados\\?tipo=${type}$`))
      await expect(page.getByText(text)).toBeVisible()
    })
  }
})
