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
  { value: 'count', label: 'Quantidade definida' },
  { value: 'every', label: 'Em intervalos regulares' },
  { value: 'points', label: 'Em momentos definidos' },
]

const SIDE_LABELS: Record<CoverChoice['side'], string> = { 0: 'Original', 1280: 'Até 1280 px (YouTube)', 1920: 'Até 1920 px' }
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
    if (changes.includes('join')) return 'Para unir os vídeos, a imagem e o áudio são recodificados. Em vídeos longos, pode levar alguns minutos.'
    if (['text', 'color', 'images', 'subtitles', 'mark', 'zoom'].some((change) => changes.includes(change as ProjectChange)))
      return 'Com textos, legendas, imagens, marca d’água, zoom, filtro ou ajustes, o vídeo é recodificado para incluí-los nos quadros. Em vídeos longos, pode levar alguns minutos.'
    if (['rotate', 'crop', 'ratio'].some((change) => changes.includes(change as ProjectChange))) return 'Para alterar o enquadramento, o vídeo é recodificado. Em vídeos longos, pode levar alguns minutos.'
    if (changes.includes('speed')) return 'Com outra velocidade, o vídeo e o áudio são recodificados. Em vídeos longos, pode levar alguns minutos. O áudio acompanha a velocidade sem alterar o tom.'
    return 'O vídeo é recodificado. Em vídeos longos, pode levar alguns minutos. As emendas ficam no ponto exato.'
  }
  if (modes.has('copy-video')) return 'Apenas o áudio é recodificado. A imagem é copiada sem recodificação quando o início permite, de forma rápida e sem perda de qualidade.'
  if (plans.length > 1) return 'Cada parte é copiada sem recodificação quando o início dela permite, de forma rápida e sem perda de qualidade.'
  if (changes.includes('mute')) return 'O áudio é removido, e a imagem é copiada sem recodificação, de forma rápida e sem perda de qualidade.'
  return 'Resta apenas um trecho: sempre que possível, ele é copiado sem recodificação, de forma rápida e sem perda de qualidade.'
}

/** "Girado 90° para a direita, recortado, 9:16 com fundo borrado". */
function frameText(project: VideoProject): string | null {
  const { orientation, crop, ratio, fill } = project.frame
  const parts = [isUpright(orientation) ? '' : describeOrientation(orientation, 'masculine'), crop ? 'recortado' : '', ratio === 'original' ? '' : `${ratio} ${{ blur: 'com fundo desfocado', color: 'com cor de fundo', cover: 'com as bordas cortadas' }[fill]}`].filter(Boolean)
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
  /** Os vídeos usados que não vieram inteiros, em uma frase cada. */
  incomplete: readonly string[]
}

/** O resumo do vídeo editado e como ele será salvo. */
function VideoSummary({ project, pieces, plans, changes, total, hasAudio, videos, output, extraTracks, incomplete }: ExportSummaryProps) {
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
  const zooms = new Set(looks.flatMap((look) => look.zooms?.map((zoom) => zoom.id) ?? [])).size
  const framing = frameText(project)
  // Só os áudios que tocam em alguma parte do vídeo.
  const music = sound.music.filter((item) => item.start < total)
  const [onlyMusic] = music
  const soundText = onlyMusic
    ? music.length === 1
      ? `${onlyMusic.name} (${onlyMusic.replace || !hasAudio || !sound.keep ? 'substituindo o áudio original' : 'misturado ao áudio original'})`
      : `${music.length} áudios adicionados`
    : !hasAudio
      ? 'Sem áudio'
      : !sound.keep
        ? 'Removido'
        : sound.silences.length > 0
          ? `Silenciado em ${sound.silences.length === 1 ? '1 trecho' : `${sound.silences.length} trechos`}${sound.beep ? ', com bip' : ''}`
          : 'Original'
  return (
    <div className="grid gap-5">
      <dl className="grid gap-2 text-sm">
        <Row term="Vídeo final">{formatTime(total)}</Row>
        {videos > 1 && <Row term="Vídeos">{`${videos} vídeos, unidos`}</Row>}
        {/* Os da barra, e não os do arquivo, em que os encostados viram um. */}
        <Row term="Segmentos">{String(project.cut.pieces.length)}</Row>
        {plans.length > 1 && <Row term="Partes">{`${plans.length} partes, em um ZIP`}</Row>}
        <Row term="Medidas">{formatDimensions(output.width, output.height)}</Row>
        {framing && <Row term="Enquadramento">{framing}</Row>}
        {zooms > 0 && <Row term="Zoom">{zooms === 1 ? '1 trecho' : `${zooms} trechos`}</Row>}
        {pieces.some((piece) => piece.reverse) && <Row term="Ao contrário">{pieces.every((piece) => piece.reverse || isFreeze(piece)) ? 'O vídeo todo' : 'Em parte'}</Row>}
        {pieces.some(isFreeze) && <Row term="Quadros parados">{String(pieces.filter(isFreeze).length)}</Row>}
        {changes.includes('speed') && <Row term="Velocidade">{speed === null ? 'Varia por segmento' : speedLabel(speed)}</Row>}
        {texts > 0 && <Row term="Textos">{String(texts)}</Row>}
        {images > 0 && <Row term="Imagens">{String(images)}</Row>}
        {subtitles && <Row term="Legendas">{subtitles.name}</Row>}
        {mark && <Row term="Marca d’água">{mark.text}</Row>}
        {filter && <Row term="Filtro">{color.intensity < 100 ? `${filter.name} (${color.intensity}%)` : filter.name}</Row>}
        {adjustments.length > 0 && <Row term="Ajustes">{adjustments.join(', ')}</Row>}
        <Row term="Áudio">{soundText}</Row>
      </dl>
      <p className="text-xs text-fg-muted">{howSaved(plans, changes, hasAudio)}</p>
      {incomplete.map((notice) => (
        <Note key={notice} tone="text-warning">
          {notice}
        </Note>
      ))}
      {extraTracks && <Note>Algum vídeo tem mais de uma faixa de vídeo ou de áudio. O arquivo final mantém apenas a principal de cada tipo.</Note>}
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
      <Caption>Os quadros são extraídos do vídeo editado, com o enquadramento, a cor, os textos, as imagens, as legendas e a marca d’água. Vários quadros são reunidos em um ZIP.</Caption>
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
          Usar a posição da linha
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
