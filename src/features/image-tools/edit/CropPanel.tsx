import { CircleAlert, Lock, LockOpen, RotateCcw, RotateCw, TrianglesCenterlineDashedHorizontal, TrianglesCenterlineDashedVertical, type LucideIcon } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { CropOptions } from '../../../components/tool/CropOptions'
import { Button, IconButton } from '../../../components/ui/Button'
import { ColorField } from '../../../components/ui/ColorField'
import { DockOption } from '../../../components/ui/dock'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { Input } from '../../../components/ui/Input'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { Tabs } from '../../../components/ui/Tabs'
import { aspectRatio, editField, fieldsOf, validateCropFields, type AspectChoice, type CropField, type CropFields } from '../../../core/crop-fields'
import { digitsOnly } from '../../../core/digits'
import { formatDimensions } from '../../../core/format'
import { centeredAspectCrop, fullCrop, type CropRect } from '../../../core/image/crop'
import { describeOrientation, isUpright, type OrientationStep } from '../../../core/image/orientation'
import type { Dimensions } from '../../../core/image/resize'
import { PERCENT_RANGE, sizeError, type SizeEdit, type SizeField, type SizeMode, type SocialFit } from '../../../core/image/size-edit'
import { SOCIAL_PRESETS } from '../../../core/image/social'
import type { PanelContext } from './panel-context'

export type CropTab = 'crop' | 'size'

interface CropPanelProps extends PanelContext {
  tab: CropTab
  onTab: (tab: CropTab) => void
  aspect: AspectChoice
  onAspect: (choice: AspectChoice) => void
  onCrop: (crop: CropRect, group?: string) => void
  onTurn: (step: OrientationStep) => void
  /** "Aplicar em": o giro e o tamanho valem para todas; o recorte, só para a foto à mostra. */
  scope: ReactNode
}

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

function TurnButtons({ edit, onTurn }: Pick<CropPanelProps, 'edit' | 'onTurn'>) {
  const titleId = useId()
  return (
    <div role="group" aria-labelledby={titleId} className="grid gap-2">
      <span id={titleId} className="text-sm font-medium text-fg">
        Girar e espelhar
      </span>
      <div className="grid grid-cols-2 gap-2">
        {TURNS.map(({ step, label, short, icon }) => (
          <Button key={step} icon={icon} aria-label={label} onClick={() => onTurn(step)} className="px-2">
            {short}
          </Button>
        ))}
      </div>
      {/* A foto gira só na tela: quem usa leitor de tela ouve o resultado de cada toque. */}
      <p aria-live="polite" className="text-caption font-normal text-fg-subtle">
        {isUpright(edit.orientation) ? 'Na posição original.' : `${describeOrientation(edit.orientation)}.`}
      </p>
    </div>
  )
}

function CropTabContent({ edit, plan, aspect, onAspect, onCrop, onTurn, scope }: CropPanelProps) {
  const { oriented } = plan
  const crop = edit.crop ?? fullCrop(oriented)
  const ratio = aspectRatio(aspect)
  // Enquanto a pessoa digita, vale o texto dela; arrastar a área (ou desfazer) volta aos valores de verdade.
  const [draft, setDraft] = useState<{ fields: CropFields; crop: CropRect }>()
  const typing = draft && (['x', 'y', 'width', 'height'] as const).every((side) => draft.crop[side] === crop[side])
  const fields = typing ? draft.fields : fieldsOf(crop)
  const result = validateCropFields(fields, oriented)

  function changeField(field: CropField, text: string) {
    const next = editField(fields, field, text, ratio)
    const checked = validateCropFields(next, oriented)
    setDraft({ fields: next, crop: checked.ok ? checked.crop : crop })
    if (checked.ok) onCrop(checked.crop, `recorte-${field}`)
  }

  function changeAspect(choice: AspectChoice) {
    onAspect(choice)
    const next = aspectRatio(choice)
    if (next) onCrop(centeredAspectCrop(oriented, next))
  }

  return (
    <div className="grid gap-6">
      {scope}
      <TurnButtons edit={edit} onTurn={onTurn} />
      <CropOptions
        subject="image"
        size={oriented}
        aspect={aspect}
        onAspectChange={changeAspect}
        fields={fields}
        onFieldChange={changeField}
        crop={crop}
        onReset={() => {
          onAspect('free')
          onCrop(fullCrop(oriented))
        }}
        error={!result.ok && !result.error.missing ? result.error : undefined}
        notes={scope ? <p className="text-xs text-fg-subtle">O recorte vale só para esta foto.</p> : undefined}
      />
    </div>
  )
}

const MODES: ReadonlyArray<{ value: SizeMode; label: string }> = [
  { value: 'original', label: 'Original' },
  { value: 'percent', label: 'Em porcentagem' },
  { value: 'pixels', label: 'Em pixels' },
  { value: 'social', label: 'Para redes sociais' },
]

const FITS: ReadonlyArray<{ value: SocialFit; label: string }> = [
  { value: 'cover', label: 'Preencher' },
  { value: 'contain', label: 'Inteira' },
  { value: 'blur', label: 'Fundo desfocado' },
]

const FIT_HINTS: Record<SocialFit, string> = {
  cover: 'As bordas excedentes são cortadas.',
  contain: 'A foto inteira, com uma cor de fundo.',
  blur: 'A foto inteira, sobre uma versão desfocada dela.',
}

const PRESET_OPTIONS = SOCIAL_PRESETS.map(({ id, label, width, height }) => ({ value: id, label: `${label}, ${formatDimensions(width, height)}` }))

/** Largura, cadeado e altura numa linha; erro e explicação logo abaixo, ligados aos campos. */
function PixelFields({ size, onChange }: { size: SizeEdit; onChange: (changes: Partial<SizeEdit>) => void }) {
  const id = useId()
  const error = sizeError(size)
  const field = (name: SizeField, label: string) => {
    const invalid = error?.fields.includes(name) ?? false
    return (
      <Field label={label}>
        {(control) => (
          <Input
            {...control}
            value={size[name]}
            onChange={(event) => onChange({ [name]: digitsOnly(event.currentTarget.value) })}
            inputMode="numeric"
            autoComplete="off"
            unit="px"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${id}-erro ${id}-dica` : `${id}-dica`}
          />
        )}
      </Field>
    )
  }
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
        {field('width', 'Largura')}
        <IconButton icon={size.keepRatio ? Lock : LockOpen} label="Manter proporção" variant="secondary" aria-pressed={size.keepRatio} onClick={() => onChange({ keepRatio: !size.keepRatio })} />
        {field('height', 'Altura')}
      </div>
      {error && (
        <p id={`${id}-erro`} role="alert" className="flex gap-1.5 text-sm text-danger">
          <Icon icon={CircleAlert} size="sm" className="mt-0.5" />
          <span>{error.message}</span>
        </p>
      )}
      <p id={`${id}-dica`} className="text-xs text-fg-subtle">
        {size.keepRatio ? 'A imagem se ajusta a essas medidas sem distorcer nem ampliar. Basta preencher uma delas.' : 'A imagem fica exatamente com essas medidas e pode ser distorcida.'}
      </p>
    </div>
  )
}

function SizeTabContent({ edit: { size }, plan, changeShared, scope }: CropPanelProps) {
  const change = (changes: Partial<SizeEdit>) => changeShared({ size: { ...size, ...changes } }, `size-${Object.keys(changes).join()}`)
  const output: Dimensions = plan.output
  return (
    <div className="grid gap-5">
      {scope}
      <Field label="Redimensionar">{(control) => <Select {...control} options={MODES} value={size.mode} onChange={(mode) => change({ mode: mode as SizeMode })} />}</Field>
      {size.mode === 'percent' && (
        <Slider label="Novo tamanho" value={size.percent} min={PERCENT_RANGE.min} max={PERCENT_RANGE.max} step={PERCENT_RANGE.step} formatValue={(value) => `${value}%`} hint="Porcentagem da largura e da altura." onChange={(percent) => change({ percent })} />
      )}
      {size.mode === 'pixels' && (
        <DockOption label="Medidas em pixels" autoOpen>
          <PixelFields size={size} onChange={change} />
        </DockOption>
      )}
      {size.mode === 'social' && (
        <>
          <Field label="Destino da publicação">{(control) => <Select {...control} options={PRESET_OPTIONS} value={size.preset} onChange={(preset) => change({ preset })} />}</Field>
          <DockOption label="Enquadramento">
            <div className="grid gap-2">
              <SegmentedControl label="Enquadramento" columns={3} options={FITS} value={size.fit} onChange={(fit) => change({ fit })} />
              <p className="text-xs text-fg-subtle">{FIT_HINTS[size.fit]}</p>
            </div>
          </DockOption>
          {size.fit === 'contain' && <ColorField label="Cor do fundo" value={size.color} onChange={(color) => change({ color })} />}
        </>
      )}
      <dl className="flex items-baseline justify-between gap-3 text-sm">
        <dt className="text-fg-muted">Medidas do arquivo</dt>
        <dd className="text-fg tabular-nums">{formatDimensions(output.width, output.height)}</dd>
      </dl>
    </div>
  )
}

export function CropPanel(props: CropPanelProps) {
  return (
    <Tabs<CropTab>
      label="Recorte e tamanho"
      value={props.tab}
      onChange={props.onTab}
      items={[
        { value: 'crop', label: 'Recorte e giro', content: <CropTabContent {...props} /> },
        { value: 'size', label: 'Tamanho', content: <SizeTabContent {...props} /> },
      ]}
    />
  )
}
