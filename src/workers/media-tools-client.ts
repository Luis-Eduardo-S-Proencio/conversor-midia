import type { MediaTasks } from './media-tools.worker'
import { createSession, oneShot } from './rpc-client'

const createWorker = () => new Worker(new URL('./media-tools.worker.ts', import.meta.url), { type: 'module' })

/** Uma tarefa de som ou de vídeo, num Worker só dela. */
export const runMedia = oneShot<MediaTasks>(createWorker)

/** Um Worker que fica aberto para vários pedidos (ouvir a edição aos poucos, enquanto toca). */
export const openMediaSession = () => createSession<MediaTasks>(createWorker)
