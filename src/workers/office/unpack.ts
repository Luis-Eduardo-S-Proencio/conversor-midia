/** Abrir o pacote de um arquivo do Office, atual ou de 97 a 2003, com a defesa contra ZIP armado. */
import { inflateSync, unzipSync, unzlibSync } from 'fflate'
import { isCompound, legacyParts } from '../../core/office/legacy'
import { UserError } from '../../core/user-error'
import { ZIP_MAX_ENTRIES, maxExtractedBytes } from '../../core/zip-path'

const BOMB = 'Este documento parece ter sido criado para sobrecarregar o aparelho: o conteúdo se expande muito mais do que o de um arquivo comum. Ele não foi aberto.'

/**
 * Falta de memória não é arquivo danificado: o erro segue como está, e a mensagem de memória (de user-error.ts, com
 * o mesmo teste) chega à pessoa.
 */
export const outOfMemory = (error: unknown) => error instanceof Error && (error instanceof RangeError || error.name === 'InternalError') && /alloc|memory|array length|buffer length/i.test(error.message)

/**
 * As partes do pacote. Sem limite de tamanho: só a regra contra bomba de ZIP (a mesma do ZIP comum). O fflate reserva
 * para cada parte o tamanho que o pacote declara e não passa dele, então somar o declarado basta.
 */
function unpackZip(bytes: Uint8Array): Record<string, Uint8Array> {
  const limit = maxExtractedBytes(bytes.length)
  let total = 0
  let entries = 0
  return unzipSync(bytes, {
    filter: (entry) => {
      entries += 1
      total += entry.originalSize
      if (entries > ZIP_MAX_ENTRIES || total > limit) throw new UserError(BOMB)
      return true
    },
  })
}

/** Os documentos antigos comprimem com o cabeçalho do zlib; alguns programas o deixam de fora. */
const inflate = (bytes: Uint8Array): Uint8Array => ((bytes[0] ?? 0) % 16 === 8 ? unzlibSync(bytes) : inflateSync(bytes))

/** O pacote do documento; o de 97 a 2003 (DOC, XLS, PPT) é reescrito nas mesmas partes do atual. */
export async function openPackage(file: Blob, damaged: string): Promise<{ parts: Record<string, Uint8Array>; legacy: boolean }> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    const legacy = isCompound(bytes)
    return { parts: legacy ? legacyParts(bytes, { inflate, unzip: unpackZip }) : unpackZip(bytes), legacy }
  } catch (error) {
    if (error instanceof UserError || outOfMemory(error)) throw error
    if (import.meta.env.DEV) console.warn(error)
    throw new UserError(damaged)
  }
}
