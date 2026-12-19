/**
 * Quantas linhas de execução o ONNX Runtime usa, em um lugar só para o Ampliar com IA, o Remover fundo e o Transcrever
 * áudio. Várias linhas exigem a página isolada entre origens (COOP e COEP, no `vercel.json`); sem o isolamento (por
 * exemplo, uma página guardada pelo service worker antes de ele existir), o motor fica com uma linha só e continua
 * funcionando, apenas mais lento.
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

/**
 * Guarda em `kept` todo Worker criado em `scope` daqui em diante. Enquanto o motor inicia, os Workers das linhas dele só
 * são alcançados por eles mesmos (o `onmessage` de cada um segura a inicialização, e ela segura os Workers), e o Firefox
 * encerra Workers assim quando limpa a memória: o motor espera para sempre por uma linha que não existe mais, sem erro
 * nenhum (visto no Transcrever em 19/12/2026: ver `docs/medicao-ia.md`). Com a referência, a limpeza não os alcança.
 */
export function keepWorkers(scope: { Worker: typeof Worker }, kept: Worker[]): void {
  scope.Worker = class extends scope.Worker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      kept.push(this)
    }
  }
}

/** As linhas do motor deste Worker, seguras até ele fechar (cada tarefa de IA fecha o dela no fim). */
const engineWorkers: Worker[] = []
let keeping = false

/** As linhas para este Worker. Chamar antes de iniciar o motor: também protege as linhas dele (`keepWorkers`). */
export function workerEngineThreads(): number {
  const threads = engineThreads(self.crossOriginIsolated, self.navigator.hardwareConcurrency)
  if (threads > 1 && !keeping) {
    keeping = true
    keepWorkers(self, engineWorkers)
  }
  return threads
}
