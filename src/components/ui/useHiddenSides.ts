import { useEffect, useState, type RefObject } from 'react'

/** Esmaece a borda da faixa que tem mais opções escondidas: sem isso, as que não cabem parecem não existir. */
export const FADE = {
  end: '[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]',
  start: '[mask-image:linear-gradient(to_left,black_calc(100%-2.5rem),transparent)]',
  both: '[mask-image:linear-gradient(to_right,transparent,black_2.5rem,black_calc(100%-2.5rem),transparent)]',
} as const

/** De que lado a faixa ainda rola, e a largura dela. O primeiro aviso do ResizeObserver já dá o estado inicial. */
export function useHiddenSides(strip: RefObject<HTMLElement | null>, enabled: boolean): { sides: keyof typeof FADE | null; width: number } {
  const [sides, setSides] = useState<keyof typeof FADE | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = strip.current
    if (!enabled || !element) return
    const update = () => {
      const start = element.scrollLeft > 1
      const end = element.scrollLeft + element.clientWidth < element.scrollWidth - 1
      setSides(start && end ? 'both' : start ? 'start' : end ? 'end' : null)
      setWidth(element.clientWidth)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    // As opções mudam com a faixa do mesmo tamanho (outra aba, outro item selecionado).
    const changes = new MutationObserver(update)
    changes.observe(element, { childList: true, subtree: true })
    element.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      changes.disconnect()
      element.removeEventListener('scroll', update)
    }
  }, [strip, enabled])
  return { sides: enabled ? sides : null, width: enabled ? width : 0 }
}
