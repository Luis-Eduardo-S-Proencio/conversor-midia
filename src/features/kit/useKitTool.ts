import { useCallback, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { openedKind, toolById } from '../../app/tool-catalog'
import { useHandedOffFiles, useOpenFilesSource } from '../shared/file-handoff'
import { labelOf, type KitFile, type ToolDefinition } from './types'
import { useKitFiles } from './useKitFiles'
import { useRun } from './useRun'

/** Estado de uma ferramenta do kit: arquivos, opções, processamento e resultado. */
export function useKitTool<O extends object, I>(tool: ToolDefinition<O, I>) {
  const [params] = useSearchParams()
  // O endereço vale só ao abrir: "Processar outro arquivo" volta a ele, não ao padrão da ferramenta.
  const [initial] = useState<O>(() => ({ ...tool.defaults, ...tool.fromAddress?.(params) }))
  const [options, setOptions] = useState<O>(initial)
  const [announcement, setAnnouncement] = useState('')
  const { phase, progress, result, error, completedRuns, start: startRun, cancel, stop, drop: dropResult, isRunning } = useRun({ busyLabel: labelOf(tool.busyLabel, options), doneLabel: labelOf(tool.doneLabel, options), announce: setAnnouncement })
  const optionsRef = useRef(initial)

  const adjustOptions = (files: ReadonlyArray<KitFile<I>>) => {
    const adjusted = tool.onFiles?.(files, optionsRef.current)
    if (!adjusted) return
    optionsRef.current = { ...optionsRef.current, ...adjusted }
    setOptions(optionsRef.current)
  }
  const { files, notice, addFiles, removeFile, moveFile, clearFiles, readyFiles } = useKitFiles<I>({ input: tool.input, inspect: tool.inspect, announce: setAnnouncement, isLocked: isRunning, onListChange: dropResult, onReady: adjustOptions })

  const updateOptions = useCallback(
    (changes: Partial<O>) => {
      optionsRef.current = { ...optionsRef.current, ...changes }
      setOptions(optionsRef.current)
      // O resultado sempre reflete as opções atuais; o erro era das de antes.
      if (!isRunning()) dropResult()
    },
    [dropResult, isRunning],
  )

  const reset = useCallback(() => {
    stop()
    dropResult()
    clearFiles()
    optionsRef.current = initial
    setOptions(initial)
    setAnnouncement('')
  }, [clearFiles, dropResult, stop, initial])

  const ready = files.filter((item) => item.status === 'ready')
  const opened = files.some((item) => item.status === 'opening')
  const min = tool.input ? (tool.input.min ?? 1) : 0
  const problem = ready.length < min ? null : (tool.validate?.(options, ready) ?? null)
  const canStart = !opened && ready.length >= min && problem === null && phase !== 'processing'

  const start = useCallback(() => startRun((task) => tool.run({ ...task, files: readyFiles(), options: optionsRef.current })), [startRun, readyFiles, tool])

  const kind = openedKind(toolById(tool.id))
  useHandedOffFiles(kind, addFiles, reset)
  useOpenFilesSource(kind, () => readyFiles().map((item) => item.file))

  return { files, ready, options, phase, progress, result, error, notice, announcement, completedRuns, problem, canStart, addFiles, removeFile, moveFile, updateOptions, reset, start, cancel, dropResult }
}

export type KitTool<O extends object, I> = ReturnType<typeof useKitTool<O, I>>
