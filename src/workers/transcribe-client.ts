import { oneShot } from './rpc-client'
import type { TranscribeTasks } from './transcribe.worker'

/** Baixar o modelo ou transcrever, cada um num Worker só dele: cancelar encerra o Worker e libera a memória do modelo. */
export const runTranscribe = oneShot<TranscribeTasks>(() => new Worker(new URL('./transcribe.worker.ts', import.meta.url), { type: 'module' }))
