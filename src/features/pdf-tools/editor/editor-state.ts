import { useCallback, useRef, useState } from 'react'
import type { PdfElement } from '../../../core/pdf/elements'

let lastId = 0
export const newElementId = () => `elemento-${++lastId}`

const MAX_HISTORY = 100

/** Desfazer e refazer das listas de elementos. Mexer seguido (mesma `group`) é um passo só. */
export function useElementHistory(elements: readonly PdfElement[], commit: (elements: PdfElement[]) => void) {
  const past = useRef<Array<readonly PdfElement[]>>([])
  const future = useRef<Array<readonly PdfElement[]>>([])
  const group = useRef<string | null>(null)
  const [counts, setCounts] = useState({ undo: 0, redo: 0 })
  const sync = () => setCounts({ undo: past.current.length, redo: future.current.length })

  const change = useCallback(
    (next: PdfElement[], step: string | null = null) => {
      if (step === null || step !== group.current) {
        past.current = [...past.current, elements].slice(-MAX_HISTORY)
        future.current = []
      }
      group.current = step
      commit(next)
      sync()
    },
    [elements, commit],
  )

  /** Fim de um gesto: a próxima mudança é outro passo. */
  const endStep = useCallback(() => {
    group.current = null
  }, [])

  const travel = useCallback(
    (from: typeof past, to: typeof past) => {
      const target = from.current.at(-1)
      if (!target) return
      from.current = from.current.slice(0, -1)
      to.current = [...to.current, elements]
      group.current = null
      commit([...target])
      sync()
    },
    [elements, commit],
  )

  return {
    change,
    endStep,
    undo: useCallback(() => travel(past, future), [travel]),
    redo: useCallback(() => travel(future, past), [travel]),
    canUndo: counts.undo > 0,
    canRedo: counts.redo > 0,
  }
}

const MIN_SIZE = 6

export type Handle = 'nw' | 'ne' | 'sw' | 'se'

/** Muda o tamanho pela alça; imagens e assinaturas mantêm a proporção. */
export function resizeElement(element: PdfElement, handle: Handle, dx: number, dy: number, keepRatio: boolean): PdfElement {
  const left = handle === 'nw' || handle === 'sw'
  const top = handle === 'nw' || handle === 'ne'
  let width = Math.max(MIN_SIZE, element.width + (left ? -dx : dx))
  let height = Math.max(MIN_SIZE, element.height + (top ? -dy : dy))
  if (keepRatio) {
    const ratio = element.width / Math.max(1, element.height)
    if (width / height > ratio) width = height * ratio
    else height = width / ratio
  }
  return { ...element, width, height, x: left ? element.x + element.width - width : element.x, y: top ? element.y + element.height - height : element.y }
}
