import { PDF_LIMITS } from '../../core/document/inspect'
import { IMAGE_KINDS } from '../../core/file-kind'
import { averageConfidence, ocrText, type OcrPage } from '../../core/ocr/words'
import { UserError } from '../../core/user-error'
import { openOcr } from '../../workers/ocr-client'
import { runPdf } from '../../workers/pdf-client'
import { openPdfSession, runPdfReader } from '../../workers/pdf-reader-client'
import type { Inspected, InputSpec, KitFile, RunContext, RunResult, ToolDefinition } from '../kit/types'
import { baseName, firstFile, inspectPdf, pagesLabel, type PdfInfo } from './common'

/* Reconhecimento de texto (OCR) em PDF escaneado e em fotos de documentos. */

/** Nitidez em que as páginas são desenhadas para o reconhecimento. */
const OCR_DPI = 300
const MAX_OCR_PAGES = 100
const MAX_IMAGES = 30

type Info = PdfInfo | null

const OCR_INPUT: InputSpec = {
  kinds: ['pdf', ...IMAGE_KINDS],
  max: MAX_IMAGES,
  maxBytes: PDF_LIMITS.maxFileBytes,
  noun: { one: 'arquivo', many: 'arquivos' },
  ordered: true,
  hint: `Um PDF de até ${MAX_OCR_PAGES} páginas, ou várias fotos`,
}

async function inspect(file: File, kind: string, signal: AbortSignal): Promise<Inspected<Info>> {
  if (kind === 'pdf') return inspectPdf(file, kind, signal)
  return { info: null, ...(/^image\/(jpeg|png|webp|gif|bmp|avif)$/.test(file.type) && { thumbnail: file }) }
}

function validate(_options: unknown, files: ReadonlyArray<KitFile<Info>>): string | null {
  const pdfs = files.filter((item) => item.kind === 'pdf')
  if (pdfs.length > 0 && files.length > 1) return 'Use um PDF só, ou só imagens.'
  const pages = pdfs[0]?.info?.pages.length ?? 0
  return pages > MAX_OCR_PAGES ? `O reconhecimento vai até ${MAX_OCR_PAGES} páginas. Divida o PDF antes.` : null
}

interface Recognized {
  pages: Array<{ ocr: OcrPage | null; width?: number; height?: number }>
  skipped: number
}

/** Reconhece página por página, uma de cada vez na memória. `force` refaz também as que já têm texto. */
async function recognize({ files, signal, onProgress }: Pick<RunContext<unknown, Info>, 'files' | 'signal' | 'onProgress'>, force: boolean): Promise<Recognized> {
  const ocr = openOcr()
  const reader = openPdfSession()
  try {
    const [first] = files
    if (first?.kind === 'pdf') {
      const { pages: boxes } = await reader.call('open', { file: first.file }, { signal })
      const texts = force ? [] : await runPdfReader('text', { file: first.file }, { signal }).catch(() => [])
      const pages: Recognized['pages'] = []
      let skipped = 0
      for (const [index, box] of boxes.entries()) {
        signal.throwIfAborted()
        if ((texts[index] ?? '').replace(/\s/g, '').length > 20) {
          skipped += 1
          pages.push({ ocr: null })
          continue
        }
        const image = await reader.call('render', { page: index + 1, side: Math.min(4200, (Math.max(box.width, box.height) * OCR_DPI) / 72) }, { signal })
        const result = await ocr.call('recognize', { image }, { signal, onProgress: (value) => onProgress((index + value) / boxes.length) })
        pages.push({ ocr: result, width: box.width, height: box.height })
        onProgress((index + 1) / boxes.length)
      }
      return { pages, skipped }
    }
    const pages: Recognized['pages'] = []
    for (const [index, item] of files.entries()) {
      signal.throwIfAborted()
      pages.push({ ocr: await ocr.call('recognize', { image: item.file }, { signal, onProgress: (value) => onProgress((index + value) / files.length) }) })
    }
    return { pages, skipped: 0 }
  } finally {
    ocr.dispose()
    reader.dispose()
  }
}

function quality(pages: Recognized['pages']): string[] {
  const read = pages.flatMap((page) => (page.ocr ? [page.ocr] : []))
  const blank = read.filter((page) => page.words.length === 0).length
  const confidence = averageConfidence(read)
  return [
    ...(read.length > 0 && confidence > 0 && confidence < 75 ? ['O reconhecimento teve dúvidas em várias palavras: confira o texto. Imagens mais nítidas, em pé e bem iluminadas dão resultado melhor.'] : []),
    ...(blank > 0 ? [`${blank === 1 ? 'Em 1 página' : `Em ${blank} páginas`} nenhum texto foi reconhecido.`] : []),
  ]
}

const CAVEAT = 'Reconhece texto impresso em português. Letra de mão, páginas tortas ou de cabeça para baixo e fotos escuras dão resultado ruim.'

interface SearchableOptions {
  force: boolean
}

export const searchable: ToolDefinition<SearchableOptions, Info> = {
  id: 'pdf-ocr',
  lead: 'Reconheça o texto de PDFs escaneados ou fotos. A página continua igual, e o texto passa a ser pesquisável e copiável.',
  input: OCR_INPUT,
  inspect,
  validate,
  defaults: { force: false },
  fields: [{ type: 'toggle', key: 'force', label: 'Reconhecer também páginas que já têm texto' }],
  caveat: `${CAVEAT} Na primeira vez, o reconhecedor (cerca de 4 MB) é baixado.`,
  action: 'Reconhecer texto',
  busyLabel: 'Reconhecendo o texto',
  doneLabel: 'PDF pesquisável pronto',
  downloadLabel: 'Baixar PDF',
  async run(context): Promise<RunResult> {
    const { files, options, signal } = context
    const first = firstFile(files)
    const { pages, skipped } = await recognize(context, options.force)
    const read = pages.flatMap((page) => (page.ocr ? [page.ocr] : []))
    if (read.length === 0) throw new UserError('Todas as páginas já têm texto: o PDF já é pesquisável. Para refazer, ligue a opção de reconhecer também essas páginas.')
    const blob = await runPdf('addTextLayer', { source: first.kind === 'pdf' ? { kind: 'pdf', file: first.file } : { kind: 'images', files: files.map((item) => item.file) }, pages: pages.map((page) => page.ocr) }, { signal })
    const text = read.map(ocrText).join('\n\n')
    const base = baseName(first.file)
    return {
      files: [
        { name: `${base}-pesquisavel.pdf`, blob },
        { name: `${base}.txt`, blob: new Blob([text], { type: 'text/plain;charset=utf-8' }) },
      ],
      zipName: `${base}-ocr.zip`,
      details: [{ label: 'Páginas', value: `${pagesLabel(read.length)} reconhecidas` }],
      notes: [...quality(pages), ...(skipped > 0 ? [`${pagesLabel(skipped)} já ${skipped === 1 ? 'tinha' : 'tinham'} texto e ${skipped === 1 ? 'ficou' : 'ficaram'} como ${skipped === 1 ? 'estava' : 'estavam'}.`] : [])],
    }
  },
}

export const toWord: ToolDefinition<object, Info> = {
  id: 'pdf-scan-to-word',
  lead: 'Transforme páginas escaneadas ou fotos num documento do Word com texto editável.',
  input: OCR_INPUT,
  inspect,
  validate,
  defaults: {},
  caveat: `${CAVEAT} Parágrafos e colunas alinhadas são reconstruídos; imagens, cores e negrito não. Para PDF que já tem texto, use PDF para Word.`,
  action: 'Converter para Word',
  busyLabel: 'Reconhecendo o texto',
  doneLabel: 'Documento pronto',
  downloadLabel: 'Baixar Word',
  async run(context): Promise<RunResult> {
    const { files, signal } = context
    const first = firstFile(files)
    const { pages } = await recognize(context, true)
    const ocr = openOcr()
    try {
      const { blob } = await ocr.call('toDocx', { pages: pages.flatMap(({ ocr: page, width, height }) => (page ? [{ ocr: page, width, height }] : [])) }, { signal })
      return {
        files: [{ name: `${baseName(first.file)}.docx`, blob }],
        text: pages.flatMap((page) => (page.ocr ? [ocrText(page.ocr)] : [])).join('\n\n'),
        details: [{ label: 'Páginas', value: pagesLabel(pages.length) }],
        notes: quality(pages),
      }
    } finally {
      ocr.dispose()
    }
  },
}
