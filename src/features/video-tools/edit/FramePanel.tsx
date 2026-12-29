import { RotateCcw, RotateCw, TrianglesCenterlineDashedHorizontal, TrianglesCenterlineDashedVertical, type LucideIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { CropOptions } from '../../../components/tool/CropOptions'
import { Button } from '../../../components/ui/Button'
import { ChoiceGrid } from '../../../components/ui/ChoiceGrid'
import { ColorField } from '../../../components/ui/ColorField'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Tabs } from '../../../components/ui/Tabs'
import { aspectRatio, editField, fieldsOf, validateCropFields, type AspectChoice, type CropField, type CropFields } from '../../../core/crop-fields'
import { formatDimensions } from '../../../core/format'
import { centeredAspectCrop, fullCrop, type CropRect } from '../../../core/image/crop'
import { describeOrientation, isUpright, type OrientationStep } from '../../../core/image/orientation'
import type { Dimensions } from '../../../core/image/resize'
import { MIN_VIDEO_CROP_SIDE, encodableSize } from '../../../core/video/crop'
import { FRAME_FILLS, FRAME_RATIOS, cropFraction, cropPixels, type FrameFill, type FrameRatio, type VideoFrame } from '../../../core/video/frame'
import { Caption } from './EditPanels'
import { ZoomPanel, type ZoomPanelProps } from './ZoomPanel'

export type FrameTab = 'crop' | 'ratio' | 'zoom'

interface StepButton {
  step: OrientationStep
  /** Nome acessível: a operação inteira. O texto visível, curto, está contido nele (WCAG 2.5.3). */
  label: string
  short: string
  icon: LucideIcon
}

// Nos ícones de espelhar, a linha tracejada é o eixo do espelho.
const TURNS: readonly StepButton[] = [
  { step: 'rotate-left', label: 'Girar à esquerda', short: 'Esquerda', icon: RotateCcw },
  { step: 'rotate-right', label: 'Girar à direita', short: 'Direita', icon: RotateCw },
  { step: 'flip-horizontal', label: 'Espelhar na horizontal', short: 'Horizontal', icon: TrianglesCenterlineDashedVertical },
  { step: 'flip-vertical', label: 'Espelhar na vertical', short: 'Vertical', icon: TrianglesCenterlineDashedHorizontal },
]

const RATIO_OPTIONS = FRAME_RATIOS.map(({ value, label }) => ({ value, label }))

const FILL_HINTS: Record<FrameFill, string> = {
  blur: 'O vídeo inteiro, sobre uma versão desfocada dele.',
  color: 'O vídeo inteiro, com uma cor de fundo.',
  cover: 'O vídeo preenche o quadro, e as bordas excedentes são cortadas.',
}

interface FramePanelProps {
  frame: VideoFrame
  tab: FrameTab
  onTab: (tab: FrameTab) => void
  /** Medidas do primeiro vídeo, já girado: os campos do recorte são em pixels dele. */
  oriented: Dimensions
  /** Nome do primeiro vídeo, quando há mais de um (os campos são dele). */
  leadName?: string
  aspect: AspectChoice
  onAspect: (choice: AspectChoice) => void
  onFrame: (update: (frame: VideoFrame) => VideoFrame, group?: string) => void
  onTurn: (step: OrientationStep) => void
  /** Medidas do arquivo que sai. */
  output: Dimensions
  zoom: Omit<ZoomPanelProps, 'disabled'>
  /** Uma parte só, sem as abas (no celular, cada uma abre pelo próprio nome). */
  only?: FrameTab
  disabled: boolean
}

function TurnButtons({ frame, onTurn, disabled }: Pick<FramePanelProps, 'frame' | 'onTurn' | 'disabled'>) {
  const titleId = useId()
  return (
    <div role="group" aria-labelledby={titleId} className="grid gap-2">
      <span id={titleId} className="text-sm font-medium text-fg">
        Girar e espelhar
      </span>
      <div className="grid grid-cols-2 gap-2">
        {TURNS.map(({ step, label, short, icon }) => (
          <Button key={step} icon={icon} aria-label={label} disabled={disabled} onClick={() => onTurn(step)} className="px-2">
            {short}
          </Button>
        ))}
      </div>
      {/* O vídeo gira só na tela: quem usa leitor de tela ouve o resultado de cada toque. */}
      <p aria-live="polite" className="text-caption font-normal text-fg-subtle">
        {isUpright(frame.orientation) ? 'Na posição original.' : `${describeOrientation(frame.orientation, 'masculine')}.`}
      </p>
    </div>
  )
}

/** Recortar e girar: os campos em pixels do primeiro vídeo; a área guardada em frações, que valem para todos. */
function CropTab({ frame, oriented, leadName, aspect, onAspect, onFrame, onTurn, disabled }: FramePanelProps) {
  const crop = cropPixels(frame.crop, oriented)
  const ratio = aspectRatio(aspect)
  // Enquanto a pessoa digita, vale o texto dela; arrastar a área (ou desfazer) volta aos valores de verdade.
  const [draft, setDraft] = useState<{ fields: CropFields; crop: CropRect }>()
  const typing = draft && (['x', 'y', 'width', 'height'] as const).every((side) => draft.crop[side] === crop[side])
  const fields = typing ? draft.fields : fieldsOf(crop)
  const result = validateCropFields(fields, oriented, 'video', MIN_VIDEO_CROP_SIDE)
  const finalSize = encodableSize(crop)
  const adjusted = finalSize.width !== crop.width || finalSize.height !== crop.height
  const setCrop = (next: CropRect, group?: string) => onFrame((current) => ({ ...current, crop: cropFraction(next, oriented) }), group)

  function changeField(field: CropField, text: string) {
    const next = editField(fields, field, text, ratio)
    const checked = validateCropFields(next, oriented, 'video', MIN_VIDEO_CROP_SIDE)
    setDraft({ fields: next, crop: checked.ok ? checked.crop : crop })
    if (checked.ok) setCrop(checked.crop, `recorte-${field}`)
  }

  function changeAspect(choice: AspectChoice) {
    onAspect(choice)
    const next = aspectRatio(choice)
    if (next) setCrop(centeredAspectCrop(oriented, next))
  }

  return (
    <div className="grid gap-6">
      <TurnButtons frame={frame} onTurn={onTurn} disabled={disabled} />
      <CropOptions
        subject="video"
        size={oriented}
        aspect={aspect}
        onAspectChange={changeAspect}
        fields={fields}
        onFieldChange={changeField}
        crop={crop}
        finalSize={finalSize}
        onReset={() => {
          onAspect('free')
          setCrop(fullCrop(oriented))
        }}
        error={!result.ok && !result.error.missing ? result.error : undefined}
        notes={
          adjusted || leadName ? (
            <>
              {adjusted && <Caption>Os vídeos são gerados com largura e altura pares, por isso a área perde 1 px onde a medida for ímpar.</Caption>}
              {leadName && <Caption>{`As medidas se referem ao primeiro vídeo, ${leadName}; nos demais, é usada a mesma área do quadro.`}</Caption>}
            </>
          ) : undefined
        }
        disabled={disabled}
      />
    </div>
  )
}

const SHAPE =
  'grid min-h-19 content-center justify-items-center gap-2 rounded-md border border-border bg-surface-2 text-[13px] font-semibold text-fg-muted transition-colors duration-(--dur-2) ' +
  'aria-checked:border-accent aria-checked:bg-accent-soft aria-checked:text-accent forced-colors:aria-checked:outline'

/** No celular, a proporção pelo desenho dela. */
function RatioShapes({ frame, onFrame, oriented }: Pick<FramePanelProps, 'frame' | 'onFrame' | 'oriented'>) {
  return (
    <ChoiceGrid<FrameRatio>
      label="Proporção"
      className="[&>span]:sr-only"
      columns={5}
      value={frame.ratio}
      onChange={(ratio) => onFrame((current) => ({ ...current, ratio }))}
      optionClassName={SHAPE}
      options={FRAME_RATIOS.map(({ value, label }) => {
        const [width = 1, height = 1] = value === 'original' ? [oriented.width, oriented.height] : value.split(':').map(Number)
        const scale = 28 / Math.max(width, height)
        return {
          value,
          name: label,
          content: () => (
            <>
              <span aria-hidden="true" className="grid h-7 place-items-center">
                <span className="block rounded-[3px] border-2 border-current" style={{ width: width * scale, height: height * scale }} />
              </span>
              {label}
            </>
          ),
        }
      })}
    />
  )
}

function RatioTab({ frame, onFrame, output, oriented, only, disabled }: FramePanelProps) {
  const hint = FRAME_RATIOS.find((option) => option.value === frame.ratio)?.hint
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        {only ? (
          <RatioShapes frame={frame} onFrame={onFrame} oriented={oriented} />
        ) : (
          <SegmentedControl<FrameRatio> label="Proporção" columns={3} options={RATIO_OPTIONS} value={frame.ratio} disabled={disabled} onChange={(ratio) => onFrame((current) => ({ ...current, ratio }))} />
        )}
        {hint && <Caption>{hint}</Caption>}
      </div>
        <div className="grid gap-2">
          <SegmentedControl<FrameFill> label="Preenchimento" columns={3} options={FRAME_FILLS} value={frame.fill} disabled={disabled} onChange={(fill) => onFrame((current) => ({ ...current, fill }))} />
          <Caption>{FILL_HINTS[frame.fill]}</Caption>
        </div>
      {frame.fill === 'color' && <ColorField label="Cor do fundo" value={frame.color} disabled={disabled} onChange={(color) => onFrame((current) => ({ ...current, color }), 'cor-fundo')} />}
      <dl className="flex items-baseline justify-between gap-3 text-sm">
        <dt className="text-fg-muted">Medidas do arquivo</dt>
        <dd className="text-fg tabular-nums">{formatDimensions(output.width, output.height)}</dd>
      </dl>
      <Caption>Em uma nova proporção, o quadro é ampliado até comportar o vídeo, com no máximo 1920 px no lado maior. Com vídeos de tamanhos diferentes, o fundo também preenche o espaço em volta dos demais.</Caption>
    </div>
  )
}

/** Enquadramento: girar e espelhar, recortar (Recorte e giro), mudar a proporção, com o que sobra em volta, e zoom em trechos. */
export function FramePanel(props: FramePanelProps) {
  if (props.only === 'crop') return <CropTab {...props} />
  if (props.only === 'ratio') return <RatioTab {...props} />
  if (props.only === 'zoom') return <ZoomPanel {...props.zoom} disabled={props.disabled} />
  return (
    <Tabs<FrameTab>
      label="Enquadramento"
      value={props.tab}
      onChange={props.onTab}
      items={[
        { value: 'crop', label: 'Recorte e giro', content: <CropTab {...props} /> },
        { value: 'ratio', label: 'Proporção', content: <RatioTab {...props} /> },
        { value: 'zoom', label: 'Zoom', content: <ZoomPanel {...props.zoom} disabled={props.disabled} /> },
      ]}
    />
  )
}
