/**
 * Decodificar qualquer imagem que o site abre, dentro de um Worker. JPG, PNG, WEBP, GIF, BMP e AVIF pelo próprio
 * navegador; HEIC pela libheif (WebAssembly), baixada só quando aparece uma foto HEIC que o navegador não abre; TIFF
 * pelo leitor próprio.
 */
import heifWasmUrl from 'libheif-js/libheif-wasm/libheif.wasm?url'
import { IMAGE_KINDS, detectFileKind, type FileKind } from '../core/file-kind'
import { countTiffPages, decodeTiff, type Inflate } from '../core/image/decode/tiff'
import { stripMetadata } from '../core/image/exif'
import { IMAGE_LIMITS, inspectImageFile } from '../core/image/inspect'
import { decodeAgain, decodeOnce } from '../core/image/open-bitmap'
import type { Dimensions } from '../core/image/resize'
import { HEIC_UNAVAILABLE, PHOTO_TOO_HEAVY } from '../core/image/messages'
import { isReadFailure, UNREADABLE_FILE } from '../core/local-file'
import { pause } from '../core/turns'
import { UserError } from '../core/user-error'

/** Acima disto, nenhum navegador desenha a imagem (ver `IMAGE_LIMITS`). */
const MAX_PIXELS = IMAGE_LIMITS.maxPixels

const UNREADABLE = 'Não foi possível ler a imagem. O arquivo pode estar corrompido.'

interface HeifImage {
  get_width: () => number
  get_height: () => number
  display: (target: { data: Uint8ClampedArray; width: number; height: number }, done: (result: unknown) => void) => void
  free?: () => void
}

interface HeifModule {
  HeifDecoder: new () => { decode: (bytes: Uint8Array) => HeifImage[] }
}

/** O leitor de HEIC não chegou: a foto não está estragada. */
export class HeicUnavailable extends UserError {
  constructor() {
    super(HEIC_UNAVAILABLE)
  }
}

/** Esperas antes de baixar o leitor de novo (ms): uma falha rápida da rede não pode virar erro na tela. */
const DOWNLOAD_DELAYS = [400, 1500]

/** O leitor de HEIC, baixado (ou vindo do cache). */
async function loadHeif() {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const [{ default: createHeif }, response] = await Promise.all([import('libheif-js/libheif-wasm/libheif.js'), fetch(heifWasmUrl)])
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return { createHeif, wasmBinary: await response.arrayBuffer() }
    } catch (error) {
      if (import.meta.env.DEV) console.warn(error)
      const delay = DOWNLOAD_DELAYS[attempt]
      if (delay === undefined) throw new HeicUnavailable()
      await pause(delay)
    }
  }
}

async function decodeHeic(file: Blob): Promise<ImageBitmap> {
  const { createHeif, wasmBinary } = await loadHeif()
  const heif = (await createHeif({ wasmBinary })) as HeifModule
  const images = new heif.HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()))
  const [image] = images
  if (!image) throw new UserError('Não foi possível ler esta foto HEIC. O arquivo pode estar corrompido.')
  const width = image.get_width()
  const height = image.get_height()
  if (width * height > MAX_PIXELS) throw new UserError('Esta foto tem mais pixels do que um navegador consegue abrir.')
  const data = new Uint8ClampedArray(width * height * 4)
  await new Promise<void>((resolve, reject) => {
    image.display({ data, width, height }, (result) => (result ? resolve() : reject(new UserError(UNREADABLE))))
  })
  for (const item of images) item.free?.()
  return createImageBitmap(new ImageData(data, width, height))
}

async function decodeTiffFile(file: Blob): Promise<ImageBitmap> {
  const { unzlibSync } = await import('fflate')
  const inflate: Inflate = (bytes, size) => unzlibSync(bytes, { out: new Uint8Array(size) })
  const { width, height, data } = decodeTiff(new Uint8Array(await file.arrayBuffer()), { inflate, maxPixels: MAX_PIXELS })
  return createImageBitmap(new ImageData(data, width, height))
}

/** Quantas páginas o TIFF tem: só a primeira é usada, e a tela avisa. */
export const tiffPages = async (file: Blob): Promise<number> => countTiffPages(new Uint8Array(await file.arrayBuffer()))

/** A imagem decodificada, na posição em que aparece (orientação EXIF aplicada). Quem recebe a fecha. */
export async function decodeImage(file: Blob): Promise<ImageBitmap> {
  let failure: unknown
  try {
    return await decodeOnce(file)
  } catch (error) {
    // HEIC e TIFF, que só alguns navegadores leem, seguem abaixo.
    failure = error
  }
  const kind = await detectFileKind(file).catch((error: unknown) => {
    // A leitura foi recusada pelo aparelho: o arquivo não está estragado.
    throw isReadFailure(error) ? new UserError(UNREADABLE_FILE) : error
  })
  if (kind === 'heic') return decodeHeic(file)
  if (kind === 'tiff') return decodeTiffFile(file)
  if (!IMAGE_KINDS.includes(kind)) throw new UserError(UNREADABLE)
  try {
    return await decodeAgain(file, failure)
  } catch (error) {
    if (import.meta.env.DEV) console.warn(error)
    throw new UserError(UNREADABLE)
  }
}

/** Fotos de celular acima disto, num aparelho com pouca memória, abrem reduzidas: inteiras, derrubariam a página. */
const LEAN_PIXELS = 24_000_000
/** Memória (GB) até a qual o celular conta como fraco (o Chrome informa no máximo 8). */
const LEAN_MEMORY = 4
/** Alvos da foto que só abre reduzida, do maior para o menor. */
const REDUCED_PIXELS = [LEAN_PIXELS, 12_000_000, 5_000_000] as const
const REDUCED_QUALITY = 0.95

const IMAGE_TYPES: Partial<Record<FileKind, string>> = { jpeg: 'image/jpeg', webp: 'image/webp', png: 'image/png', avif: 'image/avif' }

function isLeanPhone(): boolean {
  const { deviceMemory = 8, userAgent } = navigator as { deviceMemory?: number; userAgent: string }
  return deviceMemory <= LEAN_MEMORY && /Android/i.test(userAgent)
}

/**
 * A foto decodificada já menor, sem passar pelo tamanho inteiro (o JPG guarda a imagem em blocos que abrem em oitavos).
 * Só onde o navegador tem o `ImageDecoder`; a orientação vem aplicada.
 */
async function decodeReduced(file: Blob, kind: FileKind, size: Dimensions, eighths: number): Promise<ImageBitmap | null> {
  const type = IMAGE_TYPES[kind]
  if (!type || typeof ImageDecoder === 'undefined' || eighths < 1) return null
  // As medidas pedidas são as do arquivo, antes de a orientação virar a foto.
  const bytes = await file.arrayBuffer()
  const turned = kind === 'jpeg' && jpegOrientation(new Uint8Array(bytes)) >= 5
  const [width, height] = turned ? [size.height, size.width] : [size.width, size.height]
  // `transfer` entrega os bytes ao decodificador, que os libera ao fechar: copiados, cada foto deixaria o arquivo na memória.
  const decoder = new ImageDecoder({ data: bytes, transfer: [bytes], type, preferAnimation: false, desiredWidth: Math.ceil((width * eighths) / 8), desiredHeight: Math.ceil((height * eighths) / 8) })
  try {
    const { image } = await decoder.decode()
    try {
      return await createImageBitmap(image)
    } finally {
      image.close()
    }
  } finally {
    decoder.close()
  }
}

/** A maior redução, em oitavos do lado, que cabe em `maxPixels`. */
const eighthsFor = (size: Dimensions, maxPixels: number) => Math.floor(8 * Math.min(1, Math.sqrt(maxPixels / (size.width * size.height))))

let reducesWell: Promise<boolean> | undefined

/**
 * O motor abre o JPG menor tirando a média dos pixels? O Chromium, sim; o Firefox pula pixels, e a foto ganha serrilhado.
 * Listras de 1 px abertas pela metade revelam isso (devem virar cinza), como a sonda de `draw-scaled.ts`.
 */
function opensSmallerWell(): Promise<boolean> {
  reducesWell ??= (async () => {
    try {
      const { canvas, context } = createCanvas(64, 64)
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, 64, 64)
      context.fillStyle = '#000000'
      for (let x = 0; x < 64; x += 2) context.fillRect(x, 0, 1, 64)
      const stripes = await canvas.convertToBlob({ type: 'image/jpeg', quality: 1 })
      const bitmap = await decodeReduced(stripes, 'jpeg', { width: 64, height: 64 }, 4)
      if (!bitmap) return false
      context.drawImage(bitmap, 0, 0)
      const { data } = context.getImageData(0, 0, 32, 32)
      const half = bitmap.width === 32 && bitmap.height === 32
      bitmap.close()
      return half && data.every((value, index) => index % 4 === 3 || Math.abs(value - 128) <= 8)
    } catch {
      return false // na dúvida, abre inteira: mais memória, mas sem defeito
    }
  })()
  return reducesWell
}

/** Reduções que saem tão boas quanto abrir inteira e reduzir depois (medido em 30/12/2026; 3/8, 5/8 e 6/8 saem piores). */
const CLEAN_EIGHTHS = [1, 2, 4] as const

export interface SmallerPhoto extends Dimensions {
  /** A foto menor, em pé; `width` e `height` são as medidas da foto inteira. */
  bitmap: ImageBitmap
}

/**
 * O JPG aberto já menor, com pelo menos `scale` do lado da foto inteira (de 0 a 1), sem nunca ocupar a memória dela.
 * `null` quando não dá, ou não vale a pena: quem chama abre a foto pelo caminho comum, que também dá os erros.
 */
export async function decodeSmaller(file: Blob, scale: number | ((size: Dimensions) => number)): Promise<SmallerPhoto | null> {
  try {
    if ((await detectFileKind(file)) !== 'jpeg') return null
    const inspection = await inspectImageFile(file)
    if (!inspection.ok) return null
    const { width, height } = inspection.image
    const wanted = typeof scale === 'number' ? scale : scale({ width, height })
    let eighths: number | undefined = CLEAN_EIGHTHS.find((count) => count / 8 >= wanted)
    // Inteira, ela derrubaria a página de um celular fraco: abre no maior tamanho que cabe.
    if (!eighths && width * height > LEAN_PIXELS && isLeanPhone()) eighths = eighthsFor({ width, height }, LEAN_PIXELS)
    if (!eighths || !(await opensSmallerWell())) return null
    const bitmap = await decodeReduced(file, 'jpeg', { width, height }, eighths)
    return bitmap && { bitmap, width, height }
  } catch (error) {
    if (import.meta.env.DEV) console.warn('Foto não aberta menor:', error)
    return null
  }
}

/** O arquivo está inteiro, mas a memória do aparelho não chega para ele. */
export class PhotoTooHeavy extends UserError {}

export interface OpenedPhoto {
  bitmap: ImageBitmap
  /** A foto só abriu reduzida: esta cópia, das medidas do `bitmap`, toma o lugar do arquivo daqui em diante. */
  replacement?: Blob
}

/**
 * Abrir a foto ao escolhê-la. Grande demais para a memória do aparelho, ela abre reduzida, em vez de ser chamada de
 * corrompida; a cópia reduzida substitui o arquivo, para a edição, a prévia e a exportação verem as mesmas medidas.
 */
export async function openPhoto(file: Blob): Promise<OpenedPhoto> {
  const kind = await detectFileKind(file)
  const inspection = kind in IMAGE_TYPES && kind !== 'avif' ? await inspectImageFile(file) : undefined
  const size = inspection?.ok ? inspection.image : undefined
  const reduce = async (): Promise<OpenedPhoto | null> => {
    for (const maxPixels of size ? REDUCED_PIXELS : []) {
      if (!size || size.width * size.height <= maxPixels) continue
      try {
        const bitmap = await decodeReduced(file, kind, size, eighthsFor(size, maxPixels))
        if (!bitmap) return null
        const { canvas, context } = createCanvas(bitmap.width, bitmap.height)
        context.drawImage(bitmap, 0, 0)
        const replacement = await canvas.convertToBlob(kind === 'jpeg' ? { type: 'image/jpeg', quality: REDUCED_QUALITY } : { type: 'image/png' })
        canvas.width = canvas.height = 0
        return { bitmap, replacement }
      } catch (error) {
        if (import.meta.env.DEV) console.warn('Foto não aberta nesta medida:', error)
      }
    }
    return null
  }
  if (size && size.width * size.height > LEAN_PIXELS && isLeanPhone()) {
    const reduced = await reduce()
    if (reduced) return reduced
  }
  try {
    return { bitmap: await decodeImage(file) }
  } catch (error) {
    const reduced = await reduce()
    if (reduced) return reduced
    // O cabeçalho está inteiro e nem reduzida ela abriu: o provável é a memória, e não o arquivo.
    if (size && size.width * size.height > LEAN_PIXELS) throw new PhotoTooHeavy(PHOTO_TOO_HEAVY)
    throw error
  }
}

/** O canvas não pôde ser criado: falta de memória ou imagem grande demais para o aparelho. */
export class CanvasError extends UserError {}

export function createCanvas(width: number, height: number): { canvas: OffscreenCanvas; context: OffscreenCanvasRenderingContext2D } {
  try {
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (context) return { canvas, context }
  } catch {
    // Falha de alocação: a mensagem abaixo.
  }
  throw new CanvasError('Este aparelho não tem memória suficiente para esta imagem. Tente em um computador ou com uma imagem menor.')
}

/** Alguma parte transparente? Lê em faixas, para não copiar a imagem inteira. */
export function hasTransparency(context: OffscreenCanvasRenderingContext2D, width: number, height: number): boolean {
  const rows = 256
  for (let y = 0; y < height; y += rows) {
    const { data } = context.getImageData(0, y, width, Math.min(rows, height - y))
    for (let index = 3; index < data.length; index += 4) if (data[index] !== 255) return true
  }
  return false
}

/** Orientação EXIF do JPG (1 = já em pé). */
function jpegOrientation(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 2
  while (offset + 4 < bytes.length && view.getUint8(offset) === 0xff) {
    const marker = view.getUint8(offset + 1)
    const length = view.getUint16(offset + 2)
    if (marker === 0xda || length < 2) break
    if (marker === 0xe1 && length > 16 && view.getUint32(offset + 4) === 0x45786966) {
      const tiff = offset + 10
      const little = view.getUint16(tiff) === 0x4949
      const ifd = tiff + view.getUint32(tiff + 4, little)
      if (ifd + 2 > bytes.length) return 1
      const count = view.getUint16(ifd, little)
      for (let index = 0; index < count; index += 1) {
        const at = ifd + 2 + index * 12
        if (at + 10 > bytes.length) return 1
        if (view.getUint16(at, little) === 0x0112) return view.getUint16(at + 8, little)
      }
    }
    offset += 2 + length
  }
  return 1
}

/** Espaço de cor do JPG: o PDF desenha bem os de 1 e 3 componentes; CMYK é refeito. */
function jpegComponents(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 2
  while (offset + 9 < bytes.length && view.getUint8(offset) === 0xff) {
    const marker = view.getUint8(offset + 1)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return view.getUint8(offset + 9)
    offset += 2 + view.getUint16(offset + 2)
  }
  return 3
}

const JPEG_QUALITY = 0.92

/** JPG ou PNG que um PDF aceita: o JPG entra com os mesmos pixels, sem os metadados (lugar, data, aparelho); o resto é decodificado e regravado. */
export async function toEmbeddable(blob: Blob): Promise<{ bytes: Uint8Array; type: 'image/jpeg' | 'image/png'; width?: number; height?: number }> {
  const kind = await detectFileKind(blob)
  if (kind === 'jpeg') {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    if (jpegOrientation(bytes) === 1 && jpegComponents(bytes) !== 4) {
      // Estragado, entraria no PDF e só apareceria o defeito ao abri-lo.
      const checked = await decodeImage(blob)
      checked.close()
      return { bytes: stripMetadata(bytes, 'jpeg', 1) ?? bytes, type: 'image/jpeg' }
    }
  }
  const bitmap = await decodeImage(blob)
  try {
    const { canvas, context } = createCanvas(bitmap.width, bitmap.height)
    context.drawImage(bitmap, 0, 0)
    const lossless = kind === 'png' || kind === 'bmp' || kind === 'gif' || kind === 'tiff' || (kind !== 'jpeg' && kind !== 'heic' && hasTransparency(context, bitmap.width, bitmap.height))
    const type = lossless ? 'image/png' : 'image/jpeg'
    const encoded = await canvas.convertToBlob({ type, quality: JPEG_QUALITY })
    canvas.width = canvas.height = 0
    return { bytes: new Uint8Array(await encoded.arrayBuffer()), type }
  } finally {
    bitmap.close()
  }
}
