import type { ImageToolsTasks } from './image-tools.worker'
import { createSession, oneShot, type TaskSession } from './rpc-client'

const createWorker = () => new Worker(new URL('./image-tools.worker.ts', import.meta.url), { type: 'module' })

/** Uma tarefa de imagem, num Worker só dela. */
export const runImageTool = oneShot<ImageToolsTasks>(createWorker)

/** Imagem aberta para prévias seguidas. Quem abre encerra (`dispose`). */
export const openImageSession = (): TaskSession<ImageToolsTasks> => createSession<ImageToolsTasks>(createWorker)
