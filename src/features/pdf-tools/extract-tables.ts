import { UserError } from '../../core/user-error'
import { runPdfReader } from '../../workers/pdf-reader-client'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { ToolDefinition } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, type PdfInfo } from './common'

interface Options {
  separator: ';' | ',' | '\t'
}

export const tool: ToolDefinition<Options, PdfInfo> = {
  id: 'pdf-tables',
  lead: 'Cada tabela do PDF num arquivo CSV, que abre no Excel, no Google Planilhas e em outros programas.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { separator: ';' },
  fields: [
    {
      type: 'select',
      key: 'separator',
      label: 'Separador',
      options: [
        { value: ';', label: 'Ponto e vírgula (Excel em português)' },
        { value: ',', label: 'Vírgula' },
        { value: '\t', label: 'Tabulação' },
      ],
    },
  ],
  caveat: 'O PDF guarda só o desenho das tabelas. Para uma planilha formatada, use PDF para Excel.',
  action: 'Extrair tabelas',
  busyLabel: 'Procurando tabelas',
  doneLabel: 'Tabelas extraídas',
  async run({ files, options, signal, onProgress }) {
    const { file } = firstFile(files)
    const tables = await runPdfReader('toCsv', { file, name: file.name, separator: options.separator }, { signal, onProgress })
    if (tables.length === 0) throw new UserError('Nenhuma tabela foi encontrada neste PDF. Se ele é escaneado, use antes o OCR: PDF pesquisável.')
    return {
      files: tables,
      zipName: `${baseName(file)}-tabelas.zip`,
      details: [{ label: 'Tabelas', value: tables.length === 1 ? '1 tabela' : `${tables.length} tabelas` }],
      ...(tables.length === 1 && tables[0] && { text: (await tables[0].blob.text()).replace('﻿', '') }),
    }
  },
}
