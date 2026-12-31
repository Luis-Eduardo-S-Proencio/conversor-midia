import { useLayoutEffect, useState, type RefCallback } from 'react'

/**
 * Diz se o conteúdo é mais alto que a área que rola; acompanha a janela e o que muda dentro dela. Devolve a ref a pôr na
 * área: ela pode entrar na tela só depois (o painel de opções, quando o arquivo abre).
 */
export function useOverflowsY(): [area: RefCallback<HTMLElement>, overflows: boolean] {
  const [element, setElement] = useState<HTMLElement | null>(null)
  const [overflows, setOverflows] = useState(false)

  useLayoutEffect(() => {
    if (!element) return
    const update = () => setOverflows(element.scrollHeight > element.clientHeight + 1)
    const resized = new ResizeObserver(update)
    const watchAll = () => {
      resized.disconnect()
      resized.observe(element)
      for (const child of element.children) resized.observe(child)
      update()
    }
    // As partes do cartão entram e saem (abrir o arquivo, um erro): as novas também são medidas.
    const changed = new MutationObserver(watchAll)
    watchAll()
    changed.observe(element, { childList: true })
    return () => {
      resized.disconnect()
      changed.disconnect()
    }
  }, [element])

  return [setElement, overflows]
}
