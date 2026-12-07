import { CircleCheck, Mic, Pause, Play, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { formatTime } from '../../core/video/time'
import { runMedia } from '../../workers/media-tools-client'
import type { RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { AUDIO_DEFAULTS, audioFields, audioOutput, durationLabel, type AudioOptions } from './common'

/* Gravar áudio pelo microfone. A gravação fica só na memória da aba. */

interface RecordOptions extends AudioOptions {
  recording: Blob | null
  seconds: number
}

const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
const MAX_SECONDS = 2 * 60 * 60

type State = 'idle' | 'asking' | 'recording' | 'paused'

function RecordWorkspace({ options, onChange, busy }: WorkspaceProps<RecordOptions, unknown>) {
  const [state, setState] = useState<State>('idle')
  const [seconds, setSeconds] = useState(0)
  const [level, setLevel] = useState(0)
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const meter = useRef<{ context: AudioContext; frame: number } | null>(null)
  const clock = useRef({ total: 0, since: 0 })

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
  useEffect(
    () => () => {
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
    },
    [],
  )

  useEffect(() => {
    if (state !== 'recording') return
    const timer = window.setInterval(() => {
      const total = clock.current.total + (performance.now() - clock.current.since) / 1000
      setSeconds(total)
      if (total >= MAX_SECONDS) recorder.current?.stop()
    }, 200)
    return () => window.clearInterval(timer)
  }, [state])

  useEffect(() => {
    const element = audio.current
    if (!options.recording || !element) return
    const url = URL.createObjectURL(options.recording)
    element.src = url
    return () => {
      element.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [options.recording])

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
      setError('Este navegador não grava áudio. Use uma versão recente do Chrome, Edge, Firefox ou Safari.')
      return
    }
    setState('asking')
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (failure) {
      const denied = failure instanceof DOMException && failure.name === 'NotAllowedError'
      setError(denied ? 'O microfone foi bloqueado. Libere o microfone para este site nas permissões do navegador e tente de novo.' : 'Nenhum microfone foi encontrado neste aparelho.')
      setState('idle')
      return
    }
    const type = TYPES.find((item) => MediaRecorder.isTypeSupported(item))
    const active = new MediaRecorder(stream.current, { ...(type && { mimeType: type }), audioBitsPerSecond: 192_000 })
    const parts: Blob[] = []
    active.ondataavailable = (event) => {
      if (event.data.size > 0) parts.push(event.data)
    }
    active.onstop = () => {
      const length = clock.current.total + (clock.current.since > 0 ? (performance.now() - clock.current.since) / 1000 : 0)
      onChange({ recording: new Blob(parts, { type: active.mimeType }), seconds: length })
      release()
      setState('idle')
    }
    recorder.current = active
    clock.current = { total: 0, since: performance.now() }
    onChange({ recording: null, seconds: 0 })
    setSeconds(0)
    active.start(1000)
    startMeter(stream.current)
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

  const live = state === 'recording' || state === 'paused'
  return (
    <div className="grid justify-items-center gap-6 rounded-lg border border-border bg-bg px-4 py-10">
      <div className="grid place-items-center">
        <span aria-hidden="true" className={cx('col-start-1 row-start-1 size-28 rounded-full transition-transform duration-(--dur-1)', live ? 'bg-accent-soft' : 'bg-surface-2')} style={{ scale: `${1 + (state === 'recording' ? level * 0.6 : 0)}` }} />
        {/* `relative`: o círculo de trás tem `scale` (vira camada própria) e cobria o microfone, que parecia um círculo vazio. */}
        <span aria-hidden="true" className={cx('relative col-start-1 row-start-1 grid size-20 place-items-center rounded-full', live ? 'bg-accent-solid text-on-accent' : options.recording ? 'bg-surface-3 text-success' : 'bg-surface-3 text-fg')}>
          {!live && options.recording ? <CircleCheck size={32} strokeWidth={1.75} /> : <Mic size={32} strokeWidth={1.75} />}
        </span>
      </div>
      <p className="text-display text-fg tabular-nums">{formatTime(live ? seconds : options.seconds)}</p>
      <p role="status" className="text-sm text-fg-muted">
        {state === 'recording' ? 'Gravando' : state === 'paused' ? 'Em pausa' : state === 'asking' ? 'Esperando a permissão do microfone…' : options.recording ? 'Gravação pronta. Ouça e salve.' : 'O som fica só neste aparelho.'}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {live ? (
          <>
            <Button size="lg" icon={state === 'recording' ? Pause : Play} onClick={togglePause}>
              {state === 'recording' ? 'Pausar' : 'Continuar'}
            </Button>
            <Button size="lg" variant="primary" icon={Square} onClick={() => recorder.current?.stop()}>
              Parar
            </Button>
          </>
        ) : (
          <Button size="lg" variant={options.recording ? 'secondary' : 'primary'} icon={Mic} disabled={busy || state === 'asking'} onClick={() => void start()}>
            {options.recording ? 'Gravar de novo' : 'Gravar'}
          </Button>
        )}
      </div>
      {/* Som da própria pessoa: não há legenda a oferecer. */}
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audio} controls className={cx('w-full max-w-md', (!options.recording || live) && 'hidden')} aria-label="Gravação" />
      {error && (
        <Alert variant="error" title="Não deu para gravar">
          {error}
        </Alert>
      )}
    </div>
  )
}

export const record: ToolDefinition<RecordOptions, unknown> = {
  id: 'audio-record',
  lead: 'Grave pelo microfone e salve em MP3, M4A, WAV ou OGG.',
  stageTitle: 'Gravação',
  Workspace: RecordWorkspace,
  defaults: { ...AUDIO_DEFAULTS, recording: null, seconds: 0 },
  fields: audioFields<RecordOptions>(),
  caveat: 'A gravação não é enviada a lugar nenhum e se perde ao sair da página sem salvar.',
  validate: (options) => (options.recording ? null : 'Grave alguma coisa primeiro.'),
  // Antes de gravar, o rosa é do "Gravar", no palco; depois, do "Salvar gravação".
  secondaryAction: (options) => options.recording === null,
  action: 'Salvar gravação',
  busyLabel: 'Preparando a gravação',
  doneLabel: 'Gravação pronta',
  downloadLabel: 'Baixar gravação',
  againLabel: 'Gravar outra',
  async run({ options, signal, onProgress }): Promise<RunResult> {
    if (!options.recording) throw new Error('Sem gravação')
    const { blob, duration } = await runMedia('convertAudio', { file: options.recording, output: audioOutput(options) }, { signal, onProgress })
    const now = new Date()
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`
    return { files: [{ name: `gravacao-${stamp}.${options.target}`, blob }], details: [{ label: 'Duração', value: durationLabel(duration) }] }
  },
}
