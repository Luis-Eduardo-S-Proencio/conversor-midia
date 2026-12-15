import { useEffect, useState } from 'react'
import { useNavigation } from 'react-router'
import { cx } from '../ui/cx'

/** Espera antes de aparecer: a troca rápida (o código da tela já baixado) não pisca a linha. */
export const PROGRESS_DELAY = 150

/**
 * Enquanto a próxima tela carrega (o código de uma ferramenta, baixado na primeira vez que ela abre), uma linha fina no
 * acento corre no alto da tela: o toque teve efeito, mesmo com a internet lenta. Só visual: a troca de página já é
 * anunciada pelo foco, que vai para o conteúdo novo. Com "reduzir movimento", a linha fica parada.
 */
export function NavigationProgress() {
  const loading = useNavigation().state !== 'idle'
  const [shown, setShown] = useState(false)
  // Terminou: some na hora (ajuste durante a renderização, sem efeito).
  if (!loading && shown) setShown(false)

  useEffect(() => {
    if (!loading) return
    const timer = window.setTimeout(() => setShown(true), PROGRESS_DELAY)
    return () => window.clearTimeout(timer)
  }, [loading])

  return (
    <div
      aria-hidden="true"
      data-navigation-progress={shown ? 'loading' : 'idle'}
      className={cx(
        'pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-50 h-0.5 overflow-hidden bg-accent/15 transition-opacity duration-(--dur-2)',
        shown ? 'opacity-100' : 'opacity-0',
      )}
    >
      {shown && <div className="h-full w-1/3 animate-indeterminate rounded-full bg-accent" />}
    </div>
  )
}
