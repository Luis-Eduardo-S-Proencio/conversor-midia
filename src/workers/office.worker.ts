/** Worker de documentos do Office: DOCX, XLSX e PPTX para PDF, com texto de verdade. */
import { PDFDocument } from '@cantoo/pdf-lib'
import { unzipSync, strFromU8 } from 'fflate'
import { layoutDocx } from '../core/office/docx-layout'
import { DocxReader, type PartReader } from '../core/office/docx-read'
import type { FontName, Measure, OpsPage } from '../core/office/ops'
import { familyOf } from '../core/office/ops'
import { layoutPptx } from '../core/office/pptx-layout'
import { layoutXlsx, type XlsxOptions } from '../core/office/xlsx-layout'
import { UserError } from '../core/user-error'
import { OfficeFonts, allKeys } from './office/fonts'
import { OfficeImages, writePages } from './office/write-pdf'
import { savePdf } from './pdf/load'
import { serveTasks, type TaskContext } from './rpc-host'

/** Limite do conteúdo descomprimido: um pacote armado para estourar a memória é recusado. */
const MAX_UNPACKED = 400 * 1024 * 1024

export interface OfficeOutput {
  blob: Blob
  pages: number
  notes: string[]
}

type Input = { kind: 'docx'; file: Blob } | { kind: 'pptx'; file: Blob } | { kind: 'xlsx'; file: Blob; options: XlsxOptions }

const DAMAGED = 'Não foi possível abrir o documento: ele está danificado ou não é um arquivo do Office atual (DOCX, XLSX ou PPTX).'

async function open(file: Blob): Promise<Record<string, Uint8Array>> {
  let total = 0
  try {
    return unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: (entry) => {
        total += entry.originalSize
        if (total > MAX_UNPACKED) throw new UserError('O conteúdo deste documento é grande demais para converter no navegador.')
        return true
      },
    })
  } catch (error) {
    if (error instanceof UserError) throw error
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

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' }

const count = (value: number, one: string, many: string) => (value === 1 ? `1 ${one}` : `${value} ${many}`)

async function toPdf(input: Input, context: TaskContext): Promise<OfficeOutput> {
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

  const doc = await PDFDocument.create({ updateMetadata: false })
  const fonts = new OfficeFonts(doc)
  const letters = new Set<string>()
  for (const path of Object.keys(parts)) if (/^(word|xl|ppt)\/.*\.xml$/.test(path) && !/theme|styles|fontTable/.test(path)) for (const char of read(path) ?? '') letters.add(char)
  // Entidades numéricas (&#x2713;) também são letras.
  for (const path of Object.keys(parts)) if (/^(word|xl|ppt)\/.*\.xml$/.test(path)) for (const match of (read(path) ?? '').matchAll(/&#x?([0-9a-f]+);/gi)) letters.add(String.fromCodePoint(Math.min(0x10ffff, Number.parseInt(match[1] ?? '20', match[0].includes('x') ? 16 : 10) || 32)))
  for (const bullet of '•▪○➢✓❖■❑→°›') letters.add(bullet)
  await fonts.prepare(allKeys(familiesIn(parts)), [...letters].join(''))
  context.progress(0.2)

  const measure: Measure = fonts.measure
  const notes: string[] = []
  let pages: OpsPage[]
  try {
    if (input.kind === 'docx') {
      const document = new DocxReader(read).document()
      pages = layoutDocx(document, measure)
      if (document.charts > 0) notes.push(`${count(document.charts, 'gráfico ou diagrama não foi levado', 'gráficos ou diagramas não foram levados')}.`)
      if (document.equations > 0) notes.push(`${count(document.equations, 'fórmula saiu', 'fórmulas saíram')} como texto simples.`)
    } else if (input.kind === 'pptx') {
      const result = layoutPptx(read, measure)
      pages = result.pages
      if (result.skipped > 0) notes.push(`${count(result.skipped, 'gráfico ou objeto não foi levado', 'gráficos ou objetos não foram levados')}. Animações e vídeos também ficam de fora.`)
    } else {
      const result = layoutXlsx(read, input.options, measure)
      pages = result.pages
      if (result.drawings > 0) notes.push('Gráficos e imagens das planilhas não foram levados.')
    }
  } catch (error) {
    if (error instanceof UserError) throw error
    if (error instanceof RangeError && /páginas demais/.test(error.message)) throw new UserError('O documento daria mais de 1000 páginas, o limite. Converta uma parte de cada vez.')
    if (import.meta.env.DEV) console.error(error)
    throw new UserError(DAMAGED)
  }
  if (pages.length === 0) throw new UserError('Este documento está vazio: não há o que colocar no PDF.')
  context.progress(0.4)

  const images = new OfficeImages(doc, (path) => {
    const bytes = parts[path]
    const type = MIME[path.split('.').at(-1)?.toLowerCase() ?? '']
    return bytes && type ? new Blob([bytes as Uint8Array<ArrayBuffer>], { type }) : null
  })
  await writePages(doc, pages, fonts, images, (done) => context.progress(0.4 + (done / pages.length) * 0.55))
  if (images.missing > 0) notes.push(`${count(images.missing, 'figura está num formato que o navegador não lê e ficou de fora', 'figuras estão em formatos que o navegador não lê e ficaram de fora')}.`)
  if (fonts.missing > 0) notes.push('Algumas letras não existem nas fontes disponíveis e viraram "?".')
  return { blob: await savePdf(doc), pages: pages.length, notes }
}

const tasks = { toPdf }

export type OfficeTasks = typeof tasks

serveTasks(tasks)
