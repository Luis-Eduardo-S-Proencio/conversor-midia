/** Desfazer e refazer, comum a todos os editores. Cada função devolve um histórico novo (ou o mesmo, se nada muda). */
export interface History<T> {
  past: readonly T[]
  present: T
  future: readonly T[]
  /** O gesto em andamento: as próximas mudanças do mesmo grupo ficam no mesmo passo. */
  group?: string
}

/** Passos guardados para desfazer. */
export const HISTORY_LIMIT = 100

export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [] })

/**
 * Mudança nova: o estado atual vai para o passado, e o que podia ser refeito se perde. Com `group` (um controle
 * deslizante, um arraste, o texto aberto), as mudanças seguidas do mesmo grupo são um passo só, em vez de um por
 * letra ou por valor.
 */
export function commit<T>(history: History<T>, next: T, group?: string): History<T> {
  if (Object.is(next, history.present)) return history
  const { past, present } = history
  if (group !== undefined && group === history.group) return { past, present: next, future: [], group }
  return { past: [...past, present].slice(-HISTORY_LIMIT), present: next, future: [], group }
}

/** Fim de um gesto: a próxima mudança é outro passo. */
export const endGroup = <T>(history: History<T>): History<T> => (history.group === undefined ? history : { ...history, group: undefined })

export const canUndo = <T>(history: History<T>): boolean => history.past.length > 0
export const canRedo = <T>(history: History<T>): boolean => history.future.length > 0

export function undo<T>(history: History<T>): History<T> {
  if (!canUndo(history)) return history
  const { past, present, future } = history
  return { past: past.slice(0, -1), present: past[past.length - 1] as T, future: [present, ...future] }
}

export function redo<T>(history: History<T>): History<T> {
  if (!canRedo(history)) return history
  const { past, present, future } = history
  return { past: [...past, present], present: future[0] as T, future: future.slice(1) }
}
