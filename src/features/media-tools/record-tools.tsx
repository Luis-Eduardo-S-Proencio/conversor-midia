import { CircleCheck, Mic, Pause, Play, Square } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { cx } from '../../components/ui/cx'
import { formatTime } from '../../core/video/time'
import { runMedia } from '../../workers/media-tools-client'
import type { RunResult, ToolDefinition, UnsavedWork, WorkspaceProps } from '../kit/types'
import { AUDIO_DEFAULTS, audioFields, audioOutput, durationLabel, type AudioOptions } from './common'
import { useRecorder } from './useRecorder'

/* Gravar áudio pelo microfone. A gravação fica só na memória da aba. */

interface RecordOptions extends AudioOptions {
  recording: Blob | null
  seconds: number
  /** O microfone está ligado (gravando ou em pausa), ou a gravação está sendo preparada. */
  live: boolean
}

const DISCARD = { title: 'Descartar a gravação?', description: 'A gravação ainda não foi baixada e será perdida.', confirmLabel: 'Descartar', cancelLabel: 'Manter a gravação' } as const

/** O que se perde ao sair: a gravação em andamento ou a que ainda não foi baixada. */
function unsavedRecording({ live, recording }: RecordOptions): UnsavedWork | null {
  if (live) return { key: 'live', leave: { title: 'Sair durante a gravação?', description: 'A gravação será interrompida e perdida.', confirmLabel: 'Sair e descartar', cancelLabel: 'Continuar gravando' }, discard: DISCARD }
  if (!recording) return null
  return { key: recording, leave: { title: 'Sair sem salvar a gravação?', description: 'A gravação ainda não foi baixada. Se sair agora, ela será perdida.', confirmLabel: 'Sair sem salvar', cancelLabel: 'Continuar aqui' }, discard: DISCARD }
}

function RecordWorkspace({ options, onChange, busy, unsaved }: WorkspaceProps<RecordOptions, unknown>) {
  const [replacing, setReplacing] = useState(false)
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
  // A tela pergunta antes de sair enquanto o microfone está ligado; se a gravação falhar, deixa de perguntar.
  const active = live || state === 'closing'
  const tell = useEffectEvent((next: boolean) => {
    if (options.live !== next) onChange({ live: next })
  })
  useEffect(() => tell(active), [active])

  return (
    // Celular deitado: tudo em uma linha (escolhido pelo usuário em 31/12/2026). Empilhado, os botões ficavam fora da tela.
    <div className="grid justify-items-center gap-6 rounded-lg border border-border bg-bg px-4 py-10 short:grid-cols-[auto_minmax(0,1fr)_auto] short:justify-items-start short:gap-x-4 short:gap-y-0 short:py-3.5">
      <div className="grid place-items-center short:row-span-2 short:self-center">
        <span
          aria-hidden="true"
          className={cx('col-start-1 row-start-1 size-28 scale-[calc(1+var(--level)*0.6)] rounded-full transition-transform duration-(--dur-1) short:size-17 short:scale-[calc(1+var(--level)*0.3)]', live ? 'bg-accent-soft' : 'bg-surface-2')}
          style={{ '--level': state === 'recording' ? level : 0 } as CSSProperties}
        />
        {/* `relative`: o círculo de trás tem `scale` (vira camada própria) e cobria o microfone, que parecia um círculo vazio. */}
        <span aria-hidden="true" className={cx('relative col-start-1 row-start-1 grid size-20 place-items-center rounded-full short:size-12 short:*:size-5', live ? 'bg-accent-solid text-on-accent' : options.recording ? 'bg-surface-3 text-success' : 'bg-surface-3 text-fg')}>
          {!live && options.recording ? <CircleCheck size={32} strokeWidth={1.75} /> : <Mic size={32} strokeWidth={1.75} />}
        </span>
      </div>
      <p className="text-display text-fg tabular-nums short:col-start-2 short:self-end short:text-2xl">{formatTime(live || state === 'closing' ? seconds : options.seconds)}</p>
      <p role="status" className="text-sm text-fg-muted short:col-start-2 short:row-start-2 short:self-start">
        {state === 'recording' ? 'Gravando' : state === 'paused' ? 'Em pausa' : state === 'asking' ? 'Aguardando a permissão do microfone…' : state === 'closing' ? 'Preparando a gravação…' : options.recording ? 'Gravação pronta. Ouça e salve.' : 'O áudio fica apenas neste aparelho.'}
      </p>
      <div className="flex flex-wrap justify-center gap-3 short:col-start-3 short:row-span-2 short:row-start-1 short:flex-nowrap short:self-center">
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
          <Button size="lg" variant={options.recording ? 'secondary' : 'primary'} icon={Mic} disabled={busy || state !== 'idle'} onClick={() => (unsaved && options.recording ? setReplacing(true) : void start())}>
            {options.recording ? 'Gravar novamente' : 'Gravar'}
          </Button>
        )}
      </div>
      {/* Som da própria pessoa: não há legenda a oferecer. */}
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audio} controls className={cx('w-full max-w-md short:col-span-full short:mt-3 short:h-11 short:max-w-none', (!options.recording || live) && 'hidden')} aria-label="Gravação" />
      {error && (
        <div className="short:col-span-full short:mt-3 short:w-full">
          <Alert variant="error" title="Não foi possível gravar">
            {error}
          </Alert>
        </div>
      )}
      <ConfirmDialog
        open={replacing}
        title="Gravar novamente?"
        description="A gravação atual ainda não foi baixada e será substituída."
        confirmLabel="Descartar e gravar"
        cancelLabel="Manter a gravação"
        destructive
        onConfirm={() => {
          setReplacing(false)
          void start()
        }}
        onCancel={() => setReplacing(false)}
      />
    </div>
  )
}

export const record: ToolDefinition<RecordOptions, unknown> = {
  id: 'audio-record',
  stageTitle: 'Gravação',
  Workspace: RecordWorkspace,
  defaults: { ...AUDIO_DEFAULTS, recording: null, seconds: 0, live: false },
  fields: ({ options }) => audioFields(options),
  unsavedWork: unsavedRecording,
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
