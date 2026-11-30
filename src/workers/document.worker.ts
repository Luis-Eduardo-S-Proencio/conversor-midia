/**
 * Worker de documentos: abre o PDF (pdf.js), monta o documento (`core/document`) e grava o .docx, tudo fora da
 * thread principal. Cada pedido recebe exatamente uma resposta final, de sucesso ou com um código de erro.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { assemble } from '../core/document/assemble'
import { docxParts } from '../core/document/docx'
import { findFigures, replaceWithFigure } from '../core/document/figures'
import { PDF_LIMITS } from '../core/document/inspect'
import type { DocumentErrorCode } from '../core/document/messages'
import type { Doc, DocBlock } from '../core/document/model'
import type { PageContent } from '../core/document/page-content'
import type { PageTags } from '../core/document/structure'
import type { DocumentJob, DocumentJobOutput, DocumentPreview, DocumentWorkerResponse, InspectPdfOutput, PdfToWordOutput } from './document-protocol'
import { MediaStore } from './pdf-images'
import { asImageData, drawPage, openPdf, readImage, readPdfPage } from './pdf-source'

class JobError extends Error {
  readonly code: DocumentErrorCode

  constructor(code: DocumentErrorCode) {
    super(code)
    this.code = code
  }
}

const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/** Páginas conferidas ao abrir, à procura de texto. */
const TEXT_CHECK_PAGES = 12
/** Maior lado da imagem da primeira página, em pixels. */
const FIRST_PAGE_SIDE = 1200
/** Nitidez das figuras desenhadas (216 pontos por polegada), até o limite de pixels. */
const FIGURE_SCALE = 3
const FIGURE_MAX_PIXELS = 12_000_000
/** Blocos do documento mostrados na prévia. */
const PREVIEW_BLOCKS = 60

/** Intervalo entre avisos de progresso: um por página atropelaria a interface num PDF longo. */
const PROGRESS_INTERVAL_MS = 120

const respond = (response: DocumentWorkerResponse) => postMessage(response)

function errorCode(error: unknown): DocumentErrorCode {
  if (error instanceof JobError) return error.code
  if (!(error instanceof Error)) return 'unexpected'
  if (error.name === 'PasswordException') return 'password'
  if (error.name === 'InvalidPDFException' || error.name === 'MissingPDFException' || error.name === 'FormatError') return 'read-failed'
  if (error instanceof RangeError || /memory|allocation/i.test(error.message)) return 'memory'
  return error.name === 'NotReadableError' || error.name === 'NotFoundError' ? 'read-failed' : 'unexpected'
}

async function withPdf<T>(file: Blob, work: (doc: PDFDocumentProxy) => Promise<T>): Promise<T> {
  const doc = await openPdf(file)
  try {
    if (doc.numPages > PDF_LIMITS.maxPages) throw new JobError('too-many-pages')
    return await work(doc)
  } finally {
    await doc.loadingTask.destroy()
  }
}

/** Alguma das primeiras páginas tem texto? Em PDF longo só de imagens, a conversão é que responde. */
async function hasText(doc: PDFDocumentProxy): Promise<boolean> {
  for (let number = 1; number <= Math.min(doc.numPages, TEXT_CHECK_PAGES); number += 1) {
    const page = await doc.getPage(number)
    const { items } = await page.getTextContent()
    page.cleanup()
    if (items.some((item) => 'str' in item && item.str.trim() !== '')) return true
  }
  return doc.numPages > TEXT_CHECK_PAGES
}

async function inspect(file: Blob): Promise<InspectPdfOutput> {
  return withPdf(file, async (doc) => {
    if (!(await hasText(doc))) throw new JobError('no-text')
    const firstPage = await drawFirstPage(doc)
    return { kind: 'inspect', info: { pages: doc.numPages, ...(firstPage && { firstPage }) } }
  })
}

/** A imagem da primeira página é só para mostrar o arquivo aberto: sem ela, a ferramenta funciona igual. */
async function drawFirstPage(doc: PDFDocumentProxy): Promise<Blob | null> {
  try {
    const page = await doc.getPage(1)
    const { width, height } = page.getViewport({ scale: 1 })
    const canvas = await drawPage(page, page.rotate, { x0: 0, y0: 0, x1: width, y1: height }, Math.min(2, FIRST_PAGE_SIDE / Math.max(width, height)))
    page.cleanup()
    return canvas && (await canvas.convertToBlob({ type: 'image/png' }))
  } catch (error) {
    if (import.meta.env.DEV) console.warn('Primeira página não desenhada:', error)
    return null
  }
}

interface PageReading {
  content: PageContent
  tags: PageTags | undefined
  missingImages: number
}

async function readContent(doc: PDFDocumentProxy, number: number, media: MediaStore): Promise<PageReading> {
  const page = await doc.getPage(number)
  try {
    const { read, tags, rotation } = await readPdfPage(doc, page)
    let { content } = read
    for (const [index, area] of findFigures(content).entries()) {
      const scale = Math.min(FIGURE_SCALE, Math.sqrt(FIGURE_MAX_PIXELS / Math.max(1, (area.x1 - area.x0) * (area.y1 - area.y0))))
      const canvas = await drawPage(page, rotation, area, scale)
      if (!canvas) break
      const key = `figura-${number}-${index}`
      media.addBlob(key, await canvas.convertToBlob({ type: 'image/png' }))
      canvas.width = canvas.height = 0
      content = replaceWithFigure(content, area, key)
    }
    let missingImages = 0
    for (const image of content.images) {
      if (image.media !== undefined) continue
      const pixels = image.source.kind === 'object' ? await readImage(page, image.source.id) : asImageData(image.source.data)
      if (pixels) image.media = await media.add(pixels, image)
      else missingImages += 1
    }
    return { content, tags, missingImages }
  } finally {
    page.cleanup()
  }
}

const LANGUAGE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/

/** Idioma que o PDF declara, para o corretor do Word. */
async function languageOf(doc: PDFDocumentProxy): Promise<string | undefined> {
  const { info } = await doc.getMetadata()
  const language = (info as { Language?: unknown }).Language
  return typeof language === 'string' && LANGUAGE.test(language) ? language : undefined
}

/** .docx montado em fluxo: o texto comprimido, as figuras como estão (já vêm comprimidas). */
async function packDocx(doc: Doc, media: MediaStore, language: string | undefined): Promise<Blob> {
  const { Zip, ZipDeflate, ZipPassThrough, strToU8 } = await import('fflate')
  const parts: Blob[] = []
  let failure: unknown
  const archive = new Zip((error, chunk) => {
    if (error) failure = error
    // O fflate entrega Uint8Array de ArrayBuffer comum; o tipo genérico só não sabe disso.
    else parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]))
  })
  const blobs = doc.images.map((key) => media.get(key))
  const images = blobs.map((blob, index) => ({ path: `media/image${index + 1}.${blob?.type === 'image/jpeg' ? 'jpg' : 'png'}` }))
  for (const part of docxParts(doc, { images, ...(language !== undefined && { language }) })) {
    const file = new ZipDeflate(part.path, { level: 6 })
    archive.add(file)
    file.push(strToU8(part.xml), true)
  }
  for (const [index, blob] of blobs.entries()) {
    const path = images[index]?.path
    if (!blob || path === undefined) continue
    const file = new ZipPassThrough(`word/${path}`)
    archive.add(file)
    file.push(new Uint8Array(await blob.arrayBuffer()), true)
  }
  archive.end()
  if (failure) throw failure
  return new Blob(parts, { type: DOCX_TYPE })
}

/** Índices das figuras usadas nos blocos. */
function usedImages(blocks: readonly DocBlock[]): Set<number> {
  const used = new Set<number>()
  for (const block of blocks) {
    if (block.kind === 'table') for (const row of block.rows) for (const cell of row.cells) for (const index of usedImages(cell.content)) used.add(index)
    else for (const child of block.children) if (child.kind === 'image') used.add(child.image)
  }
  return used
}

function makePreview(doc: Doc, media: MediaStore): DocumentPreview {
  const all = doc.sections.flatMap((section) => section.blocks)
  const blocks = all.slice(0, PREVIEW_BLOCKS)
  const [first] = doc.sections
  return {
    blocks,
    images: [...usedImages(blocks)].flatMap((index) => {
      const blob = media.get(doc.images[index] ?? '')
      return blob ? [{ index, blob }] : []
    }),
    textWidth: first ? Math.max(72, first.width - first.margins.left - first.margins.right) : 451,
    base: { font: doc.base.font, size: doc.base.size },
    lists: doc.lists,
    truncated: all.length > blocks.length,
  }
}

async function pdfToWord(file: Blob): Promise<PdfToWordOutput> {
  return withPdf(file, async (pdf) => {
    const media = new MediaStore()
    const pages: PageContent[] = []
    const tags: Array<PageTags | undefined> = []
    let missingImages = 0
    let reported = 0
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const reading = await readContent(pdf, number, media)
      pages.push(reading.content)
      tags.push(reading.tags)
      missingImages += reading.missingImages
      const now = performance.now()
      if (now - reported >= PROGRESS_INTERVAL_MS) {
        reported = now
        respond({ type: 'progress', value: (number / pdf.numPages) * 0.95 })
      }
    }
    const { doc, scannedPages, drawingPages, letters } = assemble(pages, tags)
    if (letters === 0) throw new JobError('no-text')
    const blob = await packDocx(doc, media, await languageOf(pdf))
    return { kind: 'pdf-to-word', blob, pages: pdf.numPages, notes: { scannedPages, drawingPages, missingImages }, preview: makePreview(doc, media) }
  })
}

function run(job: DocumentJob): Promise<DocumentJobOutput> {
  return job.kind === 'inspect' ? inspect(job.file) : pdfToWord(job.file)
}

self.addEventListener('message', ({ data }: MessageEvent<DocumentJob>) => {
  run(data).then(
    (output) => respond({ type: 'done', output }),
    (error: unknown) => {
      if (import.meta.env.DEV) console.error(error) // detalhe técnico só em desenvolvimento
      respond({ type: 'error', code: errorCode(error) })
    },
  )
})
