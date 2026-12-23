import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import lockedUrl from '../../tests/fixtures/documents/com-senha.xls?url'
import completeUrl from '../../tests/fixtures/documents/planilha-completa.xlsx?url'
import tableUrl from '../../tests/fixtures/documents/tabela-do-excel.xlsx?url'
import oldSalesUrl from '../../tests/fixtures/documents/vendas.xls?url'
import salesUrl from '../../tests/fixtures/documents/vendas.xlsx?url'
import { Workbook } from '../core/office/xlsx/workbook'
import { grid } from '../test/book-builder'
import { runSheet } from './sheet-client'

// Worker real, no Chromium, com arquivos salvos pelo Excel.

const open = async (url: string) => (await fetch(url)).blob()
const workbook = async (file: Blob) => new Workbook(unzipSync(new Uint8Array(await file.arrayBuffer())))
const bytes = async (file: Blob) => [...new Uint8Array(await file.arrayBuffer())]

const ALL = { columns: null, loose: false, keep: 'first' } as const
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

describe('abrir uma planilha', () => {
  it('diz as abas, o cabeçalho de cada uma e as primeiras linhas', async () => {
    const { sheets, legacy } = await runSheet('inspect', { file: await open(completeUrl) })
    expect(legacy).toBe(false)
    expect(sheets.map(({ name }) => name)).toEqual(['Vendas do mes', 'Resumo', 'Dinamica'])
    expect(sheets[0]?.region).toMatchObject({ header: 3, first: 4 })
    expect(sheets[0]?.sample[0]?.slice(1, 4)).toEqual(['Ana', 'Caneta', '10'])
  })

  it('recusa com explicação o que não abre: cortado, com senha e outro tipo', async () => {
    const whole = await open(salesUrl)
    await expect(runSheet('inspect', { file: whole.slice(0, 6000) })).rejects.toThrow(/danificada ou não é um arquivo do Excel/)
    await expect(runSheet('inspect', { file: await open(lockedUrl) })).rejects.toThrow(/senha/)
    await expect(runSheet('inspect', { file: new Blob(['nome;valor']) })).rejects.toThrow(/danificada ou não é um arquivo do Excel/)
  })
})

describe('remover linhas duplicadas', () => {
  it('mostra os grupos e grava o arquivo sem as repetidas, sem mudar o original', async () => {
    const file = await open(tableUrl)
    const before = await bytes(file)
    const preview = await runSheet('duplicates', { file, id: 'a', sheet: 0, header: 1, choice: ALL, limit: 20 })
    expect(preview).toMatchObject({ total: 2, removed: 2, compared: 6 })
    expect(preview.groups[0]?.cells[0]?.slice(0, 2)).toEqual(['001', 'Porca'])
    const output = await runSheet('dedupe', { file, sheet: 0, header: 1, choice: ALL, type: XLSX })
    expect(output).toMatchObject({ removed: 2, groups: 2, kept: 4 })
    expect(Object.values(grid(await workbook(output.blob), 'Estoque')).map(([code]) => code)).toEqual(['Codigo', '001', '002', '003', '1', 'Total', 'nota abaixo da tabela'])
    expect(await bytes(file)).toEqual(before)
  })

  it('sem nada repetido, não gera um arquivo à toa', async () => {
    await expect(runSheet('dedupe', { file: await open(salesUrl), sheet: 0, header: 3, choice: ALL, type: XLSX })).rejects.toThrow(/Nenhuma linha repetida/)
  })
})

describe('juntar planilhas', () => {
  it('une um XLSX e um XLS de 97 a 2003, com a origem de cada linha', async () => {
    const sheets = [
      { file: await open(salesUrl), id: 'novo', label: 'novo', origin: 'vendas.xlsx', sheet: 0, header: 3 },
      { file: await open(oldSalesUrl), id: 'antigo', label: 'antigo', origin: 'vendas.xls', sheet: 0, header: 3 },
    ]
    const { blob, report } = await runSheet('merge', { sheets, choice: { origin: true } })
    const rows = grid(await workbook(blob))
    expect(report.rows).toBe(8)
    expect(rows[1]).toEqual(['Região', 'Data', 'Valor', 'Meta', 'Arquivo de origem'])
    expect(rows[2]?.slice(0, 2)).toEqual(rows[6]?.slice(0, 2))
    expect(rows[2]?.at(-1)).toBe('vendas.xlsx')
    expect(rows[6]?.at(-1)).toBe('vendas.xls')
  })

  it('para na hora quando a pessoa cancela', async () => {
    const stop = new AbortController()
    const file = await open(completeUrl)
    const work = runSheet('merge', { sheets: ['a', 'b'].map((id) => ({ file, id, label: id, origin: id, sheet: 0, header: 3 })), choice: {} }, { signal: stop.signal })
    stop.abort()
    await expect(work).rejects.toMatchObject({ name: 'AbortError' })
  })
})
