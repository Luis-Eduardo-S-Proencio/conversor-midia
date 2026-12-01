import { oneShot } from './rpc-client'
import type { UtilTasks } from './util.worker'

/** Tarefas gerais (ZIP, resumo criptográfico), num Worker só da tarefa. */
export const runUtil = oneShot<UtilTasks>(() => new Worker(new URL('./util.worker.ts', import.meta.url), { type: 'module' }))
