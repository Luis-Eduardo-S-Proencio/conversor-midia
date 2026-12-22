/**
 * Arquivo composto do Office 97 a 2003 (OLE2, [MS-CFB]): um disco pequeno dentro do arquivo, com setores, uma tabela
 * de alocação e fluxos com nome ("WordDocument", "Workbook"). Tudo o que o arquivo diz é conferido: nenhuma corrente de
 * setores passa do número de setores que existem, então um arquivo armado com voltas não prende a leitura.
 */

/** Assinatura de todo arquivo composto. */
const MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const HEADER_BYTES = 512
const ENTRY_BYTES = 128
/** Entradas da tabela de alocação que cabem no cabeçalho. */
const HEADER_FATS = 109
/** Marcas de fim e de setor livre: acima disto não é número de setor. */
const LAST_SECTOR = 0xfffffffa

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

export const isCompound = (bytes: Uint8Array): boolean => MAGIC.every((value, index) => bytes[index] === value)

interface Header {
  sectorSize: number
  miniSectorSize: number
  directory: number
  miniCutoff: number
  miniFat: number
  /** Onde estão os setores da tabela de alocação que cabem no cabeçalho. */
  fats: number[]
  moreFats: number
}

function readHeader(bytes: Uint8Array): Header {
  if (bytes.length < HEADER_BYTES || !isCompound(bytes)) throw new Error('Não é um arquivo composto')
  const view = viewOf(bytes)
  const sectorShift = view.getUint16(0x1e, true)
  const miniShift = view.getUint16(0x20, true)
  if ((sectorShift !== 9 && sectorShift !== 12) || miniShift !== 6) throw new Error('Setores de tamanho desconhecido')
  return {
    sectorSize: 1 << sectorShift,
    miniSectorSize: 1 << miniShift,
    directory: view.getUint32(0x30, true),
    miniCutoff: view.getUint32(0x38, true),
    miniFat: view.getUint32(0x3c, true),
    fats: Array.from({ length: HEADER_FATS }, (_, index) => view.getUint32(0x4c + index * 4, true)).filter((sector) => sector < LAST_SECTOR),
    moreFats: view.getUint32(0x44, true),
  }
}

interface Entry {
  name: string
  type: number
  left: number
  right: number
  child: number
  start: number
  size: number
}

function readEntry(bytes: Uint8Array, offset: number): Entry {
  const view = viewOf(bytes)
  const length = Math.min(64, view.getUint16(offset + 0x40, true))
  let name = ''
  for (let at = 0; at + 2 < length; at += 2) name += String.fromCharCode(view.getUint16(offset + at, true))
  return {
    name,
    type: view.getUint8(offset + 0x42),
    left: view.getUint32(offset + 0x44, true),
    right: view.getUint32(offset + 0x48, true),
    child: view.getUint32(offset + 0x4c, true),
    start: view.getUint32(offset + 0x74, true),
    size: view.getUint32(offset + 0x78, true),
  }
}

/** Os fluxos da pasta principal. O que está em pastas (objetos incorporados) não interessa a nenhum leitor. */
export class CompoundFile {
  private readonly bytes: Uint8Array
  private readonly header: Header
  private readonly fat: Uint32Array
  private readonly miniFat: Uint32Array
  private readonly mini: Uint8Array
  private readonly entries = new Map<string, Entry>()

  constructor(bytes: Uint8Array) {
    this.bytes = bytes
    this.header = readHeader(bytes)
    this.fat = this.numbers(this.fatSectors())
    this.miniFat = this.numbers(this.chain(this.header.miniFat, this.fat))
    const directory = this.join(this.chain(this.header.directory, this.fat))
    const all = Array.from({ length: Math.floor(directory.length / ENTRY_BYTES) }, (_, index) => readEntry(directory, index * ENTRY_BYTES))
    const [root] = all
    this.mini = root ? this.join(this.chain(root.start, this.fat)) : new Uint8Array()
    // Árvore de irmãos da pasta principal, sem recursão e sem visitar a mesma entrada duas vezes.
    const pending = root ? [root.child] : []
    const seen = new Set<number>()
    for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
      const entry = all[id]
      if (!entry || seen.has(id)) continue
      seen.add(id)
      this.entries.set(entry.name.toLowerCase(), entry)
      pending.push(entry.left, entry.right)
    }
  }

  private sectorAt(index: number): Uint8Array {
    const start = (index + 1) * this.header.sectorSize
    return this.bytes.subarray(start, start + this.header.sectorSize)
  }

  /** Setores em que a tabela de alocação está: os do cabeçalho e, em arquivos grandes, os das listas seguintes. */
  private fatSectors(): number[] {
    const { fats, moreFats, sectorSize } = this.header
    // Só setores que existem, uma vez cada: a lista de um arquivo armado pediria centenas de vezes o tamanho dele.
    const total = Math.ceil(this.bytes.length / sectorSize)
    const list = new Set(fats.filter((sector) => sector < total))
    const seen = new Set<number>()
    for (let sector = moreFats; sector < LAST_SECTOR && !seen.has(sector); ) {
      seen.add(sector)
      const bytes = this.sectorAt(sector)
      if (bytes.length < sectorSize) break
      const view = viewOf(bytes)
      const count = sectorSize / 4 - 1
      for (let index = 0; index < count; index += 1) {
        const next = view.getUint32(index * 4, true)
        if (next < total) list.add(next)
      }
      sector = view.getUint32(count * 4, true)
    }
    return [...list]
  }

  private numbers(sectors: readonly number[]): Uint32Array {
    const joined = this.join(sectors)
    const view = viewOf(joined)
    return Uint32Array.from({ length: Math.floor(joined.length / 4) }, (_, index) => view.getUint32(index * 4, true))
  }

  private chain(start: number, table: Uint32Array): number[] {
    const list: number[] = []
    for (let sector = start; sector < LAST_SECTOR && list.length <= table.length; sector = table[sector] ?? LAST_SECTOR) list.push(sector)
    return list
  }

  private join(sectors: readonly number[]): Uint8Array {
    const { sectorSize } = this.header
    const joined = new Uint8Array(sectors.length * sectorSize)
    for (const [index, sector] of sectors.entries()) joined.set(this.sectorAt(sector), index * sectorSize)
    return joined
  }

  has(name: string): boolean {
    return this.entries.has(name.toLowerCase())
  }

  stream(name: string): Uint8Array | null {
    const entry = this.entries.get(name.toLowerCase())
    if (!entry || entry.type !== 2) return null
    if (entry.size >= this.header.miniCutoff) return this.join(this.chain(entry.start, this.fat)).subarray(0, entry.size)
    const { miniSectorSize } = this.header
    const sectors = this.chain(entry.start, this.miniFat)
    const joined = new Uint8Array(sectors.length * miniSectorSize)
    for (const [index, sector] of sectors.entries()) joined.set(this.mini.subarray(sector * miniSectorSize, (sector + 1) * miniSectorSize), index * miniSectorSize)
    return joined.subarray(0, entry.size)
  }
}

export type CompoundKind = 'doc' | 'xls' | 'ppt' | 'locked-office' | 'legacy-office'

/** O que há em um arquivo composto, pelos nomes dos fluxos. */
export function compoundKind(names: ReadonlySet<string>): CompoundKind {
  // DOCX, XLSX ou PPTX com senha de abertura: o pacote cifrado vai dentro de um arquivo composto.
  if (names.has('encryptedpackage')) return 'locked-office'
  if (names.has('worddocument')) return 'doc'
  if (names.has('workbook') || names.has('book')) return 'xls'
  return names.has('powerpoint document') ? 'ppt' : 'legacy-office'
}

/** Setores da lista de nomes lidos ao reconhecer um arquivo: os fluxos principais estão entre os primeiros. */
const DIRECTORY_SECTORS = 64

/** O mesmo, lendo do arquivo só o cabeçalho e a lista de nomes (ele pode ter centenas de MB). */
export async function detectCompound(file: Blob): Promise<CompoundKind> {
  const read = async (from: number, size: number) => new Uint8Array(await file.slice(from, from + size).arrayBuffer())
  try {
    const { sectorSize, directory, fats, moreFats } = readHeader(await read(0, HEADER_BYTES))
    const perSector = sectorSize / 4
    const lists = [...fats]
    let more = moreFats
    const fatSector = async (index: number): Promise<number | undefined> => {
      while (index >= lists.length && more < LAST_SECTOR && lists.length < 1e6) {
        const bytes = await read((more + 1) * sectorSize, sectorSize)
        if (bytes.length < sectorSize) return undefined
        const view = viewOf(bytes)
        for (let at = 0; at < perSector - 1; at += 1) lists.push(view.getUint32(at * 4, true))
        more = view.getUint32((perSector - 1) * 4, true)
      }
      return lists[index]
    }
    const names = new Set<string>()
    let sector = directory
    for (let count = 0; sector < LAST_SECTOR && count < DIRECTORY_SECTORS; count += 1) {
      const bytes = await read((sector + 1) * sectorSize, sectorSize)
      for (let offset = 0; offset + ENTRY_BYTES <= bytes.length; offset += ENTRY_BYTES) names.add(readEntry(bytes, offset).name.toLowerCase())
      const table = await fatSector(Math.floor(sector / perSector))
      if (table === undefined || table >= LAST_SECTOR) break
      const next = await read((table + 1) * sectorSize + (sector % perSector) * 4, 4)
      if (next.length < 4) break
      sector = viewOf(next).getUint32(0, true)
    }
    return compoundKind(names)
  } catch {
    // Cabeçalho estragado: continua sendo um documento antigo, e a mensagem de quem abre explica.
    return 'legacy-office'
  }
}
