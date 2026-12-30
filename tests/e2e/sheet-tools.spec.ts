import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { fixture } from './image-tool.ts'
import { action, chooseFiles, documentFixture, documentPayload, errorsOf, openTool, process, zipText, type Payload } from './kit-tool.ts'
import { readSheet, tinyBook } from './sheet-reader.ts'

// Juntar planilhas e Remover linhas duplicadas, com arquivos salvos pelo Excel: escolher, conferir na tela, processar,
// baixar e ler o arquivo com um leitor à parte, que não usa nada do site.

test.describe.configure({ timeout: 90_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const preview = (page: Page) => page.getByRole('region', { name: 'Prévia da planilha unida' }).or(page.getByRole('heading', { name: 'Prévia da planilha unida' })).first()

test.describe('Juntar planilhas', () => {
  const open = (page: Page) => openTool(page, '/documentos/juntar-planilhas', 'Juntar planilhas')

  test('colunas em outra ordem vão para o lugar certo, na ordem dos arquivos', async ({ page }) => {
    await open(page)
    await chooseFiles(page, [tinyBook('norte.xlsx', [['Nome', 'Valor'], ['Ana', 10], ['Bia', 20]]), tinyBook('sul.xlsx', [['VALOR', 'Cidade', 'Nome'], [30, 'Natal', 'Caio']])])
    await expect(preview(page)).toBeVisible()
    await page.getByRole('button', { name: 'Subir sul.xlsx' }).click()
    const file = await process(page, 'Juntar planilhas')
    expect(file.name).toBe('sul-unida.xlsx')
    expect(readSheet(file.bytes)).toEqual([['VALOR', 'Cidade', 'Nome'], [30, 'Natal', 'Caio'], [10, null, 'Ana'], [20, null, 'Bia']])
    // A prévia do resultado é lida do próprio arquivo.
    await expect(page.getByText('Estas são as primeiras linhas do arquivo gerado.')).toBeVisible()
  })

  test('colunas de nomes diferentes ficam separadas, e a pessoa pode juntar as duas', async ({ page }) => {
    await open(page)
    await chooseFiles(page, [tinyBook('a.xlsx', [['Nome', 'Fone'], ['Ana', '11']]), tinyBook('b.xlsx', [['Nome', 'Telefone'], ['Bia', '22']])])
    await expect(preview(page)).toBeVisible()
    await page.getByLabel('Telefone', { exact: true }).selectOption({ label: 'Juntar com Fone' })
    const file = await process(page, 'Juntar planilhas')
    expect(readSheet(file.bytes)).toEqual([['Nome', 'Fone'], ['Ana', '11'], ['Bia', '22']])
  })

  test('escolher as abas, com o nome do arquivo em cada linha', async ({ page }) => {
    await open(page)
    await chooseFiles(page, [await documentPayload('vendas.xlsx'), await documentPayload('vendas.xls')])
    await expect(preview(page)).toBeVisible()
    await page.getByRole('switch', { name: 'Incluir o nome do arquivo em cada linha' }).check()
    const file = await process(page, 'Juntar planilhas')
    const rows = readSheet(file.bytes)
    expect(rows[0]).toEqual(['Região', 'Data', 'Valor', 'Meta', 'Arquivo de origem'])
    expect(rows).toHaveLength(9)
    expect(rows.slice(1).map((row) => row.at(-1))).toEqual([...Array.from({ length: 4 }, () => 'vendas.xlsx'), ...Array.from({ length: 4 }, () => 'vendas.xls')])
    // Mesmos valores no arquivo atual e no de 97 a 2003.
    expect(rows[1]?.slice(0, 4)).toEqual(rows[5]?.slice(0, 4))
    await expect(page.getByText('entraram com os valores no lugar das fórmulas').filter({ visible: true })).toBeVisible()
  })

  test('duas abas do mesmo arquivo: a origem diz também a aba', async ({ page }) => {
    await open(page)
    await chooseFiles(page, [documentFixture('tabela-do-excel.xlsx')])
    await page.getByRole('switch', { name: 'Mescladas' }).check()
    await expect(preview(page)).toBeVisible()
    await page.getByRole('switch', { name: 'Incluir o nome do arquivo em cada linha' }).check()
    const rows = readSheet((await process(page, 'Juntar planilhas')).bytes)
    expect(rows[1]?.at(-1)).toBe('tabela-do-excel.xlsx (Estoque)')
    expect(rows.at(-1)?.at(-1)).toBe('tabela-do-excel.xlsx (Mescladas)')
  })

  test('arquivo com senha: diz o que fazer, e os outros continuam na lista', async ({ page }) => {
    await open(page)
    await chooseFiles(page, [documentFixture('com-senha.xls'), documentFixture('vendas.xlsx')])
    await expect(page.getByText('protegido por senha').first()).toBeVisible()
    await expect(page.getByText('vendas.xlsx').first()).toBeVisible()
  })

  test('com um arquivo de uma aba só, pede mais', async ({ page }) => {
    await open(page)
    await chooseFiles(page, [tinyBook('a.xlsx', [['Nome'], ['Ana']])])
    await expect(page.getByRole('listitem').filter({ hasText: 'a.xlsx' }).first()).toBeVisible()
    await expect(action(page, 'Juntar planilhas')).toBeDisabled()
  })

  test('remover a planilha enquanto a aba é lida de novo não prende a ferramenta', async ({ page }) => {
    await open(page)
    // Grande o bastante para a leitura demorar mais que os dois toques.
    await chooseFiles(page, [tinyBook('grande.xlsx', [['Nome', 'Valor'], ...Array.from({ length: 40_000 }, (_, row) => [`Pessoa ${row}`, row])])])
    const header = page.getByRole('combobox', { name: 'Linha do cabeçalho de grande.xlsx' })
    await expect(header).toBeEnabled({ timeout: 30_000 })
    await header.selectOption({ index: 0 })
    await page.getByRole('button', { name: 'Remover grande.xlsx' }).click()
    await chooseFiles(page, [tinyBook('a.xlsx', [['Nome'], ['Ana']]), tinyBook('b.xlsx', [['Nome'], ['Bia']])])
    await expect(page.getByRole('combobox', { name: 'Linha do cabeçalho de b.xlsx' })).toBeEnabled()
    await expect(page.getByText('Lendo a aba novamente…')).toHaveCount(0)
    await process(page, 'Juntar planilhas')
  })
})

test.describe('Remover linhas duplicadas', () => {
  const open = (page: Page) => openTool(page, '/documentos/remover-linhas-duplicadas', 'Remover linhas duplicadas')

  test('mostra os grupos, remove as repetidas e mantém o resto do arquivo', async ({ page }) => {
    await open(page)
    await chooseFiles(page, [documentFixture('tabela-do-excel.xlsx')])
    await expect(page.getByRole('heading', { name: '2 linhas repetidas em 2 grupos' })).toBeVisible()
    const file = await process(page, 'Remover 2 linhas')
    expect(file.name).toBe('tabela-do-excel-sem-duplicadas.xlsx')
    expect(readSheet(file.bytes).slice(0, 5).map((row) => row[0])).toEqual(['Codigo', '001', '002', '003', '1'])
    const before = unzipSync(await readFile(documentFixture('tabela-do-excel.xlsx')))
    const after = unzipSync(file.bytes)
    // Estilos, tema e a outra aba: os mesmos bytes.
    for (const path of ['xl/styles.xml', 'xl/theme/theme1.xml', 'xl/worksheets/sheet2.xml']) expect(Buffer.from(after[path] ?? []).equals(Buffer.from(before[path] ?? [])), path).toBe(true)
    expect(zipText(file.bytes, 'xl/tables/table1.xml')).toContain('ref="A1:E6"')
    await expect(page.getByText('4 linhas iguais em 2 grupos').filter({ visible: true })).toBeVisible()
    await expect(page.getByText('2 linhas removidas').filter({ visible: true })).toBeVisible()
  })

  test('comparar só algumas colunas e ficar com a última', async ({ page }) => {
    await open(page)
    await chooseFiles(page, [tinyBook('lista.xlsx', [['Nome', 'Email', 'Nota'], ['Ana', 'a@x.com', 1], ['Bia', 'b@x.com', 2], ['Ana Lima', 'a@x.com', 3]])])
    await expect(page.getByRole('heading', { name: 'Nenhuma linha repetida' })).toBeVisible()
    await page.getByRole('radio', { name: 'Escolher colunas' }).click()
    await page.getByRole('button', { name: 'Email', exact: true }).click()
    await expect(page.getByRole('heading', { name: '1 linha repetida em 1 grupo' })).toBeVisible()
    await page.getByRole('radio', { name: 'A última' }).click()
    const file = await process(page, 'Remover 1 linha')
    expect(readSheet(file.bytes)).toEqual([['Nome', 'Email', 'Nota'], ['Bia', 'b@x.com', 2], ['Ana Lima', 'a@x.com', 3]])
  })

  test('a linha que fica pode ser escolhida em cada grupo', async ({ page }) => {
    await open(page)
    await chooseFiles(page, [tinyBook('lista.xlsx', [['Nome', 'Nota'], ['Ana', 1], ['Ana', 1], ['Bia', 2]])])
    await page.getByRole('radio', { name: 'Linha 3' }).check()
    const file = await process(page, 'Remover 1 linha')
    expect(readSheet(file.bytes)).toEqual([['Nome', 'Nota'], ['Ana', 1], ['Bia', 2]])
  })

  test('recusa com explicação o formato antigo e o que não é planilha', async ({ page }) => {
    await open(page)
    await chooseFiles(page, [documentFixture('vendas.xls')])
    await expect(page.getByText('salve como XLSX').first()).toBeVisible()
    await chooseFiles(page, [{ name: 'falsa.xlsx', mimeType: '', buffer: await readFile(fixture('foto.jpg')) } satisfies Payload])
    await expect(page.getByText('Este arquivo é JPG, que esta ferramenta não abre').first()).toBeVisible()
  })

  test('planilha cortada no meio: explica, e a ferramenta continua', async ({ page }) => {
    await open(page)
    const whole = await documentPayload('tabela-do-excel.xlsx')
    // O fim do arquivo (o índice dele) continua lá, e o miolo está estragado.
    const broken = Buffer.from(whole.buffer)
    broken.fill(0, 1500, 6000)
    await chooseFiles(page, [{ ...whole, name: 'quebrada.xlsx', buffer: broken }])
    await expect(page.getByText(/está danificada ou não é um arquivo do Excel/).first()).toBeVisible()
    await chooseFiles(page, [whole])
    await expect(page.getByRole('heading', { name: '2 linhas repetidas em 2 grupos' })).toBeVisible()
  })
})
