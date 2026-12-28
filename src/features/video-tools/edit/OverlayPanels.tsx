import { Captions, Image as ImageIcon, ImagePlus, X } from 'lucide-react'
import { useId, useState } from 'react'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { Button, IconButton } from '../../../components/ui/Button'
import { ColorField } from '../../../components/ui/ColorField'
import { DockChip, DockOnly, DockOption, DockSelection } from '../../../components/ui/dock'
import { useDock } from '../../../components/ui/dock-context'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { Input } from '../../../components/ui/Input'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { Toggle } from '../../../components/ui/Toggle'
import type { TimeRange } from '../../../core/audio/ranges'
import { acceptOf, detectFileKind, kindList, type FileKind } from '../../../core/file-kind'
import { UserError } from '../../../core/user-error'
import { IMAGE_DEFAULTS, IMAGE_LIMITS, MARK_DEFAULTS, MARK_LIMITS, OVERLAY_PLACES, SUBTITLE_DEFAULTS, SUBTITLE_LIMITS, type OverlayPlace, type VideoImage, type VideoMark, type VideoSubtitles } from '../../../core/video/overlays'
import { decodeSubtitles, parseSubtitles } from '../../../core/video/subtitles'
import { TEXT_FONTS, type TextFontId } from '../../../core/video/text'
import { formatTime } from '../../../core/video/time'
import { NumberInput } from '../../kit/OptionFields'
import { Caption } from './EditPanels'

const FONTS = TEXT_FONTS.map((font) => ({ value: font.id, label: font.name }))
const PLACES = OVERLAY_PLACES.map(({ value, label }) => ({ value, label }))
const percent = (value: number) => `${value}%`
const ofWidth = (value: number) => `${value}% da largura`
const rangeLabel = ({ start, end }: TimeRange) => `${formatTime(start)} a ${formatTime(end)}`

/** Recusa o arquivo que não é de um dos tipos (pelo conteúdo, não pelo nome). */
async function checkKind(file: File, kinds: readonly FileKind[]) {
  if (!kinds.includes(await detectFileKind(file))) throw new UserError(`Escolha um arquivo ${kindList(kinds)}.`)
}

const problemOf = (failure: unknown, fallback: string) => {
  if (import.meta.env.DEV && !(failure instanceof UserError)) console.error(failure)
  return failure instanceof UserError ? failure.message : fallback
}

/* Imagens */

/** As imagens que o navegador abre tanto na página quanto no Worker (sem decodificador próprio). */
const IMAGE_KINDS: readonly FileKind[] = ['png', 'jpeg', 'webp']

async function readImage(file: File): Promise<Pick<VideoImage, 'file' | 'name' | 'width' | 'height'>> {
  await checkKind(file, IMAGE_KINDS)
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new UserError('Não foi possível abrir esta imagem. Ela pode estar corrompida.')
  })
  const { width, height } = bitmap
  bitmap.close()
  return { file, name: file.name, width, height }
}

const SHOWN_CHOICES = (marked: boolean) => [
  { value: 'all', label: 'O vídeo todo' },
  { value: 'part', label: 'Na parte selecionada', disabled: !marked },
]

interface ImagesSectionProps {
  images: readonly VideoImage[]
  /** A parte marcada na barra, em tempo do original (`null`: nada marcado, ou um quadro parado). */
  marked: TimeRange | null
  onAdd: (image: Omit<VideoImage, 'id'>) => void
  onChange: (id: number, update: (image: VideoImage) => VideoImage, group?: string) => void
  onRemove: (id: number) => void
  disabled: boolean
}

function ImageCard({ image, marked, onChange, onRemove, disabled }: Omit<ImagesSectionProps, 'images' | 'onAdd'> & { image: VideoImage }) {
  const titleId = useId()
  const change = (patch: Partial<VideoImage>, group?: string) => onChange(image.id, (current) => ({ ...current, ...patch }), group === undefined ? undefined : `imagem-${image.id}-${group}`)
  return (
    <section aria-labelledby={titleId} className="grid gap-4 rounded-md border border-border bg-surface-2 p-3">
      <div className="flex items-center gap-2">
        <Icon icon={ImagePlus} size="sm" className="text-fg-subtle" />
        <h4 id={titleId} className="min-w-0 flex-1 truncate text-sm text-fg">
          {image.name}
        </h4>
        <IconButton icon={X} size="sm" label={`Tirar ${image.name}`} disabled={disabled} tooltipAlign="end" onClick={() => onRemove(image.id)} />
      </div>
      <Slider label="Tamanho da imagem" min={IMAGE_LIMITS.scale.min} max={IMAGE_LIMITS.scale.max} value={image.scale} resetTo={IMAGE_DEFAULTS.scale} formatValue={ofWidth} disabled={disabled} onChange={(scale) => change({ scale }, 'tamanho')} />
      <Slider label="Opacidade da imagem" min={IMAGE_LIMITS.opacity.min} max={IMAGE_LIMITS.opacity.max} value={image.opacity} resetTo={IMAGE_DEFAULTS.opacity} formatValue={percent} disabled={disabled} onChange={(opacity) => change({ opacity }, 'opacidade')} />
      <Field label="Posição da imagem">{(control) => <Select {...control} options={PLACES} value={image.place} disabled={disabled} onChange={(place) => change({ place: place as OverlayPlace })} />}</Field>
      <DockOption label="Quando aparece">
        <div className="grid gap-2">
          <SegmentedControl
            label="Quando aparece"
            options={SHOWN_CHOICES(marked !== null)}
            value={image.range ? 'part' : 'all'}
            disabled={disabled}
            onChange={(value) => change({ range: value === 'all' ? null : (marked ?? image.range) })}
          />
          {image.range ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-fg-muted tabular-nums">{`De ${rangeLabel(image.range)} do original`}</span>
              <Button variant="ghost" disabled={disabled || !marked} onClick={() => marked && change({ range: marked })}>
                Usar a parte selecionada
              </Button>
            </div>
          ) : (
            !marked && <Caption>Para exibir apenas em um trecho, toque em um segmento na barra e ajuste as alças.</Caption>
          )}
        </div>
      </DockOption>
    </section>
  )
}

/** Imagens sobre o vídeo (um logo, uma figurinha): até 10, cada uma num lugar, no vídeo todo ou num trecho. */
export function ImagesSection({ images, marked, onAdd, onChange, onRemove, disabled }: ImagesSectionProps) {
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const full = images.length >= IMAGE_LIMITS.maxImages
  // Na barra do celular, uma de cada vez: a tocada ou, sem escolha, a última que entrou.
  const dock = useDock()
  const [openId, setOpenId] = useState<number>()
  const shown = images.find((image) => image.id === openId) ?? images.at(-1)

  async function choose(files: File[]) {
    setError('')
    setOpening(true)
    setOpenId(undefined)
    try {
      for (const file of files.slice(0, IMAGE_LIMITS.maxImages - images.length)) onAdd({ ...(await readImage(file)), ...IMAGE_DEFAULTS, range: null })
      if (files.length > IMAGE_LIMITS.maxImages - images.length) setError(`O limite é de ${IMAGE_LIMITS.maxImages} imagens por vídeo.`)
    } catch (failure) {
      setError(problemOf(failure, 'Não foi possível abrir esta imagem.'))
    } finally {
      setOpening(false)
    }
  }

  return (
    <div className="grid gap-4">
      <Caption>Um logotipo ou uma figura sobre o vídeo. Imagens PNG com fundo transparente têm o melhor resultado.</Caption>
      {dock && shown && (
        <DockSelection id={String(shown.id)} name={shown.name}>
          <ImageCard image={shown} marked={marked} onChange={onChange} onRemove={onRemove} disabled={disabled} />
        </DockSelection>
      )}
      {dock && images.length > 1 && images.map((image) => <DockChip key={image.id} label={image.name} icon={ImageIcon} aria-pressed={image === shown} onClick={() => setOpenId(image.id)} />)}
      {!dock && images.map((image) => (
        <ImageCard key={image.id} image={image} marked={marked} onChange={onChange} onRemove={onRemove} disabled={disabled} />
      ))}
      <FilePickerButton accept={acceptOf(IMAGE_KINDS)} icon={ImagePlus} loading={opening} disabled={disabled || full} className="justify-self-start" onFiles={(files) => void choose(files)}>
        Adicionar imagem
      </FilePickerButton>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

/* Legendas */

const SUBTITLE_KINDS: readonly FileKind[] = ['srt', 'vtt']

const BACKGROUNDS = [
  { value: 'none', label: 'Contorno' },
  { value: 'box', label: 'Tarja' },
] as const

const POSITIONS = [
  { value: 'bottom', label: 'Embaixo' },
  { value: 'top', label: 'Em cima' },
] as const

async function readSubtitles(file: File): Promise<Pick<VideoSubtitles, 'name' | 'cues'>> {
  await checkKind(file, SUBTITLE_KINDS)
  const cues = parseSubtitles(decodeSubtitles(new Uint8Array(await file.arrayBuffer())))
  if (cues.length === 0) throw new UserError('Nenhuma legenda foi encontrada nesse arquivo.')
  if (cues.length > SUBTITLE_LIMITS.maxCues) throw new UserError(`O arquivo tem mais de ${SUBTITLE_LIMITS.maxCues.toLocaleString('pt-BR')} legendas.`)
  return { name: file.name, cues }
}

interface SubtitlesSectionProps {
  subtitles: VideoSubtitles | null
  onChange: (update: (subtitles: VideoSubtitles | null) => VideoSubtitles | null, group?: string) => void
  disabled: boolean
}

const countCues = (count: number) => (count === 1 ? '1 legenda' : `${count} legendas`)

/** Legendas de um arquivo SRT ou VTT, gravadas nos quadros (era Adicionar legendas). */
export function SubtitlesSection({ subtitles, onChange, disabled }: SubtitlesSectionProps) {
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const set = (patch: Partial<VideoSubtitles>, group?: string) => onChange((current) => (current ? { ...current, ...patch } : current), group === undefined ? undefined : `legendas-${group}`)

  async function choose([file]: File[]) {
    if (!file) return
    setError('')
    setOpening(true)
    try {
      const read = await readSubtitles(file)
      // Trocando o arquivo, as escolhas de antes continuam.
      onChange((current) => ({ ...SUBTITLE_DEFAULTS, ...current, ...read }))
    } catch (failure) {
      setError(problemOf(failure, 'Não foi possível ler esse arquivo de legenda.'))
    } finally {
      setOpening(false)
    }
  }

  const picker = (label: string) => (
    <FilePickerButton accept={acceptOf(SUBTITLE_KINDS)} multiple={false} icon={Captions} loading={opening} disabled={disabled} className="justify-self-start" onFiles={(files) => void choose(files)}>
      {label}
    </FilePickerButton>
  )

  return (
    <div className="grid gap-4">
      {subtitles ? (
        <div className="flex items-center gap-2 rounded-md border border-border bg-surface-2 py-1 pr-1 pl-3">
          <Icon icon={Captions} size="sm" className="text-fg-subtle" />
          <span className="min-w-0 flex-1 truncate text-sm text-fg">{subtitles.name}</span>
          <span className="text-caption font-normal text-fg-subtle tabular-nums">{countCues(subtitles.cues.length)}</span>
          <IconButton icon={X} size="sm" label="Remover as legendas" disabled={disabled} tooltipAlign="end" onClick={() => onChange(() => null)} />
        </div>
      ) : (
        <Caption>Grave as legendas de um arquivo SRT ou VTT no próprio vídeo, para que apareçam em qualquer reprodutor.</Caption>
      )}
      <DockOnly>{subtitles && <p data-dock-keep="" className="text-fg-muted">{`${countCues(subtitles.cues.length)} de ${subtitles.name}`}</p>}</DockOnly>
      {picker(subtitles ? 'Trocar o arquivo' : 'Escolher SRT ou VTT')}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {subtitles && (
        <>
          <NumberInput label="Atraso (use − para adiantar)" value={subtitles.shift} min={-SUBTITLE_LIMITS.shift} max={SUBTITLE_LIMITS.shift} step={0.1} unit="s" disabled={disabled} onChange={(shift) => set({ shift }, 'atraso')} />
          <Slider
            label="Tamanho das legendas"
            min={SUBTITLE_LIMITS.size.min}
            max={SUBTITLE_LIMITS.size.max}
            step={SUBTITLE_LIMITS.size.step}
            value={subtitles.size}
            resetTo={SUBTITLE_DEFAULTS.size}
            formatValue={(value) => `${value.toLocaleString('pt-BR')}%`}
            disabled={disabled}
            onChange={(size) => set({ size }, 'tamanho')}
          />
          <Field label="Fonte das legendas">{(control) => <Select {...control} options={FONTS} value={subtitles.font} disabled={disabled} onChange={(font) => set({ font: font as TextFontId })} />}</Field>
          <ColorField label="Cor das legendas" value={subtitles.color} disabled={disabled} onChange={(color) => set({ color }, 'cor')} />
          <SegmentedControl label="Destaque" options={BACKGROUNDS} value={subtitles.background} disabled={disabled} onChange={(background) => set({ background })} />
          <SegmentedControl label="Posição das legendas" options={POSITIONS} value={subtitles.position} disabled={disabled} onChange={(position) => set({ position })} />
          <Caption>Os tempos do arquivo contam a partir do início do vídeo original (com vários vídeos, do início do primeiro), antes dos cortes. Ao excluir uma parte, as legendas dela também são removidas.</Caption>
        </>
      )}
    </div>
  )
}

/* Marca d'água */

interface MarkSectionProps {
  mark: VideoMark | null
  onChange: (update: (mark: VideoMark | null) => VideoMark | null, group?: string) => void
  disabled: boolean
}

/** Marca d'água de texto no vídeo inteiro (o logo é uma imagem). */
export function MarkSection({ mark, onChange, disabled }: MarkSectionProps) {
  const set = (patch: Partial<VideoMark>, group?: string) => onChange((current) => (current ? { ...current, ...patch } : current), group === undefined ? undefined : `marca-${group}`)
  return (
    <div className="grid gap-4">
      <Toggle label="Adicionar marca d’água de texto" checked={mark !== null} disabled={disabled} hint="Aplicada ao vídeo inteiro. Para adicionar um logotipo, use Imagens." onChange={(on) => onChange(() => (on ? MARK_DEFAULTS : null))} />
      {mark && (
        <>
          <Field label="Texto da marca" error={mark.text.trim() === '' ? 'Digite o texto da marca.' : undefined}>
            {(control) => <Input {...control} value={mark.text} maxLength={MARK_LIMITS.maxLength} autoComplete="off" disabled={disabled} onChange={(event) => set({ text: event.currentTarget.value }, 'texto')} />}
          </Field>
          <Field label="Fonte da marca">{(control) => <Select {...control} options={FONTS} value={mark.font} disabled={disabled} onChange={(font) => set({ font: font as TextFontId })} />}</Field>
          <ColorField label="Cor da marca" value={mark.color} disabled={disabled} onChange={(color) => set({ color }, 'cor')} />
          <Slider label="Tamanho da marca" min={MARK_LIMITS.scale.min} max={MARK_LIMITS.scale.max} value={mark.scale} resetTo={MARK_DEFAULTS.scale} formatValue={ofWidth} disabled={disabled} onChange={(scale) => set({ scale }, 'tamanho')} />
          <Slider label="Opacidade da marca" min={MARK_LIMITS.opacity.min} max={MARK_LIMITS.opacity.max} value={mark.opacity} resetTo={MARK_DEFAULTS.opacity} formatValue={percent} disabled={disabled} onChange={(opacity) => set({ opacity }, 'opacidade')} />
          <Field label="Posição da marca">{(control) => <Select {...control} options={PLACES} value={mark.place} disabled={disabled} onChange={(place) => set({ place: place as OverlayPlace })} />}</Field>
        </>
      )}
    </div>
  )
}
