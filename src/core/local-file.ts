/**
 * O arquivo escolhido, lido uma vez só. No Android, a foto da galeria chega ao navegador como um empréstimo: a primeira
 * leitura costuma funcionar e as seguintes podem ser recusadas (o sistema mudou a data do arquivo, a permissão venceu, a
 * foto só existe na nuvem). Cada ferramenta lê o arquivo várias vezes (tipo, cabeçalho, Worker, exportação), e a recusa
 * aparecia como "arquivo corrompido". Por isso ele é copiado para a memória ao abrir, e daí em diante só a cópia é usada.
 */
import { createTurns, pause } from './turns'
import { UserError, abortError, isAbort } from './user-error'

/** Acima disto (vídeos longos), copiar custaria memória demais: fica o arquivo do aparelho, lido aos pedaços. */
export const COPY_LIMIT_BYTES = 64 * 1024 * 1024

/** Esperas antes de cada nova tentativa (ms): a recusa pode ser passageira, enquanto o sistema busca a foto na nuvem. */
const RETRY_DELAYS = [250, 1000, 2500]

/** Uma leitura que não anda (arquivo na nuvem, sem internet) nunca terminaria sozinha. */
const READ_TIMEOUT_MS = 45_000

/** Leituras ao mesmo tempo: com dezenas de fotos escolhidas, todas juntas encheriam a memória do celular. */
const MAX_READS = 2

export const UNREADABLE_FILE = 'O aparelho não permitiu a leitura deste arquivo. Se ele estiver apenas na nuvem (Google Fotos, Drive ou iCloud), baixe-o no aparelho e selecione-o novamente.'
export const SLOW_FILE = 'O aparelho demorou demais para entregar este arquivo. Se ele estiver na nuvem, baixe-o no aparelho e tente novamente.'

/** O sistema recusou a leitura: o arquivo não está estragado. */
export const isReadFailure = (error: unknown): boolean => error instanceof Error && ['NotReadableError', 'NotFoundError', 'SecurityError', 'NotAllowedError'].includes(error.name)

const inTurn = createTurns(MAX_READS)

interface ReadOptions {
  signal?: AbortSignal
  timeout?: number
  delays?: readonly number[]
}

function limited<T>(work: Promise<T>, timeout: number, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new UserError(SLOW_FILE)), timeout)
    const onAbort = () => reject(abortError())
    signal?.addEventListener('abort', onAbort, { once: true })
    work.then(resolve, reject).finally(() => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    })
  })
}

/** O conteúdo inteiro. Menos bytes do que o arquivo tem é uma entrega pela metade: vale como recusa, e é lido de novo. */
async function readWhole(file: File): Promise<ArrayBuffer> {
  const bytes = await file.arrayBuffer()
  if (bytes.byteLength < file.size) throw new DOMException('Leitura incompleta', 'NotReadableError')
  return bytes
}

/** Uma cópia do arquivo na memória, com o mesmo nome. Lança `UserError` com o motivo quando o aparelho não o entrega. */
export function keepFile(file: File, { signal, timeout = READ_TIMEOUT_MS, delays = RETRY_DELAYS }: ReadOptions = {}): Promise<File> {
  return inTurn(async () => {
    for (let attempt = 0; ; attempt += 1) {
      if (signal?.aborted) throw abortError()
      try {
        if (file.size === 0) {
          // A foto que só existe na nuvem pode chegar com tamanho zero até o sistema a buscar: confere antes de dizer
          // que está vazia.
          const late = await limited(file.arrayBuffer(), timeout, signal)
          if (late.byteLength > 0) return new File([late], file.name, { type: file.type, lastModified: file.lastModified })
          if (attempt > 0 || delays[0] === undefined) return file
          await pause(delays[0])
          continue
        }
        // O grande só é conferido: uma leitura no começo diz se o aparelho o entrega.
        const large = file.size > COPY_LIMIT_BYTES
        const bytes = await limited(large ? file.slice(0, 4096).arrayBuffer() : readWhole(file), timeout, signal)
        return large ? file : new File([bytes], file.name, { type: file.type, lastModified: file.lastModified })
      } catch (error) {
        if (isAbort(error) || error instanceof UserError) throw error
        const delay = delays[attempt]
        if (delay === undefined) throw new UserError(isReadFailure(error) || error instanceof DOMException ? UNREADABLE_FILE : 'Este aparelho não tem memória suficiente para este arquivo. Feche outros aplicativos e tente novamente.')
        await pause(delay)
      }
    }
  })
}
