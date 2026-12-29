import type { ConversionNotes, DocumentErrorCode } from '../core/document/messages'
import type { DocBlock, ListDef } from '../core/document/model'

/* Tarefas que o Worker de documentos executa, uma por Worker. */

/** Abre o PDF e diz o que há nele, sem converter. */
export interface InspectPdfJob {
  kind: 'inspect'
  file: Blob
}

/** PDF → Word (.docx). */
export interface PdfToWordJob {
  kind: 'pdf-to-word'
  file: Blob
}

export type DocumentJob = InspectPdfJob | PdfToWordJob

/* Resultados */

export interface PdfInfo {
  pages: number
  /** Alguma das primeiras páginas tem texto (num PDF longo, conta como sim: quem responde é a conversão). */
  hasText: boolean
  /** Imagem da primeira página; falta onde o Worker não desenha (navegador sem `OffscreenCanvas`). */
  firstPage?: Blob
  /** Já tem assinatura digital, que não passa para o arquivo convertido. */
  signed?: boolean
}

export interface InspectPdfOutput {
  kind: 'inspect'
  info: PdfInfo
}

/** Começo do documento gerado, para a pessoa ver como ficou antes de baixar. */
export interface DocumentPreview {
  blocks: DocBlock[]
  /** Figuras usadas nesse começo, pelo índice que aparece nos blocos. */
  images: Array<{ index: number; blob: Blob }>
  /** Largura do texto na página, em pontos: a prévia usa as mesmas medidas. */
  textWidth: number
  base: { font: string; size: number }
  lists: ListDef[]
  /** O documento continua depois da prévia. */
  truncated: boolean
}

export interface PdfToWordOutput {
  kind: 'pdf-to-word'
  blob: Blob
  pages: number
  notes: ConversionNotes
  preview: DocumentPreview
}

export type DocumentJobOutput = InspectPdfOutput | PdfToWordOutput

export type DocumentOutputFor<J extends DocumentJob> = Extract<DocumentJobOutput, { kind: J['kind'] }>

/* Mensagens do Worker: todo pedido termina com uma resposta de sucesso ou de erro. */

export type DocumentWorkerResponse =
  /** De 0 a 1, enquanto converte. */
  | { type: 'progress'; value: number }
  /** O que começou agora, em texto para a pessoa. */
  | { type: 'step'; text: string }
  | { type: 'done'; output: DocumentJobOutput }
  | { type: 'error'; code: DocumentErrorCode }
