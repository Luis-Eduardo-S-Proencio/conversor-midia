/** WEBM e MKV: o arquivo tem menos bytes do que o próprio cabeçalho anuncia (um envio que parou no meio). */

const EBML = 0x1a45dfa3
const SEGMENT = 0x18538067

/** Um tamanho do EBML: os zeros à esquerda do primeiro byte dizem quantos bytes ele ocupa; tudo em 1 é "não sei". */
function readSize(bytes: Uint8Array, at: number): { value: number | null; length: number } | null {
  const first = bytes[at]
  if (!first) return null
  const length = Math.clz32(first) - 23
  if (at + length > bytes.length) return null
  let value = first & (0xff >> length)
  let unknown = value === 0xff >> length
  for (let index = 1; index < length; index += 1) {
    const byte = bytes[at + index] ?? 0
    value = value * 256 + byte
    unknown &&= byte === 0xff
  }
  return { value: unknown ? null : value, length }
}

const readId = (bytes: Uint8Array, at: number) => (at + 4 <= bytes.length ? new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0) : 0)

/** `head`: o começo do arquivo (1 KB basta); `size`: o tamanho dele. Sem tamanho anunciado (gravação ao vivo), `false`. */
export function isMatroskaCutShort(head: Uint8Array, size: number): boolean {
  if (readId(head, 0) !== EBML) return false
  const header = readSize(head, 4)
  if (!header || header.value === null) return false
  const at = 4 + header.length + header.value
  if (readId(head, at) !== SEGMENT) return false
  const segment = readSize(head, at + 4)
  return segment !== null && segment.value !== null && at + 4 + segment.length + segment.value > size
}
