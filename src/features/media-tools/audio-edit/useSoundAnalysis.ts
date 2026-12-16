import { useEffect, useMemo, useRef, useState } from 'react'
import type { Levels } from '../../../core/audio/levels'
import { userMessage } from '../../../core/user-error'
import { runMedia } from '../../../workers/media-tools-client'

interface AnalysisSound {
  id: string
  file: File
}

export interface AnalysisWants {
  /** Força da redução de ruído (de 10 a 100), quando ligada. */
  denoise: number | null
  /** O plano precisa do nível de depois de tirar o ruído (para achar as pausas ou nivelar). */
  clean: boolean
}

export type JobKind = 'levels' | 'noise' | 'clean'

interface Job {
  key: string
  kind: JobKind
  sound: AnalysisSound
  strength: number
}

const LABELS: Record<JobKind, string> = { levels: 'Lendo o áudio', noise: 'Analisando o ruído', clean: 'Analisando o áudio sem o ruído' }

/** Mexer na intensidade espera um pouco: arrastar o controle não mede o som a cada passo. */
const SETTLE_MS = 400

const keyOf = (kind: JobKind, id: string, strength = 0) => (kind === 'clean' ? `${id}:clean:${strength}` : `${id}:${kind}`)

function useSettled<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}

/** O que já foi medido. Muda só quando chega uma medida (ou a redução de ruído muda). */
export interface Measured {
  /** Nível do som como está no arquivo. */
  levels: (id: string) => Levels | null
  /** Retrato do ruído, com a redução ligada. */
  noise: (id: string) => Float32Array | null
  /** Nível de depois de reduzir o ruído, na intensidade escolhida. */
  clean: (id: string) => Levels | null
}

export interface SoundAnalysis {
  measured: Measured
  /** O que está sendo medido agora. */
  working: { kind: JobKind; id: string; label: string; name: string; progress: number } | null
  /** Os sons (identificadores) que não deu para medir. */
  failed: readonly string[]
}

/**
 * Medidas de cada som, feitas uma vez, uma por vez, cada uma num Worker que se encerra no fim: o nível (para a
 * onda, as pausas e o nivelar) e, com a redução de ruído ligada, o retrato do ruído e o nível sem ele. Mudar os
 * ajustes depois não lê o arquivo de novo (só a intensidade do ruído pede outra medida).
 */
export function useSoundAnalysis(sounds: readonly AnalysisSound[], wants: AnalysisWants): SoundAnalysis {
  const [results, setResults] = useState<Readonly<Record<string, Levels | Float32Array>>>({})
  const [failed, setFailed] = useState<Readonly<Record<string, string>>>({})
  const [working, setWorking] = useState<{ key: string; progress: number } | null>(null)
  const strength = useSettled(wants.denoise, SETTLE_MS)

  const jobs = useMemo(() => {
    const make = (kind: JobKind) => sounds.map((sound): Job => ({ key: keyOf(kind, sound.id, strength ?? 0), kind, sound, strength: strength ?? 0 }))
    return [...make('levels'), ...(strength !== null ? make('noise') : []), ...(strength !== null && wants.clean ? make('clean') : [])]
  }, [sounds, strength, wants.clean])

  const found = jobs.find(({ key, kind, sound }) => !(key in results) && !(key in failed) && (kind !== 'clean' || keyOf('noise', sound.id) in results))
  const next = found && { ...found, noise: results[keyOf('noise', found.sound.id)] as Float32Array | undefined }
  const pending = useRef(next)
  useEffect(() => {
    pending.current = next
  })
  const nextKey = next?.key

  useEffect(() => {
    const job = pending.current
    if (!job || job.key !== nextKey) return
    const controller = new AbortController()
    const options = { signal: controller.signal, onProgress: (progress: number) => setWorking({ key: job.key, progress }) }
    setWorking({ key: job.key, progress: 0 })
    const { file, id } = job.sound
    const { noise } = job
    const task: Promise<Levels | Float32Array> =
      job.kind === 'levels' ? runMedia('audioLevels', { file }, options) : job.kind === 'noise' ? runMedia('noiseProfile', { file }, options) : runMedia('audioLevels', { file, noise, strength: job.strength / 100 }, options)
    task.then(
      (result) => {
        // Da redução de ruído, só a medida da intensidade de agora fica guardada.
        setResults((current) => ({ ...Object.fromEntries(Object.entries(current).filter(([key]) => job.kind !== 'clean' || !key.startsWith(`${id}:clean:`))), [job.key]: result }))
        setWorking(null)
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        if (import.meta.env.DEV) console.warn(error)
        setFailed((current) => ({ ...current, [job.key]: userMessage(error) }))
        setWorking(null)
      },
    )
    return () => controller.abort()
    // Só um pedido novo (outro som, outra medida) recomeça; os resultados chegam por aqui mesmo.
  }, [nextKey])

  const measured = useMemo((): Measured => {
    const pick = <T,>(key: string) => (results[key] as T | undefined) ?? null
    return {
      levels: (id) => pick<Levels>(keyOf('levels', id)),
      noise: (id) => (strength !== null ? pick<Float32Array>(keyOf('noise', id)) : null),
      clean: (id) => (strength !== null && strength === wants.denoise ? pick<Levels>(keyOf('clean', id, strength)) : null),
    }
  }, [results, strength, wants.denoise])

  const current = working && jobs.find((job) => job.key === working.key)
  return {
    measured,
    working: current ? { kind: current.kind, id: current.sound.id, label: LABELS[current.kind], name: current.sound.file.name, progress: working.progress } : null,
    failed: sounds.filter(({ id }) => Object.keys(failed).some((key) => key.startsWith(`${id}:`))).map(({ id }) => id),
  }
}
