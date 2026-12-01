import type { FileKind } from '../../core/file-kind'
import type { XlsxOptions } from '../../core/office/xlsx-layout'
import { runOffice } from '../../workers/office-client'
import type { InputSpec, RunResult, ToolDefinition } from '../kit/types'
import { baseName, firstFile, pagesLabel } from './common'

/* Word, Excel e PowerPoint para PDF. */

const MAX_BYTES = 60 * 1024 * 1024

const officeInput = (kind: FileKind, one: string, many: string, female = false): InputSpec => ({ kinds: [kind], maxBytes: MAX_BYTES, noun: { one, many, female } })

const CAVEAT = 'As fontes do Office são trocadas por equivalentes livres de mesma largura. Documentos de layout complexo podem quebrar linhas e páginas em pontos diferentes: confira antes de enviar.'

const result = (file: File, output: { blob: Blob; pages: number; notes: string[] }): RunResult => ({
  files: [{ name: `${baseName(file)}.pdf`, blob: output.blob }],
  details: [{ label: 'Páginas', value: pagesLabel(output.pages) }],
  notes: output.notes,
})

export const word: ToolDefinition<object> = {
  id: 'word-to-pdf',
  lead: 'Transforme um documento do Word (.docx) em PDF, com texto selecionável.',
  input: officeInput('docx', 'documento', 'documentos'),
  defaults: {},
  caveat: CAVEAT,
  action: 'Converter para PDF',
  busyLabel: 'Convertendo o documento',
  doneLabel: 'PDF pronto',
  downloadLabel: 'Baixar PDF',
  async run({ files, signal, onProgress }) {
    const { file } = firstFile(files)
    return result(file, await runOffice('toPdf', { kind: 'docx', file }, { signal, onProgress }))
  },
}

export const powerpoint: ToolDefinition<object> = {
  id: 'powerpoint-to-pdf',
  lead: 'Transforme uma apresentação (.pptx) em PDF: um slide por página, com texto selecionável.',
  input: officeInput('pptx', 'apresentação', 'apresentações', true),
  defaults: {},
  caveat: CAVEAT,
  action: 'Converter para PDF',
  busyLabel: 'Convertendo a apresentação',
  doneLabel: 'PDF pronto',
  downloadLabel: 'Baixar PDF',
  async run({ files, signal, onProgress }) {
    const { file } = firstFile(files)
    return result(file, await runOffice('toPdf', { kind: 'pptx', file }, { signal, onProgress }))
  },
}

export const excel: ToolDefinition<XlsxOptions> = {
  id: 'excel-to-pdf',
  lead: 'Transforme planilhas (.xlsx) em PDF, com as cores, bordas e formatos das células.',
  input: officeInput('xlsx', 'planilha', 'planilhas', true),
  defaults: { orientation: 'auto', fitWidth: true, gridLines: false, titles: true },
  fields: [
    {
      type: 'segmented',
      key: 'orientation',
      label: 'Página',
      columns: 3,
      options: [
        { value: 'auto', label: 'Automática' },
        { value: 'portrait', label: 'Em pé' },
        { value: 'landscape', label: 'Deitada' },
      ],
    },
    { type: 'toggle', key: 'fitWidth', label: 'Ajustar à largura', hint: 'Encolhe as colunas para caberem numa página.' },
    { type: 'toggle', key: 'gridLines', label: 'Linhas de grade' },
    { type: 'toggle', key: 'titles', label: 'Nome da planilha no alto' },
  ],
  caveat: 'As fórmulas saem com o último valor salvo no arquivo. Gráficos e imagens das planilhas não são levados.',
  action: 'Converter para PDF',
  busyLabel: 'Convertendo a planilha',
  doneLabel: 'PDF pronto',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, signal, onProgress }) {
    const { file } = firstFile(files)
    return result(file, await runOffice('toPdf', { kind: 'xlsx', file, options }, { signal, onProgress }))
  },
}
