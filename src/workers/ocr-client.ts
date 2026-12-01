import type { OcrTasks } from './ocr.worker'
import { createSession, type TaskSession } from './rpc-client'

/** Reconhecedor de texto, aberto enquanto houver páginas a ler. Quem abre encerra (`dispose`). */
export const openOcr = (): TaskSession<OcrTasks> => createSession<OcrTasks>(() => new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' }))
