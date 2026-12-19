/**
 * Tempo restante de um processamento, pelo ritmo até agora. Funções puras: sem React nem DOM.
 */

/** Antes disto (fração feita e tempo decorrido), o ritmo ainda não diz nada: melhor não prometer. */
const MIN_PROGRESS = 0.03
const MIN_ELAPSED_MS = 1500

/** Segundos que faltam, ou `null` enquanto não dá para estimar com honestidade. */
export function remainingSeconds(progress: number, elapsedMs: number): number | null {
  if (!(progress >= MIN_PROGRESS) || progress >= 1 || elapsedMs < MIN_ELAPSED_MS) return null
  return ((elapsedMs / progress) * (1 - progress)) / 1000
}

/**
 * De quantas mudanças de progresso o ritmo precisa para valer como estimativa. Uma tarefa que avança em poucos saltos
 * (abrir, montar, gravar) não tem ritmo: dela não se promete tempo.
 */
export const MIN_SAMPLES = 5

/** "Faltam cerca de 25 s", "Falta cerca de 1 min", "Faltam poucos segundos". */
export function remainingText(seconds: number): string {
  if (seconds < 10) return 'Faltam poucos segundos'
  const text = formatRemaining(seconds)
  return /^cerca de 1 (min|h)/.test(text) ? `Falta ${text}` : `Faltam ${text}`
}

/** Antes disto, dizer há quanto tempo a operação roda não ajuda ninguém. */
const MIN_SHOWN_ELAPSED_MS = 5000

/** "Tempo decorrido: 1 min 20 s": o que dá para dizer com honestidade quando não se sabe quanto falta. */
export function elapsedText(elapsedMs: number): string | undefined {
  if (elapsedMs < MIN_SHOWN_ELAPSED_MS) return undefined
  const seconds = Math.floor(elapsedMs / 1000)
  const minutes = Math.floor(seconds / 60)
  return `Tempo decorrido: ${minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`}`
}

/** "cerca de 25 s", "cerca de 2 min": arredondado, porque é uma estimativa. */
export function formatRemaining(seconds: number): string {
  if (seconds < 10) return 'quase pronto'
  if (seconds < 60) return `cerca de ${Math.round(seconds / 5) * 5} s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `cerca de ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `cerca de ${hours} h` : `cerca de ${hours} h ${rest} min`
}
