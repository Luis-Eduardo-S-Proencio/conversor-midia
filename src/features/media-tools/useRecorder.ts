import { useEffect, useRef, useState } from 'react'
import { runMedia } from '../../workers/media-tools-client'

/* Gravar pelo microfone, comum ao Gravar áudio e ao Editar vídeo. A gravação fica só na memória da aba. */

const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']

export type RecorderState = 'idle' | 'asking' | 'recording' | 'paused' | 'closing'

interface RecorderOptions {
  /** Começou de verdade (o microfone foi liberado). */
  onStart?: () => void
  /** A gravação pronta e a duração dela, em segundos. */
  onDone: (recording: Blob, seconds: number) => void
}

const UNSUPPORTED = 'Este navegador não grava áudio. Use uma versão recente do Chrome, Edge, Firefox ou Safari.'
const FAILURES: Record<string, string> = {
  NotAllowedError: 'O microfone foi bloqueado. Libere o microfone para este site nas permissões do navegador e tente novamente.',
  NotReadableError: 'O microfone está em uso por outro aplicativo. Feche-o e tente novamente.',
}
const NOTHING_RECORDED = 'Nada foi gravado. Grave por pelo menos um segundo e tente novamente.'

export function useRecorder({ onStart, onDone }: RecorderOptions) {
  const [state, setState] = useState<RecorderState>('idle')
  const [seconds, setSeconds] = useState(0)
  const [level, setLevel] = useState(0)
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const meter = useRef<{ context: AudioContext; frame: number } | null>(null)
  const clock = useRef({ total: 0, since: 0 })
  const mounted = useRef(false)

  function release() {
    if (meter.current) {
      cancelAnimationFrame(meter.current.frame)
      void meter.current.context.close()
      meter.current = null
    }
    for (const track of stream.current?.getTracks() ?? []) track.stop()
    stream.current = null
    recorder.current = null
    setLevel(0)
  }

  // Sair da tela desliga o microfone.
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      const active = recorder.current
      if (active && active.state !== 'inactive') {
        active.ondataavailable = null
        active.onstop = null
        active.stop()
      }
      if (meter.current) {
        cancelAnimationFrame(meter.current.frame)
        void meter.current.context.close()
      }
      for (const track of stream.current?.getTracks() ?? []) track.stop()
    }
  }, [])

  useEffect(() => {
    if (state !== 'recording') return
    const timer = window.setInterval(() => setSeconds(clock.current.total + (performance.now() - clock.current.since) / 1000), 200)
    return () => window.clearInterval(timer)
  }, [state])

  function startMeter(source: MediaStream) {
    const context = new AudioContext()
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    context.createMediaStreamSource(source).connect(analyser)
    const data = new Uint8Array(analyser.fftSize)
    const tick = () => {
      analyser.getByteTimeDomainData(data)
      setLevel(Math.max(...data.map((value) => Math.abs(value - 128))) / 128)
      if (meter.current) meter.current.frame = requestAnimationFrame(tick)
    }
    meter.current = { context, frame: requestAnimationFrame(tick) }
  }

  async function start() {
    setError('')
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices) {
      setError(UNSUPPORTED)
      return
    }
    setState('asking')
    let source: MediaStream
    try {
      source = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (failure) {
      setError((failure instanceof DOMException && FAILURES[failure.name]) || 'Nenhum microfone foi encontrado neste aparelho.')
      setState('idle')
      return
    }
    if (!mounted.current) {
      for (const track of source.getTracks()) track.stop()
      return
    }
    stream.current = source
    const type = TYPES.find((item) => MediaRecorder.isTypeSupported(item))
    const active = new MediaRecorder(source, { ...(type && { mimeType: type }), audioBitsPerSecond: 192_000 })
    const parts: Blob[] = []
    active.ondataavailable = (event) => {
      if (event.data.size > 0) parts.push(event.data)
    }
    active.onstop = () => {
      const counted = clock.current.total + (clock.current.since > 0 ? (performance.now() - clock.current.since) / 1000 : 0)
      const recording = new Blob(parts, { type: active.mimeType })
      release()
      if (recording.size === 0) {
        setError(NOTHING_RECORDED)
        setState('idle')
        return
      }
      setState('closing')
      // O relógio conta desde o toque, e o microfone demora um instante para ligar: vale a duração do que foi gravado.
      void runMedia('inspectAudio', { file: recording })
        .then(
          ({ duration }) => (duration > 0 ? duration : counted),
          () => counted,
        )
        .then((length) => {
          if (!mounted.current) return
          setState('idle')
          onDone(recording, length)
        })
    }
    recorder.current = active
    clock.current = { total: 0, since: performance.now() }
    onStart?.()
    setSeconds(0)
    active.start(1000)
    startMeter(source)
    setState('recording')
  }

  function togglePause() {
    const active = recorder.current
    if (!active) return
    if (state === 'recording') {
      active.pause()
      clock.current = { total: clock.current.total + (performance.now() - clock.current.since) / 1000, since: 0 }
      setState('paused')
    } else {
      active.resume()
      clock.current = { ...clock.current, since: performance.now() }
      setState('recording')
    }
  }

  /** Para e joga fora o que foi gravado. */
  function discard() {
    const active = recorder.current
    if (active) {
      active.ondataavailable = null
      active.onstop = null
      if (active.state !== 'inactive') active.stop()
    }
    release()
    setState('idle')
  }

  return { state, seconds, level, error, start, togglePause, stop: () => recorder.current?.stop(), discard }
}
