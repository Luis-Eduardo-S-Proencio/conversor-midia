/**
 * Conferir um PDF pronto antes de entregar, com um leitor que não é o que o escreveu (pdf.js): a quantidade de
 * páginas, o tamanho de cada uma e, em uma amostra, se o que a página desenha é o mesmo que a original desenhava.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'

export interface ExpectedPage {
  /** Como a página aparece (com o giro), em pontos; sem isto, o tamanho não é conferido. */
  size?: { width: number; height: number }
  /** De onde ela veio: arquivo e página, a partir de 0. */
  from?: { file: number; page: number }
}

export interface CheckResult {
  /** O arquivo não pode ser entregue. */
  broken: boolean
  /** Páginas (a partir de 1) em que falta algo que a original desenhava. */
  changed: number[]
}

/** Páginas comparadas por inteiro em cada arquivo. O tamanho e a quantidade são conferidos em todas. */
const SAMPLE = 40
/** Diferença de tamanho que é só arredondamento. */
const TOLERANCE = 1

/** As posições conferidas por inteiro: a primeira, a última e as outras bem espalhadas. */
export function samplePages(total: number, limit = SAMPLE): number[] {
  if (total <= limit) return Array.from({ length: total }, (_, index) => index)
  return [...new Set(Array.from({ length: limit }, (_, index) => Math.round((index * (total - 1)) / (limit - 1))))]
}

/** Quantas instruções de desenho a página tem, sem os campos e os comentários por cima. */
async function operations(doc: PDFDocumentProxy, page: number): Promise<number> {
  const proxy = await doc.getPage(page + 1)
  try {
    const list = await proxy.getOperatorList({ annotationMode: 0 })
    return list.fnArray.length
  } finally {
    proxy.cleanup()
  }
}

/**
 * Confere um PDF aberto. `adds`: a ferramenta desenhou por cima (numeração, marca-d'água), então a página pode ter mais
 * do que a original, nunca menos.
 */
export async function checkPdf(doc: PDFDocumentProxy, expected: readonly ExpectedPage[], source: (file: number) => Promise<PDFDocumentProxy>, adds: boolean): Promise<CheckResult> {
  if (doc.numPages !== expected.length) return { broken: true, changed: [] }
  for (const [index, { size }] of expected.entries()) {
    const page = await doc.getPage(index + 1)
    const { width, height } = page.getViewport({ scale: 1 })
    page.cleanup()
    if (size && (Math.abs(size.width - width) > TOLERANCE || Math.abs(size.height - height) > TOLERANCE)) return { broken: true, changed: [] }
  }
  const changed: number[] = []
  for (const index of samplePages(expected.length)) {
    const from = expected[index]?.from
    const written = await operations(doc, index)
    if (!from) continue
    const original = await operations(await source(from.file), from.page)
    if (adds ? written < original : written !== original) changed.push(index + 1)
  }
  return { broken: false, changed }
}
