/** Comprimir PDF: imagens reduzidas e regravadas em JPG, estrutura recomprimida e restos removidos. */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef } from '@cantoo/pdf-lib'
import { unzlibSync } from 'fflate'
import { IMAGE_LIMITS } from '../../core/image/inspect'
import { undoPredictor } from '../../core/pdf/predictor'
import type { TaskContext } from '../rpc-host'
import { PDF_TYPE, loadPdf, readBytes, savePdf } from './load'
import { runQpdf } from './qpdf'

export type CompressLevel = 'light' | 'medium' | 'strong'

const LEVELS: Record<CompressLevel, { side: number; quality: number }> = {
  light: { side: 2400, quality: 0.82 },
  medium: { side: 1600, quality: 0.68 },
  strong: { side: 1100, quality: 0.5 },
}

/** Figura menor que isto não compensa. */
const MIN_BYTES = 12 * 1024
/** Figura maior que isto fica como está: nenhum navegador a desenharia (ver `IMAGE_LIMITS`). */
const MAX_PIXELS = IMAGE_LIMITS.maxPixels

const name = (text: string) => PDFName.of(text)
const numberOf = (dict: PDFDict, key: string) => {
  const value = dict.lookup(name(key))
  return value instanceof PDFNumber ? value.asNumber() : undefined
}

/** Componentes do espaço de cor simples; `null` para os que precisam de mais que pixels (CMYK, paleta, Lab). */
function components(dict: PDFDict): 1 | 3 | null {
  const space = dict.lookup(name('ColorSpace'))
  if (space === name('DeviceGray') || space === name('CalGray')) return 1
  if (space === name('DeviceRGB') || space === name('CalRGB')) return 3
  if (space instanceof PDFArray) {
    const kind = space.lookup(0)
    if (kind === name('CalRGB')) return 3
    if (kind === name('CalGray')) return 1
    if (kind === name('ICCBased')) {
      const profile = space.lookup(1)
      const count = profile instanceof PDFRawStream ? numberOf(profile.dict, 'N') : undefined
      if (count === 1 || count === 3) return count
    }
  }
  return null
}

function filters(dict: PDFDict): PDFName[] {
  const filter = dict.lookup(name('Filter'))
  if (filter instanceof PDFName) return [filter]
  if (filter instanceof PDFArray) return filter.asArray().filter((item): item is PDFName => item instanceof PDFName)
  return []
}

function predictorOf(dict: PDFDict): PDFDict | undefined {
  const params = dict.lookup(name('DecodeParms'))
  const found = params instanceof PDFArray ? params.lookup(0) : params
  return found instanceof PDFDict ? found : undefined
}

/** Pixels de uma imagem sem perdas (Flate, 8 bits), em RGBA. */
function flatePixels(stream: PDFRawStream, width: number, height: number, channels: 1 | 3): ImageData | null {
  let data: Uint8Array = unzlibSync(stream.contents)
  const params = predictorOf(stream.dict)
  const predictor = params ? (numberOf(params, 'Predictor') ?? 1) : 1
  if (predictor > 1) data = undoPredictor(data, predictor, (params && numberOf(params, 'Colors')) ?? 1, (params && numberOf(params, 'Columns')) ?? 1)
  if (data.length < width * height * channels) return null
  const image = new ImageData(width, height)
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const from = pixel * channels
    const at = pixel * 4
    image.data[at] = data[from] ?? 0
    image.data[at + 1] = data[channels === 3 ? from + 1 : from] ?? 0
    image.data[at + 2] = data[channels === 3 ? from + 2 : from] ?? 0
    image.data[at + 3] = 255
  }
  return image
}

async function shrink(stream: PDFRawStream, level: CompressLevel): Promise<Uint8Array | { width: number; height: number; bytes: Uint8Array } | null> {
  const { dict } = stream
  const width = numberOf(dict, 'Width') ?? 0
  const height = numberOf(dict, 'Height') ?? 0
  const channels = components(dict)
  const [filter, ...more] = filters(dict)
  if (channels === null || !filter || more.length > 0 || width < 1 || height < 1 || width * height > MAX_PIXELS) return null
  if (dict.has(name('Decode')) || dict.has(name('Mask'))) return null
  let bitmap: ImageBitmap
  // Sem converter as cores: quem diz como lê-las é o PDF, e não o perfil que o JPG traga.
  if (filter === name('DCTDecode')) bitmap = await createImageBitmap(new Blob([stream.contents as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), { imageOrientation: 'none', colorSpaceConversion: 'none' })
  else if (filter === name('FlateDecode') && numberOf(dict, 'BitsPerComponent') === 8) {
    const pixels = flatePixels(stream, width, height, channels)
    if (!pixels) return null
    bitmap = await createImageBitmap(pixels)
  } else return null
  try {
    const { side, quality } = LEVELS[level]
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
    const target = { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) }
    const canvas = new OffscreenCanvas(target.width, target.height)
    const context = canvas.getContext('2d')
    if (!context) return null
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, target.width, target.height)
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality })
    canvas.width = canvas.height = 0
    if (blob.type !== 'image/jpeg') return null
    return { ...target, bytes: new Uint8Array(await blob.arrayBuffer()) }
  } finally {
    bitmap.close()
  }
}

/**
 * As imagens que são a transparência de outra (`/SMask`) e as que dependem das medidas dela (`/Matte`). Ficam como estão: a
 * transparência só vale em tons de cinza, e em JPG borraria o contorno.
 */
function untouchable(doc: PDFDocument): ReadonlySet<PDFRef> {
  const refs = new Set<PDFRef>()
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue
    const mask = object.dict.get(name('SMask'))
    if (!(mask instanceof PDFRef)) continue
    refs.add(mask)
    const stream = doc.context.lookup(mask)
    if (stream instanceof PDFRawStream && stream.dict.has(name('Matte'))) refs.add(ref)
  }
  return refs
}

async function compressImages(doc: PDFDocument, level: CompressLevel, context: TaskContext): Promise<number> {
  const images: Array<[PDFRef, PDFRawStream]> = []
  const kept = untouchable(doc)
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.lookup(name('Subtype')) !== name('Image')) continue
    if (object.contents.length >= MIN_BYTES && !object.dict.has(name('ImageMask')) && !kept.has(ref)) images.push([ref, object])
  }
  let changed = 0
  for (const [index, [ref, stream]] of images.entries()) {
    try {
      const smaller = await shrink(stream, level)
      if (smaller && 'bytes' in smaller && smaller.bytes.length < stream.contents.length * 0.9) {
        const dict = stream.dict
        dict.set(name('Width'), PDFNumber.of(smaller.width))
        dict.set(name('Height'), PDFNumber.of(smaller.height))
        dict.set(name('Filter'), name('DCTDecode'))
        // Os valores das cores são os mesmos: o perfil da foto continua valendo. O JPG novo tem sempre três componentes.
        if (components(dict) !== 3) dict.set(name('ColorSpace'), name('DeviceRGB'))
        dict.set(name('BitsPerComponent'), PDFNumber.of(8))
        dict.set(name('Length'), PDFNumber.of(smaller.bytes.length))
        dict.delete(name('DecodeParms'))
        doc.context.assign(ref, PDFRawStream.of(dict, smaller.bytes))
        changed += 1
      }
    } catch (error) {
      // Imagem que não dá para ler fica como está.
      if (import.meta.env.DEV) console.warn(error)
    }
    context.progress(((index + 1) / images.length) * 0.85)
  }
  return changed
}

/** Miniaturas embutidas e dados privados de programas não servem para quem lê. */
function dropExtras(doc: PDFDocument): void {
  for (const page of doc.getPages()) for (const key of ['Thumb', 'PieceInfo', 'Metadata']) page.node.delete(name(key))
}

export interface CompressOutput {
  blob: Blob
  images: number
  /** Não deu para diminuir: o arquivo é o original. */
  kept: boolean
}

export async function compress({ file, level }: { file: Blob; level: CompressLevel }, context: TaskContext): Promise<CompressOutput> {
  context.step('Abrindo o PDF')
  const doc = await loadPdf(file)
  context.step('Comprimindo as imagens')
  const images = await compressImages(doc, level, context)
  context.step('Gravando o PDF')
  dropExtras(doc)
  const saved = await savePdf(doc)
  context.progress(0.9)
  context.step('Compactando o arquivo')
  const packed = await runQpdf(await readBytes(saved), ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9'])
  const candidate = packed.output && packed.output.length < saved.size ? new Blob([packed.output], { type: PDF_TYPE }) : saved
  if (candidate.size >= file.size * 0.99) return { blob: new Blob([file], { type: PDF_TYPE }), images: 0, kept: true }
  return { blob: candidate, images, kept: false }
}
