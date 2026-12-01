import { runPdfReader } from '../../workers/pdf-reader-client'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { ToolDefinition } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, type PdfInfo } from './common'

export const tool: ToolDefinition<object, PdfInfo> = {
  id: 'pdf-to-powerpoint',
  lead: 'Cada página vira um slide (.pptx) com textos, tabelas, imagens, fundos e linhas editáveis.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: {},
  caveat: 'Os textos ficam em caixas editáveis, no lugar do original. Gráficos e desenhos complexos entram como imagem, e fontes que não existem no computador são trocadas pelo PowerPoint.',
  action: 'Converter para PowerPoint',
  busyLabel: 'Convertendo o PDF',
  doneLabel: 'Apresentação pronta',
  downloadLabel: 'Baixar PowerPoint',
  async run({ files, signal, onProgress }) {
    const { file } = firstFile(files)
    const { blob, slides, scanned, missing } = await runPdfReader('toPptx', { file }, { signal, onProgress })
    return {
      files: [{ name: `${baseName(file)}.pptx`, blob }],
      details: [{ label: 'Slides', value: slides === 1 ? '1 slide' : `${slides} slides` }],
      notes: [
        ...(scanned > 0 ? [`${scanned === 1 ? '1 página não tem' : `${scanned} páginas não têm`} texto: o slide ficou só com as imagens dela.`] : []),
        ...(missing > 0 ? [`${missing === 1 ? '1 figura não pôde ser lida' : `${missing} figuras não puderam ser lidas`}.`] : []),
      ],
    }
  },
}
