import { createSession, oneShot, type TaskSession } from './rpc-client'
import type { PdfReaderTasks } from './pdf-reader.worker'

const createWorker = () => new Worker(new URL('./pdf-reader.worker.ts', import.meta.url), { type: 'module' })

/** Uma tarefa de leitura de PDF, num Worker só dela. */
export const runPdfReader = oneShot<PdfReaderTasks>(createWorker)

/** PDF aberto para desenhar páginas sob demanda. Quem abre encerra (`dispose`). */
export const openPdfSession = (): TaskSession<PdfReaderTasks> => createSession<PdfReaderTasks>(createWorker)
