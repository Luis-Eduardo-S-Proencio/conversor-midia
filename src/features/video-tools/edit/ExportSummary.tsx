import { Crosshair } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { Input } from '../../../components/ui/Input'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { describeOrientation, isUpright } from '../../../core/image/orientation'
import type { Dimensions } from '../../../core/image/resize'
import { formatDimensions } from '../../../core/format'
import { ADJUSTMENTS, FILTERS, speedLabel } from '../../../core/video/effects'
import { saveMode, type ProjectChange, type RenderPlan, type VideoProject } from '../../../core/video/project'
import { COVER_SIDES, FRAMES_LIMITS, type CoverChoice, type FramesChoice, type StillFormat } from '../../../core/video/stills'
import { formatTime } from '../../../core/video/time'
import { isFreeze, sharedSpeed, type Piece } from '../../../core/video/timeline'
import { NumberInput } from '../../kit/OptionFields'
import { Note } from '../shared/Note'
import { Caption } from './EditPanels'
import type { ExportTarget } from './settings'

const TARGETS = [
  { value: 'video', label: 'Vídeo' },
  { value: 'frames', label: 'Quadros' },
  { value: 'cover', label: 'Capa' },
] as const

const FORMATS = [
  { value: 'jpeg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
] as const

const FRAME_MODES = [
  { value: 'count', label: 'Uma quantidade, espalhados' },
  { value: 'every', label: 'A cada tantos segundos' },
  { value: 'points', label: 'Nos momentos que eu escrever' },
]

const SIDE_LABELS: Record<CoverChoice['side'], string> = { 0: 'O do vídeo', 1280: 'Até 1280 px (YouTube)', 1920: 'Até 1920 px' }
const SIDES = COVER_SIDES.map((side) => ({ value: String(side), label: SIDE_LABELS[side] }))

function Row({ term, children }: { term: string; children: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-fg-muted">{term}</dt>
      <dd className="text-right tabular-nums text-fg">{children}</dd>
    </div>
  )
}

/** Como o arquivo é gravado, numa frase. */
function howSaved(plans: readonly RenderPlan[], changes: readonly ProjectChange[], hasAudio: boolean): string {
  const modes = new Set(plans.map((plan) => saveMode(plan, hasAudio)))
  if (modes.has('encode') || modes.has('draw')) {
    if (changes.includes('join')) return 'Para unir os vídeos, a imagem e o som são refeitos, o que pode demorar em vídeos longos.'
    if (['text', 'color', 'images', 'subtitles', 'mark'].some((change) => changes.includes(change as ProjectChange)))
      return 'Com texto, legendas, imagens, marca d’água, filtro ou ajustes, o vídeo é refeito para eles entrarem nos quadros, o que pode demorar em vídeos longos.'
    if (['rotate', 'crop', 'ratio'].some((change) => changes.includes(change as ProjectChange))) return 'Para mudar o enquadramento, o vídeo é refeito, o que pode demorar em vídeos longos.'
    if (changes.includes('speed')) return 'Em outra velocidade, o vídeo e o som são refeitos, o que pode demorar em vídeos longos. O som acompanha sem mudar o tom.'
    return 'O vídeo é refeito, o que pode demorar em vídeos longos. As emendas ficam no ponto exato.'
  }
  if (modes.has('copy-video')) return 'Só o som é refeito: a imagem é copiada sem refazer quando o começo permite, rápido e sem perder qualidade.'
  if (plans.length > 1) return 'Cada parte é copiada sem refazer quando o começo dela permite, rápido e sem perder qualidade.'
  if (changes.includes('mute')) return 'O som sai, e a imagem é copiada sem refazer, rápido e sem perder qualidade.'
  return 'Sobrou um trecho só: quando dá, ele é copiado sem refazer, rápido e sem perder qualidade.'
}

/** "Girado 90° para a direita, recortado, 9:16 com fundo borrado". */
function frameText(project: VideoProject): string | null {
  const { orientation, crop, ratio, fill } = project.frame
  const parts = [isUpright(orientation) ? '' : describeOrientation(orientation, 'masculine'), crop ? 'recortado' : '', ratio === 'original' ? '' : `${ratio} ${{ blur: 'com fundo borrado', color: 'com cor em volta', cover: 'cortando as bordas' }[fill]}`].filter(Boolean)
  const text = parts.join(', ')
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : null
}

interface ExportSummaryProps {
  project: VideoProject
  /** Os pedaços como vão para o arquivo (os só divididos já juntos). */
  pieces: readonly Piece[]
  plans: readonly RenderPlan[]
  changes: readonly ProjectChange[]
  /** Duração do vídeo editado. */
  total: number
  /** Algum vídeo que toca tem som. */
  hasAudio: boolean
  /** Os vídeos que tocam. */
  videos: number
  /** Medidas do arquivo. */
  output: Dimensions
  extraTracks: boolean
}

/** O resumo do vídeo editado e como ele será salvo. */
function VideoSummary({ project, pieces, plans, changes, total, hasAudio, videos, output, extraTracks }: ExportSummaryProps) {
  const { color, sound } = project
  const filter = color.filter !== 'original' && color.intensity > 0 ? FILTERS.find((item) => item.id === color.filter) : undefined
  const adjustments = ADJUSTMENTS.filter(({ id }) => color.adjust[id] !== 0).map(({ name }) => name)
  const speed = sharedSpeed(pieces)
  // Só o que aparece em alguma parte que fica.
  const looks = plans.flatMap((plan) => (plan.look ? [plan.look] : []))
  const texts = new Set(looks.flatMap((look) => look.texts.map((text) => text.id))).size
  const images = new Set(looks.flatMap((look) => look.images?.map((image) => image.id) ?? [])).size
  const subtitles = looks.find((look) => look.subtitles)?.subtitles
  const mark = looks.find((look) => look.mark)?.mark
  const framing = frameText(project)
  const soundText = sound.music
    ? `${sound.music.name} (${sound.music.replace || !hasAudio || !sound.keep ? 'no lugar do som do vídeo' : 'misturado'})`
    : !hasAudio
      ? 'Sem som'
      : !sound.keep
        ? 'Tirado'
        : sound.silences.length > 0
          ? `Mudo em ${sound.silences.length === 1 ? '1 trecho' : `${sound.silences.length} trechos`}${sound.beep ? ', com bip' : ''}`
          : 'Original'
  return (
    <div className="grid gap-5">
      <dl className="grid gap-2 text-sm">
        <Row term="Vídeo final">{formatTime(total)}</Row>
        {videos > 1 && <Row term="Vídeos">{`${videos} vídeos, unidos`}</Row>}
        <Row term="Pedaços">{String(pieces.length)}</Row>
        {plans.length > 1 && <Row term="Partes">{`${plans.length} partes, num ZIP`}</Row>}
        <Row term="Medidas">{formatDimensions(output.width, output.height)}</Row>
        {framing && <Row term="Enquadramento">{framing}</Row>}
        {pieces.some((piece) => piece.reverse) && <Row term="Ao contrário">{pieces.every((piece) => piece.reverse || isFreeze(piece)) ? 'O vídeo todo' : 'Em parte'}</Row>}
        {pieces.some(isFreeze) && <Row term="Quadros parados">{String(pieces.filter(isFreeze).length)}</Row>}
        {changes.includes('speed') && <Row term="Velocidade">{speed === null ? 'Varia por pedaço' : speedLabel(speed)}</Row>}
        {texts > 0 && <Row term="Textos">{String(texts)}</Row>}
        {images > 0 && <Row term="Imagens">{String(images)}</Row>}
        {subtitles && <Row term="Legendas">{subtitles.name}</Row>}
        {mark && <Row term="Marca d’água">{mark.text}</Row>}
        {filter && <Row term="Filtro">{color.intensity < 100 ? `${filter.name} (${color.intensity}%)` : filter.name}</Row>}
        {adjustments.length > 0 && <Row term="Ajustes">{adjustments.join(', ')}</Row>}
        <Row term="Som">{soundText}</Row>
      </dl>
      <p className="text-xs text-fg-muted">{howSaved(plans, changes, hasAudio)}</p>
      {extraTracks && <Note>Algum vídeo tem mais de uma faixa de vídeo ou de áudio: o resultado fica só com a principal de cada.</Note>}
    </div>
  )
}

interface FramesOptionsProps {
  choice: FramesChoice
  onChange: (changes: Partial<FramesChoice>) => void
}

/** Quadros do vídeo editado (era Extrair quadros). */
function FramesOptions({ choice, onChange }: FramesOptionsProps) {
  return (
    <div className="grid gap-5">
      <Field label="Quais quadros">{(control) => <Select {...control} options={FRAME_MODES} value={choice.mode} onChange={(mode) => onChange({ mode: mode as FramesChoice['mode'] })} />}</Field>
      {choice.mode === 'count' && <NumberInput label="Quantidade" value={choice.count} min={FRAMES_LIMITS.count.min} max={FRAMES_LIMITS.count.max} disabled={false} onChange={(count) => onChange({ count })} />}
      {choice.mode === 'every' && <NumberInput label="Intervalo" value={choice.every} min={FRAMES_LIMITS.every.min} max={FRAMES_LIMITS.every.max} step={FRAMES_LIMITS.every.step} unit="s" disabled={false} onChange={(every) => onChange({ every })} />}
      {choice.mode === 'points' && (
        <Field label="Momentos" hint="Separados por espaço, contados no vídeo editado, como na barra.">
          {(control) => <Input {...control} value={choice.points} placeholder="0:05 1:30" autoComplete="off" onChange={(event) => onChange({ points: event.currentTarget.value })} />}
        </Field>
      )}
      <SegmentedControl<StillFormat> label="Formato" options={FORMATS} value={choice.format} onChange={(format) => onChange({ format })} />
      <Caption>Os quadros saem do vídeo editado, com o enquadramento, a cor, os textos, as imagens, as legendas e a marca d’água. Mais de um vem num ZIP.</Caption>
    </div>
  )
}

interface CoverOptionsProps {
  choice: CoverChoice
  onChange: (changes: Partial<CoverChoice>) => void
  /** O ponto da linha, no vídeo editado. */
  now: number
}

/** A capa do vídeo editado (era Criar miniatura). */
function CoverOptions({ choice, onChange, now }: CoverOptionsProps) {
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <Field label="Momento" hint="Em minutos e segundos, no vídeo editado.">
          {(control) => <Input {...control} value={choice.at} placeholder="0:05" autoComplete="off" onChange={(event) => onChange({ at: event.currentTarget.value })} />}
        </Field>
        <Button icon={Crosshair} className="justify-self-start" onClick={() => onChange({ at: formatTime(now) })}>
          Usar o ponto da linha
        </Button>
      </div>
      <Field label="Tamanho">{(control) => <Select {...control} options={SIDES} value={String(choice.side)} onChange={(side) => onChange({ side: Number(side) as CoverChoice['side'] })} />}</Field>
      <SegmentedControl<StillFormat> label="Formato" options={FORMATS} value={choice.format} onChange={(format) => onChange({ format })} />
    </div>
  )
}

interface ExportOptionsProps extends ExportSummaryProps {
  target: ExportTarget
  onTarget: (target: ExportTarget) => void
  frames: FramesChoice
  onFrames: (changes: Partial<FramesChoice>) => void
  cover: CoverChoice
  onCover: (changes: Partial<CoverChoice>) => void
  now: number
}

/** O que exportar e as opções de cada saída. */
export function ExportOptions({ target, onTarget, frames, onFrames, cover, onCover, now, ...summary }: ExportOptionsProps) {
  return (
    <div className="grid gap-5">
      <SegmentedControl<ExportTarget> label="O que exportar" options={TARGETS} value={target} onChange={onTarget} />
      {target === 'video' ? <VideoSummary {...summary} /> : target === 'frames' ? <FramesOptions choice={frames} onChange={onFrames} /> : <CoverOptions choice={cover} onChange={onCover} now={now} />}
    </div>
  )
}
