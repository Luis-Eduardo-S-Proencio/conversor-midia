import { useCallback, useEffect, useRef, useState } from 'react'
import { uniqueFileNames } from '../../core/image/output-name'
import { samePercent, type Operation } from '../../core/operation'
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
  /** O que começa agora, dentro do mesmo progresso ("Gravando o PDF"): não muda a porcentagem nem a estimativa. */
  onStep: (text: string) => void
}

interface RunLabels {
  busyLabel: string
  doneLabel: string
  /** Avisos para o leitor de tela. */
  announce: (message: string) => void
}

/** O que a tela mostra de um processamento em andamento; `null` quando não há nenhum. */
export function operationOf({ phase, progress, stage, step, runId }: Pick<Run, 'phase' | 'progress' | 'stage' | 'step' | 'runId'>, title: string, extra: Pick<Operation, 'subject' | 'hint'>): Operation | null {
  if (phase !== 'processing') return null
  return { id: runId, title, value: measuredOf(progress), ...(stage && stage !== title && { stage }), ...(step && { step }), ...extra }
}

/** Zero é "ainda não se sabe": o primeiro número de verdade é o que liga a porcentagem. */
export const measuredOf = (progress: number): number | undefined => (progress > 0 ? progress : undefined)

export type Run = ReturnType<typeof useRun>

/**
 * Um processamento por vez, com progresso, cancelamento e resultado. Comum às ferramentas do kit e à exportação
 * dos editores. As URLs do resultado são liberadas ao descartá-lo ou sair da tela.
 */
export function useRun({ busyLabel, doneLabel, announce }: RunLabels) {
  const [phase, setPhase] = useState<RunPhase>('idle')
  const [progress, setProgress] = useState(0)
  /** A etapa em andamento, quando o processamento tem mais de uma ("Baixando o modelo"); vazia, vale o nome do processamento. */
  const [stage, setStage] = useState('')
  const [step, setStep] = useState('')
  /** Muda a cada começo: a tela não continua a animação de uma execução em outra. */
  const [runId, setRunId] = useState(0)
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
      setStep('')
      setRunId((id) => id + 1)
      announce(`${busyLabel}…`)
      let current = ''
      try {
        const output = await run({
          signal: controller.signal,
          onProgress: (value, next = '') => {
            if (running.current !== controller) return
            // A mesma porcentagem não refaz a tela (que pode ter uma prévia pesada).
            setProgress((shown) => (samePercent(shown, value) ? shown : value))
            if (next === current) return
            current = next
            setStage(next)
            setStep('')
            if (next) announce(`${next}…`)
          },
          // Uma mensagem que chega depois de cancelar, ou de outra execução, não é desta tela.
          onStep: (text) => {
            if (running.current === controller) setStep(text)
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

  /** Um arquivo do resultado refeito na prévia dele (a borracha do Remover fundo): os outros ficam. */
  const replaceFile = useCallback((index: number, blob: Blob) => {
    const url = URL.createObjectURL(blob)
    urls.current.push(url)
    setResult((current) => current && { ...current, files: current.files.map((file, at) => (at === index ? { ...file, blob, url } : file)) })
  }, [])

  /** Lido nos eventos, onde o estado da última renderização pode estar atrasado. */
  const isRunning = useCallback(() => running.current !== null, [])

  return { phase, progress, stage, step, runId, result, error, completedRuns, start, cancel, stop, drop, isRunning, replaceFile }
}
