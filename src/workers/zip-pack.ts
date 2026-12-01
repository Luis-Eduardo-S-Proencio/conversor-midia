import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from 'fflate'

export interface ZipPart {
  path: string
  data: string | Blob | Uint8Array
}

/** Já vêm comprimidos: guardar sem recomprimir é muito mais rápido. */
const COMPRESSED = /\.(jpe?g|png|webp|gif|avif|heic|mp[34]|m4a|mov|webm|ogg|flac|zip|docx|xlsx|pptx|gz|7z|rar)$/i

/** ZIP montado em fluxo: uma parte por vez na memória, e cada pedaço pronto vira Blob na hora. */
export async function zipParts(parts: Iterable<ZipPart>, type = 'application/zip', onPart?: (done: number) => void, level?: 'store'): Promise<Blob> {
  const chunks: Blob[] = []
  let failure: unknown
  const archive = new Zip((error, chunk) => {
    if (error) failure = error
    // O fflate entrega Uint8Array de ArrayBuffer comum; o tipo genérico só não sabe disso.
    else chunks.push(new Blob([chunk as Uint8Array<ArrayBuffer>]))
  })
  let done = 0
  for (const { path, data } of parts) {
    const file = level === 'store' || COMPRESSED.test(path) ? new ZipPassThrough(path) : new ZipDeflate(path, { level: 6 })
    archive.add(file)
    file.push(typeof data === 'string' ? strToU8(data) : data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data, true)
    done += 1
    onPart?.(done)
  }
  archive.end()
  if (failure) throw failure
  return new Blob(chunks, { type })
}
