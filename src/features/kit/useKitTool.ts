import { useCallback, useEffect, useRef, useState } from 'react'
import { openedKind, toolById } from '../../app/tool-catalog'
import { FILE_KINDS, detectFileKind, kindList, type FileKind } from '../../core/file-kind'
import { formatBytes } from '../../core/format'
import { uniqueFileNames } from '../../core/image/output-name'
import { UserError, isAbort, userMessage } from '../../core/user-error'
import { useHandedOffFiles, useOpenFilesSource } from '../shared/file-handoff'
import type { InputSpec, KitFile, OutputFile, RunResult, ToolDefinition } from './types'

export type KitPhase = 'idle' | 'processing' | 'done' | 'failed'

export interface KitResult extends Omit<RunResult, 'files'> {
  files: ReadonlyArray<OutputFile & { url: string }>
}

let lastId = 0

function rejection(file: File, kind: FileKind, input: InputSpec): string | null {
  if (file.size === 0) return 'O arquivo está vazio.'
  if (file.size > input.maxBytes) return `O arquivo tem mais de ${formatBytes(input.maxBytes)}, o limite por arquivo.`
  if (input.kinds.includes(kind)) return null
  const expected = `Escolha ${kindList(input.kinds)}.`
  if (kind === 'legacy-office') return 'É um documento do Office no formato antigo (.doc, .xls, .ppt) ou com senha. Salve uma cópia no formato atual, sem senha, e escolha a cópia.'
  if (kind === 'unknown') return `O conteúdo deste arquivo não é de um formato aceito. ${expected}`
  return `Este arquivo é ${FILE_KINDS[kind].label}, que esta ferramenta não abre. ${expected}`
}

/**
 * Estado de uma ferramenta do kit: arquivos (validados pelo conteúdo), opções, processamento e resultado.
 * URLs temporárias são liberadas ao remover o arquivo, descartar o resultado ou sair da tela.
 */
export function useKitTool<O extends object, I>(tool: ToolDefinition<O, I>) {
  const [files, setFiles] = useState<ReadonlyArray<KitFile<I>>>([])
  const [options, setOptions] = useState<O>(tool.defaults)
  const [phase, setPhase] = useState<KitPhase>('idle')
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<KitResult | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const [completedRuns, setCompletedRuns] = useState(0)

  const filesRef = useRef(files)
  const optionsRef = useRef(options)
  const urls = useRef(new Map<string, string>())
  const resultUrls = useRef<string[]>([])
  const opening = useRef(new Map<string, AbortController>())
  const running = useRef<AbortController | null>(null)

  const commitFiles = useCallback((next: ReadonlyArray<KitFile<I>>) => {
    filesRef.current = next
    setFiles(next)
  }, [])

  const dropResult = useCallback(() => {
    for (const url of resultUrls.current) URL.revokeObjectURL(url)
    resultUrls.current = []
    setResult(null)
    setPhase('idle')
    setError('')
  }, [])

  const releaseFile = useCallback((id: string) => {
    opening.current.get(id)?.abort()
    opening.current.delete(id)
    const url = urls.current.get(id)
    if (url) URL.revokeObjectURL(url)
    urls.current.delete(id)
  }, [])

  useEffect(() => {
    const openingFiles = opening.current
    const thumbnails = urls.current
    return () => {
      running.current?.abort()
      running.current = null
      for (const controller of openingFiles.values()) controller.abort()
      openingFiles.clear()
      for (const url of thumbnails.values()) URL.revokeObjectURL(url)
      thumbnails.clear()
      for (const url of resultUrls.current) URL.revokeObjectURL(url)
      resultUrls.current = []
    }
  }, [])

  const patch = useCallback(
    (id: string, changes: Partial<KitFile<I>>) => {
      commitFiles(filesRef.current.map((item) => (item.id === id ? { ...item, ...changes } : item)))
      if (changes.status !== 'ready') return
      const adjusted = tool.onFiles?.(filesRef.current, optionsRef.current)
      if (!adjusted) return
      optionsRef.current = { ...optionsRef.current, ...adjusted }
      setOptions(optionsRef.current)
    },
    [commitFiles, tool],
  )

  const open = useCallback(
    async (id: string, file: File) => {
      const { input, inspect } = tool
      if (!input) return
      const controller = new AbortController()
      opening.current.set(id, controller)
      const reject = (message: string) => {
        patch(id, { status: 'rejected', message })
        setAnnouncement(`${file.name} recusado. ${message}`)
      }
      try {
        const kind = await detectFileKind(file)
        if (controller.signal.aborted) return
        const reason = rejection(file, kind, input)
        if (reason) return reject(reason)
        const inspected = inspect ? await inspect(file, kind, controller.signal) : undefined
        if (controller.signal.aborted) return
        let thumbnailUrl: string | undefined
        if (inspected?.thumbnail) {
          thumbnailUrl = URL.createObjectURL(inspected.thumbnail)
          urls.current.set(id, thumbnailUrl)
        }
        patch(id, { kind, status: 'ready', meta: inspected?.meta, info: inspected?.info, thumbnailUrl })
        setAnnouncement(`${file.name} pronto.`)
      } catch (failure) {
        if (isAbort(failure) || controller.signal.aborted) return
        if (import.meta.env.DEV) console.error(failure)
        reject(failure instanceof UserError ? failure.message : 'Não foi possível abrir este arquivo. Ele pode estar corrompido.')
      } finally {
        opening.current.delete(id)
      }
    },
    [tool, patch],
  )

  const addFiles = useCallback(
    (incoming: File[]) => {
      const { input } = tool
      if (!input || incoming.length === 0 || running.current) return
      const max = input.max ?? 1
      dropResult()
      let current = filesRef.current
      if (max === 1) {
        for (const item of current) releaseFile(item.id)
        current = []
      }
      const accepted = incoming.slice(0, Math.max(0, max - current.length)).map((file) => ({ id: `item-${++lastId}`, file, kind: 'unknown' as FileKind, status: 'opening' as const }))
      const left = incoming.length - accepted.length
      setNotice(left === 0 ? '' : max === 1 ? 'Só o primeiro arquivo foi aberto: esta ferramenta trabalha com um por vez.' : `${left === 1 ? '1 arquivo ficou' : `${left} arquivos ficaram`} de fora: o limite é de ${max} por vez.`)
      commitFiles([...current, ...accepted])
      setAnnouncement('Abrindo…')
      for (const item of accepted) void open(item.id, item.file)
    },
    [tool, commitFiles, dropResult, open, releaseFile],
  )

  const removeFile = useCallback(
    (id: string) => {
      if (running.current) return
      releaseFile(id)
      dropResult()
      commitFiles(filesRef.current.filter((item) => item.id !== id))
    },
    [commitFiles, dropResult, releaseFile],
  )

  const moveFile = useCallback(
    (id: string, step: -1 | 1) => {
      const from = filesRef.current.findIndex((item) => item.id === id)
      const to = from + step
      const item = filesRef.current[from]
      if (running.current || !item || to < 0 || to >= filesRef.current.length) return
      const next = filesRef.current.toSpliced(from, 1).toSpliced(to, 0, item)
      dropResult()
      commitFiles(next)
      setAnnouncement(`${item.file.name}: posição ${to + 1} de ${next.length}.`)
    },
    [commitFiles, dropResult],
  )

  const updateOptions = useCallback(
    (changes: Partial<O>) => {
      optionsRef.current = { ...optionsRef.current, ...changes }
      setOptions(optionsRef.current)
      // O resultado sempre reflete as opções atuais.
      if (!running.current && resultUrls.current.length > 0) dropResult()
      else setError('')
    },
    [dropResult],
  )

  const reset = useCallback(() => {
    running.current?.abort()
    running.current = null
    for (const item of filesRef.current) releaseFile(item.id)
    dropResult()
    commitFiles([])
    optionsRef.current = tool.defaults
    setOptions(tool.defaults)
    setNotice('')
    setAnnouncement('')
  }, [commitFiles, dropResult, releaseFile, tool])

  const ready = files.filter((item) => item.status === 'ready')
  const opened = files.some((item) => item.status === 'opening')
  const min = tool.input ? (tool.input.min ?? 1) : 0
  const problem = ready.length < min ? null : (tool.validate?.(options, ready) ?? null)
  const canStart = !opened && ready.length >= min && problem === null && phase !== 'processing'

  const start = useCallback(async () => {
    if (running.current) return
    const controller = new AbortController()
    running.current = controller
    dropResult()
    setPhase('processing')
    setProgress(0)
    setAnnouncement(`${tool.busyLabel}…`)
    try {
      const output = await tool.run({
        files: filesRef.current.filter((item) => item.status === 'ready'),
        options: optionsRef.current,
        signal: controller.signal,
        onProgress: (value) => {
          if (running.current === controller) setProgress(value)
        },
      })
      if (controller.signal.aborted) return
      const names = uniqueFileNames(output.files.map((file) => file.name), [])
      const done = output.files.map((file, index) => {
        const url = URL.createObjectURL(file.blob)
        resultUrls.current.push(url)
        return { ...file, name: names[index] ?? file.name, url }
      })
      setResult({ ...output, files: done })
      setPhase('done')
      setAnnouncement(`${tool.doneLabel}. Pronto para baixar.`)
      setCompletedRuns((count) => count + 1)
    } catch (failure) {
      if (isAbort(failure) || controller.signal.aborted) return
      if (import.meta.env.DEV) console.error(failure)
      const message = userMessage(failure)
      setError(message)
      setPhase('failed')
      setAnnouncement(message)
    } finally {
      if (running.current === controller) running.current = null
    }
  }, [tool, dropResult])

  const cancel = useCallback(() => {
    running.current?.abort()
    running.current = null
    setPhase('idle')
    setAnnouncement('Cancelado.')
  }, [])

  const kind = openedKind(toolById(tool.id))
  const acceptsHandOff = useCallback(
    (incoming: File[]) => {
      if (tool.input) addFiles(incoming)
    },
    [tool, addFiles],
  )
  useHandedOffFiles(kind, acceptsHandOff, reset)
  useOpenFilesSource(kind, () => filesRef.current.filter((item) => item.status === 'ready').map((item) => item.file))

  return { files, ready, options, phase, progress, result, error, notice, announcement, completedRuns, problem, canStart, addFiles, removeFile, moveFile, updateOptions, reset, start, cancel, dropResult }
}

export type KitTool<O extends object, I> = ReturnType<typeof useKitTool<O, I>>
