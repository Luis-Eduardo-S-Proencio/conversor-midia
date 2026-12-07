export interface PdfLimits {
  maxFileBytes: number
  maxPages: number
}

/** O PDF fica inteiro na memória, e cada página com o texto e as figuras dela. */
export const PDF_LIMITS: PdfLimits = {
  maxFileBytes: 100 * 1024 * 1024,
  maxPages: 500,
}
