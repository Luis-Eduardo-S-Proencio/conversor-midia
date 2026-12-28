import { ArrowLeft, ArrowRight, ClipboardPaste, Film, Plus, Type, Undo2, VolumeX, X, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Shutter } from '../../../components/ui/Shutter'
import { Alert } from '../../../components/ui/Alert'
import { Button, IconButton } from '../../../components/ui/Button'
import { ChoiceGrid } from '../../../components/ui/ChoiceGrid'
import { DockChip, DockFolder, DockOnly, DockOption } from '../../../components/ui/dock'
import { useDock } from '../../../components/ui/dock-context'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { Input } from '../../../components/ui/Input'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { Toggle } from '../../../components/ui/Toggle'
import type { SplitEdit } from '../../../core/audio/edit'
import type { TimeRange } from '../../../core/audio/ranges'
import { SPEEDS, speedLabel } from '../../../core/video/effects'
import { codecLabel } from '../../../core/video/formats'
import { parseTimeRanges } from '../../../core/video/parse-points'
import { addSilence, removeSilence, slicePieces, type VideoSound } from '../../../core/video/project'
import { formatTime } from '../../../core/video/time'
import { HOLD_LIMITS, clampHold, editedDuration, isFreeze, setAllSpeeds, sharedSpeed, type Edit, type Piece } from '../../../core/video/timeline'
import type { VideoText } from '../../../core/video/text'
import { NumberInput } from '../../kit/OptionFields'
import type { ClipFile } from './clip-files'
import { TextPanel } from './TextPanel'

const seconds = (value: number) => `${value.toLocaleString('pt-BR')} s`
const rangeLabel = ({ start, end }: TimeRange) => `${formatTime(start)} a ${formatTime(end)}`

/** `folder`: na barra do celular, um botão com as opções da seção dentro (sem ele, elas ficam direto na barra). */
export function Section({ title, folder, children }: { title: string; folder?: LucideIcon; children: ReactNode }) {
  const section = (
    <section className="grid gap-4 border-t border-border pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-label text-fg">{title}</h3>
      {children}
    </section>
  )
  return folder ? <DockFolder title={title} icon={folder}>{section}</DockFolder> : section
}

export const Caption = ({ children }: { children: ReactNode }) => <p className="text-caption font-normal text-fg-subtle">{children}</p>

/* Edição */

const SPLIT_CHOICES: ReadonlyArray<{ value: SplitEdit['mode']; label: string }> = [
  { value: 'none', label: 'Não dividir' },
  { value: 'every', label: 'Em intervalos regulares' },
  { value: 'points', label: 'Em tempos definidos' },
  { value: 'half', label: 'Ao meio' },
]

/** "320 × 240, H.264, 0:04,00": o que se sabe de um vídeo aberto. */
const clipSummary = ({ info }: ClipFile) => `${info.width} × ${info.height}, ${codecLabel(info.codec)}, ${formatTime(info.duration)}${info.hasAudio ? '' : ', sem áudio'}`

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
      <Section title={target && isFreeze(target) ? 'Quadro parado' : 'Segmento'}>
        {!target ? (
          <Caption>Toque em um segmento na barra para selecioná-lo. Ajuste as alças até a parte que deseja remover e toque em Excluir.</Caption>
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
            <Caption>Durante o quadro parado, o áudio fica em silêncio. Excluir remove o quadro parado.</Caption>
          </>
        ) : (
          <>
            <p className="text-sm text-fg tabular-nums">{`De ${rangeLabel(target)} do vídeo original`}</p>
            <Toggle
              label="Ao contrário"
              checked={target.reverse}
              disabled={disabled}
              hint="Reproduz de trás para a frente, com o áudio também invertido (se o áudio do vídeo foi removido, o resultado fica sem som). Na prévia, uma cópia leve é preparada no aparelho."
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
        <Field label="Dividir em partes" hint="Cada parte é salva em um arquivo separado; com mais de uma, os arquivos são reunidos em um ZIP.">
          {(control) => <Select {...control} options={SPLIT_CHOICES} value={split.mode} disabled={disabled} onChange={(mode) => onSplit({ mode: mode as SplitEdit['mode'] })} />}
        </Field>
        {split.mode === 'every' && <NumberInput label="Duração de cada parte" value={split.every} min={1} max={3600} unit="s" disabled={disabled} onChange={(every) => onSplit({ every })} />}
        {split.mode === 'points' && (
          <Field label="Tempos de corte" hint="Separados por espaço, contados no vídeo já editado.">
            {(control) => <Input {...control} value={split.points} placeholder="1:30 3:00" autoComplete="off" disabled={disabled} onChange={(event) => onSplit({ points: event.currentTarget.value })} />}
          </Field>
        )}
        {splitProblem && <p data-dock-keep="" className="text-sm text-danger">{splitProblem}</p>}
      </Section>

      <Section title={many ? 'Vídeos' : 'Vídeo aberto'}>
        <DockOption label="Vídeos" autoOpen={problems.length > 0}>
          <div className="grid gap-4">
        {problems.length > 0 && (
          <Alert variant="error" title="Alguns arquivos não foram abertos" action={<IconButton icon={X} label="Fechar aviso" tooltipAlign="end" onClick={onDismissProblems} />}>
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
              <Shutter className="size-4 text-accent" />
              <span className="min-w-0 flex-1 truncate">{`Abrindo ${name}…`}</span>
            </li>
          ))}
        </ul>
          </div>
        </DockOption>
        <Caption>Os vídeos adicionados entram no fim, completos. Para alterar a ordem, selecione o segmento na barra e use Mover para trás ou Mover para a frente. O arquivo final segue o formato e as medidas do primeiro vídeo reproduzido.</Caption>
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
  { value: 'piece', label: 'Segmento selecionado' },
] as const

const CHIP =
  'grid min-h-11 place-items-center rounded-md border border-border bg-surface-2 px-2 text-sm font-medium tabular-nums text-fg transition-colors duration-(--dur-2) ' +
  'hover:pointer-fine:border-border-strong aria-checked:border-accent/35 aria-checked:bg-accent-soft aria-checked:text-accent forced-colors:aria-checked:outline'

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
        ? `Na velocidade normal, o vídeo terá ${formatTime(total)}.`
        : current === null
          ? `Os segmentos estão em velocidades diferentes, e o vídeo terá ${formatTime(total)}. A velocidade escolhida aqui será aplicada a todos.`
          : `A ${speedLabel(current)}, o vídeo terá ${formatTime(total)} (antes, ${formatTime(normal)}). O áudio acompanha a velocidade sem alterar o tom.`
      : piece && !isFreeze(piece)
        ? piece.speed === 1
          ? `Na velocidade normal, o segmento terá ${formatTime(pieceLength)}.`
          : `A ${speedLabel(piece.speed)}, o segmento terá ${formatTime(pieceLength / piece.speed)} (antes, ${formatTime(pieceLength)}). O áudio acompanha a velocidade sem alterar o tom.`
        : null

  return (
    <div className="grid gap-5">
      <SegmentedControl label="Vale para" options={SCOPES} value={scope} onChange={onScope} />
      {scope === 'piece' && !piece ? (
        <DockOption label="Velocidade">
          <Caption>Toque em um segmento na barra para selecioná-lo. Para alterar apenas uma parte, divida o vídeo antes.</Caption>
        </DockOption>
      ) : piece && isFreeze(piece) ? (
        <DockOption label="Velocidade">
          <Caption>Um quadro parado não tem velocidade. A duração dele é definida no grupo Edição.</Caption>
        </DockOption>
      ) : (
        <DockOption label="Velocidade">
          <div className="grid gap-3">
          <ChoiceGrid
            label="Velocidade"
            columns={4}
            value={current === null ? undefined : String(current)}
            onChange={(value) => onSpeed(Number(value))}
            optionClassName={CHIP}
            options={SPEEDS.map((option) => ({ value: String(option), name: speedLabel(option), content: () => speedLabel(option) }))}
          />
          <p className="text-sm text-fg-muted tabular-nums">{summary}</p>
          </div>
        </DockOption>
      )}
      <Caption>Abaixo de 1×, câmera lenta; acima, acelerado. Os quadros parados mantêm a duração definida.</Caption>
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
  /** Os áudios adicionados (MusicPanel). */
  added: ReactNode
  disabled: boolean
}

const BEEP_CHOICES = [
  { value: 'silence', label: 'Silêncio' },
  { value: 'beep', label: 'Bip' },
] as const

export function SoundPanel({ sound, hasAudio, pieces, marked, duration, total, onSound, added, disabled }: SoundPanelProps) {
  const [ranges, setRanges] = useState('')
  const [rangesError, setRangesError] = useState('')
  const canSilence = hasAudio && sound.keep
  const silenceBlocked = !hasAudio ? 'Este vídeo não tem áudio.' : !sound.keep ? 'O áudio do vídeo foi removido.' : null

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
      <Section title="Áudio do vídeo">
        <Toggle
          label="Remover o áudio do vídeo"
          checked={hasAudio && !sound.keep}
          disabled={disabled || !hasAudio}
          hint={hasAudio ? 'Sem outras alterações, a imagem é copiada sem recodificação, de forma rápida e sem perda de qualidade.' : 'Este vídeo não tem áudio.'}
          onChange={(off) => onSound((current) => ({ ...current, keep: !off }))}
        />
      </Section>

      <Section title="Silenciar trechos">
        {silenceBlocked ? (
          <DockOption label="Silenciar trechos">
            <Caption>{silenceBlocked}</Caption>
          </DockOption>
        ) : (
          <>
            <Button icon={VolumeX} className="justify-self-start" disabled={disabled || !marked} onClick={() => marked && onSound((current) => addSilence(current, marked, duration))}>
              Silenciar a parte selecionada
            </Button>
            <DockOption label="Silenciar trechos">
              <div className="grid gap-2">
                <Field label="Trechos" hint="Contados no vídeo editado, como na barra. Separe com ponto e vírgula." error={rangesError || undefined}>
                  {(control) => <Input {...control} value={ranges} placeholder="0:10-0:15; 1:02-1:04" autoComplete="off" disabled={disabled} onChange={(event) => setRanges(event.currentTarget.value)} />}
                </Field>
                <Button className="justify-self-start" disabled={disabled || ranges.trim() === ''} onClick={silenceTyped}>
                  Silenciar os trechos
                </Button>
              </div>
            </DockOption>
            <SegmentedControl label="Substituir por" options={BEEP_CHOICES} value={sound.beep ? 'beep' : 'silence'} disabled={disabled} onChange={(value) => onSound((current) => ({ ...current, beep: value === 'beep' }))} />
          </>
        )}
        {sound.silences.length > 0 && (
          <DockOption label="Trechos silenciados">
            <ul aria-label="Trechos silenciados" className="grid gap-2">
              {sound.silences.map((range) => (
                <li key={range.start} className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-2 py-1 pr-1 pl-3">
                  <span className="text-sm text-fg tabular-nums">{`${rangeLabel(range)} do original`}</span>
                  <Button variant="ghost" icon={Undo2} aria-label={`Restaurar o áudio de ${rangeLabel(range)}`} disabled={disabled} onClick={() => onSound((current) => removeSilence(current, range, duration))}>
                    Restaurar
                  </Button>
                </li>
              ))}
            </ul>
          </DockOption>
        )}
        {canSilence && <Caption>Quando apenas o áudio muda, a imagem é copiada sem recodificação.</Caption>}
      </Section>

      <Section title="Adicionar áudio">{added}</Section>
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
  /** Copiar e colar, na barra do celular: colar põe o texto no ponto da linha. */
  copiedId: number | undefined
  onCopy: (id: number) => void
  onPaste?: () => void
  onDelete: (id: number) => void
  onClose: () => void
  disabled: boolean
}

export function TextsPanel({ texts, selected, sourceTime, onAdd, onOpen, onChange, onTime, onDuplicate, copiedId, onCopy, onPaste, onDelete, onClose, disabled }: TextsPanelProps) {
  const dock = useDock()
  const open = selected && (
      <TextPanel
        key={selected.id}
        text={selected}
        sourceTime={sourceTime}
        onChange={(change) => onChange(selected.id, change)}
        onTime={(edge, time) => onTime(selected.id, edge, time)}
        onDuplicate={() => onDuplicate(selected.id)}
        copied={copiedId === selected.id}
        onCopy={() => onCopy(selected.id)}
        onPaste={onPaste}
        onDelete={() => onDelete(selected.id)}
        onClose={onClose}
        disabled={disabled}
      />
  )
  // Na barra do celular, o texto aberto fica na linha de cima, e o resto continua na de baixo.
  if (open && !dock) return open
  return (
    <div className="grid gap-5">
      {open}
      <Button icon={Plus} className="justify-self-start" disabled={disabled} onClick={onAdd}>
        Novo texto
      </Button>
      {onPaste && !selected && (
        <DockOnly>
          <DockChip label="Colar" icon={ClipboardPaste} disabled={disabled} onClick={onPaste} />
        </DockOnly>
      )}
      <Caption>O texto é inserido na posição da linha, com duração de 3 s. Arraste o texto no vídeo para mudar a posição e as extremidades do bloco, na barra, para definir quando ele aparece.</Caption>
      {texts.length > 0 && (
        <DockOption label="Textos">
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
        </DockOption>
      )}
    </div>
  )
}
