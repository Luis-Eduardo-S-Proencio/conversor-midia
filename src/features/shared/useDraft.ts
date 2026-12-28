import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { dropDraft, findDraft, holdDraft, readTabDraft, saveDraftFiles, saveDraftState, writeTabDraft, type Draft, type DraftFile } from './drafts'

/** O estado é gravado quando a pessoa para de mexer por este tempo (ms), e na hora ao sair do app. */
const SAVE_DELAY = 400
/** Aberto há este tempo (ms) sem cair: a volta deu certo. */
const SETTLED_MS = 4000

/**
 * Guarda a edição enquanto o editor está aberto. Desmontar o editor é sair dele de propósito (a tela já perguntou se
 * podia descartar): o rascunho sai junto. Fechar ou perder a aba não desmonta nada, e ele fica.
 */
export function useSaveDraft<S>(tool: string, files: readonly DraftFile[], state: S, changed: boolean): void {
  const [key] = useState(() => crypto.randomUUID())
  const list = files.map(({ id, file }) => `${id}:${file.size}`).join()
  const latest = useRef({ files, state, changed })
  const saved = useRef<{ list: string; state: unknown }>({ list: '', state: null })
  useLayoutEffect(() => {
    latest.current = { files, state, changed }
  })

  const save = useCallback(() => {
    const now = latest.current
    // Só abrir uma foto não é edição: nada é guardado sem necessidade.
    if (!now.changed) return
    const nowList = now.files.map(({ id, file }) => `${id}:${file.size}`).join()
    if (saved.current.list !== nowList) void saveDraftFiles(key, tool, now.files.map(({ id, file }) => ({ id, file })))
    if (saved.current.state !== now.state) void saveDraftState(key, tool, now.state)
    saved.current = { list: nowList, state: now.state }
    const tab = readTabDraft()
    // Voltando de outro rascunho: a marca de "voltando" segue até a volta dar certo (useFoundDraft).
    if (tab?.key !== key) writeTabDraft({ key, restoring: tab?.restoring ?? false })
  }, [key, tool])

  useEffect(() => {
    const timer = setTimeout(save, SAVE_DELAY)
    return () => clearTimeout(timer)
  }, [save, state, list, changed])

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === 'hidden') save()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', save)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', save)
    }
  }, [save])

  useEffect(() => {
    const release = holdDraft(key)
    return () => {
      release()
      saved.current = { list: '', state: null }
      if (readTabDraft()?.key === key) writeTabDraft(null)
      void dropDraft(key)
    }
  }, [key])
}

interface FoundDraft<S> {
  /** Um rascunho a oferecer: de outra visita, ou um que não conseguiu voltar sozinho. */
  offered: Draft<S> | null
  resume: () => void
  discard: () => void
}

/** Ao abrir a tela vazia: o rascunho desta aba volta sozinho (`onResume`); outro é oferecido. */
export function useFoundDraft<S>(tool: string, enabled: boolean, onResume: (draft: Draft<S>) => void): FoundDraft<S> {
  const [offered, setOffered] = useState<Draft<S> | null>(null)
  const latest = useRef({ onResume, enabled })
  useLayoutEffect(() => {
    latest.current = { onResume, enabled }
  })

  const open = useCallback((draft: Draft<S>) => {
    writeTabDraft({ key: draft.key, restoring: true })
    latest.current.onResume(draft)
    setOffered(null)
    // Só some quando a volta deu certo: o editor aberto já guardou o rascunho dele.
    setTimeout(() => {
      const tab = readTabDraft()
      if (tab?.key === draft.key) writeTabDraft(null)
      else if (tab?.restoring) writeTabDraft({ key: tab.key, restoring: false })
      void dropDraft(draft.key)
    }, SETTLED_MS)
  }, [])

  useEffect(() => {
    let current = true
    void findDraft<S>(tool).then((draft) => {
      if (!current || !draft || !latest.current.enabled) return
      const tab = readTabDraft()
      if (tab?.key === draft.key && !tab.restoring) open(draft)
      else setOffered(draft)
    })
    return () => {
      current = false
    }
  }, [tool, open])

  return {
    offered,
    resume: () => offered && open(offered),
    discard: () => {
      if (offered) void dropDraft(offered.key)
      setOffered(null)
    },
  }
}
