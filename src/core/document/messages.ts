import { formatBytes } from '../format'
import { PDF_LIMITS } from './inspect'

/** Por que um arquivo foi recusado antes de abri-lo. */
export type PdfRejectionReason =
  | { code: 'empty' }
  | { code: 'too-large'; maxBytes: number }
  | { code: 'not-pdf'; name?: string; category?: 'image' | 'video' | 'office' }

/** Falhas ao abrir ou converter o PDF, devolvidas pelo Worker. */
export const DOCUMENT_ERROR_CODES = ['read-failed', 'password', 'no-text', 'too-many-pages', 'memory', 'worker-failed', 'unexpected'] as const

export type DocumentErrorCode = (typeof DOCUMENT_ERROR_CODES)[number]

const CHOOSE = 'Escolha um arquivo PDF.'

export function pdfRejectionMessage(reason: PdfRejectionReason): string {
  switch (reason.code) {
    case 'empty':
      return 'O arquivo está vazio.'
    case 'too-large':
      return `O PDF tem mais de ${formatBytes(reason.maxBytes)}, o limite por arquivo.`
    case 'not-pdf':
      if (reason.category === 'image') return `Este arquivo é uma imagem (${reason.name}). ${CHOOSE}`
      if (reason.category === 'video') return `Este arquivo é um vídeo (${reason.name}). ${CHOOSE}`
      if (reason.category === 'office') return `Este arquivo já é um documento do Word, do Excel ou um ZIP. ${CHOOSE}`
      return `Este arquivo não é um PDF. ${CHOOSE}`
  }
}

const ERROR_MESSAGES: Record<DocumentErrorCode, string> = {
  'read-failed': 'Não foi possível ler o PDF. O arquivo pode estar corrompido ou incompleto.',
  password: 'Este PDF pede senha para abrir. Salve uma cópia sem senha e escolha a cópia.',
  'no-text': 'Este PDF não tem texto: as páginas são imagens, como as de um papel escaneado. Por enquanto só dá para converter PDF com texto.',
  'too-many-pages': `Este PDF tem mais de ${PDF_LIMITS.maxPages} páginas, o limite por arquivo. Divida o PDF e converta uma parte de cada vez.`,
  memory: 'Este aparelho não tem memória suficiente para este PDF. Tente em um computador ou com um PDF menor.',
  'worker-failed': 'A conversão foi interrompida inesperadamente. Tente de novo.',
  unexpected: 'Algo deu errado ao converter o PDF. Tente de novo.',
}

export function documentErrorMessage(code: DocumentErrorCode): string {
  return ERROR_MESSAGES[code]
}

/** O que a pessoa precisa saber sobre o resultado. */
export interface ConversionNotes {
  /** Páginas que são só imagem. */
  scannedPages: number
  /** Páginas com desenhos que não viraram figura: fundo decorativo, ou navegador que não desenha no Worker. */
  drawingPages: number
  /** Figuras que não deu para ler. */
  missingImages: number
}

const pages = (count: number) => (count === 1 ? '1 página' : `${count} páginas`)

export function conversionNotes({ scannedPages, drawingPages, missingImages }: ConversionNotes): string[] {
  return [
    ...(scannedPages > 0 ? [scannedPages === 1 ? '1 página é uma imagem (escaneada): entrou como figura, sem texto para editar.' : `${pages(scannedPages)} são imagens (escaneadas): entraram como figuras, sem texto para editar.`] : []),
    ...(missingImages > 0 ? [missingImages === 1 ? '1 figura não pôde ser lida e ficou de fora.' : `${missingImages} figuras não puderam ser lidas e ficaram de fora.`] : []),
    ...(drawingPages > 0 ? [`Desenhos de ${pages(drawingPages)} (fundos decorativos, curvas) ficaram de fora.`] : []),
  ]
}
