import { runPdfReader } from '../../workers/pdf-reader-client'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { ToolDefinition } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, type PdfInfo } from './common'

interface Options {
  marks: boolean
}

export const tool: ToolDefinition<Options, PdfInfo> = {
  id: 'pdf-text',
  lead: 'Leve o texto do PDF, na ordem de leitura, para copiar ou baixar em TXT.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { marks: false },
  fields: [{ type: 'toggle', key: 'marks', label: 'Separar as páginas', hint: 'Escreve “Página 1”, “Página 2” antes de cada uma.' }],
  action: 'Extrair texto',
  busyLabel: 'Lendo o texto',
  doneLabel: 'Texto extraído',
  downloadLabel: 'Baixar TXT',
  async run({ files, options, signal, onProgress }) {
    const { file } = firstFile(files)
    const pages = await runPdfReader('text', { file }, { signal, onProgress })
    const text = pages.map((page, index) => (options.marks ? `Página ${index + 1}\n\n${page}` : page)).join('\n\n')
    const words = text.split(/\s+/).filter(Boolean).length
    const blank = pages.filter((page) => page.trim() === '').length
    return {
      files: [{ name: `${baseName(file)}.txt`, blob: new Blob([text], { type: 'text/plain;charset=utf-8' }) }],
      text,
      details: [{ label: 'Palavras', value: `${words.toLocaleString('pt-BR')} palavras` }],
      notes: blank > 0 ? [`${blank === 1 ? '1 página não tem' : `${blank} páginas não têm`} texto (podem ser imagens escaneadas: use o OCR).`] : [],
    }
  },
}
