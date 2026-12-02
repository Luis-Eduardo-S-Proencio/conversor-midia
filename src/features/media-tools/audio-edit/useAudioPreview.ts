import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbort, userMessage } from '../../../core/user-error'
import { openMediaSession } from '../../../workers/media-tools-client'
import type { MediaTasks } from '../../../workers/media-tools.worker'
import type { RenderInput } from '../../../workers/media/render-audio'
import type { TaskSession } from '../../../workers/rpc-client'

/** Quanto som fica agendado à frente do que toca, em segundos. */
const AHEAD = 2
const CHUNK = 0.5
const CHANNELS = 2
/** Folga para o primeiro pedaço (e para um que chegou atrasado) entrar sem corte. */
const LEAD = 0.05
const TICK_MS = 50

/** O que toca: o resultado, só o trecho marcado ou o som original. */
export type PreviewKind = 'result' | 'excerpt' | 'original'

export interface Playing {
  kind: PreviewKind
  input: RenderInput
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Safari do iPhone: sem isto, a chave do modo silencioso cala o som tocado pela página. */
function preferPlayback() {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (session) session.type = 'playback'
}

/**
 * Ouvir a edição sem exportar: o Worker faz o som pelo mesmo caminho da exportação, meio segundo por vez, e a página
 * o toca pelo Web Audio, sempre uns segundos à frente. Nada é gravado; mudar a edição recomeça do ponto em que estava.
 */
export function useAudioPreview() {
  const [playing, setPlaying] = useState<Playing | null>(null)
  const [time, setTime] = useState(0)
  const [error, setError] = useState('')
  const context = useRef<AudioContext | null>(null)
  const session = useRef<TaskSession<MediaTasks> | null>(null)
  const clock = useRef({ id: 0, from: 0, startAt: 0, endAt: Number.POSITIVE_INFINITY })
  const nodes = useRef(new Set<AudioBufferSourceNode>())

  const silence = useCallback(() => {
    for (const node of nodes.current) {
      node.onended = null
      node.stop()
      node.disconnect()
    }
    nodes.current.clear()
  }, [])

  /** Onde está tocando, em segundos do que toca. */
  const position = useCallback((): number => {
    const { from, startAt, endAt } = clock.current
    const now = context.current?.currentTime ?? 0
    return from + Math.max(0, Math.min(now, endAt) - startAt)
  }, [])

  const stop = useCallback(() => {
    clock.current.id += 1
    silence()
    setPlaying(null)
  }, [silence])

  const play = useCallback(
    async (kind: PreviewKind, input: RenderInput, from: number) => {
      const id = ++clock.current.id
      silence()
      setError('')
      setPlaying({ kind, input })
      setTime(from)
      clock.current = { id, from, startAt: Number.POSITIVE_INFINITY, endAt: Number.POSITIVE_INFINITY }
      preferPlayback()
      const audio = context.current ?? new AudioContext({ latencyHint: 'playback' })
      context.current = audio
      const worker = session.current ?? openMediaSession()
      session.current = worker
      const current = () => clock.current.id === id
      try {
        if (audio.state === 'suspended') await audio.resume()
        await worker.call('openPreview', { id, from, rate: audio.sampleRate, channels: CHANNELS, ...input })
        let at = 0
        for (;;) {
          if (!current()) return
          if (at > 0 && at - audio.currentTime > AHEAD) {
            await wait(200)
            continue
          }
          const { planes, done } = await worker.call('readPreview', { id, seconds: CHUNK })
          if (!current()) return
          const frames = planes[0]?.length ?? 0
          if (frames > 0) {
            // Pedaço atrasado (ou o primeiro): o relógio anda junto, para a posição mostrada ser a que se ouve.
            const earliest = audio.currentTime + LEAD
            if (at < earliest) {
              clock.current.startAt = at === 0 ? earliest : clock.current.startAt + (earliest - at)
              at = earliest
            }
            const buffer = audio.createBuffer(CHANNELS, frames, audio.sampleRate)
            planes.forEach((plane, channel) => buffer.copyToChannel(plane as Float32Array<ArrayBuffer>, channel))
            const node = audio.createBufferSource()
            node.buffer = buffer
            node.connect(audio.destination)
            node.onended = () => {
              node.disconnect()
              nodes.current.delete(node)
            }
            node.start(at)
            nodes.current.add(node)
            at += frames / audio.sampleRate
          }
          if (done) break
        }
        if (at === 0) clock.current.startAt = audio.currentTime
        clock.current.endAt = Math.max(at, audio.currentTime)
        await wait(Math.max(0, clock.current.endAt - audio.currentTime) * 1000)
        if (current()) {
          setTime(position())
          setPlaying(null)
        }
      } catch (caught) {
        if (!current() || isAbort(caught)) return
        if (import.meta.env.DEV) console.warn(caught)
        stop()
        setError(userMessage(caught))
      }
    },
    [silence, stop, position],
  )

  // Enquanto toca, a posição anda na tela.
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setTime(position()), TICK_MS)
    return () => clearInterval(timer)
  }, [playing, position])

  useEffect(
    () => () => {
      clock.current.id += 1
      silence()
      void context.current?.close()
      session.current?.dispose()
    },
    [silence],
  )

  return { playing, time, error, play, stop, position }
}
