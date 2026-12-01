import { PDF_LIMITS } from '../../core/document/inspect'
import { safeBaseName } from '../../core/file-name'
import { runPdfReader } from '../../workers/pdf-reader-client'
import type { PdfOverview } from '../../workers/pdf-reader.worker'
import type { Inspected, InputSpec, KitFile } from '../kit/types'

export type PdfInfo = PdfOverview

export const PDF_INPUT: InputSpec = {
  kinds: ['pdf'],
  maxBytes: PDF_LIMITS.maxFileBytes,
  noun: { one: 'PDF', many: 'PDFs' },
  hint: `Até ${PDF_LIMITS.maxPages} páginas`,
}

export const pagesLabel = (count: number) => (count === 1 ? '1 página' : `${count} páginas`)

/** Abre o PDF: páginas, se tem texto e formulário, e a miniatura da primeira página. */
export async function inspectPdf(file: File, _kind: unknown, signal: AbortSignal): Promise<Inspected<PdfInfo>> {
  const { thumbnail, ...info } = await runPdfReader('inspect', { file }, { signal })
  return { info, meta: [{ label: 'Páginas', value: pagesLabel(info.pages.length) }], ...(thumbnail && { thumbnail }) }
}

export const baseName = (file: File, fallback = 'documento') => safeBaseName(file.name, fallback)

export function firstFile<I>(files: ReadonlyArray<KitFile<I>>): KitFile<I> {
  const [first] = files
  if (!first) throw new Error('Nenhum arquivo')
  return first
}

export const pageCount = (item: KitFile<PdfInfo> | undefined) => item?.info?.pages.length ?? 0

export const PDF_TYPE = 'application/pdf'
