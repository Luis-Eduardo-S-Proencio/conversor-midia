import { UserError, abortError } from '../core/user-error'
import { watch } from '../core/watchdog'
import type { RpcRequest, RpcResponse } from './rpc-host'
import { siteState } from './site-version'

export interface CallOptions {
  signal?: AbortSignal
  /** De 0 a 1, enquanto a tarefa roda. */
  onProgress?: (value: number) => void
  /** O que a tarefa começou a fazer ("Gravando o PDF"). */
  onStep?: (text: string) => void
  /**
   * Tempo sem nenhum sinal do Worker até desistir (ms). Só para tarefas que avisam o progresso: um modelo de IA pode
   * passar minutos calado, trabalhando.
   */
  silence?: number
}

type InputOf<F> = F extends (input: infer I, ...rest: never[]) => unknown ? I : never
type OutputOf<F> = F extends (...args: never[]) => Promise<infer O> ? O : never

export type Call<T> = <K extends keyof T & string>(name: K, input: InputOf<T[K]>, options?: CallOptions) => Promise<OutputOf<T[K]>>

export interface TaskSession<T> {
  call: Call<T>
  /** Encerra o Worker e libera a memória dele. */
  dispose: () => void
}

const INTERRUPTED = 'O processamento foi interrompido, possivelmente por falta de memória. Tente com um arquivo menor.'
const UPDATED = 'O Moldak foi atualizado enquanto esta página estava aberta. Recarregue a página para continuar.'
const UNREACHABLE = 'Não foi possível abrir esta ferramenta. Verifique a conexão com a internet e tente novamente.'
const NO_WORKER = 'Este navegador não consegue processar arquivos em segundo plano. Use uma versão recente do Chrome, Edge, Firefox ou Safari.'

/** O Worker caiu ou nem carregou: nada foi entregue, e a mesma tarefa pode dar certo num Worker novo. */
export class WorkerLost extends UserError {}

interface Pending {
  resolve: (output: unknown) => void
  reject: (error: unknown) => void
  onProgress?: (value: number) => void
  onStep?: (text: string) => void
  /** O Worker deu sinal de vida. */
  touch?: () => void
  cleanup: () => void
}

/** Um Worker que fica aberto para vários pedidos (ex.: páginas de um PDF, desenhadas conforme aparecem). */
export function createSession<T>(createWorker: () => Worker): TaskSession<T> {
  const pending = new Map<number, Pending>()
  let worker: Worker | null = null
  let last = 0
  let disposed = false

  /** Encerra o Worker e devolve os pedidos que estavam com ele. */
  function detach(): Pending[] {
    worker?.terminate()
    worker = null
    const items = [...pending.values()]
    pending.clear()
    for (const item of items) item.cleanup()
    return items
  }

  function failAll(error: unknown) {
    for (const item of detach()) item.reject(error)
  }

  /**
   * O Worker caiu ou nem abriu. Numa aba de antes de uma versão nova, o arquivo dele já não existe no servidor:
   * a culpa não é do arquivo da pessoa, e recarregar a página resolve.
   */
  function crash() {
    const items = detach()
    void siteState().then((state) => {
      const error = state === 'updated' ? new UserError(UPDATED) : new WorkerLost(state === 'unreachable' ? UNREACHABLE : INTERRUPTED)
      for (const item of items) item.reject(error)
    })
  }

  function handle({ data }: MessageEvent<RpcResponse>) {
    const item = typeof data?.rpc === 'number' ? pending.get(data.rpc) : undefined
    if (!item) return
    item.touch?.()
    if (data.type === 'progress') {
      item.onProgress?.(data.value)
      return
    }
    if (data.type === 'step') {
      item.onStep?.(data.text)
      return
    }
    pending.delete(data.rpc)
    item.cleanup()
    if (data.type === 'done') item.resolve(data.output)
    else item.reject(new UserError(data.message))
  }

  function ensure(): Worker {
    if (worker) return worker
    const created = createWorker()
    created.addEventListener('message', handle)
    created.addEventListener('error', (event) => {
      event.preventDefault()
      crash()
    })
    created.addEventListener('messageerror', () => failAll(new UserError(INTERRUPTED)))
    worker = created
    return created
  }

  const call: Call<T> = (name, input, { signal, onProgress, onStep, silence } = {}) =>
    new Promise((resolve, reject) => {
      if (disposed || signal?.aborted) {
        reject(abortError())
        return
      }
      let target: Worker
      try {
        target = ensure()
      } catch {
        reject(new UserError(NO_WORKER))
        return
      }
      const rpc = ++last
      const onAbort = () => {
        pending.get(rpc)?.cleanup()
        pending.delete(rpc)
        reject(abortError())
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      const guard = silence ? watch(() => failAll(new UserError(INTERRUPTED)), silence) : undefined
      pending.set(rpc, {
        // O Worker responde com o resultado da tarefa pedida.
        resolve: resolve as (output: unknown) => void,
        reject,
        onProgress,
        onStep,
        touch: guard?.touch,
        cleanup: () => {
          guard?.stop()
          signal?.removeEventListener('abort', onAbort)
        },
      })
      const request: RpcRequest = { rpc, name, input }
      target.postMessage(request)
    })

  return {
    call,
    dispose() {
      disposed = true
      failAll(abortError())
    },
  }
}

/** Um Worker por tarefa, encerrado no fim ou ao cancelar: a memória dela sai de uma vez. */
export function oneShot<T>(createWorker: () => Worker): Call<T> {
  return async (name, input, options) => {
    const session = createSession<T>(createWorker)
    try {
      return await session.call(name, input, options)
    } finally {
      session.dispose()
    }
  }
}
