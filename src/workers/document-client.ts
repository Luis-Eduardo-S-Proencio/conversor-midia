import type { DocumentErrorCode } from '../core/document/messages'
import { watch } from '../core/watchdog'
import type { DocumentJob, DocumentOutputFor, DocumentWorkerResponse } from './document-protocol'

/** Falha ao abrir ou converter, com código estável; a mensagem ao usuário vem de core/document/messages. */
export class DocumentJobError extends Error {
  readonly code: DocumentErrorCode

  constructor(code: DocumentErrorCode) {
    super(code)
    this.name = 'DocumentJobError'
    this.code = code
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

const abortError = () => new DOMException('Tarefa cancelada.', 'AbortError')

export interface DocumentRunOptions {
  signal?: AbortSignal
  /** De 0 a 1, enquanto a tarefa roda. */
  onProgress?: (value: number) => void
  /** O que a tarefa começou a fazer. */
  onStep?: (text: string) => void
  /** Tempo sem nenhum sinal do Worker até desistir (ms). */
  silence?: number
}

export type WorkerFactory = () => Worker

/** Recurso mínimo para ler PDF fora da thread principal. */
export function createDocumentWorker(): Worker {
  return new Worker(new URL('./document.worker.ts', import.meta.url), { type: 'module' })
}

/**
 * Roda uma tarefa num Worker só dela, encerrado no fim (ou ao cancelar): o PDF, as páginas e o leitor de PDF
 * saem da memória de uma vez. Cada ferramenta tem uma tarefa por vez, então não há fila.
 */
export function runDocumentJob<J extends DocumentJob>(job: J, { signal, onProgress, onStep, silence }: DocumentRunOptions = {}, createWorker: WorkerFactory = createDocumentWorker): Promise<DocumentOutputFor<J>> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError())
      return
    }
    let worker: Worker
    try {
      worker = createWorker()
    } catch {
      reject(new DocumentJobError('worker-failed')) // ex.: navegador sem suporte a Worker de módulo
      return
    }
    const finish = () => {
      guard.stop()
      signal?.removeEventListener('abort', onAbort)
      worker.terminate()
    }
    const onAbort = () => {
      finish()
      reject(abortError())
    }
    const fail = (code: DocumentErrorCode) => {
      finish()
      reject(new DocumentJobError(code))
    }
    // Um Worker morto por falta de memória não avisa: sem isto, a tela ficava carregando para sempre.
    const guard = watch(() => fail('stalled'), silence)
    signal?.addEventListener('abort', onAbort, { once: true })
    worker.addEventListener('message', ({ data }: MessageEvent<DocumentWorkerResponse>) => {
      guard.touch()
      if (data.type === 'progress') {
        onProgress?.(data.value)
        return
      }
      if (data.type === 'step') {
        onStep?.(data.text)
        return
      }
      if (data.type === 'error') {
        fail(data.code)
        return
      }
      // O leitor de PDF também manda uma mensagem, ao carregar: não é para cá.
      if (data.type !== 'done') return
      finish()
      // O Worker responde com o resultado do mesmo tipo da tarefa.
      resolve(data.output as DocumentOutputFor<J>)
    })
    worker.addEventListener('error', (event) => {
      event.preventDefault()
      fail('worker-failed')
    })
    worker.addEventListener('messageerror', () => fail('worker-failed'))
    worker.postMessage(job)
  })
}
