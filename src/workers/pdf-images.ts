/** Dos pixels de uma figura do PDF ao arquivo dela dentro do Word: PNG ou JPG, o que ficar melhor. */
import type { PlacedImage } from '../core/document/page-content'
import { planPng } from '../core/image/encode/png'
import type { PixelSource } from '../core/image/encode/pixels'
import type { PdfImageData } from './pdf-source'
import { encodePngStream } from './png-stream'

/** Tipos de pixel do pdf.js. */
const GRAYSCALE_1BPP = 1
const RGB_24BPP = 2

const JPEG_QUALITY = 0.9
/** Até aqui vale comparar os dois formatos; acima, o PNG levaria segundos. */
const COMPARE_PIXELS = 2_000_000

interface Pixels {
  width: number
  height: number
  rgba: Uint8ClampedArray<ArrayBuffer>
}

/** Pixels do pdf.js em RGBA. Na máscara, o bit 0 é pintado com a cor e o bit 1 fica transparente. */
function toRgba({ width, height, data, kind }: PdfImageData, maskColor: string | undefined): Pixels {
  const rgba = new Uint8ClampedArray(width * height * 4)
  const [red = 0, green = 0, blue = 0] = maskColor ? [0, 2, 4].map((at) => Number.parseInt(maskColor.slice(at, at + 2), 16)) : []
  const rowBytes = (width + 7) >> 3
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x
      const at = pixel * 4
      if (maskColor !== undefined || kind === GRAYSCALE_1BPP) {
        const bit = ((data[y * rowBytes + (x >> 3)] ?? 0) >> (7 - (x & 7))) & 1
        const gray = bit * 255
        rgba[at] = maskColor === undefined ? gray : red
        rgba[at + 1] = maskColor === undefined ? gray : green
        rgba[at + 2] = maskColor === undefined ? gray : blue
        rgba[at + 3] = maskColor === undefined ? 255 : 255 - gray
        continue
      }
      const from = pixel * (kind === RGB_24BPP ? 3 : 4)
      rgba[at] = data[from] ?? 0
      rgba[at + 1] = data[from + 1] ?? 0
      rgba[at + 2] = data[from + 2] ?? 0
      rgba[at + 3] = kind === RGB_24BPP ? 255 : (data[from + 3] ?? 255)
    }
  }
  return { width, height, rgba }
}

/** Gira e espelha os pixels como a figura aparece na página. */
export function orientPixels(source: Pixels, { quarterTurns, mirrored }: Pick<PlacedImage, 'quarterTurns' | 'mirrored'>): Pixels {
  if (quarterTurns === 0 && !mirrored) return source
  const turned = quarterTurns % 2 === 1
  const width = turned ? source.height : source.width
  const height = turned ? source.width : source.height
  const from = new Uint32Array(source.rgba.buffer)
  const rgba = new Uint8ClampedArray(source.rgba.length)
  const to = new Uint32Array(rgba.buffer)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = mirrored ? width - 1 - x : x
      const [sx, sy] =
        quarterTurns === 0 ? [px, y] : quarterTurns === 1 ? [y, source.height - 1 - px] : quarterTurns === 2 ? [source.width - 1 - px, source.height - 1 - y] : [source.width - 1 - y, px]
      to[y * width + x] = from[sy * source.width + sx] ?? 0
    }
  }
  return { width, height, rgba }
}

const pixelSource = ({ width, height, rgba }: Pixels): PixelSource => ({ width, height, readRows: (y, rows) => rgba.subarray(y * width * 4, (y + rows) * width * 4) })

/** JPG pelo canvas do navegador; `null` onde o Worker não tem canvas. */
async function encodeJpeg({ width, height, rgba }: Pixels): Promise<Blob | null> {
  if (typeof OffscreenCanvas === 'undefined') return null
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) return null
  context.putImageData(new ImageData(rgba, width, height), 0, 0)
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY })
  canvas.width = canvas.height = 0
  return blob.type === 'image/jpeg' ? blob : null
}

/** Foto em JPG; desenho de poucas cores ou com transparência em PNG, sem perder nada. */
async function encodePixels(pixels: Pixels): Promise<Blob> {
  const source = pixelSource(pixels)
  const plan = planPng(source)
  if (plan.colorType !== 'rgb') return encodePngStream(source, {}, plan)
  const jpeg = await encodeJpeg(pixels)
  if (!jpeg) return encodePngStream(source, {}, plan)
  if (pixels.width * pixels.height > COMPARE_PIXELS) return jpeg
  const png = await encodePngStream(source, {}, plan)
  return png.size <= jpeg.size * 1.3 ? png : jpeg
}

/** Resumo dos bytes, para reconhecer a mesma figura repetida (logotipo em toda página). */
function fingerprint(bytes: ArrayLike<number>): string {
  let a = 0x811c9dc5
  let b = 0x1b873593
  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes[index] ?? 0
    a = Math.imul(a ^ byte, 0x01000193)
    b = Math.imul(b ^ byte, 0x85ebca6b) + 1
  }
  return `${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}-${bytes.length}`
}

/** Figuras do documento, sem repetir: a mesma imagem na mesma posição vira um arquivo só. */
export class MediaStore {
  private readonly blobs = new Map<string, Blob>()
  private readonly sizes = new Map<string, { width: number; height: number }>()

  /** Guarda a figura e devolve o identificador dela. */
  async add(image: PdfImageData, placed: Pick<PlacedImage, 'quarterTurns' | 'mirrored' | 'maskColor'>): Promise<string> {
    const key = `${fingerprint(image.data)}-${image.width}x${image.height}-${placed.quarterTurns}${placed.mirrored ? 'm' : ''}${placed.maskColor ?? ''}`
    this.sizes.set(key, { width: image.width, height: image.height })
    if (!this.blobs.has(key)) this.blobs.set(key, await encodePixels(orientPixels(toRgba(image, placed.maskColor), placed)))
    return key
  }

  /** Guarda um desenho pronto. O mesmo desenho em várias páginas (o fundo dos slides, um logotipo) entra uma vez. */
  async addDrawing(blob: Blob): Promise<string> {
    const key = `desenho-${fingerprint(new Uint8Array(await blob.arrayBuffer()))}`
    this.blobs.set(key, blob)
    return key
  }

  /** Medidas da figura em pixels. */
  size(key: string): { width: number; height: number } | undefined {
    return this.sizes.get(key)
  }

  get(key: string): Blob | undefined {
    return this.blobs.get(key)
  }
}
