import { useCallback, useEffect, useState } from 'react'
import type { RunResult } from '../kit/types'
import type { Operation } from '../../core/operation'
import { useOperationTime } from '../../components/tool/processing'
import { measuredOf, operationOf, useRun, type DoneResult, type RunPhase, type RunTask } from '../kit/useRun'

interface ExportOptions {
  /** O que está sendo exportado (a edição e as opções): mudou, o resultado anterior deixa de valer. */
  stamp: unknown
  run: (task: RunTask) => Promise<RunResult>
  busyLabel: string
  doneLabel: string
  /** O arquivo que está sendo exportado, ou quantos são. */
  subject?: string
}

export interface Exporter {
  phase: RunPhase
  /** A exportação em andamento, como a tela a mostra. */
  operation: Operation | null
  result: DoneResult | null
  error: string
  completedRuns: number
  announcement: string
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
export function useExport({ stamp, run, busyLabel, doneLabel, subject }: ExportOptions): Exporter {
  const [announcement, setAnnouncement] = useState('')
  const running = useRun({ busyLabel, doneLabel, announce: setAnnouncement })
  const { phase, progress, stage, result, error, completedRuns, start, cancel, drop } = running
  const hint = useOperationTime({ progress: measuredOf(progress), active: phase === 'processing', stage })
  const [startedWith, setStartedWith] = useState<{ stamp: unknown } | null>(null)
  const finished = phase === 'done' || phase === 'failed'
  const stale = finished && startedWith !== null && !Object.is(startedWith.stamp, stamp)

  useEffect(() => {
    if (stale) drop()
  }, [stale, drop])

  return {
    phase: stale ? 'idle' : phase,
    operation: operationOf(running, busyLabel, { subject, hint }),
    result: stale ? null : result,
    error,
    completedRuns,
    announcement,
    doneLabel,
    start: useCallback(() => {
      setStartedWith({ stamp })
      void start(run)
    }, [stamp, start, run]),
    cancel,
    discard: drop,
  }
}
