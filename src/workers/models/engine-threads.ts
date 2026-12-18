/**
 * Quantas linhas de execução o ONNX Runtime usa, em um lugar só para o Ampliar com IA e o Remover fundo (o Transcrever
 * áudio, mesmo motor, fica com uma: ver `workers/transcribe/engine.ts`). Várias linhas exigem a página isolada entre origens (COOP e COEP, no `vercel.json`); sem o
 * isolamento (por exemplo, uma página guardada pelo service worker antes de ele existir), o motor fica com uma linha
 * só e continua funcionando, apenas mais lento.
 *
 * A conta é a padrão do ONNX Runtime: metade dos núcleos, até 4. Medido em `docs/medicao-ia.md`: com 4 linhas, o
 * resultado é idêntico pixel a pixel; de 4 para 8 o ganho é pequeno e a memória sobe mais.
 */
export const MAX_ENGINE_THREADS = 4

export function engineThreads(isolated: boolean, cores: number | undefined): number {
  if (!isolated) return 1
  // Alguns navegadores escondem o número de núcleos (0 ou ausente): fica uma linha só.
  if (!cores || !(cores > 0)) return 1
  return Math.min(MAX_ENGINE_THREADS, Math.ceil(cores / 2))
}

/** As linhas para este Worker. */
export const workerEngineThreads = (): number => engineThreads(self.crossOriginIsolated, self.navigator.hardwareConcurrency)
