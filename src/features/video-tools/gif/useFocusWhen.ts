import { useEffect, useRef, type RefObject } from 'react'

/** Leva o foco ao elemento quando `active` passar a valer, se foi pedido (do resultado de volta para os ajustes). */
export function useFocusWhen(target: RefObject<HTMLElement | null>, active: boolean): () => void {
  const wanted = useRef(false)
  useEffect(() => {
    if (!active || !wanted.current) return
    wanted.current = false
    target.current?.focus({ preventScroll: true })
  }, [active, target])
  return () => {
    wanted.current = true
  }
}
