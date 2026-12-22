/** Worker de documentos do Office: Word, Excel e PowerPoint (atuais e de 97 a 2003) para PDF, com texto de verdade. */
import { PDFDocument } from '@cantoo/pdf-lib'
import { inflateSync, strFromU8, unzipSync, unzlibSync } from 'fflate'
import { layoutDocx } from '../core/office/docx-layout'
import { DocxReader, type PartReader } from '../core/office/docx-read'
import { isCompound, legacyParts } from '../core/office/legacy'
import type { FontName, Measure, OpsPage } from '../core/office/ops'
import { familyOf } from '../core/office/ops'
import { layoutPptx } from '../core/office/pptx-layout'
import { layoutXlsx, type XlsxOptions } from '../core/office/xlsx-layout'
import { UserError } from '../core/user-error'
import { ZIP_MAX_ENTRIES, maxExtractedBytes } from '../core/zip-path'
import { OfficeFonts, allKeys } from './office/fonts'
import { OfficeImages, writePages } from './office/write-pdf'
import { savePdf } from './pdf/load'
import { serveTasks, type TaskContext } from './rpc-host'


export interface OfficeOutput {
  blob: Blob
  pages: number
  notes: string[]
}

type Input = { kind: 'docx'; file: Blob } | { kind: 'pptx'; file: Blob } | { kind: 'xlsx'; file: Blob; options: XlsxOptions }

const DAMAGED = 'Não foi possível abrir o documento: ele está danificado ou não é um arquivo do Word, Excel ou PowerPoint.'
const BOMB = 'Este documento parece ter sido criado para sobrecarregar o aparelho: o conteúdo se expande muito mais do que o de um arquivo comum. Ele não foi aberto.'

/**
 * Falta de memória não é arquivo danificado: o erro segue como está, e a mensagem de memória (de user-error.ts, com
 * o mesmo teste) chega à pessoa.
 */
const outOfMemory = (error: unknown) => error instanceof Error && (error instanceof RangeError || error.name === 'InternalError') && /alloc|memory|array length|buffer length/i.test(error.message)

/**
 * As partes do pacote. Sem limite de tamanho: só a regra contra bomba de ZIP (a mesma do ZIP comum). O fflate reserva
 * para cada parte o tamanho que o pacote declara e não passa dele, então somar o declarado basta.
 */
function unpackZip(bytes: Uint8Array): Record<string, Uint8Array> {
  const limit = maxExtractedBytes(bytes.length)
  let total = 0
  let entries = 0
  return unzipSync(bytes, {
    filter: (entry) => {
      entries += 1
      total += entry.originalSize
      if (entries > ZIP_MAX_ENTRIES || total > limit) throw new UserError(BOMB)
      return true
    },
  })
}

/** Os documentos antigos comprimem com o cabeçalho do zlib; alguns programas o deixam de fora. */
const inflate = (bytes: Uint8Array): Uint8Array => ((bytes[0] ?? 0) % 16 === 8 ? unzlibSync(bytes) : inflateSync(bytes))

/** O pacote do documento; o de 97 a 2003 (DOC, XLS, PPT) é reescrito nas mesmas partes do atual. */
async function open(file: Blob): Promise<Record<string, Uint8Array>> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    return isCompound(bytes) ? legacyParts(bytes, { inflate, unzip: unpackZip }) : unpackZip(bytes)
  } catch (error) {
    if (error instanceof UserError || outOfMemory(error)) throw error
    if (import.meta.env.DEV) console.warn(error)
    throw new UserError(DAMAGED)
  }
}

/** Famílias citadas em qualquer parte do documento: só as fontes delas são baixadas. */
function familiesIn(parts: Record<string, Uint8Array>): Set<FontName> {
  const names = new Set<FontName>(['carlito'])
  const add = (xml: string) => {
    for (const match of xml.matchAll(/(?:w:ascii|w:hAnsi|typeface|<name val)="([^"]+)"|<(?:x:)?name val="([^"]+)"/g)) {
      const face = match[1] ?? match[2] ?? ''
      if (face !== '' && !face.startsWith('+')) names.add(familyOf(face).font)
    }
  }
  for (const [path, bytes] of Object.entries(parts)) {
    // As listas de fontes de todos os idiomas do tema não dizem o que o documento usa.
    if (!/\.xml$/.test(path) || /docProps|customXml/.test(path)) continue
    const xml = strFromU8(bytes)
    add(/theme\d*\.xml$/.test(path) ? (/<a:majorFont><a:latin[^>]*>/.exec(xml)?.[0] ?? '') + (/<a:minorFont><a:latin[^>]*>/.exec(xml)?.[0] ?? '') : xml)
  }
  // Sem nada dito, o Word usa Times.
  if (parts['word/document.xml']) names.add('tinos')
  return names
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff' }

const count = (value: number, one: string, many: string) => (value === 1 ? `1 ${one}` : `${value} ${many}`)

async function toPdf(input: Input, context: TaskContext): Promise<OfficeOutput> {
  context.step('Abrindo o documento')
  const parts = await open(input.file)
  const decoded = new Map<string, string>()
  const read: PartReader = (path) => {
    const known = decoded.get(path)
    if (known !== undefined) return known
    const bytes = parts[path]
    if (!bytes) return null
    const text = strFromU8(bytes)
    decoded.set(path, text)
    return text
  }
  context.progress(0.05)
  context.step('Preparando as fontes')

  const doc = await PDFDocument.create({ updateMetadata: false })
  const fonts = new OfficeFonts(doc)
  const letters = new Set<string>()
  for (const path of Object.keys(parts)) if (/^(word|xl|ppt)\/.*\.xml$/.test(path) && !/theme|styles|fontTable/.test(path)) for (const char of read(path) ?? '') letters.add(char)
  // Entidades numéricas (&#x2713;) também são letras.
  for (const path of Object.keys(parts)) if (/^(word|xl|ppt)\/.*\.xml$/.test(path)) for (const match of (read(path) ?? '').matchAll(/&#x?([0-9a-f]+);/gi)) letters.add(String.fromCodePoint(Math.min(0x10ffff, Number.parseInt(match[1] ?? '20', match[0].includes('x') ? 16 : 10) || 32)))
  for (const bullet of '•▪○➢✓❖■❑→°›') letters.add(bullet)
  await fonts.prepare(allKeys(familiesIn(parts)), [...letters].join(''))
  context.progress(0.2)
  context.step('Organizando o conteúdo')

  const measure: Measure = fonts.measure
  const notes: string[] = []
  let pages: OpsPage[]
  try {
    if (input.kind === 'docx') {
      const document = new DocxReader(read, measure).document()
      pages = layoutDocx(document, measure)
      if (document.charts > 0) notes.push(`${count(document.charts, 'gráfico ou diagrama não foi incluído', 'gráficos ou diagramas não foram incluídos')}.`)
      if (document.equations > 0) notes.push(`${count(document.equations, 'fórmula foi convertida', 'fórmulas foram convertidas')} em texto simples.`)
    } else if (input.kind === 'pptx') {
      const result = layoutPptx(read, measure)
      pages = result.pages
      if (result.skipped > 0) notes.push(`${count(result.skipped, 'gráfico ou objeto não foi incluído', 'gráficos ou objetos não foram incluídos')}. Animações e vídeos também não são incluídos.`)
    } else {
      const result = layoutXlsx(read, input.options, measure)
      pages = result.pages
      if (result.skipped > 0) notes.push(`${count(result.skipped, 'gráfico ou objeto não foi incluído', 'gráficos ou objetos não foram incluídos')}.`)
    }
  } catch (error) {
    if (error instanceof UserError || outOfMemory(error)) throw error
    if (import.meta.env.DEV) console.error(error)
    throw new UserError(DAMAGED)
  }
  if (pages.length === 0) throw new UserError('Este documento está vazio: não há conteúdo para gerar o PDF.')
  context.progress(0.4)
  context.step('Escrevendo as páginas')

  const images = new OfficeImages(doc, (path) => {
    const bytes = parts[path]
    const type = MIME[path.split('.').at(-1)?.toLowerCase() ?? '']
    return bytes && type ? new Blob([bytes as Uint8Array<ArrayBuffer>], { type }) : null
  })
  await writePages(doc, pages, fonts, images, (done) => context.progress(0.4 + (done / pages.length) * 0.55))
  if (images.missing > 0) notes.push(`${count(images.missing, 'figura está em um formato que o navegador não lê e não foi incluída', 'figuras estão em formatos que o navegador não lê e não foram incluídas')}.`)
  if (fonts.missing > 0) notes.push('Alguns caracteres não existem nas fontes disponíveis e foram substituídos por "?".')
  context.step('Gravando o PDF')
  return { blob: await savePdf(doc), pages: pages.length, notes }
}

const tasks = { toPdf }

export type OfficeTasks = typeof tasks

serveTasks(tasks)
