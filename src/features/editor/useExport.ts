import { useCallback, useEffect, useState } from 'react'
import type { RunResult } from '../kit/types'
import { useRun, type DoneResult, type RunPhase, type RunTask } from '../kit/useRun'

interface ExportOptions {
  /** O que está sendo exportado (a edição e as opções): mudou, o resultado anterior deixa de valer. */
  stamp: unknown
  run: (task: RunTask) => Promise<RunResult>
  busyLabel: string
  doneLabel: string
}

export interface Exporter {
  phase: RunPhase
  progress: number
  result: DoneResult | null
  error: string
  completedRuns: number
  announcement: string
  busyLabel: string
  doneLabel: string
  start: () => void
  cancel: () => void
  /** Descarta o resultado e volta às opções. */
  discard: () => void
}

/**
 * Exportação de um editor: uma por vez, com todas as edições juntas. O resultado fica à mão (fechar o painel por
 * engano não o perde) até a edição ou as opções mudarem.
 */
export function useExport({ stamp, run, busyLabel, doneLabel }: ExportOptions): Exporter {
  const [announcement, setAnnouncement] = useState('')
  const { phase, progress, result, error, completedRuns, start, cancel, drop } = useRun({ busyLabel, doneLabel, announce: setAnnouncement })
  const [startedWith, setStartedWith] = useState<{ stamp: unknown } | null>(null)
  const finished = phase === 'done' || phase === 'failed'
  const stale = finished && startedWith !== null && !Object.is(startedWith.stamp, stamp)

  useEffect(() => {
    if (stale) drop()
  }, [stale, drop])

  return {
    phase: stale ? 'idle' : phase,
    progress,
    result: stale ? null : result,
    error,
    completedRuns,
    announcement,
    busyLabel,
    doneLabel,
    start: useCallback(() => {
      setStartedWith({ stamp })
      void start(run)
    }, [stamp, start, run]),
    cancel,
    discard: drop,
  }
}
