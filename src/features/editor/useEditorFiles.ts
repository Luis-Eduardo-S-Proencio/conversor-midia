import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MediaKind } from '../../core/media-kind'
import { usePageFileDrop } from '../../components/tool/usePageFileDrop'
import { usePasteFiles } from '../../components/tool/usePasteFiles'
import type { InputSpec, Inspected, KitFile } from '../kit/types'
import { useKitFiles } from '../kit/useKitFiles'
import { useHandedOffFiles, useOpenFilesSource } from '../shared/file-handoff'
import type { FileKind } from '../../core/file-kind'

interface EditorFilesOptions<I> {
  /** Que tipo de arquivo o editor recebe de outra tela. */
  kind: MediaKind
  input: InputSpec
  inspect: (file: File, kind: FileKind, signal: AbortSignal) => Promise<Inspected<I>>
  /** O navegador tem o que o editor precisa. */
  supported: boolean
  /** Um arquivo terminou de abrir (pronto ou recusado): o editor aberto pode recebê-lo. */
  onSettled?: (files: ReadonlyArray<KitFile<I>>) => void
}

/**
 * Arquivos de um editor: abrir (botão, arrastar, colar ou vindos de outra tela), o que não abriu e o foco ao entrar
 * no editor e ao sair dele. Exportando, nada entra nem sai (`setLocked`).
 */
export function useEditorFiles<I>({ kind, input, inspect, supported, onSettled }: EditorFilesOptions<I>) {
  const [announcement, setAnnouncement] = useState('')
  const locked = useRef(false)
  const pickerButton = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  const { files, notice, addFiles, removeFile, clearFiles, clearRejected, readyFiles } = useKitFiles<I>({ input, inspect, announce: setAnnouncement, isLocked: () => locked.current, onListChange: () => {}, onSettled })

  const setLocked = useCallback((busy: boolean) => {
    locked.current = busy
  }, [])

  // Só mudam quando a lista muda: o editor deriva deles o que é caro de refazer.
  const ready: ReadonlyArray<KitFile<I>> = useMemo(() => files.filter((file) => file.status === 'ready'), [files])
  const opened = useMemo(() => files.filter((file) => file.status !== 'rejected'), [files])
  const problems = [...files.filter((file) => file.status === 'rejected').map(({ file, message }) => `${file.name}: ${message ?? ''}`), ...(notice ? [notice] : [])]
  const editing = ready.length > 0

  // As recusadas de antes não contam no limite nem continuam na tela.
  const add = useCallback(
    (incoming: File[]) => {
      clearRejected()
      return addFiles(incoming)
    },
    [clearRejected, addFiles],
  )

  /** Começar de novo com outros arquivos: os de agora saem. */
  const replace = useCallback(
    (incoming: File[]) => {
      if (locked.current) return
      clearFiles()
      addFiles(incoming)
    },
    [clearFiles, addFiles],
  )

  const dragging = usePageFileDrop(add, supported)
  usePasteFiles(add, supported)
  useHandedOffFiles(kind, supported ? addFiles : () => {}, clearFiles)
  useOpenFilesSource(kind, () => readyFiles().map(({ file }) => file), () => readyFiles().map((item) => item.kind))

  // Entrando no editor (ou saindo dele), o botão focado some: o foco vai para o começo da tela nova.
  useEffect(() => {
    if (editing === wasEditing.current) return
    wasEditing.current = editing
    if (editing) document.getElementById('conteudo')?.focus({ preventScroll: true })
    else pickerButton.current?.focus()
  }, [editing])

  return { files, ready, opened, problems, editing, add, replace, removeFile, clearRejected, setLocked, pickerButton, dragging, announcement }
}
