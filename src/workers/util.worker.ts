/** Worker de utilidades: montar e abrir ZIP e calcular o resumo (hash) de um arquivo. */
import { Unzip, UnzipInflate } from 'fflate'
import { UserError } from '../core/user-error'
import { safeZipPath } from '../core/zip-path'
import { serveTasks, type TaskContext } from './rpc-host'
import { zipParts, type ZipPart } from './zip-pack'

/**
 * Contra ZIP armado para estourar o aparelho ao abrir (a "bomba de ZIP": poucos KB que viram GB). Não é um limite de
 * tamanho (decisão do usuário em 11/12/2026): um ZIP de verdade, de qualquer tamanho, abre. Só para quando o conteúdo
 * passa de 1 GB e de 200 vezes o tamanho do próprio ZIP (arquivos comuns comprimem de 1 a 20 vezes), ou quando tem
 * mais itens do que qualquer pasta real.
 */
const MAX_ENTRIES = 100_000
const BOMB_FLOOR_BYTES = 1024 * 1024 * 1024
const BOMB_RATIO = 200

/** Até onde o conteúdo pode crescer: 1 GB, ou 200 vezes o ZIP, o que for maior. */
const maxExtractedBytes = (zipBytes: number): number => Math.max(BOMB_FLOOR_BYTES, zipBytes * BOMB_RATIO)

export interface ExtractedFile {
  path: string
  blob: Blob
}

const BROKEN = 'Não foi possível abrir o ZIP: ele está danificado, tem senha ou usa uma compressão não suportada.'
const BOMB = 'Este ZIP parece ter sido criado para sobrecarregar o aparelho: o conteúdo se expande muito mais do que o de um arquivo comum. Ele não foi aberto.'

async function unzip({ file }: { file: Blob }, context: TaskContext): Promise<{ files: ExtractedFile[]; skipped: number }> {
  const files: ExtractedFile[] = []
  const limit = maxExtractedBytes(file.size)
  let total = 0
  let entries = 0
  let skipped = 0
  let failure: unknown
  const reader = new Unzip((entry) => {
    entries += 1
    if (entries > MAX_ENTRIES) throw new UserError(BOMB)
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
      if (total > limit) throw new UserError(BOMB)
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

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')

const tasks = {
  async zip({ entries, level }: { entries: ZipPart[]; level?: 'store' }, context: TaskContext): Promise<Blob> {
    return zipParts(entries, 'application/zip', (done) => context.progress(done / entries.length), level)
  },

  unzip,

  /**
   * O navegador só calcula a soma com o arquivo inteiro na memória. Sem limite de tamanho (decisão do usuário em
   * 11/12/2026): quando não cabe, a soma fica de fora e o resto das informações aparece.
   */
  async hash({ file }: { file: Blob }): Promise<{ sha256: string; sha1: string } | null> {
    try {
      const bytes = await file.arrayBuffer()
      const [sha256, sha1] = await Promise.all([crypto.subtle.digest('SHA-256', bytes), crypto.subtle.digest('SHA-1', bytes)])
      return { sha256: hex(sha256), sha1: hex(sha1) }
    } catch (error) {
      if (import.meta.env.DEV) console.error(error)
      return null
    }
  },
}

export type UtilTasks = typeof tasks

serveTasks(tasks)
