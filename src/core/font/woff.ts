/** WOFF (1.0) → fonte comum (TTF): as tabelas são as mesmas, cada uma comprimida com zlib. */

interface Table {
  tag: number
  checksum: number
  data: Uint8Array
}

const WOFF = 0x774f4646

export function woffToSfnt(bytes: Uint8Array, inflate: (data: Uint8Array, size: number) => Uint8Array): Uint8Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(0) !== WOFF) return new Uint8Array(bytes)
  const flavor = view.getUint32(4)
  const count = view.getUint16(12)
  const tables: Table[] = []
  for (let index = 0; index < count; index += 1) {
    const at = 44 + index * 20
    const offset = view.getUint32(at + 4)
    const packed = view.getUint32(at + 8)
    const size = view.getUint32(at + 12)
    const raw = bytes.subarray(offset, offset + packed)
    tables.push({ tag: view.getUint32(at), checksum: view.getUint32(at + 16), data: packed < size ? inflate(raw, size) : raw })
  }
  const header = 12 + count * 16
  const padded = (size: number) => (size + 3) & ~3
  const out = new Uint8Array(header + tables.reduce((sum, table) => sum + padded(table.data.length), 0))
  const target = new DataView(out.buffer)
  const power = 2 ** Math.floor(Math.log2(count))
  target.setUint32(0, flavor)
  target.setUint16(4, count)
  target.setUint16(6, power * 16)
  target.setUint16(8, Math.log2(power))
  target.setUint16(10, count * 16 - power * 16)
  let offset = header
  for (const [index, table] of tables.entries()) {
    const at = 12 + index * 16
    target.setUint32(at, table.tag)
    target.setUint32(at + 4, table.checksum)
    target.setUint32(at + 8, offset)
    target.setUint32(at + 12, table.data.length)
    out.set(table.data, offset)
    offset += padded(table.data.length)
  }
  return out
}
