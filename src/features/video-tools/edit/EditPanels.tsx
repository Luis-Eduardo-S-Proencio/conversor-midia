import { ArrowLeft, ArrowRight, Film, LoaderCircle, Music, Plus, Type, Undo2, VolumeX, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { Alert } from '../../../components/ui/Alert'
import { Button, IconButton } from '../../../components/ui/Button'
import { ChoiceGrid } from '../../../components/ui/ChoiceGrid'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { Input } from '../../../components/ui/Input'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { Toggle } from '../../../components/ui/Toggle'
import type { SplitEdit } from '../../../core/audio/edit'
import type { TimeRange } from '../../../core/audio/ranges'
import { AUDIO_KINDS, acceptOf, detectFileKind, kindList } from '../../../core/file-kind'
import { isAbort, UserError } from '../../../core/user-error'
import { SPEEDS, speedLabel } from '../../../core/video/effects'
import { codecLabel } from '../../../core/video/formats'
import { videoErrorMessage } from '../../../core/video/messages'
import { parseTimeRanges } from '../../../core/video/parse-points'
import { MUSIC_DEFAULTS, MUSIC_LIMITS, addSilence, removeSilence, slicePieces, type VideoMusic, type VideoSound } from '../../../core/video/project'
import { formatTime } from '../../../core/video/time'
import { HOLD_LIMITS, canReverse, clampHold, editedDuration, isFreeze, setAllSpeeds, sharedSpeed, type Edit, type Piece } from '../../../core/video/timeline'
import type { VideoText } from '../../../core/video/text'
import { NumberInput } from '../../kit/OptionFields'
import { inspectAudio } from '../../media-tools/common'
import type { ClipFile } from './clip-files'
import { TextPanel } from './TextPanel'

/** O som novo tem até este tamanho, como no Editar áudio. */
const MUSIC_MAX_BYTES = 300 * 1024 * 1024

const seconds = (value: number) => `${value.toLocaleString('pt-BR')} s`
const rangeLabel = ({ start, end }: TimeRange) => `${formatTime(start)} a ${formatTime(end)}`

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-border pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-label text-fg">{title}</h3>
      {children}
    </section>
  )
}

export const Caption = ({ children }: { children: ReactNode }) => <p className="text-caption font-normal text-fg-subtle">{children}</p>

/* Edição */

const SPLIT_CHOICES: ReadonlyArray<{ value: SplitEdit['mode']; label: string }> = [
  { value: 'none', label: 'Não dividir' },
  { value: 'every', label: 'A cada tantos segundos' },
  { value: 'points', label: 'Nos tempos que eu escrever' },
  { value: 'half', label: 'Ao meio' },
]

/** "320 × 240, H.264, 0:04,00": o que se sabe de um vídeo aberto. */
const clipSummary = ({ info }: ClipFile) => `${info.width} × ${info.height}, ${codecLabel(info.codec)}, ${formatTime(info.duration)}${info.hasAudio ? '' : ', sem som'}`

interface EditPanelProps {
  /** O pedaço que o grupo muda: o marcado ou, com um pedaço só, ele. */
  target?: Piece
  /** Mover o pedaço marcado para trás (-1) ou para a frente (1); `null`: não há para onde. */
  moves: { back: boolean; forward: boolean } | null
  onMove: (direction: -1 | 1) => void
  /** Duração do vídeo editado. */
  total: number
  split: SplitEdit
  splitProblem: string | null
  onPiece: (change: (piece: Piece) => Piece, group?: string) => void
  onSplit: (changes: Partial<SplitEdit>) => void
  /** Os vídeos que tocam, na ordem em que aparecem. */
  videos: readonly ClipFile[]
  /** Os que ainda estão abrindo. */
  opening: readonly string[]
  problems: readonly string[]
  onDismissProblems: () => void
  onRemoveVideo: (id: string) => void
  /** Adicionar vídeos e Trocar de vídeo (os botões do fim do grupo). */
  add: ReactNode
  replace: ReactNode
  disabled: boolean
}

export function EditPanel({ target, moves, onMove, total, split, splitProblem, onPiece, onSplit, videos, opening, problems, onDismissProblems, onRemoveVideo, add, replace, disabled }: EditPanelProps) {
  const many = videos.length > 1
  return (
    <div className="grid gap-5">
      <Section title={target && isFreeze(target) ? 'Quadro parado' : 'Pedaço'}>
        {!target ? (
          <Caption>Toque num pedaço na barra para marcá-lo. As alças ajustam a parte a tirar, e Excluir a tira.</Caption>
        ) : isFreeze(target) ? (
          <>
            <p className="text-sm text-fg tabular-nums">{`O quadro de ${formatTime(target.start)} do vídeo original fica parado.`}</p>
            <Slider
              label="Tempo parado"
              min={HOLD_LIMITS.min}
              max={HOLD_LIMITS.max}
              step={HOLD_LIMITS.step}
              value={target.hold ?? HOLD_LIMITS.initial}
              resetTo={HOLD_LIMITS.initial}
              formatValue={seconds}
              disabled={disabled}
              onChange={(hold) => onPiece((piece) => ({ ...piece, hold: clampHold(hold) }), 'tempo-parado')}
            />
            <Caption>Durante a parada, o som fica em silêncio. Excluir tira o quadro parado.</Caption>
          </>
        ) : (
          <>
            <p className="text-sm text-fg tabular-nums">{`De ${rangeLabel(target)} do vídeo original`}</p>
            <Toggle
              label="Ao contrário"
              checked={target.reverse}
              disabled={disabled || (!target.reverse && !canReverse(target))}
              hint={
                canReverse(target) || target.reverse
                  ? 'Toca de trás para a frente, com o som também invertido (sem o som do vídeo, sai mudo). Na prévia, uma cópia leve é preparada no aparelho.'
                  : 'Só pedaços de até 3 minutos tocam ao contrário: tire partes ou divida o vídeo antes.'
              }
              onChange={(reverse) => onPiece((piece) => ({ ...piece, reverse }))}
            />
          </>
        )}
        {moves && (
          <div className="grid grid-cols-2 gap-2">
            <Button icon={ArrowLeft} disabled={disabled || !moves.back} onClick={() => onMove(-1)} className="px-2">
              Mover para trás
            </Button>
            <Button icon={ArrowRight} disabled={disabled || !moves.forward} onClick={() => onMove(1)} className="px-2">
              Mover para a frente
            </Button>
          </div>
        )}
        <Caption>Dividir corta o vídeo no ponto da linha. Congelar para a imagem ali por alguns segundos. O vídeo editado tem {formatTime(total)}.</Caption>
      </Section>

      <Section title="Dividir em arquivos">
        <Field label="Dividir em partes" hint="Cada parte vira um arquivo; com mais de uma, elas vêm num ZIP.">
          {(control) => <Select {...control} options={SPLIT_CHOICES} value={split.mode} disabled={disabled} onChange={(mode) => onSplit({ mode: mode as SplitEdit['mode'] })} />}
        </Field>
        {split.mode === 'every' && <NumberInput label="Duração de cada parte" value={split.every} min={1} max={3600} unit="s" disabled={disabled} onChange={(every) => onSplit({ every })} />}
        {split.mode === 'points' && (
          <Field label="Tempos de corte" hint="Separados por espaço, contados no vídeo já editado.">
            {(control) => <Input {...control} value={split.points} placeholder="1:30 3:00" autoComplete="off" disabled={disabled} onChange={(event) => onSplit({ points: event.currentTarget.value })} />}
          </Field>
        )}
        {splitProblem && <p className="text-sm text-danger">{splitProblem}</p>}
      </Section>

      <Section title={many ? 'Vídeos' : 'Vídeo aberto'}>
        {problems.length > 0 && (
          <Alert variant="error" title="Nem tudo foi aberto" action={<IconButton icon={X} label="Fechar aviso" tooltipAlign="end" onClick={onDismissProblems} />}>
            <ul className="grid gap-1">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </Alert>
        )}
        <ul aria-label="Vídeos na edição" className="grid gap-2">
          {videos.map((video) => (
            <li key={video.clip.id} className="flex items-center gap-2 rounded-md border border-border bg-surface-2 py-1 pr-1 pl-3">
              <Icon icon={Film} size="sm" className="text-fg-subtle" />
              <span className="grid min-w-0 flex-1 py-1">
                <span className="truncate text-sm text-fg">{video.clip.name}</span>
                <span className="text-caption font-normal text-fg-subtle tabular-nums">{clipSummary(video)}</span>
              </span>
              {many && <IconButton icon={X} size="sm" label={`Tirar ${video.clip.name}`} disabled={disabled} tooltipAlign="end" onClick={() => onRemoveVideo(video.clip.id)} />}
            </li>
          ))}
          {opening.map((name) => (
            <li key={name} className="flex items-center gap-2 rounded-md border border-border py-2 pr-2 pl-3 text-sm text-fg-muted">
              <Icon icon={LoaderCircle} size="sm" className="animate-spin motion-reduce:animate-none" />
              <span className="min-w-0 flex-1 truncate">{`Abrindo ${name}…`}</span>
            </li>
          ))}
        </ul>
        <Caption>Vídeos novos entram no fim, cada um inteiro. Para mudar a ordem, marque o pedaço na barra e use Mover para trás ou Mover para a frente. O arquivo sai no formato e nas medidas do primeiro vídeo que toca.</Caption>
        <div className="flex flex-wrap gap-2">
          {add}
          {replace}
        </div>
      </Section>
    </div>
  )
}

/* Velocidade */

export type SpeedScope = 'all' | 'piece'

const SCOPES = [
  { value: 'all', label: 'O vídeo todo' },
  { value: 'piece', label: 'Pedaço marcado' },
] as const

const CHIP =
  'grid min-h-11 place-items-center rounded-md border border-border bg-surface-2 px-2 text-sm font-medium tabular-nums text-fg transition-colors duration-(--dur-2) ' +
  'hover:pointer-fine:border-border-strong aria-checked:border-accent aria-checked:bg-accent-solid aria-checked:text-on-accent forced-colors:aria-checked:outline'

interface SpeedPanelProps {
  cut: Edit
  /** O pedaço marcado. */
  selected?: Piece
  scope: SpeedScope
  onScope: (scope: SpeedScope) => void
  onSpeed: (speed: number) => void
}

export function SpeedPanel({ cut, selected, scope, onScope, onSpeed }: SpeedPanelProps) {
  const { pieces } = cut
  const piece = scope === 'piece' ? selected : undefined
  const current = scope === 'all' ? sharedSpeed(pieces) : piece && !isFreeze(piece) ? piece.speed : null
  const total = editedDuration(pieces)
  const normal = editedDuration(setAllSpeeds(cut, 1).pieces)
  const pieceLength = piece && !isFreeze(piece) ? piece.end - piece.start : 0

  const summary =
    scope === 'all'
      ? current === 1
        ? `Na velocidade normal, o vídeo fica com ${formatTime(total)}.`
        : current === null
          ? `Os pedaços estão em velocidades diferentes; o vídeo fica com ${formatTime(total)}. Escolher uma velocidade aqui vale para todos.`
          : `A ${speedLabel(current)}, o vídeo fica com ${formatTime(total)} (era ${formatTime(normal)}). O som acompanha sem mudar o tom.`
      : piece && !isFreeze(piece)
        ? piece.speed === 1
          ? `Na velocidade normal, o pedaço fica com ${formatTime(pieceLength)}.`
          : `A ${speedLabel(piece.speed)}, o pedaço fica com ${formatTime(pieceLength / piece.speed)} (era ${formatTime(pieceLength)}). O som acompanha sem mudar o tom.`
        : null

  return (
    <div className="grid gap-5">
      <SegmentedControl label="Vale para" options={SCOPES} value={scope} onChange={onScope} />
      {scope === 'piece' && !piece ? (
        <Caption>Toque num pedaço na barra para marcá-lo. Para mudar só uma parte, divida o vídeo antes.</Caption>
      ) : piece && isFreeze(piece) ? (
        <Caption>Um quadro parado não tem velocidade: o tempo dele fica no grupo Edição.</Caption>
      ) : (
        <ChoiceGrid
          label="Velocidade"
          columns={4}
          value={current === null ? undefined : String(current)}
          onChange={(value) => onSpeed(Number(value))}
          optionClassName={CHIP}
          options={SPEEDS.map((option) => ({ value: String(option), name: speedLabel(option), content: () => speedLabel(option) }))}
        />
      )}
      {summary && <p className="text-sm text-fg-muted tabular-nums">{summary}</p>}
      <Caption>Abaixo de 1×, câmera lenta; acima, acelerado. O quadro parado continua com o tempo dele.</Caption>
    </div>
  )
}

/* Áudio */

interface SoundPanelProps {
  sound: VideoSound
  hasAudio: boolean
  pieces: readonly Piece[]
  /** A parte marcada na barra, em tempo do original (`null`: nada marcado, ou um quadro parado). */
  marked: TimeRange | null
  /** Duração do original e do vídeo editado. */
  duration: number
  total: number
  onSound: (change: (sound: VideoSound) => VideoSound, group?: string) => void
  disabled: boolean
}

const BEEP_CHOICES = [
  { value: 'silence', label: 'Silêncio' },
  { value: 'beep', label: 'Bip' },
] as const

/** Misturar só existe com o som do vídeo (ele tem som e não foi tirado). */
const MIX_CHOICES = (mixable: boolean) => [
  { value: 'replace', label: 'Substituir' },
  { value: 'mix', label: 'Misturar', disabled: !mixable },
]

export function SoundPanel({ sound, hasAudio, pieces, marked, duration, total, onSound, disabled }: SoundPanelProps) {
  const [ranges, setRanges] = useState('')
  const [rangesError, setRangesError] = useState('')
  const canSilence = hasAudio && sound.keep && !sound.music?.replace
  const silenceBlocked = !hasAudio ? 'Este vídeo não tem som.' : !sound.keep ? 'O som do vídeo foi tirado.' : sound.music?.replace ? 'O som novo substitui o do vídeo.' : null

  /** Os trechos escritos contam no vídeo editado; os guardados são do original (vão junto com a imagem). */
  function silenceTyped() {
    const result = parseTimeRanges(ranges, total)
    if (!result.ok) {
      setRangesError(result.message)
      return
    }
    setRangesError('')
    setRanges('')
    const parts = result.ranges.flatMap(({ start, end }) => slicePieces(pieces, start, end).filter((piece) => !isFreeze(piece)))
    onSound((current) => parts.reduce((next, part) => addSilence(next, part, duration), current))
  }

  return (
    <div className="grid gap-5">
      <Section title="Som do vídeo">
        <Toggle
          label="Tirar o som do vídeo"
          checked={hasAudio && !sound.keep}
          disabled={disabled || !hasAudio}
          hint={hasAudio ? 'Sem mais nenhuma mudança, a imagem é copiada sem refazer, rápido e sem perder qualidade.' : 'Este vídeo não tem som.'}
          onChange={(off) => onSound((current) => ({ ...current, keep: !off }))}
        />
      </Section>

      <Section title="Silenciar trechos">
        {silenceBlocked ? (
          <Caption>{silenceBlocked}</Caption>
        ) : (
          <>
            <Button icon={VolumeX} className="justify-self-start" disabled={disabled || !marked} onClick={() => marked && onSound((current) => addSilence(current, marked, duration))}>
              Silenciar a parte marcada
            </Button>
            <div className="grid gap-2">
              <Field label="Trechos" hint="Contados no vídeo editado, como na barra. Separe com ponto e vírgula." error={rangesError || undefined}>
                {(control) => <Input {...control} value={ranges} placeholder="0:10-0:15; 1:02-1:04" autoComplete="off" disabled={disabled} onChange={(event) => setRanges(event.currentTarget.value)} />}
              </Field>
              <Button className="justify-self-start" disabled={disabled || ranges.trim() === ''} onClick={silenceTyped}>
                Silenciar os trechos
              </Button>
            </div>
            <SegmentedControl label="No lugar do som" options={BEEP_CHOICES} value={sound.beep ? 'beep' : 'silence'} disabled={disabled} onChange={(value) => onSound((current) => ({ ...current, beep: value === 'beep' }))} />
          </>
        )}
        {sound.silences.length > 0 && (
          <ul aria-label="Trechos silenciados" className="grid gap-2">
            {sound.silences.map((range) => (
              <li key={range.start} className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-2 py-1 pr-1 pl-3">
                <span className="text-sm text-fg tabular-nums">{`${rangeLabel(range)} do original`}</span>
                <Button variant="ghost" icon={Undo2} aria-label={`Devolver o som de ${rangeLabel(range)}`} disabled={disabled} onClick={() => onSound((current) => removeSilence(current, range, duration))}>
                  Devolver
                </Button>
              </li>
            ))}
          </ul>
        )}
        {canSilence && <Caption>A imagem continua copiada sem refazer quando só o som muda.</Caption>}
      </Section>

      <Section title="Som novo">
        <MusicField music={sound.music} hasAudio={hasAudio} keep={sound.keep} total={total} onSound={onSound} disabled={disabled} />
      </Section>
    </div>
  )
}

interface MusicFieldProps {
  music: VideoMusic | null
  hasAudio: boolean
  /** O som do vídeo continua (dá para misturar). */
  keep: boolean
  total: number
  onSound: SoundPanelProps['onSound']
  disabled: boolean
}

/** Adicionar ou trocar áudio: o arquivo de som e como ele entra no vídeo. */
function MusicField({ music, hasAudio, keep, total, onSound, disabled }: MusicFieldProps) {
  const mixable = hasAudio && keep
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const reading = useRef<AbortController | null>(null)
  useEffect(() => () => reading.current?.abort(), [])

  const setMusic = (patch: Partial<VideoMusic>, group?: string) => onSound((current) => (current.music ? { ...current, music: { ...current.music, ...patch } } : current), group)

  async function choose([file]: File[]) {
    if (!file) return
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    setError('')
    setOpening(true)
    try {
      const kind = await detectFileKind(file)
      if (!AUDIO_KINDS.includes(kind)) throw new UserError(`Escolha um arquivo ${kindList(AUDIO_KINDS)}.`)
      if (file.size > MUSIC_MAX_BYTES) throw new UserError('Escolha um som de até 300 MB.')
      const { info } = await inspectAudio(file, kind, controller.signal)
      if (controller.signal.aborted) return
      onSound((current) => ({
        ...current,
        // Trocando o som, as escolhas de antes continuam.
        music: { ...MUSIC_DEFAULTS, ...current.music, file, name: file.name, duration: info.duration },
      }))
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

  const picker = (label: string) => (
    <FilePickerButton accept={acceptOf(AUDIO_KINDS)} multiple={false} icon={Music} loading={opening} disabled={disabled} onFiles={(files) => void choose(files)}>
      {label}
    </FilePickerButton>
  )

  return (
    <div className="grid gap-4">
      {music ? (
        <div className="flex items-center gap-2 rounded-md border border-border bg-surface-2 py-1 pr-1 pl-3">
          <Icon icon={Music} size="sm" className="text-fg-subtle" />
          <span className="min-w-0 flex-1 truncate text-sm text-fg">{music.name}</span>
          <span className="text-caption font-normal text-fg-subtle tabular-nums">{formatTime(music.duration)}</span>
          <IconButton icon={X} size="sm" label={`Tirar ${music.name}`} disabled={disabled} tooltipAlign="end" onClick={() => onSound((current) => ({ ...current, music: null }))} />
        </div>
      ) : (
        <Caption>Ponha música ou narração no vídeo, no lugar do som dele ou junto com ele.</Caption>
      )}
      <div className="justify-self-start">{picker(music ? 'Trocar o som' : 'Escolher áudio')}</div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {music && (
        <>
          <SegmentedControl
            label="Som do vídeo"
            options={MIX_CHOICES(mixable)}
            value={music.replace || !mixable ? 'replace' : 'mix'}
            disabled={disabled}
            onChange={(value) => setMusic({ replace: value === 'replace' })}
          />
          <Slider label="Volume do som novo" min={MUSIC_LIMITS.volume.min} max={MUSIC_LIMITS.volume.max} step={5} value={music.volume} resetTo={100} formatValue={(value) => `${value}%`} disabled={disabled} onChange={(volume) => setMusic({ volume }, 'volume-musica')} />
          {!music.replace && mixable && (
            <Slider
              label="Volume do som do vídeo"
              min={MUSIC_LIMITS.originalVolume.min}
              max={MUSIC_LIMITS.originalVolume.max}
              step={5}
              value={music.originalVolume}
              resetTo={MUSIC_DEFAULTS.originalVolume}
              formatValue={(value) => `${value}%`}
              disabled={disabled}
              onChange={(originalVolume) => setMusic({ originalVolume }, 'volume-video')}
            />
          )}
          <NumberInput label="Começar em" value={music.start} min={0} max={MUSIC_LIMITS.maxStart} step={0.1} unit="s" hint="Segundo do vídeo editado em que o som novo começa." disabled={disabled} onChange={(start) => setMusic({ start }, 'inicio-musica')} />
          {music.start >= total && <p className="text-sm text-danger">O som novo começaria depois do fim do vídeo.</p>}
          <Toggle label="Repetir até o fim" checked={music.loop} disabled={disabled} onChange={(loop) => setMusic({ loop })} />
          <Toggle label="Terminar baixando o volume" hint="Nos últimos 2 segundos do vídeo." checked={music.fadeOut} disabled={disabled} onChange={(fadeOut) => setMusic({ fadeOut })} />
          <Caption>A imagem continua copiada sem refazer quando só o som muda. Na prévia, volumes acima de 100% tocam a 100%; no arquivo, valem como escolhidos.</Caption>
        </>
      )}
    </div>
  )
}

/* Texto */

interface TextsPanelProps {
  texts: readonly VideoText[]
  selected?: VideoText
  /** Instante do vídeo original no ponto da linha. */
  sourceTime: number
  onAdd: () => void
  onOpen: (id: number) => void
  onChange: (id: number, change: (text: VideoText) => VideoText) => void
  onTime: (id: number, edge: 'start' | 'end', sourceTime: number) => void
  onDuplicate: (id: number) => void
  onDelete: (id: number) => void
  onClose: () => void
  disabled: boolean
}

export function TextsPanel({ texts, selected, sourceTime, onAdd, onOpen, onChange, onTime, onDuplicate, onDelete, onClose, disabled }: TextsPanelProps) {
  if (selected) {
    return (
      <TextPanel
        key={selected.id}
        text={selected}
        sourceTime={sourceTime}
        onChange={(change) => onChange(selected.id, change)}
        onTime={(edge, time) => onTime(selected.id, edge, time)}
        onDuplicate={() => onDuplicate(selected.id)}
        onDelete={() => onDelete(selected.id)}
        onClose={onClose}
        disabled={disabled}
      />
    )
  }
  return (
    <div className="grid gap-5">
      <Button icon={Plus} className="justify-self-start" disabled={disabled} onClick={onAdd}>
        Novo texto
      </Button>
      <Caption>O texto entra no ponto da linha, por 3 s. Arraste o texto no vídeo para mudar o lugar, e as pontas do bloco dele, na barra, para mudar quando aparece.</Caption>
      {texts.length > 0 && (
        <ul aria-label="Textos" className="grid gap-2">
          {texts.map((text) => (
            <li key={text.id}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onOpen(text.id)}
                className="flex min-h-11 w-full items-center gap-3 rounded-md border border-border bg-surface-2 px-3 py-2 text-left transition-colors duration-(--dur-2) hover:pointer-fine:bg-surface-hover disabled:opacity-50"
              >
                <Icon icon={Type} size="sm" className="text-fg-subtle" />
                <span className="grid min-w-0">
                  <span className="truncate text-sm text-fg">{text.text.trim() || 'sem texto'}</span>
                  <span className="text-caption font-normal text-fg-subtle tabular-nums">{`De ${rangeLabel(text)} do original`}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
