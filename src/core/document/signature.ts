import { readAscii } from '../image/bytes'
import { IMAGE_FORMATS } from '../image/formats'
import { detectImageType } from '../image/signature'
import { VIDEO_FORMATS } from '../video/formats'
import { detectVideoType } from '../video/signature'

/** O cabeçalho pode vir depois de um pouco de lixo: os leitores de PDF aceitam até aqui. */
export const PDF_SIGNATURE_BYTES = 1024

export type DetectedDocument =
  | { kind: 'pdf' }
  /** Reconhecido, mas não é PDF: o nome entra na mensagem. */
  | { kind: 'other'; name: string; category: 'image' | 'video' | 'office' }
  | { kind: 'unknown' }

/** PDF pelo conteúdo ("%PDF-" nos primeiros bytes), nunca pela extensão nem pelo tipo informado. */
export const isPdf = (bytes: Uint8Array): boolean => readAscii(bytes, 0, Math.min(bytes.length, PDF_SIGNATURE_BYTES)).includes('%PDF-')

/** Identifica um PDF ou diz o que o arquivo é, quando dá para saber. */
export function detectDocument(bytes: Uint8Array): DetectedDocument {
  const image = detectImageType(bytes)
  if (image.kind === 'supported') return { kind: 'other', name: IMAGE_FORMATS[image.format].label, category: 'image' }
  if (image.kind === 'unsupported' && image.name !== 'PDF') return { kind: 'other', name: image.name, category: 'image' }
  const video = detectVideoType(bytes)
  if (video.kind === 'supported') return { kind: 'other', name: VIDEO_FORMATS[video.format].label, category: 'video' }
  if (readAscii(bytes, 0, 4) === 'PK\u0003\u0004') return { kind: 'other', name: 'ZIP', category: 'office' }
  return isPdf(bytes) ? { kind: 'pdf' } : { kind: 'unknown' }
}
