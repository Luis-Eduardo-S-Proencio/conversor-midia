/** Falhas ao abrir ou converter o PDF, devolvidas pelo Worker. */
export const DOCUMENT_ERROR_CODES = ['read-failed', 'password', 'no-text', 'memory', 'stalled', 'worker-failed', 'unexpected'] as const

export type DocumentErrorCode = (typeof DOCUMENT_ERROR_CODES)[number]

const ERROR_MESSAGES: Record<DocumentErrorCode, string> = {
  'read-failed': 'Não foi possível ler o PDF. O arquivo pode estar corrompido ou incompleto.',
  password: 'Este PDF está protegido por senha. Remova a senha em Proteger PDF, na opção Desbloquear, e abra a cópia desbloqueada.',
  'no-text': 'Este PDF não tem texto: as páginas são imagens, como as de um documento escaneado. Use OCR e extrair conteúdo, na opção Escaneado para Word.',
  memory: 'Este aparelho não tem memória suficiente para este PDF. Tente em um computador ou com um PDF menor.',
  stalled: 'O aparelho parou de responder ao ler este PDF, provavelmente por falta de memória. Feche outros aplicativos e tente novamente, ou use um computador.',
  'worker-failed': 'A conversão foi interrompida inesperadamente. Tente novamente.',
  unexpected: 'Ocorreu um erro ao converter o PDF. Tente novamente.',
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
    ...(scannedPages > 0 ? [scannedPages === 1 ? '1 página é uma imagem escaneada e foi incluída como figura, sem texto editável.' : `${pages(scannedPages)} são imagens escaneadas e foram incluídas como figuras, sem texto editável.`] : []),
    ...(missingImages > 0 ? [missingImages === 1 ? '1 figura não pôde ser lida e não foi incluída.' : `${missingImages} figuras não puderam ser lidas e não foram incluídas.`] : []),
    ...(drawingPages > 0 ? [`Os desenhos de ${pages(drawingPages)} (fundos decorativos, curvas) não foram incluídos.`] : []),
  ]
}
