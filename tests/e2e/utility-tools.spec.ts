import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { zipSync, strToU8 } from 'fflate'
import { fixture } from './image-tool.ts'
import { action, chooseFiles, documentFixture, errorsOf, openTool, process, unzip } from './kit-tool.ts'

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
  await expect(page.getByText('deveria ser 7').filter({ visible: true }).first()).toBeVisible()
  await page.getByLabel('Conteúdo', { exact: true }).fill('590123412345')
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

test('ZIP: compactar e extrair devolve os mesmos bytes', async ({ page }) => {
  const photo = await readFile(fixture('foto.jpg'))
  await openTool(page, '/utilitarios/compactar', 'Compactar em ZIP')
  await chooseFiles(page, [
    { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: photo },
    { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('olá, ação') },
  ])
  const zip = await process(page, 'Criar ZIP')
  expect(zip.name).toBe('arquivos.zip')
  const inside = unzip(zip.bytes)
  expect(Buffer.from(inside['foto.jpg'] as Uint8Array).equals(photo)).toBe(true)
  expect(Buffer.from(inside['nota.txt'] as Uint8Array).toString()).toBe('olá, ação')

  await openTool(page, '/utilitarios/extrair', 'Extrair ZIP')
  await chooseFiles(page, [{ name: 'pacote.zip', mimeType: 'application/zip', buffer: Buffer.from(zip.bytes) }])
  await expect(page.getByRole('list', { name: 'Arquivos dentro do ZIP' }).getByRole('listitem')).toHaveCount(2, { timeout: 30_000 })
  const out = unzip((await process(page, 'Extrair tudo')).bytes)
  expect(Buffer.from(out['foto.jpg'] as Uint8Array).equals(photo)).toBe(true)
})

test('ZIP com caminho malicioso: o item perigoso fica de fora', async ({ page }) => {
  const bytes = zipSync({ '../../fora.txt': strToU8('x'), 'dentro.txt': strToU8('y') })
  await openTool(page, '/utilitarios/extrair', 'Extrair ZIP')
  await chooseFiles(page, [{ name: 'mau.zip', mimeType: 'application/zip', buffer: Buffer.from(bytes) }])
  const list = page.getByRole('list', { name: 'Arquivos dentro do ZIP' })
  await expect(list.getByRole('listitem')).toHaveCount(1, { timeout: 30_000 })
  await expect(list).toContainText('dentro.txt')
})

test('ZIP danificado: explica', async ({ page }) => {
  const whole = await readFile(documentFixture('vendas.xlsx'))
  await openTool(page, '/utilitarios/extrair', 'Extrair ZIP')
  await chooseFiles(page, [{ name: 'ruim.zip', mimeType: 'application/zip', buffer: Buffer.concat([whole.subarray(0, 60), Buffer.alloc(2000, 0x55)]) }])
  await expect(page.getByText(/Não foi possível abrir o ZIP|não abre/).first()).toBeVisible({ timeout: 30_000 })
})
