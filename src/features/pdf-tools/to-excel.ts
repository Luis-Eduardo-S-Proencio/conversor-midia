import { runPdfReader } from '../../workers/pdf-reader-client'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { ToolDefinition } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, type PdfInfo } from './common'

interface Options {
  mode: 'pages' | 'single' | 'tables'
}

export const tool: ToolDefinition<Options, PdfInfo> = {
  id: 'pdf-to-excel',
  lead: 'Transforme as tabelas do PDF numa planilha do Excel (.xlsx). Números, moedas, porcentagens e datas viram valores de verdade.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { mode: 'pages' },
  fields: [
    {
      type: 'select',
      key: 'mode',
      label: 'Como montar a planilha',
      options: [
        { value: 'pages', label: 'Uma aba por página' },
        { value: 'single', label: 'Tudo numa aba só' },
        { value: 'tables', label: 'Só as tabelas, uma por aba' },
      ],
      hint: 'Códigos com zero à esquerda, CPF e números longos ficam como texto, para nada se perder.',
    },
  ],
  caveat: 'O PDF não guarda tabelas, só o desenho delas: confira colunas e células mescladas. Gráficos não são levados.',
  action: 'Converter para Excel',
  busyLabel: 'Convertendo o PDF',
  doneLabel: 'Planilha pronta',
  downloadLabel: 'Baixar Excel',
  async run({ files, options, signal, onProgress }) {
    const { file } = firstFile(files)
    const { blob, tables, sheets, scanned } = await runPdfReader('toXlsx', { file, mode: options.mode }, { signal, onProgress })
    return {
      files: [{ name: `${baseName(file)}.xlsx`, blob }],
      details: [
        { label: 'Tabelas', value: tables === 1 ? '1 tabela' : `${tables} tabelas` },
        { label: 'Abas', value: sheets === 1 ? '1 aba' : `${sheets} abas` },
      ],
      notes: [
        ...(tables === 0 ? ['Nenhuma tabela foi reconhecida: o texto foi levado em linhas.'] : []),
        ...(scanned > 0 ? [`${scanned === 1 ? '1 página é' : `${scanned} páginas são`} só imagem e não têm texto. Use antes o OCR: PDF pesquisável.`] : []),
      ],
    }
  },
}
