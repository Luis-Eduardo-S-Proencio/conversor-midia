/** Metadados de fotos: ler o EXIF (JPG, PNG, WEBP, HEIC, TIFF) e tirar tudo sem mexer nos pixels (JPG, PNG, WEBP). */
import { readAscii, readU16BE, readU32BE, readU32LE } from './bytes'

export interface MetadataEntry {
  label: string
  value: string
  /** Revela onde a pessoa estava ou quem é. */
  sensitive?: boolean
}

const TAGS: Record<number, string> = {
  0x010e: 'Descrição', 0x010f: 'Marca da câmera', 0x0110: 'Modelo da câmera', 0x0112: 'Orientação', 0x0131: 'Programa', 0x0132: 'Alterada em', 0x013b: 'Autor', 0x8298: 'Direitos autorais',
  0x829a: 'Exposição', 0x829d: 'Abertura', 0x8827: 'ISO', 0x9003: 'Tirada em', 0x9004: 'Digitalizada em', 0x9204: 'Compensação', 0x9209: 'Flash', 0x920a: 'Distância focal', 0x9286: 'Comentário',
  0xa002: 'Largura', 0xa003: 'Altura', 0xa405: 'Distância focal (35 mm)', 0xa430: 'Dono da câmera', 0xa431: 'Número de série da câmera', 0xa433: 'Marca da lente', 0xa434: 'Lente', 0xa435: 'Número de série da lente', 0x9c9b: 'Título', 0x9c9c: 'Comentário', 0x9c9d: 'Autor', 0x9c9e: 'Palavras-chave', 0x9c9f: 'Assunto',
}
const SENSITIVE = new Set([0x013b, 0x8298, 0xa430, 0xa431, 0xa435, 0x9c9d, 0x9003, 0x9004, 0x0132])
const ORIENTATIONS = ['', 'Normal', 'Espelhada', 'De cabeça para baixo', 'Espelhada na vertical', 'Espelhada e girada', 'Girada 90° à direita', 'Espelhada e girada', 'Girada 90° à esquerda']

type Value = string | number[]

function readIfd(view: DataView, start: number, little: boolean): Map<number, Value> {
  const tags = new Map<number, Value>()
  if (start + 2 > view.byteLength) return tags
  const count = Math.min(500, view.getUint16(start, little))
  const sizes = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]
  for (let index = 0; index < count; index += 1) {
    const at = start + 2 + index * 12
    if (at + 12 > view.byteLength) break
    const tag = view.getUint16(at, little)
    const type = view.getUint16(at + 2, little)
    const length = view.getUint32(at + 4, little)
    const bytes = (sizes[type] ?? 0) * length
    if (bytes === 0 || bytes > 64 * 1024) continue
    const offset = bytes <= 4 ? at + 8 : view.getUint32(at + 8, little)
    if (offset + bytes > view.byteLength) continue
    if (type === 2 || type === 7 || (type === 1 && tag >= 0x9c9b && tag <= 0x9c9f)) {
      const raw = new Uint8Array(view.buffer, view.byteOffset + offset, bytes)
      const text = tag >= 0x9c9b && tag <= 0x9c9f ? new TextDecoder('utf-16le').decode(raw) : new TextDecoder().decode(tag === 0x9286 ? raw.subarray(8) : raw)
      tags.set(tag, text.replace(/\0+/g, ' ').trim())
      continue
    }
    const numbers: number[] = []
    for (let item = 0; item < Math.min(length, 32); item += 1) {
      const place = offset + item * (sizes[type] ?? 1)
      if (type === 1) numbers.push(view.getUint8(place))
      else if (type === 3) numbers.push(view.getUint16(place, little))
      else if (type === 4) numbers.push(view.getUint32(place, little))
      else if (type === 5) numbers.push(view.getUint32(place, little) / Math.max(1, view.getUint32(place + 4, little)))
      else if (type === 9) numbers.push(view.getInt32(place, little))
      else if (type === 10) numbers.push(view.getInt32(place, little) / (view.getInt32(place + 4, little) || 1))
    }
    tags.set(tag, numbers)
  }
  return tags
}

const first = (value: Value | undefined): number | undefined => (Array.isArray(value) ? value[0] : undefined)
const decimal = (value: number, digits = 1) => value.toLocaleString('pt-BR', { maximumFractionDigits: digits })

function describe(tag: number, value: Value): string {
  if (typeof value === 'string') {
    const date = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2})/.exec(value)
    return date ? `${date[3]}/${date[2]}/${date[1]} ${date[4]}` : value
  }
  const [number = 0] = value
  switch (tag) {
    case 0x0112:
      return ORIENTATIONS[number] ?? String(number)
    case 0x829a:
      return number >= 1 ? `${decimal(number)} s` : `1/${Math.round(1 / number)} s`
    case 0x829d:
      return `f/${decimal(number)}`
    case 0x920a:
      return `${decimal(number)} mm`
    case 0xa405:
      return `${number} mm`
    case 0x9209:
      return (number & 1) === 1 ? 'Disparou' : 'Não disparou'
    case 0x9204:
      return `${decimal(number, 2)} EV`
    case 0xa002:
    case 0xa003:
      return `${number} px`
    default:
      return value.map((item) => decimal(item, 2)).join(', ')
  }
}

export interface GpsPosition {
  latitude: number
  longitude: number
}

function gps(tags: Map<number, Value>): GpsPosition | null {
  const degrees = (value: Value | undefined) => (Array.isArray(value) && value.length >= 3 ? (value[0] ?? 0) + (value[1] ?? 0) / 60 + (value[2] ?? 0) / 3600 : null)
  const latitude = degrees(tags.get(2))
  const longitude = degrees(tags.get(4))
  if (latitude === null || longitude === null || (latitude === 0 && longitude === 0)) return null
  return { latitude: tags.get(1) === 'S' ? -latitude : latitude, longitude: tags.get(3) === 'W' ? -longitude : longitude }
}

export interface PhotoMetadata {
  entries: MetadataEntry[]
  position: GpsPosition | null
  /** Outros blocos de dados no arquivo (XMP, IPTC, comentários). */
  blocks: string[]
}

function readTiff(tiff: Uint8Array): { entries: MetadataEntry[]; position: GpsPosition | null } {
  const entries: MetadataEntry[] = []
  const order = readAscii(tiff, 0, 2)
  if (order !== 'II' && order !== 'MM') return { entries, position: null }
  const little = order === 'II'
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength)
  const main = readIfd(view, view.getUint32(4, little), little)
  const exifAt = first(main.get(0x8769))
  const gpsAt = first(main.get(0x8825))
  const all = new Map([...main, ...(exifAt === undefined ? [] : readIfd(view, exifAt, little))])
  for (const [tag, value] of all) {
    const label = TAGS[tag]
    const text = label ? describe(tag, value) : ''
    if (label && text.trim() !== '') entries.push({ label, value: text.slice(0, 300), ...(SENSITIVE.has(tag) && { sensitive: true }) })
  }
  const position = gpsAt === undefined ? null : gps(readIfd(view, gpsAt, little))
  return { entries, position }
}

const TIFF_BLOCKS: Record<number, string> = { 700: 'XMP (dados de edição)', 33723: 'IPTC (dados de imprensa)', 34377: 'Dados do Photoshop' }

/** Outros blocos de dados no primeiro diretório do TIFF (podem ser grandes: só interessa que existem). */
function tiffBlocks(tiff: Uint8Array): string[] {
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength)
  const little = readAscii(tiff, 0, 2) === 'II'
  const start = view.getUint32(4, little)
  const count = Math.min(500, view.getUint16(start, little))
  return Array.from({ length: count }, (_, index) => TIFF_BLOCKS[view.getUint16(start + 2 + index * 12, little)]).filter((name) => name !== undefined)
}

interface Segment {
  start: number
  end: number
  marker: number
}

/** Segmentos do JPG até o começo da imagem. */
function jpegSegments(bytes: Uint8Array): Segment[] {
  const list: Segment[] = []
  let at = 2
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1] ?? 0
    if (marker === 0xff) {
      at += 1
      continue
    }
    if (marker === 0xda || marker === 0xd9) break
    const end = at + 2 + readU16BE(bytes, at + 2)
    if (end > bytes.length || end <= at + 2) break
    list.push({ start: at, end, marker })
    at = end
  }
  return list
}

/** Onde a imagem principal acaba: depois vêm, nas fotos de celular, outras imagens e até vídeo, com metadados próprios. */
function jpegEnd(bytes: Uint8Array, from: number): number {
  let at = from
  while (at + 1 < bytes.length) {
    const next = bytes[at + 1] ?? 0
    if (bytes[at] !== 0xff || next === 0 || next === 0xff || (next >= 0xd0 && next <= 0xd7)) {
      at += 1
      continue
    }
    if (next === 0xd9) return at + 2
    at += 2 + readU16BE(bytes, at + 2) // cabeçalho de outra varredura (JPG progressivo)
  }
  return bytes.length
}

interface Chunk {
  type: string
  start: number
  end: number
  data: number
}

function pngChunks(bytes: Uint8Array): Chunk[] {
  const list: Chunk[] = []
  let at = 8
  while (at + 12 <= bytes.length) {
    const size = readU32BE(bytes, at)
    const end = at + 12 + size
    if (end > bytes.length) break
    list.push({ type: readAscii(bytes, at + 4, 4), start: at, end, data: at + 8 })
    at = end
  }
  return list
}

function webpChunks(bytes: Uint8Array): Chunk[] {
  const list: Chunk[] = []
  let at = 12
  while (at + 8 <= bytes.length) {
    const size = readU32LE(bytes, at + 4)
    const end = Math.min(bytes.length, at + 8 + size + (size % 2))
    list.push({ type: readAscii(bytes, at, 4), start: at, end, data: at + 8 })
    at = end
  }
  return list
}

/** No HEIC, o bloco EXIF é achado pela marca dele no começo do arquivo. */
function heicExif(bytes: Uint8Array): Uint8Array | null {
  const limit = Math.min(bytes.length - 14, 4 * 1024 * 1024)
  for (let at = 0; at < limit; at += 1) {
    if (bytes[at] === 0x45 && readAscii(bytes, at, 6) === 'Exif\0\0') {
      const order = readAscii(bytes, at + 6, 2)
      if (order === 'II' || order === 'MM') return bytes.subarray(at + 6)
    }
  }
  return null
}

export type MetadataFormat = 'jpeg' | 'png' | 'webp' | 'heic' | 'tiff' | 'other'

export function readMetadata(bytes: Uint8Array, format: MetadataFormat): PhotoMetadata {
  const result: PhotoMetadata = { entries: [], position: null, blocks: [] }
  const tiff = (data: Uint8Array) => {
    try {
      const read = readTiff(data)
      result.entries.push(...read.entries)
      result.position ??= read.position
    } catch {
      result.blocks.push('EXIF danificado')
    }
  }
  if (format === 'jpeg') {
    for (const { start, end, marker } of jpegSegments(bytes)) {
      const head = readAscii(bytes, start + 4, Math.min(40, end - start - 4))
      if (marker === 0xe1 && head.startsWith('Exif\0\0')) tiff(bytes.subarray(start + 10, end))
      else if (marker === 0xe1 && head.startsWith('http://ns.adobe.com')) result.blocks.push('XMP (dados de edição)')
      else if (marker === 0xed) result.blocks.push('IPTC (dados de imprensa e Photoshop)')
      else if (marker === 0xe2 && head.startsWith('MPF')) result.blocks.push('Imagens extras embutidas')
      else if (marker === 0xfe) result.blocks.push('Comentário')
    }
  } else if (format === 'png') {
    for (const chunk of pngChunks(bytes)) {
      if (chunk.type === 'eXIf') tiff(bytes.subarray(chunk.data, chunk.end - 4))
      else if (chunk.type === 'tEXt' || chunk.type === 'iTXt') {
        const text = new TextDecoder(chunk.type === 'tEXt' ? 'latin1' : 'utf-8').decode(bytes.subarray(chunk.data, Math.min(chunk.end - 4, chunk.data + 400)))
        const [key = '', ...rest] = text.split('\0')
        if (key === 'XML:com.adobe.xmp') result.blocks.push('XMP (dados de edição)')
        else result.entries.push({ label: key, value: rest.join(' ').trim().slice(0, 200) })
      } else if (chunk.type === 'zTXt') result.blocks.push('Texto comprimido')
      else if (chunk.type === 'tIME') result.blocks.push('Data de alteração')
    }
  } else if (format === 'webp') {
    for (const chunk of webpChunks(bytes)) {
      if (chunk.type === 'EXIF') {
        const data = bytes.subarray(chunk.data, chunk.end)
        tiff(readAscii(data, 0, 6) === 'Exif\0\0' ? data.subarray(6) : data)
      } else if (chunk.type === 'XMP ') result.blocks.push('XMP (dados de edição)')
    }
  } else if (format === 'heic') {
    const data = heicExif(bytes)
    if (data) tiff(data)
  } else if (format === 'tiff') {
    // O EXIF usa a estrutura do TIFF: no próprio TIFF, é o arquivo inteiro.
    tiff(bytes)
    try {
      result.blocks.push(...tiffBlocks(bytes))
    } catch {
      result.blocks.push('EXIF danificado')
    }
  }
  return result
}

/** EXIF só com a orientação: sem ela, a foto do celular apareceria deitada. */
function orientationSegment(orientation: number): Uint8Array {
  // prettier-ignore
  return new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0])
}

function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** Arquivo sem metadados, com os mesmos pixels (nada é recomprimido); `null` quando o formato não permite. */
export function stripMetadata(bytes: Uint8Array, format: MetadataFormat, orientation: number): Uint8Array<ArrayBuffer> | null {
  if (format === 'jpeg') {
    const parts: Uint8Array[] = [bytes.subarray(0, 2)]
    const segments = jpegSegments(bytes)
    let written = false
    for (const { start, end, marker } of segments) {
      const head = readAscii(bytes, start + 4, 12)
      // Ficam: JFIF, perfil de cor (ICC), Adobe (cores) e os dados da imagem.
      const keep = !((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) || (marker === 0xe2 && head.startsWith('ICC_PROFILE')) || marker === 0xee
      if (!written && marker !== 0xe0) {
        if (orientation > 1) parts.push(orientationSegment(orientation))
        written = true
      }
      if (keep) parts.push(bytes.subarray(start, end))
    }
    const image = segments.at(-1)?.end ?? 2
    parts.push(bytes.subarray(image, jpegEnd(bytes, image)))
    return join(parts)
  }
  if (format === 'png') {
    const drop = new Set(['tEXt', 'iTXt', 'zTXt', 'tIME', 'eXIf'])
    return join([bytes.subarray(0, 8), ...pngChunks(bytes).filter((chunk) => !drop.has(chunk.type)).map((chunk) => bytes.subarray(chunk.start, chunk.end))])
  }
  if (format === 'webp') {
    const kept = webpChunks(bytes).filter((chunk) => chunk.type !== 'EXIF' && chunk.type !== 'XMP ')
    const out = join([bytes.subarray(0, 12), ...kept.map((chunk) => bytes.subarray(chunk.start, chunk.end))])
    new DataView(out.buffer).setUint32(4, out.length - 8, true)
    // O cabeçalho estendido diz que havia EXIF e XMP: os avisos são desligados.
    if (readAscii(out, 12, 4) === 'VP8X') out[20] = (out[20] ?? 0) & ~0x0c
    return out
  }
  return null
}

export function orientationOf(metadata: PhotoMetadata): number {
  const value = metadata.entries.find((entry) => entry.label === 'Orientação')?.value
  return Math.max(1, value === undefined ? 1 : ORIENTATIONS.indexOf(value))
}
