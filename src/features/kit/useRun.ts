import { useCallback, useEffect, useRef, useState } from 'react'
import { uniqueFileNames } from '../../core/image/output-name'
import { isAbort, userMessage } from '../../core/user-error'
import type { OutputFile, RunResult } from './types'

export type RunPhase = 'idle' | 'processing' | 'done' | 'failed'

/** Resultado pronto, com as URLs temporárias da prévia. */
export interface DoneResult extends Omit<RunResult, 'files'> {
  files: ReadonlyArray<OutputFile & { url: string }>
}

export interface RunTask {
  signal: AbortSignal
  /** De 0 a 1, da etapa `stage` quando houver. */
  onProgress: (value: number, stage?: string) => void
}

interface RunLabels {
  busyLabel: string
  doneLabel: string
  /** Avisos para o leitor de tela. */
  announce: (message: string) => void
}

/**
 * Um processamento por vez, com progresso, cancelamento e resultado. Comum às ferramentas do kit e à exportação
 * dos editores. As URLs do resultado são liberadas ao descartá-lo ou sair da tela.
 */
export function useRun({ busyLabel, doneLabel, announce }: RunLabels) {
  const [phase, setPhase] = useState<RunPhase>('idle')
  const [progress, setProgress] = useState(0)
  /** A etapa em andamento, quando o processamento tem mais de uma ("Baixando o modelo"); vazia, vale o nome do processamento. */
  const [stage, setStage] = useState('')
  const [result, setResult] = useState<DoneResult | null>(null)
  const [error, setError] = useState('')
  const [completedRuns, setCompletedRuns] = useState(0)
  const running = useRef<AbortController | null>(null)
  const urls = useRef<string[]>([])
  const releaseExtra = useRef<(() => void) | undefined>(undefined)

  const releaseUrls = useCallback(() => {
    for (const url of urls.current) URL.revokeObjectURL(url)
    urls.current = []
    releaseExtra.current?.()
    releaseExtra.current = undefined
  }, [])

  /** Descarta o resultado (ou o erro) e volta ao começo. */
  const drop = useCallback(() => {
    releaseUrls()
    setResult(null)
    setPhase('idle')
    setError('')
  }, [releaseUrls])

  const stop = useCallback(() => {
    running.current?.abort()
    running.current = null
  }, [])

  useEffect(
    () => () => {
      stop()
      releaseUrls()
    },
    [stop, releaseUrls],
  )

  const start = useCallback(
    async (run: (task: RunTask) => Promise<RunResult>) => {
      if (running.current) return
      const controller = new AbortController()
      running.current = controller
      drop()
      setPhase('processing')
      setProgress(0)
      setStage('')
      announce(`${busyLabel}…`)
      let current = ''
      try {
        const output = await run({
          signal: controller.signal,
          onProgress: (value, next = '') => {
            if (running.current !== controller) return
            setProgress(value)
            if (next === current) return
            current = next
            setStage(next)
            if (next) announce(`${next}…`)
          },
        })
        if (controller.signal.aborted) {
          output.release?.()
          return
        }
        releaseExtra.current = output.release
        const names = uniqueFileNames(
          output.files.map((file) => file.name),
          [],
        )
        const files = output.files.map((file, index) => {
          const url = URL.createObjectURL(file.blob)
          urls.current.push(url)
          return { ...file, name: names[index] ?? file.name, url }
        })
        setResult({ ...output, files })
        setPhase('done')
        announce(`${doneLabel}. Pronto para baixar.`)
        setCompletedRuns((count) => count + 1)
      } catch (failure) {
        if (isAbort(failure) || controller.signal.aborted) return
        if (import.meta.env.DEV) console.error(failure)
        const message = userMessage(failure)
        setError(message)
        setPhase('failed')
        announce(message)
      } finally {
        if (running.current === controller) running.current = null
      }
    },
    [busyLabel, doneLabel, announce, drop],
  )

  const cancel = useCallback(() => {
    stop()
    setPhase('idle')
    announce('Cancelado.')
  }, [stop, announce])

  /** Lido nos eventos, onde o estado da última renderização pode estar atrasado. */
  const isRunning = useCallback(() => running.current !== null, [])

  return { phase, progress, stage, result, error, completedRuns, start, cancel, stop, drop, isRunning }
}
