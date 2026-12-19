import { useEffect, useState } from 'react'
import { MIN_SAMPLES, elapsedText, remainingSeconds, remainingText } from '../../core/eta'

/**
 * Mantém a tela acesa enquanto processa (Wake Lock): com a tela apagada, o celular suspende a aba e o
 * processamento para. Sem suporte ou sem permissão, segue sem (a tela pode apagar).
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let sentinel: WakeLockSentinel | null = null
    let stopped = false

    async function acquire() {
      try {
        sentinel = await navigator.wakeLock.request('screen')
        if (stopped) void sentinel.release()
      } catch (error) {
        // Recusado (aba em segundo plano, economia de bateria): o processamento continua mesmo assim.
        if (import.meta.env.DEV) console.warn('Wake Lock indisponível:', error)
      }
    }

    // O navegador solta o pedido quando a aba some; ao voltar, pede de novo.
    function reacquire() {
      if (document.visibilityState === 'visible' && !stopped) void acquire()
    }

    void acquire()
    document.addEventListener('visibilitychange', reacquire)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', reacquire)
      void sentinel?.release()
    }
  }, [active])
}

interface OperationTime {
  /** De 0 a 1; `undefined`, sem número de verdade. */
  progress: number | undefined
  active: boolean
  /** Uma etapa nova, com outro ritmo (baixar e depois processar), recomeça o relógio. */
  stage?: string
  /** Quantas mudanças de progresso bastam para confiar no ritmo. Num lote de partes iguais, uma. */
  samples?: number
}

/**
 * O tempo de uma operação, pronto para a tela: quanto falta, pelo ritmo do progresso desde o começo; sem progresso
 * mensurável, há quanto tempo ela roda; `undefined` enquanto não há o que dizer com honestidade.
 */
export function useOperationTime({ progress, active, stage = '', samples = MIN_SAMPLES }: OperationTime): string | undefined {
  const [wasActive, setWasActive] = useState(active)
  const [wasStage, setWasStage] = useState(stage)
  const [elapsed, setElapsed] = useState(0)
  const [pace, setPace] = useState({ last: progress, changes: 0 })

  // Começou a processar ou mudou de etapa: o relógio recomeça (ajuste de estado durante a renderização, sem efeito).
  if (active !== wasActive || stage !== wasStage) {
    setWasActive(active)
    setWasStage(stage)
    if (active) setElapsed(0)
    setPace({ last: progress, changes: 0 })
  } else if (progress !== pace.last) {
    setPace({ last: progress, changes: pace.changes + 1 })
  }

  useEffect(() => {
    if (!active) return
    const start = performance.now()
    // Atualiza a estimativa mesmo quando o progresso demora a mudar (ex.: um arquivo grande no lote).
    const timer = window.setInterval(() => setElapsed(performance.now() - start), 1000)
    return () => window.clearInterval(timer)
  }, [active, stage])

  if (!active) return undefined
  if (progress === undefined) return elapsedText(elapsed)
  const seconds = pace.changes >= samples ? remainingSeconds(progress, elapsed) : null
  return seconds === null ? undefined : remainingText(seconds)
}
