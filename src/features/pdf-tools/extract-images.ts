import { UserError } from '../../core/user-error'
import { runPdfReader } from '../../workers/pdf-reader-client'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { ToolDefinition } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, type PdfInfo } from './common'

interface Options {
  min: '1' | '64' | '256'
}

export const tool: ToolDefinition<Options, PdfInfo> = {
  id: 'pdf-images',
  lead: 'Salve as fotos e figuras que estão dentro do PDF, na resolução em que foram guardadas.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { min: '64' },
  fields: [
    {
      type: 'select',
      key: 'min',
      label: 'Tamanho mínimo',
      options: [
        { value: '1', label: 'Todas' },
        { value: '64', label: 'A partir de 64 px (sem ícones)' },
        { value: '256', label: 'A partir de 256 px' },
      ],
      hint: 'A figura que se repete nas páginas sai uma vez só. Desenhos em vetor não são imagens e ficam de fora.',
    },
  ],
  action: 'Extrair imagens',
  busyLabel: 'Procurando imagens',
  doneLabel: 'Imagens extraídas',
  async run({ files, options, signal, onProgress }) {
    const { file } = firstFile(files)
    const result = await runPdfReader('images', { file, name: file.name, minSide: Number(options.min) }, { signal, onProgress })
    if (result.files.length === 0) throw new UserError('Nenhuma imagem desse tamanho foi encontrada neste PDF.')
    return {
      files: result.files,
      zipName: `${baseName(file)}-imagens.zip`,
      details: [{ label: 'Imagens', value: result.files.length === 1 ? '1 imagem' : `${result.files.length} imagens` }],
      notes: result.unreadable > 0 ? [`${result.unreadable === 1 ? '1 imagem não pôde ser lida' : `${result.unreadable} imagens não puderam ser lidas`}.`] : [],
    }
  },
}
