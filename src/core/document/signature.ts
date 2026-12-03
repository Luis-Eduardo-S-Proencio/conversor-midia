import { readAscii } from '../image/bytes'

/** O cabeçalho pode vir depois de um pouco de lixo: os leitores de PDF aceitam até aqui. */
export const PDF_SIGNATURE_BYTES = 1024

/** PDF pelo conteúdo ("%PDF-" nos primeiros bytes), nunca pela extensão nem pelo tipo informado. */
export const isPdf = (bytes: Uint8Array): boolean => readAscii(bytes, 0, Math.min(bytes.length, PDF_SIGNATURE_BYTES)).includes('%PDF-')
