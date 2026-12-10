/** Converter PDF: o que foi aberto, para onde pode ir e o que o endereço pediu (`?para=`, `?de=`). */
import { documentErrorMessage } from '../document/messages'
import { IMAGE_KINDS, type FileKind } from '../file-kind'

/** De onde vem: um PDF, um documento do Office ou fotos. */
export type ConvertSource = 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'images'

/** Para onde vai um PDF. Os outros só vão para PDF. */
export type PdfTarget = 'word' | 'excel' | 'powerpoint' | 'imagem'

export const PDF_TARGETS: readonly PdfTarget[] = ['word', 'excel', 'powerpoint', 'imagem']

/** Fotos juntas num PDF, de uma vez. */
export const MAX_IMAGES = 200
/** Imagens num PDF só: a soma é o que pesa na memória do Worker (as imagens e o PDF montado ficam lá juntos). */
export const IMAGES_TOTAL_BYTES = 250 * 1024 * 1024

/** Quem converte um por vez. */
const SINGLE: Partial<Record<FileKind, ConvertSource>> = { pdf: 'pdf', docx: 'docx', xlsx: 'xlsx', pptx: 'pptx' }

const sourceOfKind = (kind: FileKind): ConvertSource | 'mixed' => (IMAGE_KINDS.includes(kind) ? 'images' : (SINGLE[kind] ?? 'mixed'))

/** O que foi aberto: um tipo só (várias imagens contam como um), `mixed` quando há tipos diferentes, `null` sem nada. */
export function sourceOf(kinds: readonly FileKind[]): ConvertSource | 'mixed' | null {
  const sources = new Set(kinds.map(sourceOfKind))
  const [only] = sources
  if (only === undefined) return null
  return sources.size === 1 ? only : 'mixed'
}

/** Quantos cabem, pelo que já está aberto: com um PDF ou um documento, um só (o próximo toma o lugar). */
export const maxFilesFor = (open: readonly FileKind[]): number => (open.some((kind) => SINGLE[kind] !== undefined) ? 1 : MAX_IMAGES)

/** `?para=word` (PDF para Word, Excel, PowerPoint e imagem). */
export const parseTarget = (value: string | null): PdfTarget | undefined => PDF_TARGETS.find((target) => target === value)

const FROM: Readonly<Record<string, ConvertSource>> = { pdf: 'pdf', word: 'docx', excel: 'xlsx', powerpoint: 'pptx', imagens: 'images' }

/** `?de=word` (Word, Excel, PowerPoint e imagens para PDF). */
export const parseSource = (value: string | null): ConvertSource | undefined => (value !== null && Object.hasOwn(FROM, value) ? FROM[value] : undefined)

/** Abaixo disto, um PDF sem texto nas primeiras páginas não tem texto nenhum (o PDF para Word recusa). */
export const TEXT_CHECK_PAGES = 5

export interface ConvertCheck {
  source: ConvertSource | 'mixed' | null
  /** Quantos arquivos abertos. */
  count: number
  target: PdfTarget
  /** O PDF aberto: páginas e se as primeiras têm texto. */
  pdf?: { pages: number; hasText: boolean }
}

/** O que impede de converter; `null` quando está tudo certo. */
export function convertProblem({ source, count, target, pdf }: ConvertCheck): string | null {
  if (source === 'mixed') return 'Converta um tipo de arquivo por vez: um PDF, um documento do Office ou imagens.'
  if (source !== 'images' && count > 1) return source === 'pdf' ? 'Converta um PDF por vez.' : 'Converta um documento por vez.'
  // Em PDF longo só de imagens no começo, a conversão é que responde (como antes).
  if (source === 'pdf' && target === 'word' && pdf && !pdf.hasText && pdf.pages <= TEXT_CHECK_PAGES) return documentErrorMessage('no-text')
  return null
}
