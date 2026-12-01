import type { MediaTasks } from './media-tools.worker'
import { oneShot } from './rpc-client'

/** Uma tarefa de som ou de vídeo, num Worker só dela. */
export const runMedia = oneShot<MediaTasks>(() => new Worker(new URL('./media-tools.worker.ts', import.meta.url), { type: 'module' }))
