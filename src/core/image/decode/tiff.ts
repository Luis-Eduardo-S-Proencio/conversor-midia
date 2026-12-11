/**
 * Leitor dos TIFF comuns (os navegadores não os abrem, menos o Safari): tons de cinza, paleta e RGB, de 1 a 16 bits,
 * em faixas ou blocos, sem compressão, LZW, Deflate ou PackBits. O que não lê é recusado com explicação, nunca
 * mostrado errado. O arquivo não é confiável: toda posição é conferida e nada é reservado antes de ver as medidas.
 */
import { UserError } from '../../user-error'
import { TIFF_UNSUPPORTED } from '../messages'

/** TIFF que existe, mas que este leitor não lê (cores de impressão, RAW, outra compressão). */
export class UnsupportedTiffError extends UserError {}

const RAW_PHOTO = 'Este arquivo é uma foto RAW da câmera. Salve uma cópia em JPG, PNG ou TIFF comum.'
const CORRUPT = 'Não foi possível ler a imagem. O arquivo pode estar corrompido.'
const TOO_BIG = 'Esta imagem tem mais pixels do que um navegador consegue abrir.'

/** Descomprime um trecho Deflate (zlib) em até `size` bytes. Vem de fora: o núcleo não depende de biblioteca. */
export type Inflate = (bytes: Uint8Array, size: number) => Uint8Array

export interface TiffImage {
  width: number
  height: number
  /** RGBA de 8 bits, sem pré-multiplicar, já na posição em que a imagem aparece. */
  data: Uint8ClampedArray<ArrayBuffer>
}

const unsupported = () => new UnsupportedTiffError(TIFF_UNSUPPORTED)
const corrupt = () => new UserError(CORRUPT)

const TAG = {
  subfile: 254,
  width: 256,
  height: 257,
  bits: 258,
  compression: 259,
  photometric: 262,
  fillOrder: 266,
  stripOffsets: 273,
  orientation: 274,
  samples: 277,
  rowsPerStrip: 278,
  stripCounts: 279,
  planar: 284,
  predictor: 317,
  colorMap: 320,
  tileWidth: 322,
  tileHeight: 323,
  tileOffsets: 324,
  tileCounts: 325,
  extraSamples: 338,
  sampleFormat: 339,
  dngVersion: 50706,
} as const

const ALL_TAGS: ReadonlySet<number> = new Set(Object.values(TAG))
const PAGE_TAGS: ReadonlySet<number> = new Set([TAG.subfile, TAG.dngVersion])

const MAX_PAGES = 1000
const MAX_ENTRIES = 500
/** Faixas ou blocos de uma imagem: um arquivo com mais que isto não é um TIFF comum. */
const MAX_CHUNKS = 200_000

/** Bytes de cada tipo de campo: só os inteiros interessam. */
const TYPE_BYTES: Record<number, 1 | 2 | 4> = { 1: 1, 3: 2, 4: 4 }

type Directory = Map<number, number[]>

class Reader {
  readonly view: DataView
  readonly little: boolean
  readonly bytes: Uint8Array

  constructor(bytes: Uint8Array) {
    this.bytes = bytes
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    this.little = bytes[0] === 0x49
  }

  u16(offset: number): number {
    if (offset + 2 > this.view.byteLength) throw corrupt()
    return this.view.getUint16(offset, this.little)
  }

  u32(offset: number): number {
    if (offset + 4 > this.view.byteLength) throw corrupt()
    return this.view.getUint32(offset, this.little)
  }

  /** Um diretório: os campos pedidos (só os inteiros contam) e onde está o próximo. */
  directory(start: number, wanted: ReadonlySet<number>): { tags: Directory; next: number } {
    const count = this.u16(start)
    if (count === 0 || count > MAX_ENTRIES) throw corrupt()
    const tags: Directory = new Map()
    for (let index = 0; index < count; index += 1) {
      const entry = start + 2 + index * 12
      const tag = this.u16(entry)
      const size = TYPE_BYTES[this.u16(entry + 2)]
      const length = this.u32(entry + 4)
      if (!wanted.has(tag) || !size || length === 0 || length > MAX_CHUNKS) continue
      const from = size * length <= 4 ? entry + 8 : this.u32(entry + 8)
      if (from + size * length > this.view.byteLength) throw corrupt()
      tags.set(
        tag,
        Array.from({ length }, (_, at) => (size === 1 ? this.view.getUint8(from + at) : size === 2 ? this.u16(from + at * 2) : this.u32(from + at * 4))),
      )
    }
    // Há programas que não gravam o fim da lista no último diretório.
    const tail = start + 2 + count * 12
    return { tags, next: tail + 4 <= this.view.byteLength ? this.u32(tail) : 0 }
  }

  /** Onde começam as páginas, em ordem (sem as miniaturas e máscaras); um diretório que aponta para trás não prende a leitura. */
  pages(): number[] {
    const starts: number[] = []
    const seen = new Set<number>()
    let raw = this.bytes[8] === 0x43 && this.bytes[9] === 0x52
    for (let at = this.u32(4); at !== 0 && !seen.has(at) && seen.size < MAX_PAGES; ) {
      seen.add(at)
      const { tags, next } = this.directory(at, PAGE_TAGS)
      if (tags.has(TAG.dngVersion)) raw = true
      if (((tags.get(TAG.subfile)?.[0] ?? 0) & 0b101) === 0) starts.push(at)
      at = next
    }
    if (seen.size === 0) throw corrupt()
    // Foto RAW (DNG, CR2, NEF...) é um TIFF com a foto de verdade em outro lugar: o que abriria é a miniatura.
    if (raw || starts.length === 0) throw new UnsupportedTiffError(RAW_PHOTO)
    return starts
  }
}

/** Quantas páginas o arquivo tem (só a primeira é usada). */
export function countTiffPages(bytes: Uint8Array): number {
  return new Reader(bytes).pages().length
}

/* Descompressão */

/** LZW do TIFF: códigos de 9 a 12 bits, do mais significativo, que crescem um código antes do limite. */
export function lzwDecode(input: Uint8Array, size: number): Uint8Array {
  // O LZW antigo (anterior à versão 5 do formato) grava os bits ao contrário.
  if (input[0] === 0 && ((input[1] ?? 0) & 1) === 1) throw unsupported()
  const CLEAR = 256
  const END = 257
  const out = new Uint8Array(size)
  const prefix = new Uint16Array(4096)
  const suffix = new Uint8Array(4096)
  const length = new Uint16Array(4096)
  const first = new Uint8Array(4096)
  for (let code = 0; code < 256; code += 1) {
    suffix[code] = first[code] = code
    length[code] = 1
  }
  let next = 258
  let width = 9
  let previous = -1
  let written = 0
  let buffer = 0
  let bits = 0
  let ended = false
  for (const byte of input) {
    buffer = ((buffer << 8) | byte) & 0xffffff
    bits += 8
    // Dois códigos no mesmo byte, quando a largura acabou de diminuir.
    while (bits >= width && written < size && !ended) {
      bits -= width
      const code = (buffer >> bits) & ((1 << width) - 1)
      if (code === END) {
        ended = true
        break
      }
      if (code === CLEAR) {
        next = 258
        width = 9
        previous = -1
        continue
      }
      const known = code < 256 || (code > END && code < next)
      if (previous < 0 ? code >= CLEAR : !known && code !== next) throw corrupt()
      // Código ainda não definido: a sequência anterior mais o primeiro byte dela.
      const head = known ? (first[code] ?? 0) : (first[previous] ?? 0)
      if (previous >= 0 && next < 4096) {
        prefix[next] = previous
        suffix[next] = head
        first[next] = first[previous] ?? 0
        length[next] = (length[previous] ?? 0) + 1
        next += 1
        if (next + 1 >= 1 << width && width < 12) width += 1
      }
      const count = length[code] ?? 0
      for (let cursor = code, at = written + count - 1; at >= written; at -= 1) {
        if (at < size) out[at] = suffix[cursor] ?? 0
        cursor = prefix[cursor] ?? 0
      }
      written = Math.min(size, written + count)
      previous = code
    }
    if (ended || written === size) break
  }
  if (written < size) throw corrupt()
  return out
}

export function packBitsDecode(input: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size)
  let written = 0
  for (let at = 0; at < input.length && written < size; ) {
    const head = input[at] ?? 0
    at += 1
    if (head === 128) continue
    if (head < 128) {
      const run = input.subarray(at, Math.min(at + head + 1, at + size - written))
      out.set(run, written)
      written += run.length
      at += head + 1
    } else {
      const count = Math.min(257 - head, size - written)
      out.fill(input[at] ?? 0, written, written + count)
      written += count
      at += 1
    }
  }
  if (written < size) throw corrupt()
  return out
}

/* Pixels */

interface Layout {
  width: number
  height: number
  /** Bits por amostra: 1, 2, 4, 8 ou 16, iguais em todas. */
  bits: number
  samples: number
  compression: number
  photometric: number
  predictor: number
  /** Cada amostra num plano próprio (todas as R, depois todas as G...). */
  separate: boolean
  colorMap: readonly number[] | undefined
  /** Amostra da transparência (-1: sem) e se as cores já vêm multiplicadas por ela. */
  alpha: number
  premultiplied: boolean
  chunkWidth: number
  chunkHeight: number
  across: number
  down: number
  tiled: boolean
  offsets: readonly number[]
  counts: readonly number[]
}

const COLOR_SAMPLES: Record<number, number> = { 0: 1, 1: 1, 2: 3, 3: 1 }
const COMPRESSIONS = new Set([1, 5, 8, 32773, 32946])
const DEFLATE = new Set([8, 32946])

function layoutOf(tags: Directory, maxPixels: number): Layout {
  const one = (tag: number, fallback: number) => tags.get(tag)?.[0] ?? fallback
  const width = one(TAG.width, 0)
  const height = one(TAG.height, 0)
  if (width < 1 || height < 1) throw corrupt()
  if (width * height > maxPixels) throw new UserError(TOO_BIG)

  const samples = one(TAG.samples, 1)
  const bitsList = tags.get(TAG.bits) ?? [1]
  const bits = bitsList[0] ?? 1
  const photometric = one(TAG.photometric, -1)
  const colors = COLOR_SAMPLES[photometric]
  const compression = one(TAG.compression, 1)
  const predictor = one(TAG.predictor, 1)
  const formats = tags.get(TAG.sampleFormat) ?? [1]
  if (
    colors === undefined ||
    samples < colors ||
    samples > 8 ||
    bitsList.some((value) => value !== bits) ||
    ![1, 2, 4, 8, 16].includes(bits) ||
    (bits < 8 && samples > 1) ||
    (photometric === 3 && bits > 8) ||
    formats.some((value) => value !== 1 && value !== 4) ||
    !COMPRESSIONS.has(compression) ||
    (predictor !== 1 && predictor !== 2) ||
    (predictor === 2 && bits < 8) ||
    one(TAG.fillOrder, 1) !== 1
  ) {
    throw unsupported()
  }

  const tiled = tags.has(TAG.tileOffsets)
  const chunkWidth = tiled ? one(TAG.tileWidth, 0) : width
  const chunkHeight = tiled ? one(TAG.tileHeight, 0) : Math.min(height, one(TAG.rowsPerStrip, height))
  if (chunkWidth < 1 || chunkHeight < 1 || chunkWidth * chunkHeight > maxPixels) throw corrupt()
  const across = Math.ceil(width / chunkWidth)
  const down = Math.ceil(height / chunkHeight)
  const separate = one(TAG.planar, 1) === 2 && samples > 1
  const chunks = across * down * (separate ? samples : 1)
  const offsets = tags.get(tiled ? TAG.tileOffsets : TAG.stripOffsets) ?? []
  const counts = tags.get(tiled ? TAG.tileCounts : TAG.stripCounts) ?? []
  if (chunks > MAX_CHUNKS || offsets.length < chunks || (counts.length < chunks && compression !== 1)) throw corrupt()

  const extra = tags.get(TAG.extraSamples)?.[0] ?? 0
  const alpha = samples > colors && (extra === 1 || extra === 2) ? colors : -1
  const colorMap = tags.get(TAG.colorMap)
  if (photometric === 3 && (colorMap?.length ?? 0) < 3 << bits) throw corrupt()
  return { width, height, bits, samples, compression, photometric, predictor, separate, colorMap, alpha, premultiplied: extra === 1, chunkWidth, chunkHeight, across, down, tiled, offsets, counts }
}

/** Uma faixa ou um bloco já descomprimido, com as diferenças do preditor somadas. */
function readChunk(reader: Reader, layout: Layout, index: number, rows: number, inflate: Inflate): Uint8Array {
  const perPixel = layout.separate ? 1 : layout.samples
  const rowBytes = Math.ceil((layout.chunkWidth * perPixel * layout.bits) / 8)
  const size = rowBytes * rows
  const offset = layout.offsets[index] ?? 0
  const { compression, bits } = layout
  // Sem compressão, o tamanho vem das medidas (há programas que gravam o campo errado).
  const end = offset + (compression === 1 ? size : (layout.counts[index] ?? 0))
  if (end > reader.bytes.length) throw corrupt()
  const raw = reader.bytes.subarray(offset, end)
  let data: Uint8Array
  if (compression === 1) data = layout.predictor === 2 ? raw.slice() : raw
  else if (compression === 5) data = lzwDecode(raw, size)
  else if (DEFLATE.has(compression)) {
    try {
      data = inflate(raw, size)
    } catch {
      throw corrupt()
    }
    if (data.length < size) throw corrupt()
  } else data = packBitsDecode(raw, size)

  if (layout.predictor === 2) {
    if (bits === 8) {
      for (let row = 0; row < rows; row += 1) {
        for (let at = row * rowBytes + perPixel; at < (row + 1) * rowBytes; at += 1) data[at] = (data[at] ?? 0) + (data[at - perPixel] ?? 0)
      }
    } else {
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
      for (let row = 0; row < rows; row += 1) {
        for (let at = row * rowBytes + perPixel * 2; at + 1 < (row + 1) * rowBytes; at += 2) {
          view.setUint16(at, (view.getUint16(at, reader.little) + view.getUint16(at - perPixel * 2, reader.little)) & 0xffff, reader.little)
        }
      }
    }
  }
  return data
}

/** A amostra `index` de uma linha, de 0 a 255 (a paleta usa o número dela como está). */
function sampleReader(layout: Layout, little: boolean): (data: Uint8Array, row: number, index: number) => number {
  const { bits } = layout
  if (bits === 8) return (data, row, index) => data[row + index] ?? 0
  if (bits === 16) return little ? (data, row, index) => data[row + index * 2 + 1] ?? 0 : (data, row, index) => data[row + index * 2] ?? 0
  const mask = (1 << bits) - 1
  const scale = layout.photometric === 3 ? 1 : 255 / mask
  return (data, row, index) => {
    const at = index * bits
    return (((data[row + (at >> 3)] ?? 0) >> (8 - bits - (at & 7))) & mask) * scale
  }
}

/** Orientação do EXIF (1 a 8): onde cada pixel gravado aparece. */
function upright(image: TiffImage, orientation: number): TiffImage {
  if (orientation < 2 || orientation > 8) return image
  const turned = orientation >= 5
  const { width, height } = image
  const [outWidth, outHeight] = turned ? [height, width] : [width, height]
  const source = new Uint32Array(image.data.buffer)
  const target = new Uint32Array(source.length)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const left = orientation === 2 || orientation === 3 || orientation === 7 || orientation === 8
      const top = orientation === 3 || orientation === 4 || orientation === 6 || orientation === 7
      const outX = turned ? (top ? height - 1 - y : y) : left ? width - 1 - x : x
      const outY = turned ? (left ? width - 1 - x : x) : top ? height - 1 - y : y
      target[outY * outWidth + outX] = source[y * width + x] ?? 0
    }
  }
  return { width: outWidth, height: outHeight, data: new Uint8ClampedArray(target.buffer) }
}

/** A primeira página do TIFF. Lança `UnsupportedTiffError` para o que este leitor não lê. */
export function decodeTiff(bytes: Uint8Array, { inflate, maxPixels }: { inflate: Inflate; maxPixels: number }): TiffImage {
  const reader = new Reader(bytes)
  const { tags } = reader.directory(reader.pages()[0] ?? 0, ALL_TAGS)
  const layout = layoutOf(tags, maxPixels)
  const { width, height, samples, photometric, separate, colorMap, alpha, chunkWidth, chunkHeight, across, down } = layout
  const data = new Uint8ClampedArray(width * height * 4)
  const sample = sampleReader(layout, reader.little)
  const planes = separate ? samples : 1
  const perPixel = separate ? 1 : samples
  const rowBytes = Math.ceil((chunkWidth * perPixel * layout.bits) / 8)
  const colors = COLOR_SAMPLES[photometric] ?? 1
  // A paleta guarda 16 bits por cor, mas alguns programas gravam só 8.
  const entries = (colorMap?.length ?? 0) / 3
  const shift = colorMap?.some((value) => value > 255) ? 8 : 0

  for (let plane = 0; plane < planes; plane += 1) {
    if (plane >= colors && plane !== alpha) continue
    for (let chunkY = 0; chunkY < down; chunkY += 1) {
      const top = chunkY * chunkHeight
      const visibleRows = Math.min(chunkHeight, height - top)
      for (let chunkX = 0; chunkX < across; chunkX += 1) {
        const left = chunkX * chunkWidth
        const visible = Math.min(chunkWidth, width - left)
        // O bloco é gravado inteiro mesmo quando passa da borda; a última faixa, só até ela.
        const chunk = readChunk(reader, layout, (plane * down + chunkY) * across + chunkX, layout.tiled ? chunkHeight : visibleRows, inflate)
        for (let y = 0; y < visibleRows; y += 1) {
          const row = y * rowBytes
          let to = ((top + y) * width + left) * 4
          for (let x = 0; x < visible; x += 1, to += 4) {
            if (separate) {
              const value = sample(chunk, row, x)
              if (plane === alpha) data[to + 3] = value
              else if (colors === 3) data[to + plane] = value
              else data[to] = data[to + 1] = data[to + 2] = photometric === 0 ? 255 - value : value
              if (alpha < 0) data[to + 3] = 255
              continue
            }
            const at = x * samples
            if (colors === 3) {
              data[to] = sample(chunk, row, at)
              data[to + 1] = sample(chunk, row, at + 1)
              data[to + 2] = sample(chunk, row, at + 2)
            } else if (photometric === 3 && colorMap) {
              const entry = sample(chunk, row, at)
              data[to] = (colorMap[entry] ?? 0) >> shift
              data[to + 1] = (colorMap[entry + entries] ?? 0) >> shift
              data[to + 2] = (colorMap[entry + entries * 2] ?? 0) >> shift
            } else {
              const value = sample(chunk, row, at)
              data[to] = data[to + 1] = data[to + 2] = photometric === 0 ? 255 - value : value
            }
            data[to + 3] = alpha < 0 ? 255 : sample(chunk, row, at + alpha)
          }
        }
      }
    }
  }
  if (alpha >= 0 && layout.premultiplied) {
    for (let at = 0; at < data.length; at += 4) {
      const share = (data[at + 3] ?? 0) / 255
      if (share === 0 || share === 1) continue
      for (let channel = 0; channel < 3; channel += 1) data[at + channel] = (data[at + channel] ?? 0) / share
    }
  }
  return upright({ width, height, data }, tags.get(TAG.orientation)?.[0] ?? 1)
}
