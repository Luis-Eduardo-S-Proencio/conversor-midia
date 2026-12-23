import { safeBaseName } from '../../core/file-name'
import type { BookSummary } from '../../workers/sheet.worker'
import { runSheet } from '../../workers/sheet-client'
import type { Inspected } from '../kit/types'
import { rowsOf } from '../../core/office/xlsx/merge-plan'
import type { SheetSummary } from '../../workers/sheet.worker'

export const number = (value: number) => value.toLocaleString('pt-BR')
export const rowsLabel = (count: number) => (count === 1 ? '1 linha' : `${number(count)} linhas`)
export const columnsLabel = (count: number) => (count === 1 ? '1 coluna' : `${number(count)} colunas`)

/** "120 linhas, 8 colunas". */
export const sizeLabel = ({ region }: SheetSummary) => `${rowsLabel(rowsOf(region))}, ${columnsLabel(region.columns.length)}`

export const baseName = (file: File) => safeBaseName(file.name, 'planilha')

/** Abre a planilha: as abas, o cabeçalho de cada uma e as primeiras linhas. */
export async function inspectBook(file: File, _kind: unknown, signal: AbortSignal): Promise<Inspected<BookSummary>> {
  const info = await runSheet('inspect', { file }, { signal })
  return { info, meta: [{ label: 'Abas', value: info.sheets.length === 1 ? '1 aba' : `${info.sheets.length} abas` }] }
}

/** As linhas que podem ser o cabeçalho, com o começo do que está escrito nelas. */
export function headerChoices({ heads, region }: SheetSummary): Array<{ value: string; label: string }> {
  const known = heads.some((head) => head.number === region.header) || region.header === 0
  return [...heads.map((head) => ({ value: String(head.number), label: `Linha ${head.number}: ${head.text}` })), ...(known ? [] : [{ value: String(region.header), label: `Linha ${region.header}` }]), { value: '0', label: 'Sem cabeçalho' }]
}
