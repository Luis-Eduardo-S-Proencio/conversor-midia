import type { PdfTasks } from './pdf.worker'
import { oneShot } from './rpc-client'

/** Uma tarefa que escreve PDF, num Worker só dela. */
export const runPdf = oneShot<PdfTasks>(() => new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' }))
