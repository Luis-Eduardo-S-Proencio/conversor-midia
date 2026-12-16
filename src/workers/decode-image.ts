/**
 * Decodificar qualquer imagem que o site abre, dentro de um Worker. JPG, PNG, WEBP, GIF, BMP e AVIF pelo próprio
 * navegador; HEIC pela libheif (WebAssembly), baixada só quando aparece uma foto HEIC que o navegador não abre; TIFF
 * pelo leitor próprio.
 */
import heifWasmUrl from 'libheif-js/libheif-wasm/libheif.wasm?url'
import { detectFileKind } from '../core/file-kind'
import { countTiffPages, decodeTiff, type Inflate } from '../core/image/decode/tiff'
import { stripMetadata } from '../core/image/exif'
import { IMAGE_LIMITS } from '../core/image/inspect'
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

async function decodeHeic(file: Blob): Promise<ImageBitmap> {
  const [{ default: createHeif }, response] = await Promise.all([import('libheif-js/libheif-wasm/libheif.js'), fetch(heifWasmUrl)])
  if (!response.ok) throw new UserError('Não foi possível baixar o leitor de fotos HEIC. Verifique a conexão com a internet e tente novamente.')
  const heif = (await createHeif({ wasmBinary: await response.arrayBuffer() })) as HeifModule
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

async function decodeNatively(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch (error) {
    // Navegadores que não conhecem o valor "from-image" recusam a opção com TypeError (o padrão também respeita a
    // orientação EXIF).
    if (!(error instanceof TypeError)) throw error
    return createImageBitmap(file)
  }
}

/** A imagem decodificada, na posição em que aparece (orientação EXIF aplicada). Quem recebe a fecha. */
export async function decodeImage(file: Blob): Promise<ImageBitmap> {
  try {
    return await decodeNatively(file)
  } catch {
    // HEIC e TIFF, que só alguns navegadores leem, seguem abaixo.
  }
  const kind = await detectFileKind(file)
  if (kind === 'heic') return decodeHeic(file)
  if (kind === 'tiff') return decodeTiffFile(file)
  throw new UserError(UNREADABLE)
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
