/**
 * Uma operação em andamento (comprimir, converter, exportar), como a interface a mostra. Modelo comum a todas as
 * ferramentas: cada executor (kit, editores, vídeo, lote de imagens, colagem) preenche o que sabe, e a tela escolhe a
 * apresentação. Funções puras: sem React nem DOM.
 */
export interface Operation {
  /** Muda a cada execução: a animação de uma nunca continua na outra. */
  id: number
  /** "Comprimindo o vídeo". */
  title: string
  /** O arquivo em que se trabalha, ou quantos são. */
  subject?: string
  /** Etapa com progresso próprio ("Baixando o modelo"): a porcentagem é a dela. */
  stage?: string
  /** O que acontece agora dentro do mesmo progresso ("Gravando o PDF"), dito por quem processa. */
  step?: string
  /** De 0 a 1. Sem valor, o total é desconhecido: indicador indeterminado, nunca um número inventado. */
  value?: number
  /** Vários arquivos, um de cada vez: a barra se divide em partes. */
  parts?: OperationParts
  /** Tempo que falta ou que já passou. */
  hint?: string
}

export interface OperationParts {
  total: number
  done: number
}

/** `indeterminate`: sem número de verdade; `measured`: com porcentagem; `finishing`: tudo processado, falta entregar o arquivo. */
export type OperationPhase = 'indeterminate' | 'measured' | 'finishing'

export const IN_PROGRESS = 'Em andamento'
export const FINISHING = 'Finalizando o resultado'

export function operationPhase(value: number | undefined): OperationPhase {
  if (value === undefined || !Number.isFinite(value)) return 'indeterminate'
  return value >= 1 ? 'finishing' : 'measured'
}

/** A porcentagem mostrada: para baixo, e nunca 100 antes de o resultado existir. */
export function shownPercent(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined
  return Math.min(99, Math.max(0, Math.floor(value * 100 + 1e-6)))
}

/** A mesma porcentagem na tela: não vale uma renderização. */
export function samePercent(a: number | undefined, b: number | undefined): boolean {
  return operationPhase(a) === operationPhase(b) && shownPercent(a) === shownPercent(b) && (a === 0) === (b === 0)
}

/** A linha que diz o que está acontecendo agora. */
export function operationStatus({ stage, step, value }: Pick<Operation, 'stage' | 'step' | 'value'>): string {
  if (stage) return step ?? stage
  // O fim do trabalho vale mais que a última etapa anunciada.
  return operationPhase(value) === 'finishing' ? FINISHING : (step ?? IN_PROGRESS)
}

/** "3 arquivos", o nome do único, ou nada. */
export function subjectOf(names: readonly string[], { one, many }: { one: string; many: string } = { one: 'arquivo', many: 'arquivos' }): string | undefined {
  const [first] = names
  return names.length > 1 ? `${names.length} ${many}` : (first ?? undefined) || (names.length === 1 ? `1 ${one}` : undefined)
}
