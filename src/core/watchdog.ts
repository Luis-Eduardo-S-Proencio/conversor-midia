/**
 * Vigia de uma tarefa num Worker: sem nenhum sinal dele (progresso, etapa) por tempo demais, a tarefa termina com
 * explicação. Sem isso, um Worker morto pelo celular por falta de memória nunca respondia, e a tela ficava carregando
 * para sempre. Com o app em segundo plano o sistema congela o Worker: esse tempo não conta.
 */
export interface Watchdog {
  /** O Worker deu sinal de vida. */
  touch: () => void
  stop: () => void
}

/** Uma página pesada pode levar mais de um minuto num celular fraco, sem nenhum aviso no meio. */
export const SILENCE_MS = 120_000

const TICK_MS = 1000

export function watch(onSilence: () => void, limit = SILENCE_MS, tick = Math.min(TICK_MS, limit / 4)): Watchdog {
  let quiet = 0
  let last = performance.now()
  const timer = setInterval(() => {
    const now = performance.now()
    // O relógio também para em segundo plano: um salto grande não é silêncio do Worker.
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
    quiet += hidden ? 0 : Math.min(now - last, tick * 3)
    last = now
    if (quiet < limit) return
    clearInterval(timer)
    onSilence()
  }, tick)
  return {
    touch: () => {
      quiet = 0
    },
    stop: () => clearInterval(timer),
  }
}
