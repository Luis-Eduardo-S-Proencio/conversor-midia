import { useEffect, useState } from 'react'

/** Até aqui, a resposta parece imediata: um botão ocupado ou uma nota de espera só piscariam. */
export const BUSY_DELAY = 150

/** Até aqui, basta o botão ocupado; depois, a operação ganha o painel de progresso. */
export const PANEL_DELAY = 350

/**
 * `active`, só depois de durar `delay`: o que termina antes disso nunca chega a aparecer. Ao acabar, some na hora (nada
 * segura a tela para mostrar uma animação).
 */
export function useDelayedFlag(active: boolean, delay: number): boolean {
  const [shown, setShown] = useState(false)
  // Terminou: some na mesma renderização (ajuste de estado, sem efeito).
  if (!active && shown) setShown(false)

  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(() => setShown(true), delay)
    return () => window.clearTimeout(timer)
  }, [active, delay])

  return active && shown
}
