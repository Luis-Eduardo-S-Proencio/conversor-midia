import type { BackgroundTasks } from './background.worker'
import { createSession, type TaskSession } from './rpc-client'

/** Um Worker por lote: o modelo é carregado uma vez para todas as fotos e sai da memória no fim (ou ao cancelar). */
export const backgroundSession = (): TaskSession<BackgroundTasks> => createSession<BackgroundTasks>(() => new Worker(new URL('./background.worker.ts', import.meta.url), { type: 'module' }))
