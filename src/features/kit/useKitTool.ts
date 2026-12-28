import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { openedKinds, toolById } from '../../app/tool-catalog'
import { mediaKindOf } from '../../core/media-kind'
import { useHandedOffFiles, useOpenFilesSource } from '../shared/file-handoff'
import { labelOf, type KitFile, type ToolDefinition } from './types'
import { useKitFiles } from './useKitFiles'
import { useRun } from './useRun'

/** Troca só o que vem depois do "?", sem o roteador: por ele, a tela recomeçaria (`KitRoute`) e perderia o arquivo aberto. */
function replaceSearch(search: string) {
  const { pathname, hash } = window.location
  window.history.replaceState(window.history.state, '', `${pathname}${search && `?${search}`}${hash}`)
}

/** Estado de uma ferramenta do kit: arquivos, opções, processamento e resultado. */
export function useKitTool<O extends object, I>(tool: ToolDefinition<O, I>) {
  const [params] = useSearchParams()
  // O endereço vale só ao abrir: "Processar outro arquivo" volta a ele, não ao padrão da ferramenta.
  const [initial] = useState<O>(() => ({ ...tool.defaults, ...tool.fromAddress?.(params) }))
  const [initialSearch] = useState(() => params.toString())
  const [options, setOptions] = useState<O>(initial)
  const [announcement, setAnnouncement] = useState('')
  const optionsRef = useRef(initial)
  // Os arquivos abrem antes do processamento existir: travar e descartar o resultado passam pelo de agora.
  const runControls = useRef<{ isRunning: () => boolean; drop: () => void }>({ isRunning: () => false, drop: () => {} })

  const adjustOptions = (files: ReadonlyArray<KitFile<I>>) => {
    const address = tool.fileAddress?.(optionsRef.current, files.filter((item) => item.status === 'ready'))
    if (address) replaceSearch(address)
    const adjusted = tool.onFiles?.(files, optionsRef.current)
    if (!adjusted) return
    optionsRef.current = { ...optionsRef.current, ...adjusted }
    setOptions(optionsRef.current)
  }
  const { files, notice, addFiles, removeFile, moveFile, clearFiles, readyFiles } = useKitFiles<I>({
    input: tool.input,
    inspect: tool.inspect,
    announce: setAnnouncement,
    isLocked: () => runControls.current.isRunning(),
    onListChange: () => runControls.current.drop(),
    onReady: adjustOptions,
  })
  const ready = files.filter((item) => item.status === 'ready')

  const { phase, progress, stage, step, runId, result, error, completedRuns, start: startRun, cancel, stop, drop: dropResult, isRunning, replaceFile } = useRun({ busyLabel: labelOf(tool.busyLabel, options, ready), doneLabel: labelOf(tool.doneLabel, options, ready), announce: setAnnouncement })
  useLayoutEffect(() => {
    runControls.current = { isRunning, drop: dropResult }
  }, [isRunning, dropResult])

  const updateOptions = useCallback(
    (changes: Partial<O>) => {
      optionsRef.current = { ...optionsRef.current, ...changes }
      setOptions(optionsRef.current)
      const address = tool.toAddress?.(changes)
      if (address) replaceSearch(address)
      // O resultado sempre reflete as opções atuais; o erro era das de antes.
      if (!isRunning()) dropResult()
    },
    [dropResult, isRunning, tool],
  )

  const reset = useCallback(() => {
    stop()
    dropResult()
    clearFiles()
    optionsRef.current = initial
    setOptions(initial)
    // As opções voltam às do começo: o endereço, também.
    if (tool.toAddress) replaceSearch(initialSearch)
    setAnnouncement('')
  }, [clearFiles, dropResult, stop, initial, initialSearch, tool])

  const opened = files.some((item) => item.status === 'opening')
  const min = tool.input ? (tool.input.min ?? 1) : 0
  const problem = ready.length < min ? null : (tool.validate?.(options, ready) ?? null)
  const canStart = !opened && ready.length >= min && problem === null && phase !== 'processing'

  const start = useCallback(() => startRun((task) => tool.run({ ...task, files: readyFiles(), options: optionsRef.current })), [startRun, readyFiles, tool])

  // Quem abre mais de um tipo (Converter PDF: documentos e imagens) recebe os dois e passa adiante o que tem aberto.
  const kinds = openedKinds(toolById(tool.id))
  const [ownKind = 'document'] = kinds
  const openKinds = new Set(ready.map((item) => mediaKindOf(item.kind)))
  const [onlyKind] = openKinds
  useHandedOffFiles(kinds, addFiles, reset)
  useOpenFilesSource(openKinds.size === 1 && onlyKind && kinds.includes(onlyKind) ? onlyKind : ownKind, () => readyFiles().map((item) => item.file), () => readyFiles().map((item) => item.kind))

  return { files, ready, options, phase, progress, stage, step, runId, result, error, notice, announcement, completedRuns, problem, canStart, addFiles, removeFile, moveFile, updateOptions, reset, start, cancel, dropResult, replaceFile }
}
