import { createSession, type TaskSession } from './rpc-client'
import type { UpscaleTasks } from './upscale.worker'

/** Um Worker por lote: o modelo é carregado uma vez para todas as fotos e sai da memória no fim (ou ao cancelar). */
export const upscaleSession = (): TaskSession<UpscaleTasks> => createSession<UpscaleTasks>(() => new Worker(new URL('./upscale.worker.ts', import.meta.url), { type: 'module' }))
