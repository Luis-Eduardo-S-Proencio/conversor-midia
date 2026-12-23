import { positionsText } from '../../core/pdf/page-ranges'
import { isAbort } from '../../core/user-error'
import { runPdf } from '../../workers/pdf-client'
import { runPdfReader } from '../../workers/pdf-reader-client'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { RunResult, ToolDefinition } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, pagesLabel, type PdfInfo } from './common'
import { CompressResult, type CompressExtra } from './compress/CompressResult'

/* Ferramentas sobre o PDF inteiro: comprimir e reparar. */

/* Comprimir */

interface CompressOptions {
  level: 'light' | 'medium' | 'strong'
}

const LEVEL_HINTS: Record<CompressOptions['level'], string> = {
  light: 'Imagens praticamente iguais. Ideal para impressão.',
  medium: 'Bom equilíbrio. Ideal para leitura na tela e envio por e-mail.',
  strong: 'O menor tamanho, com perda visível nas fotos.',
}

export const compress: ToolDefinition<CompressOptions, PdfInfo> = {
  id: 'pdf-compress',
  lead: 'Reduza o tamanho do PDF: as imagens internas são otimizadas, e o texto continua nítido e selecionável.',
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
  async run({ files, options, signal, onProgress, onStep }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blob, images, kept } = await runPdf('compress', { file, level: options.level }, { signal, onProgress, onStep })
    return {
      files: [{ name: kept ? file.name : `${baseName(file)}-comprimido.pdf`, blob }],
      beforeBytes: file.size,
      details: images > 0 ? [{ label: 'Imagens', value: images === 1 ? '1 imagem otimizada' : `${images} imagens otimizadas` }] : [],
      notes: kept ? ['Este PDF já está otimizado e não pode ser reduzido. O arquivo original foi mantido.'] : [],
      extra: { kept } satisfies CompressExtra,
    }
  },
}

/* Reparar */

const CUT = 'O final deste arquivo se perdeu (por exemplo, em um download incompleto). Textos, imagens ou páginas podem estar faltando.'
const DAMAGED = 'O arquivo tinha erros, que foram corrigidos. Confira as páginas: alguma pode estar incompleta.'
const SOUND = 'Nenhum erro de estrutura foi encontrado neste PDF. O arquivo foi salvo novamente mesmo assim.'

/** A página pode ter voltado sem nada dentro: a estrutura foi recuperada, o conteúdo não. */
function blankNote(blank: readonly number[], pages: number): string[] {
  if (blank.length === 0) return []
  if (blank.length === pages) return ['O conteúdo não foi recuperado: o PDF abre, mas todas as páginas estão em branco. Se tiver outra cópia do arquivo, tente com ela.']
  return [`${blank.length === 1 ? 'A' : 'As'} ${positionsText(blank)} ${blank.length === 1 ? 'está' : 'estão'} em branco: se havia conteúdo no original, ele não foi recuperado.`]
}

/** As páginas em branco, lidas por outro leitor; `null` quando ele não abre o arquivo, que é entregue assim mesmo. */
async function findBlankPages(file: Blob, signal: AbortSignal): Promise<number[] | null> {
  try {
    return await runPdfReader('blankPages', { file }, { signal })
  } catch (error) {
    if (isAbort(error)) throw error
    if (import.meta.env.DEV) console.warn('Páginas não conferidas:', error)
    return null
  }
}

export const repair: ToolDefinition<object, unknown> = {
  id: 'pdf-repair',
  lead: 'Reconstrua a estrutura de um PDF que não abre ou abre com erros.',
  input: PDF_INPUT,
  defaults: {},
  caveat: 'Partes perdidas do arquivo (por exemplo, em um download incompleto) não podem ser recuperadas: apenas o conteúdo existente é restaurado.',
  action: 'Reparar PDF',
  busyLabel: 'Reparando o PDF',
  doneLabel: 'PDF reparado',
  downloadLabel: 'Baixar PDF',
  async run({ files, signal, onProgress }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blob, pages, damaged, cut } = await runPdf('repair', { file }, { signal, onProgress })
    const blank = damaged ? await findBlankPages(blob, signal) : []
    return {
      files: [{ name: `${baseName(file)}-reparado.pdf`, blob }],
      details: [{ label: 'Páginas', value: pagesLabel(pages) }],
      notes: damaged ? [...blankNote(blank ?? [], pages), cut ? CUT : DAMAGED] : [SOUND],
    }
  },
}
