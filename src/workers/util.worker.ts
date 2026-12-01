/** Worker de utilidades: montar e abrir ZIP e calcular o resumo (hash) de um arquivo. */
import { Unzip, UnzipInflate } from 'fflate'
import { UserError } from '../core/user-error'
import { safeZipPath } from '../core/zip-path'
import { serveTasks, type TaskContext } from './rpc-host'
import { zipParts, type ZipPart } from './zip-pack'

/** Limites contra ZIP armado para estourar a memória ao abrir. */
const MAX_ENTRIES = 2000
const MAX_EXTRACTED_BYTES = 1024 * 1024 * 1024

export interface ExtractedFile {
  path: string
  blob: Blob
}

const BROKEN = 'Não foi possível abrir o ZIP: ele está danificado, tem senha ou usa uma compressão que não é suportada.'

async function unzip({ file }: { file: Blob }, context: TaskContext): Promise<{ files: ExtractedFile[]; skipped: number }> {
  const files: ExtractedFile[] = []
  let total = 0
  let entries = 0
  let skipped = 0
  let failure: unknown
  const reader = new Unzip((entry) => {
    entries += 1
    if (entries > MAX_ENTRIES) throw new UserError(`Este ZIP tem mais de ${MAX_ENTRIES} itens, o limite.`)
    if (entry.name.endsWith('/')) return
    const path = safeZipPath(entry.name)
    if (path === null || (entry.compression !== 0 && entry.compression !== 8)) {
      skipped += 1
      return
    }
    const parts: Blob[] = []
    entry.ondata = (error, chunk, final) => {
      if (error) {
        failure = error
        return
      }
      total += chunk.length
      if (total > MAX_EXTRACTED_BYTES) throw new UserError('O conteúdo deste ZIP passa de 1 GB, o limite para abrir no navegador.')
      // O fflate entrega Uint8Array de ArrayBuffer comum; o tipo genérico só não sabe disso.
      parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]))
      if (final) files.push({ path, blob: new Blob(parts) })
    }
    entry.start()
  })
  reader.register(UnzipInflate)
  const stream = file.stream().getReader()
  let read = 0
  try {
    for (;;) {
      const { done, value } = await stream.read()
      if (done) break
      reader.push(value, false)
      read += value.length
      context.progress(read / file.size)
      if (failure) throw failure
    }
    reader.push(new Uint8Array(0), true)
  } catch (error) {
    if (error instanceof UserError) throw error
    throw new UserError(BROKEN)
  }
  if (failure || entries === 0) throw new UserError(BROKEN)
  return { files, skipped }
}

/** Arquivos maiores que isto não cabem na memória para o resumo. */
const MAX_HASH_BYTES = 512 * 1024 * 1024

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')

const tasks = {
  async zip({ entries, level }: { entries: ZipPart[]; level?: 'store' }, context: TaskContext): Promise<Blob> {
    return zipParts(entries, 'application/zip', (done) => context.progress(done / entries.length), level)
  },

  unzip,

  async hash({ file }: { file: Blob }): Promise<{ sha256: string; sha1: string } | null> {
    if (file.size > MAX_HASH_BYTES) return null
    const bytes = await file.arrayBuffer()
    const [sha256, sha1] = await Promise.all([crypto.subtle.digest('SHA-256', bytes), crypto.subtle.digest('SHA-1', bytes)])
    return { sha256: hex(sha256), sha1: hex(sha1) }
  },
}

export type UtilTasks = typeof tasks

serveTasks(tasks)
