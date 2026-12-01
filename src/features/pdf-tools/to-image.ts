import { parsePages } from '../../core/pdf/page-ranges'
import { runPdfReader } from '../../workers/pdf-reader-client'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { ToolDefinition } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, pageCount, type PdfInfo } from './common'

interface Options {
  format: 'jpeg' | 'png' | 'webp'
  dpi: '96' | '150' | '300'
  pages: string
}

export const tool: ToolDefinition<Options, PdfInfo> = {
  id: 'pdf-to-image',
  lead: 'Salve cada página do PDF como imagem JPG, PNG ou WEBP, na nitidez que precisar.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { format: 'jpeg', dpi: '150', pages: '' },
  fields: [
    {
      type: 'segmented',
      key: 'format',
      label: 'Formato',
      options: [
        { value: 'jpeg', label: 'JPG' },
        { value: 'png', label: 'PNG' },
        { value: 'webp', label: 'WEBP' },
      ],
      columns: 3,
      hint: 'PNG para texto e gráficos; JPG para páginas com fotos.',
    },
    {
      type: 'segmented',
      key: 'dpi',
      label: 'Nitidez',
      options: [
        { value: '96', label: 'Tela' },
        { value: '150', label: 'Boa' },
        { value: '300', label: 'Impressão' },
      ],
      columns: 3,
      hint: ({ dpi }) => `${dpi} pontos por polegada.`,
    },
    { type: 'text', key: 'pages', label: 'Páginas', placeholder: 'Todas', hint: 'Vazio para todas, ou como 1-3, 5, 8-.' },
  ],
  validate(options, [item]) {
    const result = parsePages(options.pages, pageCount(item))
    return result.ok ? null : result.message
  },
  action: 'Converter em imagens',
  busyLabel: 'Desenhando as páginas',
  doneLabel: 'Imagens prontas',
  async run({ files, options, signal, onProgress }) {
    const item = firstFile(files)
    const pages = parsePages(options.pages, pageCount(item))
    const images = await runPdfReader('toImages', { file: item.file, name: item.file.name, pages: pages.ok ? pages.pages : [], format: options.format, dpi: Number(options.dpi), quality: 0.92 }, { signal, onProgress })
    return { files: images, zipName: `${baseName(item.file)}-imagens.zip`, details: [{ label: 'Imagens', value: images.length === 1 ? '1 imagem' : `${images.length} imagens` }] }
  },
}
