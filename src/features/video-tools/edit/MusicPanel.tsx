import { ArrowLeftToLine, ArrowRightToLine, Check, Mic, MoveHorizontal, Music, Square, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { Button, IconButton } from '../../../components/ui/Button'
import { Icon } from '../../../components/ui/Icon'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Slider } from '../../../components/ui/Slider'
import { Toggle } from '../../../components/ui/Toggle'
import { AUDIO_ACCEPT, AUDIO_KINDS, VIDEO_KINDS, detectFileKind, kindList } from '../../../core/file-kind'
import { keepFile } from '../../../core/local-file'
import { isAbort, UserError } from '../../../core/user-error'
import { videoErrorMessage } from '../../../core/video/messages'
import { MUSIC_DEFAULTS, MUSIC_LIMITS, fitMusic, moveMusic, musicEdgeLimits, musicEnd, newMusic, setMusicEdge, type VideoMusic } from '../../../core/video/music'
import type { VideoSound } from '../../../core/video/project'
import { formatTime } from '../../../core/video/time'
import { NumberInput } from '../../kit/OptionFields'
import { inspectAudio } from '../../media-tools/common'
import { useRecorder } from '../../media-tools/useRecorder'
import { Caption } from './EditPanels'

type SoundChange = (change: (sound: VideoSound) => VideoSound, group?: string) => void

/** Misturar só existe com o áudio do vídeo (ele tem áudio e não foi removido). */
const MIX_CHOICES = (mixable: boolean) => [
  { value: 'mix', label: 'Misturar', disabled: !mixable },
  { value: 'replace', label: 'Substituir' },
]

/** Segundos com uma casa, como nos campos ("12,5"). */
const tenths = (value: number) => Math.round(value * 10) / 10

const rangeText = (music: VideoMusic, total: number) => `De ${formatTime(music.start)} a ${formatTime(Math.min(musicEnd(music), total))}`

interface MusicSectionProps {
  sound: VideoSound
  hasAudio: boolean
  /** Duração do vídeo editado e o ponto da linha nele. */
  total: number
  now: number
  selected?: VideoMusic
  onSelect: (id: number | undefined) => void
  onSound: SoundChange
  /** Aviso ao leitor de tela. */
  onSay: (message: string) => void
  /** No celular, o texto do começo é outro: a música entra desde o início, e o áudio aberto tem os painéis dele. */
  phone?: boolean
  disabled: boolean
}

/** Adicionar áudio: a lista dos áudios do vídeo, cada um em um trecho, e o aberto. */
export function MusicSection({ sound, hasAudio, total, now, selected, onSelect, onSound, onSay, phone = false, disabled }: MusicSectionProps) {
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const reading = useRef<AbortController | null>(null)
  useEffect(() => () => reading.current?.abort(), [])
  const full = sound.music.length >= MUSIC_LIMITS.maxCount
  const takes = useRef(0)
  const recorder = useRecorder({
    onStart: () => setError(''),
    onDone: (blob) => {
      takes.current += 1
      void choose([new File([blob], `Gravação ${takes.current}`, { type: blob.type })])
    },
  })
  const recording = recorder.state !== 'idle'

  async function choose([picked]: File[]) {
    if (!picked) return
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    setError('')
    setOpening(true)
    try {
      // Copiado ao escolher: o Android pode recusar a segunda leitura (ver `local-file.ts`).
      const file = await keepFile(picked, { signal: controller.signal })
      const kind = await detectFileKind(file)
      // Um vídeo serve pelo áudio dele: a gravação do celular muitas vezes tem a marca de um MP4 comum.
      if (![...AUDIO_KINDS, ...VIDEO_KINDS].includes(kind)) throw new UserError(`Este arquivo não é um áudio que o editor abre. Escolha um arquivo ${kindList(AUDIO_KINDS)}, ou grave aqui mesmo em Gravar.`)
      const { info } = await inspectAudio(file, kind, controller.signal)
      if (controller.signal.aborted) return
      const music = newMusic(sound.nextMusicId, file, file.name, info.duration, now, total)
      onSound((current) => ({ ...current, music: [...current.music, { ...music, id: current.nextMusicId }], nextMusicId: current.nextMusicId + 1 }))
      onSelect(music.id)
      onSay(phone ? 'Música colocada. Toque em ▶ para ouvir.' : `${file.name} foi adicionado, ${rangeText(music, total).toLowerCase()} do vídeo editado.`)
    } catch (failure) {
      if (isAbort(failure) || controller.signal.aborted) return
      setError(failure instanceof UserError ? failure.message : videoErrorMessage('music-unreadable'))
      if (import.meta.env.DEV && !(failure instanceof UserError)) console.error(failure)
    } finally {
      if (reading.current === controller) {
        reading.current = null
        setOpening(false)
      }
    }
  }

  if (selected && !phone) {
    return <MusicEditor key={selected.id} music={selected} mixable={hasAudio && sound.keep} total={total} now={now} onSound={onSound} onClose={() => onSelect(undefined)} onSay={onSay} disabled={disabled} />
  }

  return (
    <div className="grid gap-4">
      {phone ? (
        sound.music.length === 0 && <Caption>MP3, M4A, WAV e outros, ou uma gravação sua. A música começa junto com o vídeo.</Caption>
      ) : (
        <Caption>Adicione música, narração ou efeitos em trechos do vídeo. O áudio é inserido na posição da linha e pode substituir o áudio original ou ser misturado a ele.</Caption>
      )}
      {recording ? (
          <div role="group" aria-label="Gravação" className="grid gap-3 rounded-lg border border-border bg-surface-2 p-3">
            <p className="flex items-center gap-2 text-sm text-fg">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-danger" style={{ scale: `${1 + recorder.level}` }} />
              <span role="status">{recorder.state === 'asking' ? 'Aguardando a permissão do microfone…' : recorder.state === 'closing' ? 'Preparando a gravação…' : 'Gravando'}</span>
              {recorder.state === 'recording' && <span className="ml-auto font-semibold tabular-nums">{formatTime(recorder.seconds)}</span>}
            </p>
            {recorder.state === 'recording' && (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="primary" icon={Square} onClick={recorder.stop}>
                  Parar
                </Button>
                <Button onClick={recorder.discard}>Cancelar</Button>
              </div>
            )}
          </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <FilePickerButton accept={AUDIO_ACCEPT} multiple={false} icon={Music} variant={phone ? 'primary' : 'secondary'} className={phone ? 'flex-1' : undefined} loading={opening} disabled={disabled || full} onFiles={(files) => void choose(files)}>
            Adicionar áudio
          </FilePickerButton>
          <Button icon={Mic} disabled={disabled || full || opening} onClick={() => void recorder.start()}>
            Gravar
          </Button>
        </div>
      )}
      {full && <Caption>{`O limite é de ${MUSIC_LIMITS.maxCount} áudios por vídeo.`}</Caption>}
      {(error || recorder.error) && (
        <p role="alert" className="text-sm text-danger">
          {error || recorder.error}
        </p>
      )}
      {sound.music.length > 0 && (
          <ul aria-label="Áudios adicionados" className="grid gap-2">
            {sound.music.map((music) => (
              <li key={music.id}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelect(music.id)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-md border border-border bg-surface-2 px-3 py-2 text-left transition-colors duration-(--dur-2) hover:pointer-fine:bg-surface-hover disabled:opacity-50"
                >
                  <Icon icon={Music} size="sm" className="text-fg-subtle" />
                  <span className="grid min-w-0">
                    <span className="truncate text-sm text-fg">{music.name}</span>
                    <span className="text-caption font-normal text-fg-subtle tabular-nums">{`${rangeText(music, total)} do vídeo editado`}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
      )}
    </div>
  )
}

interface MusicFieldsProps {
  music: VideoMusic
  /** O áudio do vídeo continua (dá para misturar). */
  mixable: boolean
  total: number
  now: number
  onSound: SoundChange
  disabled: boolean
}

interface MusicEditorProps extends MusicFieldsProps {
  onClose: () => void
  onSay: (message: string) => void
}

/** Os campos de um áudio, em blocos: quando ele toca, o volume e o resto de como ele toca. */
function musicFields({ music, mixable, total, now, onSound, disabled }: MusicFieldsProps) {
  const update = (change: (music: VideoMusic) => VideoMusic, group?: string) =>
    onSound((current) => ({ ...current, music: current.music.map((item) => (item.id === music.id ? change(item) : item)) }), group && `musica-${music.id}-${group}`)
  const set = (patch: Partial<VideoMusic>, group?: string) => update((current) => fitMusic({ ...current, ...patch }), group)
  const edge = (side: 'start' | 'end', value: number, group?: string) => update((current) => setMusicEdge(current, side, value, total), group)
  const startLimits = musicEdgeLimits(music, 'start', total)
  const endLimits = musicEdgeLimits(music, 'end', total)
  const late = music.start >= total - MUSIC_LIMITS.minLength
  return {
    mix: (
      <>
        <SegmentedControl
          label="Áudio do vídeo neste trecho"
          options={MIX_CHOICES(mixable)}
          value={music.replace || !mixable ? 'replace' : 'mix'}
          disabled={disabled}
          onChange={(value) => set({ replace: value === 'replace' })}
        />
      </>
    ),
    time: (
      <>
          <div className="grid gap-4">
          <div className="grid gap-2">
            <p className="text-sm font-medium text-fg">Trecho</p>
            <p className="text-sm text-fg-muted tabular-nums">{`${rangeText(music, total)} do vídeo editado`}</p>
            {late && <p className="text-sm text-danger">Este áudio começa depois do fim do vídeo. Mova o áudio para um ponto do vídeo ou remova-o.</p>}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={ArrowRightToLine} className="pointer-coarse:h-11" disabled={disabled} onClick={() => edge('start', now)}>
                Começar aqui
              </Button>
              <Button size="sm" icon={ArrowLeftToLine} className="pointer-coarse:h-11" disabled={disabled} onClick={() => edge('end', now)}>
                Terminar aqui
              </Button>
              <Button size="sm" icon={MoveHorizontal} className="pointer-coarse:h-11" disabled={disabled} onClick={() => update((current) => moveMusic(current, now, total))}>
                Mover para cá
              </Button>
            </div>
            <p className="text-xs text-fg-muted">Posicione a linha da barra no ponto desejado e toque em um dos botões. Mover para cá mantém a duração do trecho.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <NumberInput label="Começar em" value={tenths(music.start)} min={tenths(startLimits.min)} max={tenths(startLimits.max)} step={0.1} unit="s" disabled={disabled} onChange={(value) => edge('start', value, 'inicio')} />
            <NumberInput label="Terminar em" value={tenths(Math.min(musicEnd(music), total))} min={tenths(endLimits.min)} max={tenths(endLimits.max)} step={0.1} unit="s" disabled={disabled} onChange={(value) => edge('end', value, 'fim')} />
          </div>
          </div>
      </>
    ),
    volume: (
      <>
        <Slider label="Volume deste áudio" min={MUSIC_LIMITS.volume.min} max={MUSIC_LIMITS.volume.max} step={5} value={music.volume} resetTo={100} formatValue={(value) => `${value}%`} disabled={disabled} onChange={(volume) => set({ volume }, 'volume')} />
        {!music.replace && mixable && (
          <Slider
            label="Volume do áudio do vídeo"
            min={MUSIC_LIMITS.originalVolume.min}
            max={MUSIC_LIMITS.originalVolume.max}
            step={5}
            value={music.originalVolume}
            resetTo={MUSIC_DEFAULTS.originalVolume}
            formatValue={(value) => `${value}%`}
            disabled={disabled}
            onChange={(originalVolume) => set({ originalVolume }, 'volume-video')}
          />
        )}
      </>
    ),
    more: (
      <>
        <NumberInput
          label="Pular o início do arquivo"
          value={tenths(music.skip)}
          min={0}
          max={tenths(Math.max(0, music.duration - MUSIC_LIMITS.minLength))}
          step={0.1}
          unit="s"
          hint="Segundos do começo do arquivo que não tocam."
          disabled={disabled}
          onChange={(skip) => set({ skip }, 'pular')}
        />

        <Toggle label="Repetir até preencher o trecho" checked={music.loop} disabled={disabled} onChange={(loop) => set({ loop })} />
        <Toggle label="Aumentar o volume no início" hint="Nos primeiros 2 segundos do trecho." checked={music.fadeIn} disabled={disabled} onChange={(fadeIn) => set({ fadeIn })} />
        <Toggle label="Reduzir o volume no final" hint="Nos últimos 2 segundos do trecho." checked={music.fadeOut} disabled={disabled} onChange={(fadeOut) => set({ fadeOut })} />
        <Caption>Na prévia, volumes acima de 100% são reproduzidos a 100%; no arquivo, o valor escolhido é mantido.</Caption>
      </>
    ),
  }
}

/** Um áudio aberto: o trecho dele e como ele toca. */
function MusicEditor({ onClose, onSay, ...fields }: MusicEditorProps) {
  const { music, onSound, disabled } = fields
  const { mix, time, volume, more } = musicFields(fields)

  function remove() {
    onSound((current) => ({ ...current, music: current.music.filter((item) => item.id !== music.id) }))
    onClose()
    onSay(`${music.name} foi removido. Use Desfazer para restaurá-lo.`)
  }

  return (
      <section aria-label="Áudio aberto" className="grid animate-enter gap-4 rounded-xl border border-border-strong bg-surface-1 p-3 shadow-2 sm:p-4">
        <div className="flex items-center gap-2">
          <Icon icon={Music} size="sm" className="text-fg-subtle" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg">{music.name}</span>
          <span className="text-caption font-normal text-fg-subtle tabular-nums">{formatTime(music.duration)}</span>
          <IconButton icon={Check} label="Concluir o áudio" variant="primary" tooltipAlign="end" onClick={onClose} />
        </div>

        {mix}
        {time}
        {volume}
        {more}

        <div className="flex justify-end border-t border-border pt-3">
          <Button variant="danger" size="sm" icon={Trash2} className="pointer-coarse:h-11" disabled={disabled} onClick={remove}>
            Remover áudio
          </Button>
        </div>
      </section>
  )
}

/** No celular, como o áudio toca, com o volume primeiro; quando ele toca se muda na barra e em Tempo. */
export function MusicVolume(props: MusicFieldsProps) {
  const { mix, volume, more } = musicFields(props)
  return (
    <>
      {volume}
      {mix}
      {more}
    </>
  )
}
