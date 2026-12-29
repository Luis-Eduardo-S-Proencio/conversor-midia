import { conversionNotes, documentErrorMessage } from '../../../core/document/messages'
import { docxOutputName } from '../../../core/document/output-name'
import type { XlsxOptions } from '../../../core/office/xlsx-layout'
import { planImagePages, type ImageFit, type ImagePageSize, type ImagePagesOptions, type PerPage } from '../../../core/pdf/image-pages'
import { parsePages } from '../../../core/pdf/page-ranges'
import { UserError } from '../../../core/user-error'
import { DocumentJobError, isAbortError, runDocumentJob } from '../../../workers/document-client'
import type { DocumentPreview } from '../../../workers/document-protocol'
import { SILENCE_MS } from '../../../core/watchdog'
import { runOffice } from '../../../workers/office-client'
import { runPdf } from '../../../workers/pdf-client'
import { runPdfReader } from '../../../workers/pdf-reader-client'
import type { KitFile, RunContext, RunResult } from '../../kit/types'
import { baseName, firstFile, pagesLabel } from '../common'

/* Cada conversão do Converter PDF, como era em cada ferramenta que ele reuniu (mesmas tarefas, nomes e avisos). */

export type ImageFormat = 'jpeg' | 'png' | 'webp'
export type SheetMode = 'pages' | 'single' | 'tables'
export type Orientation = 'auto' | 'portrait' | 'landscape'

export interface ConvertSettings {
  /** PDF para Excel: como montar a planilha. */
  sheetMode: SheetMode
  /** PDF para imagem. */
  format: ImageFormat
  dpi: '96' | '150' | '300'
  pages: string
  /** Excel para PDF. */
  sheetOrientation: Orientation
  fitWidth: boolean
  gridLines: boolean
  titles: boolean
  /** Imagens para PDF (o plano das páginas: `core/pdf/image-pages.ts`). */
  pageSize: ImagePageSize
  pageOrientation: Orientation
  margin: number
  fit: ImageFit
  /** Texto, como sai do controle: '1', '2', '4', '6' ou '9'. */
  perPage: `${PerPage}`
  gap: number
  numbers: boolean
  separate: boolean
}

/** O que se sabe de cada arquivo aberto: do PDF, as páginas e se tem texto; dos outros, nada. */
export type ConvertInfo = { pages: number; hasText: boolean; signed?: boolean } | ImageSize | null

/** Medidas de uma imagem aberta, já em pé (a página é montada com elas). */
export interface ImageSize {
  width: number
  height: number
}

export const isImageSize = (info: ConvertInfo | undefined): info is ImageSize => info !== null && info !== undefined && 'width' in info
export const pdfInfoOf = (info: ConvertInfo | undefined) => (info && 'pages' in info ? info : undefined)

/** As opções da tela no formato do plano. Um PDF por imagem: uma por página. */
export const imagePagesOptions = (options: ConvertSettings): ImagePagesOptions => ({
  size: options.pageSize,
  orientation: options.pageOrientation,
  margin: options.margin,
  fit: options.fit,
  perPage: options.separate ? 1 : (Number(options.perPage) as PerPage),
  gap: options.gap,
  numbers: options.numbers && !options.separate,
})

/** As páginas que sairão, pelas medidas das imagens abertas (as que ainda abrem ficam de fora). */
export const imagePlan = (options: ConvertSettings, files: ReadonlyArray<KitFile<ConvertInfo>>) =>
  planImagePages(
    files.flatMap((item) => (isImageSize(item.info) ? [item.info] : [])),
    imagePagesOptions(options),
  )

/** Um documento longo do Office é diagramado de uma vez, calado, antes de a primeira página sair. */
const OFFICE_SILENCE_MS = 5 * 60_000

type Context = Pick<RunContext<ConvertSettings, ConvertInfo>, 'files' | 'options' | 'signal' | 'onProgress' | 'onStep'>

const pagesOf = (item: KitFile<ConvertInfo> | undefined): number => pdfInfoOf(item?.info)?.pages ?? 0

/** O que a prévia do Word precisa: o começo do documento e as figuras dele (URLs liberadas com o resultado). */
export interface WordPreview {
  preview: DocumentPreview
  imageUrls: ReadonlyMap<number, string>
}

export const isWordPreview = (extra: unknown): extra is WordPreview => typeof extra === 'object' && extra !== null && 'preview' in extra && 'imageUrls' in extra

/** PDF para Word: a leitura de sempre (Worker de documentos), com a prévia do documento gerado. */
export async function toWord({ files, signal, onProgress, onStep }: Context): Promise<RunResult> {
  const { file } = firstFile(files)
  let output
  try {
    output = await runDocumentJob({ kind: 'pdf-to-word', file }, { signal, onProgress, onStep })
  } catch (error) {
    if (isAbortError(error) || !(error instanceof DocumentJobError)) throw error
    throw new UserError(documentErrorMessage(error.code))
  }
  const imageUrls = new Map(output.preview.images.map(({ index, blob }) => [index, URL.createObjectURL(blob)]))
  const extra: WordPreview = { preview: output.preview, imageUrls }
  return {
    files: [{ name: docxOutputName(file.name), blob: output.blob }],
    notes: conversionNotes(output.notes),
    extra,
    release: () => {
      for (const url of imageUrls.values()) URL.revokeObjectURL(url)
    },
  }
}

export async function toExcel({ files, options, signal, onProgress, onStep }: Context): Promise<RunResult> {
  const { file } = firstFile(files)
  const { blob, tables, sheets, scanned } = await runPdfReader('toXlsx', { file, mode: options.sheetMode }, { signal, onProgress, onStep, silence: SILENCE_MS })
  return {
    files: [{ name: `${baseName(file)}.xlsx`, blob }],
    details: [
      { label: 'Tabelas', value: tables === 1 ? '1 tabela' : `${tables} tabelas` },
      { label: 'Abas', value: sheets === 1 ? '1 aba' : `${sheets} abas` },
    ],
    notes: [
      ...(tables === 0 ? ['Nenhuma tabela foi reconhecida: o texto foi organizado em linhas.'] : []),
      ...(scanned > 0 ? [`${scanned === 1 ? '1 página é apenas imagem e não tem' : `${scanned} páginas são apenas imagens e não têm`} texto. Para reconhecer o texto, use antes OCR e extrair conteúdo.`] : []),
    ],
  }
}

export async function toPowerPoint({ files, signal, onProgress, onStep }: Context): Promise<RunResult> {
  const { file } = firstFile(files)
  const { blob, slides, scanned, missing } = await runPdfReader('toPptx', { file }, { signal, onProgress, onStep, silence: SILENCE_MS })
  return {
    files: [{ name: `${baseName(file)}.pptx`, blob }],
    details: [{ label: 'Slides', value: slides === 1 ? '1 slide' : `${slides} slides` }],
    notes: [
      ...(scanned > 0 ? [`${scanned === 1 ? '1 página não tem texto: o slide correspondente contém apenas as imagens dela' : `${scanned} páginas não têm texto: os slides correspondentes contêm apenas as imagens delas`}.`] : []),
      ...(missing > 0 ? [`${missing === 1 ? '1 figura não pôde ser lida' : `${missing} figuras não puderam ser lidas`}.`] : []),
    ],
  }
}

/** Páginas escritas para o PDF para imagem: vazio, todas. */
export const imagePagesProblem = (pages: string, item: KitFile<ConvertInfo> | undefined): string | null => {
  const result = parsePages(pages, pagesOf(item))
  return result.ok ? null : result.message
}

export async function toImages({ files, options, signal, onProgress }: Context): Promise<RunResult> {
  const item = firstFile(files)
  const pages = parsePages(options.pages, pagesOf(item))
  const images = await runPdfReader('toImages', { file: item.file, name: item.file.name, pages: pages.ok ? pages.pages : [], format: options.format, dpi: Number(options.dpi), quality: 0.92 }, { signal, onProgress })
  return { files: images, zipName: `${baseName(item.file)}-imagens.zip`, details: [{ label: 'Imagens', value: images.length === 1 ? '1 imagem' : `${images.length} imagens` }] }
}

/** Word, Excel e PowerPoint para PDF: leitores e diagramação próprios (Worker do Office). */
export async function officeToPdf(kind: 'docx' | 'xlsx' | 'pptx', { files, options, signal, onProgress, onStep }: Context): Promise<RunResult> {
  const { file } = firstFile(files)
  const xlsx: XlsxOptions = { orientation: options.sheetOrientation, fitWidth: options.fitWidth, gridLines: options.gridLines, titles: options.titles }
  const output = await runOffice('toPdf', kind === 'xlsx' ? { kind, file, options: xlsx } : { kind, file }, { signal, onProgress, onStep, silence: OFFICE_SILENCE_MS })
  return {
    files: [{ name: `${baseName(file)}.pdf`, blob: output.blob }],
    details: [{ label: 'Páginas', value: pagesLabel(output.pages) }],
    notes: output.notes,
  }
}

/** Imagens para PDF: na ordem da lista, pelo plano das páginas (o da prévia); o JPG entra como está. */
export async function imagesToPdf({ files, options, signal, onProgress, onStep }: Context): Promise<RunResult> {
  const settings = imagePagesOptions(options)
  if (!options.separate) {
    const blob = await runPdf('imagesToPdf', { files: files.map((item) => item.file), ...settings }, { signal, onProgress, onStep })
    return { files: [{ name: `${baseName(firstFile(files).file, 'imagens')}.pdf`, blob }], details: [{ label: 'Páginas', value: pagesLabel(imagePlan(options, files).length) }] }
  }
  const outputs: RunResult['files'] = []
  for (const [index, item] of files.entries()) {
    if (files.length > 1) onStep(`Imagem ${index + 1} de ${files.length}`)
    outputs.push({ name: `${baseName(item.file, 'imagem')}.pdf`, blob: await runPdf('imagesToPdf', { files: [item.file], ...settings }, { signal }) })
    onProgress((index + 1) / files.length)
  }
  return { files: outputs, zipName: 'imagens-em-pdf.zip' }
}
