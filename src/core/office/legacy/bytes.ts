/** Leitura de números e textos dos formatos binários do Office: sempre em ordem inversa (little-endian). */
export class Bytes {
  readonly bytes: Uint8Array
  private readonly view: DataView

  constructor(bytes: Uint8Array) {
    this.bytes = bytes
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }

  get length(): number {
    return this.bytes.length
  }

  u8 = (at: number): number => this.view.getUint8(at)
  i8 = (at: number): number => this.view.getInt8(at)
  u16 = (at: number): number => this.view.getUint16(at, true)
  i16 = (at: number): number => this.view.getInt16(at, true)
  u32 = (at: number): number => this.view.getUint32(at, true)
  i32 = (at: number): number => this.view.getInt32(at, true)
  f64 = (at: number): number => this.view.getFloat64(at, true)

  /** Texto em UTF-16, com `count` letras. */
  utf16(at: number, count: number): string {
    return UTF16.decode(this.bytes.subarray(at, at + count * 2))
  }

  slice(at: number, size: number): Uint8Array {
    return this.bytes.subarray(at, at + size)
  }
}

const UTF16 = new TextDecoder('utf-16le')
const LATIN = new TextDecoder('windows-1252')

/** Texto de um byte por letra, na página de código do Windows ocidental. */
export const latin = (bytes: Uint8Array): string => LATIN.decode(bytes)

/** As cores são gravadas em vermelho, verde e azul, do byte de baixo para o de cima. */
export const hexOf = (value: number): string => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff].map((channel) => channel.toString(16).padStart(2, '0')).join('')

/** Partes de um pacote do Office atual, montadas a partir do arquivo antigo. */
export type Parts = Record<string, Uint8Array>

/** Descompactar é da plataforma de quem chama: o núcleo não conhece biblioteca. */
export interface Unpackers {
  inflate: (bytes: Uint8Array) => Uint8Array
  unzip: (bytes: Uint8Array) => Parts
}

const ENCODER = new TextEncoder()
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

export const xmlPart = (body: string): Uint8Array => ENCODER.encode(HEAD + body)

const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
export const OFFICE_NS = `xmlns:r="${RELATIONSHIPS}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"`

/** As ligações de uma parte com as outras (imagens, cabeçalhos, links). */
export class Relations {
  private readonly items: string[] = []
  private readonly known = new Map<string, string>()

  add(type: string, target: string, external = false): string {
    const key = `${type} ${target}`
    const known = this.known.get(key)
    if (known !== undefined) return known
    const id = `rId${this.items.length + 1}`
    this.known.set(key, id)
    this.items.push(`<Relationship Id="${id}" Type="${RELATIONSHIPS}/${type}" Target="${attribute(target)}"${external ? ' TargetMode="External"' : ''}/>`)
    return id
  }

  part(): Uint8Array {
    return xmlPart(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${this.items.join('')}</Relationships>`)
  }
}

/** Texto seguro dentro de XML, sem os caracteres de controle que ele não aceita. */
export const attribute = (text: string): string =>
  text
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
