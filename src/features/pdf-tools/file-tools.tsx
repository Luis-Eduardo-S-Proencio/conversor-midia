import { runPdf } from '../../workers/pdf-client'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { RunResult, ToolDefinition } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, pagesLabel, type PdfInfo } from './common'
import { CompressResult, type CompressExtra } from './compress/CompressResult'

/* Ferramentas sobre o PDF inteiro: comprimir e reparar (os metadados ficam em Metadados, nos utilitários). */

/* Comprimir */

interface CompressOptions {
  level: 'light' | 'medium' | 'strong'
}

const LEVEL_HINTS: Record<CompressOptions['level'], string> = {
  light: 'Imagens quase iguais. Para imprimir.',
  medium: 'Bom equilíbrio. Para ler na tela e enviar por e-mail.',
  strong: 'O menor tamanho, com perda visível nas fotos.',
}

export const compress: ToolDefinition<CompressOptions, PdfInfo> = {
  id: 'pdf-compress',
  lead: 'Diminua o PDF: as imagens de dentro são otimizadas e o texto continua nítido e selecionável.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { level: 'medium' },
  fields: [
    {
      type: 'segmented',
      key: 'level',
      label: 'Compressão',
      columns: 3,
      options: [
        { value: 'light', label: 'Leve' },
        { value: 'medium', label: 'Média' },
        { value: 'strong', label: 'Forte' },
      ],
      hint: ({ level }) => LEVEL_HINTS[level],
    },
  ],
  action: 'Comprimir PDF',
  busyLabel: 'Comprimindo o PDF',
  doneLabel: 'PDF comprimido',
  downloadLabel: 'Baixar PDF',
  ResultPreview: CompressResult,
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blob, images, kept } = await runPdf('compress', { file, level: options.level }, { signal, onProgress })
    return {
      files: [{ name: kept ? file.name : `${baseName(file)}-comprimido.pdf`, blob }],
      beforeBytes: file.size,
      details: images > 0 ? [{ label: 'Imagens', value: images === 1 ? '1 imagem otimizada' : `${images} imagens otimizadas` }] : [],
      notes: kept ? ['Este PDF já está enxuto: nada do que dá para fazer o deixaria menor. O arquivo original foi mantido.'] : [],
      extra: { kept } satisfies CompressExtra,
    }
  },
}

/* Reparar */

export const repair: ToolDefinition<object, unknown> = {
  id: 'pdf-repair',
  lead: 'Reconstrua a estrutura de um PDF que não abre ou abre com erros.',
  input: PDF_INPUT,
  defaults: {},
  caveat: 'O que se perdeu do arquivo (por exemplo, um download pela metade) não volta: recupera-se o que ainda está nele.',
  action: 'Reparar PDF',
  busyLabel: 'Reparando o PDF',
  doneLabel: 'PDF reparado',
  downloadLabel: 'Baixar PDF',
  async run({ files, signal, onProgress }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blob, pages, problems } = await runPdf('repair', { file }, { signal, onProgress })
    return {
      files: [{ name: `${baseName(file)}-reparado.pdf`, blob }],
      details: [{ label: 'Páginas', value: pagesLabel(pages) }],
      notes: problems > 0 ? ['O arquivo tinha erros, que foram corrigidos. Confira as páginas: alguma pode ter vindo incompleta.'] : ['Nenhum erro de estrutura foi encontrado neste PDF. Ele foi regravado mesmo assim.'],
    }
  },
}
