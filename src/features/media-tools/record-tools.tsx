import { CircleCheck, Mic, Pause, Play, Square } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { formatTime } from '../../core/video/time'
import { runMedia } from '../../workers/media-tools-client'
import type { RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { AUDIO_DEFAULTS, audioFields, audioOutput, durationLabel, type AudioOptions } from './common'
import { useRecorder } from './useRecorder'

/* Gravar áudio pelo microfone. A gravação fica só na memória da aba. */

interface RecordOptions extends AudioOptions {
  recording: Blob | null
  seconds: number
}

function RecordWorkspace({ options, onChange, busy }: WorkspaceProps<RecordOptions, unknown>) {
  const audio = useRef<HTMLAudioElement>(null)
  const { state, seconds, level, error, start, togglePause, stop } = useRecorder({
    onStart: () => onChange({ recording: null, seconds: 0 }),
    onDone: (recording, length) => onChange({ recording, seconds: length }),
  })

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
      <p className="text-display text-fg tabular-nums">{formatTime(live || state === 'closing' ? seconds : options.seconds)}</p>
      <p role="status" className="text-sm text-fg-muted">
        {state === 'recording' ? 'Gravando' : state === 'paused' ? 'Em pausa' : state === 'asking' ? 'Aguardando a permissão do microfone…' : state === 'closing' ? 'Preparando a gravação…' : options.recording ? 'Gravação pronta. Ouça e salve.' : 'O áudio fica apenas neste aparelho.'}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {live ? (
          <>
            <Button size="lg" icon={state === 'recording' ? Pause : Play} onClick={togglePause}>
              {state === 'recording' ? 'Pausar' : 'Continuar'}
            </Button>
            <Button size="lg" variant="primary" icon={Square} onClick={stop}>
              Parar
            </Button>
          </>
        ) : (
          <Button size="lg" variant={options.recording ? 'secondary' : 'primary'} icon={Mic} disabled={busy || state !== 'idle'} onClick={() => void start()}>
            {options.recording ? 'Gravar novamente' : 'Gravar'}
          </Button>
        )}
      </div>
      {/* Som da própria pessoa: não há legenda a oferecer. */}
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audio} controls className={cx('w-full max-w-md', (!options.recording || live) && 'hidden')} aria-label="Gravação" />
      {error && (
        <Alert variant="error" title="Não foi possível gravar">
          {error}
        </Alert>
      )}
    </div>
  )
}

export const record: ToolDefinition<RecordOptions, unknown> = {
  id: 'audio-record',
  stageTitle: 'Gravação',
  Workspace: RecordWorkspace,
  defaults: { ...AUDIO_DEFAULTS, recording: null, seconds: 0 },
  fields: () => audioFields<RecordOptions>(),
  caveat: 'A gravação não é enviada a nenhum servidor e será perdida se você sair da página sem salvar. Grave outras pessoas apenas com o consentimento delas.',
  validate: (options) => (options.recording ? null : 'Faça uma gravação primeiro.'),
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
