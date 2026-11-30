import type { PdfRejectionReason } from './messages'
import { PDF_SIGNATURE_BYTES, detectDocument } from './signature'

export interface PdfLimits {
  maxFileBytes: number
  maxPages: number
}

/** O PDF fica inteiro na memória, e cada página com o texto e as figuras dela. */
export const PDF_LIMITS: PdfLimits = {
  maxFileBytes: 100 * 1024 * 1024,
  maxPages: 500,
}

export type PdfCheck = { ok: true } | { ok: false; reason: PdfRejectionReason }

const reject = (reason: PdfRejectionReason): PdfCheck => ({ ok: false, reason })

/** Primeira barreira, antes de abrir o PDF no Worker: tamanho e formato pelo conteúdo. */
export async function checkPdfFile(file: Blob, limits: PdfLimits = PDF_LIMITS): Promise<PdfCheck> {
  if (file.size === 0) return reject({ code: 'empty' })
  if (file.size > limits.maxFileBytes) return reject({ code: 'too-large', maxBytes: limits.maxFileBytes })
  const detected = detectDocument(new Uint8Array(await file.slice(0, PDF_SIGNATURE_BYTES).arrayBuffer()))
  if (detected.kind === 'pdf') return { ok: true }
  return reject(detected.kind === 'other' ? { code: 'not-pdf', name: detected.name, category: detected.category } : { code: 'not-pdf' })
}
