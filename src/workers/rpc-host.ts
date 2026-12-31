/**
 * Lado do Worker das tarefas do kit: cada pedido tem um nome e uma entrada, e recebe exatamente uma resposta,
 * de sucesso ou com a mensagem para a pessoa. Os tipos das tarefas saem do próprio Worker (`export type ...Tasks`).
 */
import { userMessage } from '../core/user-error'
import { isDecodeError } from './decode-errors'

export interface TaskContext {
  /** De 0 a 1. */
  progress: (value: number) => void
  /** O que começa agora ("Gravando o PDF"), só quando começa mesmo. Sem intervalo mínimo: são poucas por tarefa. */
  step: (text: string) => void
}

// A entrada e a saída de cada tarefa são tipadas por quem a define; aqui só interessa que é uma função.
// oxlint-disable-next-line typescript/no-explicit-any
export type TaskHandler = (input: any, context: TaskContext) => Promise<unknown>
export type TaskHandlers = Record<string, TaskHandler>

export interface RpcRequest {
  rpc: number
  name: string
  input: unknown
}

export type RpcResponse = { rpc: number; type: 'progress'; value: number } | { rpc: number; type: 'step'; text: string } | { rpc: number; type: 'done'; output: unknown } | { rpc: number; type: 'error'; message: string }

/** Intervalo entre avisos de progresso: um por passo atropelaria a interface. */
const PROGRESS_INTERVAL_MS = 100

/** Imagens prontas num objeto de resposta mudam de dono em vez de serem copiadas. (Bytes e listas não são percorridos.) */
function bitmapsIn(output: unknown): ImageBitmap[] {
  if (typeof ImageBitmap === 'undefined' || typeof output !== 'object' || output === null || Object.getPrototypeOf(output) !== Object.prototype) return []
  return Object.values(output).filter((value) => value instanceof ImageBitmap)
}

/** Um pedaço que o navegador não consegue decodificar é defeito do arquivo (só em quem chama `watchDecoders`: as ferramentas de áudio). */
const DAMAGED_PART = 'Uma parte deste arquivo está danificada, e não é possível ler o áudio dela. Use outra cópia do áudio.'

export function serveTasks(handlers: TaskHandlers): void {
  const respond = (response: RpcResponse, transfer: Transferable[] = []) => postMessage(response, { transfer })
  addEventListener('message', ({ data }: MessageEvent<RpcRequest>) => {
    if (typeof data?.rpc !== 'number') return
    const { rpc, name, input } = data
    const handler = handlers[name]
    let reported = 0
    const context: TaskContext = {
      progress(value) {
        const now = performance.now()
        // O fim sempre passa: é ele que diz "falta só entregar o arquivo".
        if (value < 1 && now - reported < PROGRESS_INTERVAL_MS) return
        reported = now
        respond({ rpc, type: 'progress', value: Math.min(1, Math.max(0, value)) })
      },
      step: (text) => respond({ rpc, type: 'step', text }),
    }
    const run = handler ? handler(input, context) : Promise.reject(new Error(`Tarefa desconhecida: ${name}`))
    run.then(
      (output) => respond({ rpc, type: 'done', output }, bitmapsIn(output)),
      (error: unknown) => {
        if (import.meta.env.DEV) console.error(error) // detalhe técnico só em desenvolvimento
        respond({ rpc, type: 'error', message: isDecodeError(error) ? DAMAGED_PART : userMessage(error) })
      },
    )
  })
}
