import type { OfficeTasks } from './office.worker'
import { oneShot } from './rpc-client'

/** Documentos do Office para PDF, num Worker só da tarefa. */
export const runOffice = oneShot<OfficeTasks>(() => new Worker(new URL('./office.worker.ts', import.meta.url), { type: 'module' }))
