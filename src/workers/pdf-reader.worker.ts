/**
 * Worker de leitura de PDF (pdf.js): abre, desenha páginas e extrai o que há dentro. Serve às prévias
 * (sessão aberta, páginas sob demanda) e às conversões a partir de PDF (um Worker por tarefa).
 */
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { Rect } from '../core/document/geometry'
import { assembleSheets, assembleTables, toCsv } from '../core/document/sheets'
import { layoutPage } from '../core/document/layout'
import { pageText } from '../core/document/plain-text'
import { forLayout, slideFromPage, type Slide } from '../core/document/slides'
import { safeBaseName } from '../core/file-name'
import { pptxParts, slideMedia } from '../core/office/pptx-write'
import { xlsxParts } from '../core/office/xlsx-write'
import { hasDigitalSignature } from '../core/pdf/digital-signature'
import { inkBand, type InkBand } from '../core/pdf/free-spot'
import { UserError } from '../core/user-error'
import { checkPdf, isBlank, type CheckResult, type ExpectedPage } from './pdf-check'
import { readContent, type ReadOptions } from './pdf-content'
import { MediaStore } from './pdf-images'
import { drawPage, openPdf } from './pdf-source'
import { serveTasks, type TaskContext } from './rpc-host'
import { zipParts } from './zip-pack'

const PPTX_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Maior área desenhada de uma página: acima disto, canvas de celular falha. */
const MAX_RENDER_PIXELS = 40_000_000

export interface PdfPageBox {
  /** Em pontos, como a página aparece (rotação aplicada). */
  width: number
  height: number
  rotation: number
}

export interface PdfOverview {
  pages: PdfPageBox[]
  hasText: boolean
  hasForm: boolean
  thumbnail?: Blob
  /** Pede senha para abrir: nada mais foi lido (só com `allowLocked`). */
  locked?: boolean
  /** Já tem assinatura digital, que deixa de valer em qualquer arquivo gerado a partir dele. */
  signed?: boolean
}

/** Pede a senha que não veio: quem aceita PDF trancado (Proteger PDF, em Desbloquear) sabe disso pela resposta. */
class NeedsPassword extends UserError {}

interface FileInput {
  file: Blob
  password?: string
}

async function load(file: Blob, password?: string): Promise<PDFDocumentProxy> {
  let doc: PDFDocumentProxy
  try {
    doc = await openPdf(file, password)
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    if (name === 'PasswordException') {
      if (password) throw new UserError('Senha incorreta para este PDF.')
      throw new NeedsPassword('Este PDF está protegido por senha. Remova a senha em Proteger PDF, na opção Desbloquear, e abra a cópia desbloqueada.')
    }
    if (name === 'InvalidPDFException' || name === 'FormatError' || name === 'MissingPDFException') {
      throw new UserError('Não foi possível ler o PDF: o arquivo está danificado ou incompleto. A ferramenta Reparar PDF pode ajudar.')
    }
    throw error
  }
  return doc
}

async function withPdf<T>({ file, password }: FileInput, work: (doc: PDFDocumentProxy) => Promise<T>): Promise<T> {
  const doc = await load(file, password)
  try {
    return await work(doc)
  } finally {
    await doc.loadingTask.destroy()
  }
}

const NO_CANVAS = 'Este navegador não consegue desenhar as páginas do PDF. Use uma versão recente do Chrome, Edge, Firefox ou Safari.'

async function renderPage(doc: PDFDocumentProxy, number: number, scale: number, type: string, quality?: number): Promise<Blob> {
  const page = await doc.getPage(number)
  try {
    const { width, height } = page.getViewport({ scale: 1 })
    const safe = Math.min(scale, Math.sqrt(MAX_RENDER_PIXELS / (width * height)))
    const canvas = await drawPage(page, page.rotate, { x0: 0, y0: 0, x1: width, y1: height }, safe)
    if (!canvas) throw new UserError(NO_CANVAS)
    const blob = await canvas.convertToBlob({ type, quality })
    canvas.width = canvas.height = 0
    return blob
  } finally {
    page.cleanup()
  }
}

const TEXT_CHECK_PAGES = 5

/** Quantos campos de formulário o pdf.js achou. Ele devolve um Map, embora os tipos digam objeto: contar só as chaves dava sempre zero. */
const fieldCount = (fields: unknown): number => (fields instanceof Map ? fields.size : fields !== null && typeof fields === 'object' ? Object.keys(fields).length : 0)

async function overview(doc: PDFDocumentProxy, thumbnailSide: number): Promise<PdfOverview> {
  const pages: PdfPageBox[] = []
  let hasText = false
  for (let number = 1; number <= doc.numPages; number += 1) {
    const page = await doc.getPage(number)
    const { width, height } = page.getViewport({ scale: 1 })
    pages.push({ width, height, rotation: page.rotate })
    if (!hasText && number <= TEXT_CHECK_PAGES) {
      const { items } = await page.getTextContent()
      hasText = items.some((item) => 'str' in item && item.str.trim() !== '')
    }
    page.cleanup()
  }
  const fields = await doc.getFieldObjects().catch(() => null)
  let thumbnail: Blob | undefined
  const [first] = pages
  if (thumbnailSide > 0 && first) {
    thumbnail = await renderPage(doc, 1, thumbnailSide / Math.max(first.width, first.height), 'image/png').catch((error: unknown) => {
      if (import.meta.env.DEV) console.warn('Primeira página não desenhada:', error)
      return undefined
    })
  }
  return { pages, hasText, hasForm: fieldCount(fields) > 0, ...(thumbnail && { thumbnail }) }
}

/* Sessão: PDFs abertos, com páginas desenhadas conforme aparecem. Cada um pela chave dele (vazia, se é um só). */

/** Promessas, e não os documentos: a tela pede as páginas logo depois de mandar abrir, sem esperar a leitura. */
const sessions = new Map<string, Promise<PDFDocumentProxy>>()

async function reopen(previous: Promise<PDFDocumentProxy> | undefined, { file, password }: FileInput): Promise<PDFDocumentProxy> {
  // Quem pediu o anterior já soube se ele não abriu.
  const old = await previous?.catch(() => null)
  await old?.loadingTask.destroy()
  return load(file, password)
}

async function opened(key: string): Promise<PDFDocumentProxy> {
  const doc = sessions.get(key)
  if (!doc) throw new Error('Nenhum PDF aberto')
  return doc
}

interface SessionKey {
  /** Qual dos PDFs abertos; vazio quando a sessão tem um só. */
  key?: string
}

interface ImagesInput extends FileInput {
  name: string
  /** Páginas (começando em 1); vazio = todas. */
  pages: number[]
  format: 'jpeg' | 'png' | 'webp'
  dpi: number
  quality: number
}

const pad = (number: number, total: number) => String(number).padStart(String(total).length, '0')

async function readAll(doc: PDFDocumentProxy, media: MediaStore, context: TaskContext, options: ReadOptions = {}) {
  const contents: Awaited<ReturnType<typeof readContent>>[] = []
  context.step('Lendo as páginas')
  for (let number = 1; number <= doc.numPages; number += 1) {
    contents.push(await readContent(doc, number, media, options))
    context.progress((number / doc.numPages) * 0.9)
  }
  return contents
}

const NO_TEXT = 'Este PDF não tem texto: as páginas são imagens, como as de um documento escaneado. Reconheça o texto antes, em OCR e extrair conteúdo.'
/** O mesmo, para quem já está em OCR e extrair conteúdo. */
const NO_TEXT_HERE = 'Este PDF não tem texto: as páginas são imagens, como as de um documento escaneado. Para reconhecer o texto, selecione "PDF pesquisável" em "O que fazer".'

const tasks = {
  /** Abre para conferir: páginas, se tem texto e formulário, e a miniatura da primeira página. */
  async inspect(input: FileInput & { thumbnail?: number; allowLocked?: boolean }): Promise<PdfOverview> {
    const signed = (await hasDigitalSignature(input.file)) && { signed: true }
    try {
      return { ...(await withPdf(input, (doc) => overview(doc, input.thumbnail ?? 96))), ...signed }
    } catch (error) {
      if (input.allowLocked && error instanceof NeedsPassword) return { pages: [], hasText: false, hasForm: false, locked: true, ...signed }
      throw error
    }
  },

  async open({ key = '', ...input }: FileInput & SessionKey): Promise<PdfOverview> {
    // Antes de qualquer espera: os pedidos de página que vierem em seguida já encontram este PDF.
    const doc = reopen(sessions.get(key), input)
    sessions.set(key, doc)
    return overview(await doc, 0)
  },

  /** Confere PDFs prontos antes de entregar: um resultado por arquivo (ver pdf-check.ts). */
  async check({ outputs, sources, adds }: { outputs: Array<{ file: Blob; pages: ExpectedPage[] }>; sources: Blob[]; adds: boolean }, context: TaskContext): Promise<CheckResult[]> {
    const originals = new Map<number, Promise<PDFDocumentProxy>>()
    const source = (file: number) => {
      const known = originals.get(file)
      if (known) return known
      const blob = sources[file]
      const doc = blob ? load(blob) : Promise.reject(new Error('Arquivo de origem ausente'))
      originals.set(file, doc)
      return doc
    }
    const results: CheckResult[] = []
    try {
      for (const { file, pages } of outputs) {
        const doc = await load(file).catch((error: unknown) => {
          if (import.meta.env.DEV) console.error('O PDF gerado não abre:', error)
          return null
        })
        results.push(doc ? await checkPdf(doc, pages, source, adds) : { broken: true, changed: [] })
        await doc?.loadingTask.destroy()
        context.progress(results.length / outputs.length)
      }
    } finally {
      for (const doc of originals.values()) await doc.then((open) => open.loadingTask.destroy()).catch(() => undefined)
    }
    return results
  },

  /** Fecha um dos PDFs abertos. */
  async close({ key = '' }: SessionKey): Promise<void> {
    const doc = sessions.get(key)
    sessions.delete(key)
    const old = await doc?.catch(() => null)
    await old?.loadingTask.destroy()
  },

  /** Uma página de um PDF aberto, com o maior lado em `side` pixels. */
  async render({ page, side, key = '' }: { page: number; side: number } & SessionKey): Promise<Blob> {
    const doc = await opened(key)
    const proxy = await doc.getPage(page)
    const { width, height } = proxy.getViewport({ scale: 1 })
    return renderPage(doc, page, side / Math.max(width, height), 'image/png')
  },

  /**
   * Um pedaço de uma página de um PDF aberto, `scale` pixels por ponto (o antes e depois do Comprimir PDF).
   * `area` em pontos, na página como aparece (rotação aplicada).
   */
  async detail({ page, area, scale, key = '' }: { page: number; area: Rect; scale: number } & SessionKey): Promise<Blob> {
    if ((area.x1 - area.x0) * (area.y1 - area.y0) * scale * scale > MAX_RENDER_PIXELS) throw new Error('Pedaço grande demais')
    const doc = await opened(key)
    const proxy = await doc.getPage(page)
    try {
      const canvas = await drawPage(proxy, proxy.rotate, area, scale)
      if (!canvas) throw new UserError(NO_CANVAS)
      const blob = await canvas.convertToBlob({ type: 'image/png' })
      canvas.width = canvas.height = 0
      return blob
    } finally {
      proxy.cleanup()
    }
  },

  /**
   * A faixa junto a uma borda da página, em uma grade de quadradinhos com e sem tinta: onde há lugar para o número
   * (ver core/pdf/free-spot.ts). `rotation` é o giro a mais; `depth`, a altura da faixa, em pontos.
   */
  async band({ page, rotation, edge, depth, key = '' }: { page: number; rotation: number; edge: 'top' | 'bottom'; depth: number } & SessionKey): Promise<InkBand> {
    const proxy = await (await opened(key)).getPage(page)
    try {
      const turn = proxy.rotate + rotation
      const { width, height } = proxy.getViewport({ scale: 1, rotation: turn })
      const tall = Math.min(depth, height)
      const area = edge === 'top' ? { x0: 0, y0: 0, x1: width, y1: tall } : { x0: 0, y0: height - tall, x1: width, y1: height }
      // Uma página enorme (planta, cartaz) não pede um canvas enorme: o que importa é haver tinta ou não.
      const scale = Math.min(1.5, 2400 / width)
      const canvas = await drawPage(proxy, turn, area, scale)
      const pixels = canvas?.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height)
      if (!canvas || !pixels) throw new UserError(NO_CANVAS)
      const band = inkBand(pixels.data, pixels.width, pixels.height, scale, edge)
      canvas.width = canvas.height = 0
      return band
    } finally {
      proxy.cleanup()
    }
  },

  toImages: (input: ImagesInput, context: TaskContext) =>
    withPdf(input, async (doc) => {
      const numbers = input.pages.length > 0 ? input.pages : Array.from({ length: doc.numPages }, (_, index) => index + 1)
      const base = safeBaseName(input.name, 'pdf')
      const files: Array<{ name: string; blob: Blob }> = []
      for (const number of numbers) {
        const type = `image/${input.format}`
        const blob = await renderPage(doc, number, input.dpi / 72, type, input.quality)
        if (blob.type !== type) throw new UserError('Este navegador não gera esse formato de imagem. Escolha JPG ou PNG.')
        files.push({ name: `${base}-pagina-${pad(number, doc.numPages)}.${input.format === 'jpeg' ? 'jpg' : input.format}`, blob })
        context.progress(files.length / numbers.length)
      }
      return files
    }),

  text: (input: FileInput, context: TaskContext) =>
    withPdf(input, async (doc) => {
      const pages: string[] = []
      for (let number = 1; number <= doc.numPages; number += 1) {
        const media = new MediaStore()
        const { content, tags } = await readContent(doc, number, media, { figures: false })
        pages.push(pageText(layoutPage(content, tags ? { tags } : {})))
        context.progress(number / doc.numPages)
      }
      if (pages.every((page) => page.trim() === '')) throw new UserError(NO_TEXT_HERE)
      return pages
    }),

  /** Figuras de dentro do PDF (as que se repetem saem uma vez). */
  images: (input: FileInput & { name: string; minSide: number }, context: TaskContext) =>
    withPdf(input, async (doc) => {
      const media = new MediaStore()
      const seen = new Set<string>()
      const base = safeBaseName(input.name, 'pdf')
      const files: Array<{ name: string; blob: Blob }> = []
      let unreadable = 0
      for (let number = 1; number <= doc.numPages; number += 1) {
        const { content, missingImages } = await readContent(doc, number, media, { drawings: false })
        unreadable += missingImages
        for (const image of content.images) {
          if (image.media === undefined || seen.has(image.media)) continue
          seen.add(image.media)
          const blob = media.get(image.media)
          const { width = 0, height = 0 } = media.size(image.media) ?? {}
          if (!blob || Math.max(width, height) < input.minSide) continue
          files.push({ name: `${base}-figura-${files.length + 1}.${blob.type === 'image/jpeg' ? 'jpg' : 'png'}`, blob })
        }
        context.progress(number / doc.numPages)
      }
      return { files, unreadable }
    }),

  /** PDF → Excel: as tabelas viram células; o texto fora delas, linhas. */
  toXlsx: (input: FileInput & { mode: 'pages' | 'single' | 'tables' }, context: TaskContext) =>
    withPdf(input, async (doc) => {
      const contents = await readAll(doc, new MediaStore(), context)
      const layouts = contents.map(({ content, tags }) => layoutPage(content, tags ? { tags } : {}))
      if (!contents.some(({ content }) => content.runs.length + content.hiddenRuns.length > 0)) throw new UserError(NO_TEXT)
      const { sheets, tables } = input.mode === 'tables' ? assembleTables(layouts) : assembleSheets(layouts, input.mode === 'single')
      if (sheets.length === 0) throw new UserError('Nenhuma tabela foi encontrada neste PDF. Escolha outra opção para incluir também o texto.')
      const blob = await zipParts(xlsxParts(sheets).map((part) => ({ path: part.path, data: part.xml })), XLSX_TYPE)
      return { blob, tables, sheets: sheets.length, scanned: layouts.filter((layout) => layout.scanned).length }
    }),

  /** Cada tabela encontrada, em CSV. */
  toCsv: (input: FileInput & { name: string; separator: string }, context: TaskContext) =>
    withPdf(input, async (doc) => {
      const contents = await readAll(doc, new MediaStore(), context)
      const { sheets } = assembleTables(contents.map(({ content, tags }) => layoutPage(content, tags ? { tags } : {})))
      const base = safeBaseName(input.name, 'pdf')
      return sheets.map((sheet, index) => ({
        name: `${base}-tabela-${pad(index + 1, sheets.length)}.csv`,
        // A marca no começo faz o Excel ler os acentos.
        blob: new Blob(['﻿', toCsv(sheet, input.separator)], { type: 'text/csv' }),
      }))
    }),

  /** As páginas (a partir de 1) sem nada desenhado. */
  blankPages: (input: FileInput) =>
    withPdf(input, async (doc) => {
      const blank: number[] = []
      for (let number = 1; number <= doc.numPages; number += 1) if (await isBlank(doc, number)) blank.push(number)
      return blank
    }),

  /** PDF → PowerPoint: uma página por slide, com texto, tabelas e figuras editáveis. */
  toPptx: (input: FileInput, context: TaskContext) =>
    withPdf(input, async (doc) => {
      const media = new MediaStore()
      const contents = await readAll(doc, media, context, { layered: true })
      const slides: Slide[] = contents.map(({ content, tags }) => slideFromPage(content, layoutPage(forLayout(content), tags ? { tags } : {})))
      const keys = [...new Set(slides.flatMap(slideMedia))]
      const images = keys.flatMap((key, index) => {
        const blob = media.get(key)
        return blob ? [{ key, blob, path: `ppt/media/image${index + 1}.${blob.type === 'image/jpeg' ? 'jpg' : 'png'}` }] : []
      })
      const paths = new Map(images.map((image) => [image.key, image.path]))
      const parts: Array<{ path: string; data: string | Blob }> = pptxParts(slides, paths).map((part) => ({ path: part.path, data: part.xml }))
      for (const image of images) parts.push({ path: image.path, data: image.blob })
      const blob = await zipParts(parts, PPTX_TYPE)
      const texts = slides.filter((slide) => slide.items.some((item) => item.kind === 'text' || item.kind === 'table')).length
      return { blob, slides: slides.length, scanned: slides.length - texts, missing: contents.reduce((sum, page) => sum + page.missingImages, 0) }
    }),
}

export type PdfReaderTasks = typeof tasks

serveTasks(tasks)
