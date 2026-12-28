import { useCallback, useState } from 'react'

/** Textos do aviso de sair com o resultado ainda não baixado (`LeaveGuard`). */
export const LEAVE_UNSAVED = {
  title: 'Sair sem baixar?',
  description: 'O resultado ainda não foi baixado. Se sair agora, ele será perdido e o processamento precisará ser refeito.',
  confirmLabel: 'Sair sem baixar',
  cancelLabel: 'Continuar aqui',
} as const

/**
 * Resultado pronto que ainda não foi baixado nem compartilhado: sair da tela o perderia. `markSaved` vai no
 * `onSaved` do `DownloadActions` (e dos downloads de um arquivo só); um resultado novo (o anterior descartado e
 * outro feito) volta a contar como não baixado.
 */
export function useUnsavedResult(hasResult: boolean): { unsaved: boolean; markSaved: () => void; markChanged: () => void } {
  const [saved, setSaved] = useState(false)
  const [previous, setPrevious] = useState(hasResult)
  // Durante o desenho, não num efeito: o aviso não pode piscar ligado no primeiro desenho de um resultado novo.
  if (previous !== hasResult) {
    setPrevious(hasResult)
    if (!hasResult) setSaved(false)
  }
  const markSaved = useCallback(() => setSaved(true), [])
  /** O mesmo resultado mudou depois de baixado (a borracha do Remover fundo). */
  const markChanged = useCallback(() => setSaved(false), [])
  return { unsaved: hasResult && !saved, markSaved, markChanged }
}
