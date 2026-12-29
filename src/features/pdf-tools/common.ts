import { safeBaseName } from '../../core/file-name'
import { SIGNED_PDF_WARNING } from '../../core/pdf/digital-signature'
import { runPdfReader } from '../../workers/pdf-reader-client'
import type { PdfOverview } from '../../workers/pdf-reader.worker'
import type { Inspected, InputSpec, KitFile, Warning } from '../kit/types'

export type PdfInfo = PdfOverview

export const PDF_INPUT: InputSpec = {
  kinds: ['pdf'],
  noun: { one: 'PDF', many: 'PDFs' },
}

export const pagesLabel = (count: number) => (count === 1 ? '1 página' : `${count} páginas`)

/** Abre o PDF: páginas, se tem texto e formulário, e a miniatura da primeira página. */
export async function inspectPdf(file: File, _kind: unknown, signal: AbortSignal): Promise<Inspected<PdfInfo>> {
  const { thumbnail, ...info } = await runPdfReader('inspect', { file }, { signal })
  return { info, meta: [{ label: 'Páginas', value: pagesLabel(info.pages.length) }], ...(thumbnail && { thumbnail }) }
}

/** Um dos PDFs abertos já tem assinatura digital: dito antes de processar (`warning` do kit). */
export const signedWarning = (_options: unknown, files: ReadonlyArray<KitFile<unknown>>): Warning | null =>
  files.some(({ info }) => (info as { signed?: boolean } | null | undefined)?.signed) ? SIGNED_PDF_WARNING : null

export const baseName = (file: File, fallback = 'documento') => safeBaseName(file.name, fallback)

export function firstFile<I>(files: ReadonlyArray<KitFile<I>>): KitFile<I> {
  const [first] = files
  if (!first) throw new Error('Nenhum arquivo')
  return first
}

export const PDF_TYPE = 'application/pdf'
