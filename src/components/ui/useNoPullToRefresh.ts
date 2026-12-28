import { useEffect } from 'react'

let blockers = 0

/**
 * Desliga o "puxar para atualizar" do navegador enquanto algo se perderia: arrastar para baixo na foto recarregava a
 * página. A rolagem normal da tela continua. Contado, porque o editor e a confirmação de saída pedem ao mesmo tempo.
 */
export function useNoPullToRefresh(active = true): void {
  useEffect(() => {
    if (!active) return
    blockers += 1
    document.documentElement.classList.add('no-pull')
    return () => {
      blockers -= 1
      if (blockers === 0) document.documentElement.classList.remove('no-pull')
    }
  }, [active])
}
