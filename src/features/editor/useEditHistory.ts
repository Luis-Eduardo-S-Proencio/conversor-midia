import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { commit, endGroup, redo, startHistory, undo, type History } from '../../core/history'

export interface EditHistory<T> {
  /**
   * Muda o que está sendo editado. Com `group` (um controle deslizante, um arraste), as mudanças seguidas do
   * mesmo grupo são um passo só de desfazer.
   */
  change: (next: T | ((present: T) => T), group?: string) => void
  /** Fim de um gesto: a próxima mudança é outro passo. */
  endGroup: () => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

const resolve = <T>(next: T | ((present: T) => T), present: T): T => (next instanceof Function ? next(present) : next)

/**
 * Histórico de um editor. O estado editado fica com quem chama (`present` e `onChange`: um useState, as opções
 * de uma ferramenta do kit); aqui ficam só os passos. Vários eventos antes de a tela redesenhar (arrastar) partem
 * sempre do estado mais recente.
 */
export function useEditHistory<T>(present: T, onChange: (next: T) => void): EditHistory<T> {
  const [initial] = useState(() => startHistory(present))
  const history = useRef<History<T>>(initial)
  const notify = useRef(onChange)
  const [steps, setSteps] = useState({ undo: 0, redo: 0 })

  useLayoutEffect(() => {
    notify.current = onChange
  })

  // Só quando muda: redesenhar por outro motivo não pode desfazer uma mudança que ainda não chegou à tela.
  useLayoutEffect(() => {
    history.current = { ...history.current, present }
  }, [present])

  const apply = useCallback((next: History<T>) => {
    if (next === history.current) return
    history.current = next
    setSteps({ undo: next.past.length, redo: next.future.length })
    notify.current(next.present)
  }, [])

  return {
    change: useCallback((next, group) => apply(commit(history.current, resolve(next, history.current.present), group)), [apply]),
    endGroup: useCallback(() => {
      history.current = endGroup(history.current)
    }, []),
    undo: useCallback(() => apply(undo(history.current)), [apply]),
    redo: useCallback(() => apply(redo(history.current)), [apply]),
    canUndo: steps.undo > 0,
    canRedo: steps.redo > 0,
  }
}
