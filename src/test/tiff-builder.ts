/**
 * Monta TIFFs de teste, sem passar pelo codificador nem pelo leitor do app: ordem dos bytes, faixas ou blocos,
 * canais, compressão e preditor à escolha.
 */
import { zlibSync } from 'fflate'

export interface TiffRecipe {
  width: number
  height: number
  /** Valor da amostra `channel` no pixel (na escala dos bits pedidos). */
  sample: (x: number, y: number, channel: number) => number
  channels?: number
  bits?: 1 | 4 | 8 | 16
  photometric?: number
  compression?: 1 | 5 | 8 | 32773 | number
  predictor?: 1 | 2
  big?: boolean
  planar?: 1 | 2
  rowsPerStrip?: number
  tile?: { width: number; height: number }
  orientation?: number
  extraSamples?: number[]
  colorMap?: number[]
  /** Outros campos: [número, tipo, valor]. */
  extra?: Array<[tag: number, type: 3 | 4, value: number]>
  /** Páginas (todas iguais); as que estiverem em `thumbnails` são marcadas como miniatura. */
  pages?: number
  thumbnails?: number[]
}

/** LZW do TIFF, direto do texto da especificação: tabela num mapa, códigos do bit mais significativo. */
export function lzwEncode(input: Uint8Array): Uint8Array {
  const out: number[] = []
  let buffer = 0
  let bits = 0
  let width = 9
  let next = 258
  let table = new Map<string, number>()
  const emit = (code: number) => {
    buffer = (buffer << width) | code
    bits += width
    while (bits >= 8) {
      bits -= 8
      out.push((buffer >> bits) & 0xff)
    }
    buffer &= (1 << bits) - 1
  }
  const codeOf = (key: string) => (key.length === 1 ? key.charCodeAt(0) : (table.get(key) ?? -1))
  emit(256)
  let current = ''
  for (const byte of input) {
    const longer = current + String.fromCharCode(byte)
    if (codeOf(longer) >= 0) {
      current = longer
      continue
    }
    emit(codeOf(current))
    table.set(longer, next)
    next += 1
    if (next === 4094) {
      emit(256)
      table = new Map()
      next = 258
      width = 9
    } else if (next === 1 << width) width += 1
    current = String.fromCharCode(byte)
  }
  if (current) {
    emit(codeOf(current))
    next += 1
    if (next === 1 << width && width < 12) width += 1
  }
  emit(257)
  if (bits > 0) out.push((buffer << (8 - bits)) & 0xff)
  return Uint8Array.from(out)
}

function packBits(input: Uint8Array): Uint8Array {
  const out: number[] = []
  for (let at = 0; at < input.length; ) {
    let run = 1
    while (run < 128 && input[at + run] === input[at]) run += 1
    if (run > 1) {
      out.push(257 - run, input[at] ?? 0)
      at += run
      continue
    }
    const literal: number[] = []
    while (at < input.length && literal.length < 128 && input[at] !== input[at + 1]) {
      literal.push(input[at] ?? 0)
      at += 1
    }
    if (literal.length === 0) literal.push(input[at++] ?? 0)
    out.push(literal.length - 1, ...literal)
  }
  return Uint8Array.from(out)
}

const compress = (bytes: Uint8Array, compression: number): Uint8Array => (compression === 5 ? lzwEncode(bytes) : compression === 8 || compression === 32946 ? zlibSync(bytes) : compression === 32773 ? packBits(bytes) : bytes)

export function buildTiff(recipe: TiffRecipe): Uint8Array<ArrayBuffer> {
  const { width, height, sample, channels = 3, bits = 8, photometric = channels >= 3 ? 2 : 1, compression = 1, predictor = 1, big = false, planar = 1, rowsPerStrip = height, tile, orientation, extraSamples, colorMap, extra = [], pages = 1, thumbnails = [] } = recipe
  const perPixel = planar === 2 ? 1 : channels
  const chunkWidth = tile?.width ?? width
  const chunkHeight = tile?.height ?? rowsPerStrip
  const chunks: Uint8Array[] = []
  for (let plane = 0; plane < (planar === 2 ? channels : 1); plane += 1) {
    for (let top = 0; top < height; top += chunkHeight) {
      for (let left = 0; left < width; left += chunkWidth) {
        const rows = tile ? chunkHeight : Math.min(chunkHeight, height - top)
        const rowBytes = Math.ceil((chunkWidth * perPixel * bits) / 8)
        const raw = new Uint8Array(rowBytes * rows)
        const view = new DataView(raw.buffer)
        for (let y = 0; y < rows; y += 1) {
          const previous = Array.from({ length: perPixel }, () => 0)
          for (let x = 0; x < chunkWidth; x += 1) {
            for (let channel = 0; channel < perPixel; channel += 1) {
              const inside = left + x < width && top + y < height
              const value = inside ? sample(left + x, top + y, planar === 2 ? plane : channel) : 0
              const limit = 2 ** bits
              const stored = predictor === 2 ? (value - (previous[channel] ?? 0) + limit) % limit : value
              previous[channel] = value
              const index = x * perPixel + channel
              if (bits === 16) view.setUint16(y * rowBytes + index * 2, stored, !big)
              else if (bits === 8) raw[y * rowBytes + index] = stored
              else {
                const at = y * rowBytes + ((index * bits) >> 3)
                raw[at] = (raw[at] ?? 0) | (stored << (8 - bits - ((index * bits) & 7)))
              }
            }
          }
        }
        chunks.push(compress(raw, compression))
      }
    }
  }

  const parts: Uint8Array[] = []
  let length = 8
  const add = (bytes: Uint8Array) => {
    const at = length
    parts.push(bytes)
    length += bytes.length
    if (length % 2 === 1) {
      parts.push(new Uint8Array(1))
      length += 1
    }
    return at
  }
  const numbers = (values: readonly number[], size: 2 | 4) => {
    const bytes = new Uint8Array(values.length * size)
    const view = new DataView(bytes.buffer)
    for (const [index, value] of values.entries()) {
      if (size === 2) view.setUint16(index * 2, value, !big)
      else view.setUint32(index * 4, value, !big)
    }
    return bytes
  }

  const head = new Uint8Array(8)
  const headView = new DataView(head.buffer)
  head.set(big ? [0x4d, 0x4d, 0, 42] : [0x49, 0x49, 42, 0])
  let pointer: { view: DataView; at: number } = { view: headView, at: 4 }
  for (let page = 0; page < pages; page += 1) {
    const offsets = chunks.map(add)
    const fields: Array<[tag: number, type: 3 | 4, values: number[]]> = [
      ...(thumbnails.includes(page) ? ([[254, 4, [1]]] as Array<[number, 3 | 4, number[]]>) : []),
      [256, 4, [width]],
      [257, 4, [height]],
      [258, 3, Array.from({ length: channels }, () => bits)],
      [259, 3, [compression]],
      [262, 3, [photometric]],
      ...(tile ? [] : ([[273, 4, offsets]] as Array<[number, 3 | 4, number[]]>)),
      ...(orientation ? ([[274, 3, [orientation]]] as Array<[number, 3 | 4, number[]]>) : []),
      [277, 3, [channels]],
      ...(tile ? [] : ([[278, 4, [rowsPerStrip]], [279, 4, chunks.map((chunk) => chunk.length)]] as Array<[number, 3 | 4, number[]]>)),
      [284, 3, [planar]],
      ...(predictor === 2 ? ([[317, 3, [2]]] as Array<[number, 3 | 4, number[]]>) : []),
      ...(colorMap ? ([[320, 3, colorMap]] as Array<[number, 3 | 4, number[]]>) : []),
      ...(tile ? ([[322, 3, [tile.width]], [323, 3, [tile.height]], [324, 4, offsets], [325, 4, chunks.map((chunk) => chunk.length)]] as Array<[number, 3 | 4, number[]]>) : []),
      ...(extraSamples ? ([[338, 3, extraSamples]] as Array<[number, 3 | 4, number[]]>) : []),
      ...extra.map(([tag, type, value]): [number, 3 | 4, number[]] => [tag, type, [value]]),
    ]
    const sorted = fields.toSorted((a, b) => a[0] - b[0])
    const placed = sorted.map(([tag, type, values]) => {
      const bytes = numbers(values, type === 3 ? 2 : 4)
      return { tag, type, count: values.length, bytes, at: bytes.length > 4 ? add(bytes) : -1 }
    })
    const directory = new Uint8Array(2 + placed.length * 12 + 4)
    const view = new DataView(directory.buffer)
    view.setUint16(0, placed.length, !big)
    for (const [index, field] of placed.entries()) {
      const entry = 2 + index * 12
      view.setUint16(entry, field.tag, !big)
      view.setUint16(entry + 2, field.type, !big)
      view.setUint32(entry + 4, field.count, !big)
      if (field.at >= 0) view.setUint32(entry + 8, field.at, !big)
      else directory.set(field.bytes, entry + 8)
    }
    pointer.view.setUint32(pointer.at, add(directory), !big)
    pointer = { view, at: 2 + placed.length * 12 }
  }

  const out = new Uint8Array(length)
  out.set(head)
  let at = 8
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}
