import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { formatDimensions } from '../../../core/format'
import { GIF_FRAME_RATES, type GifFrameRate, type GifSize } from '../../../core/video/gif'
import { GIF_LENGTHS, fitsLength } from '../../../core/video/gif-range'
import { RATE_NAMES, SIZE_NAMES } from './settings'
import type { GifPlan } from './useGifTool'

/** O nome da escolha e, embaixo, a medida dela. */
function TwoLines({ name, detail }: { name: string; detail: string }) {
  return (
    <span className="block leading-tight">
      {name} <span className="block text-xs font-medium">{detail}</span>
    </span>
  )
}

interface ChoiceProps {
  /** O nome só para o leitor de tela: no celular, ele já está no botão que abriu a escolha. */
  hideLabel?: boolean
  disabled: boolean
}

export function SizeChoice({ plan, onChange, hideLabel, disabled }: ChoiceProps & { plan: GifPlan; onChange: (size: GifSize) => void }) {
  if (!plan.size) {
    return (
      <p className="max-w-64 text-sm text-fg-muted">
        {`Como o vídeo é pequeno, o GIF mantém o tamanho original: ${formatDimensions(plan.dimensions.width, plan.dimensions.height)}.`}
      </p>
    )
  }
  return (
    <SegmentedControl
      label="Tamanho"
      hideLabel={hideLabel}
      columns="auto"
      options={plan.sizeChoices.map(({ size, available }) => ({ value: String(size), label: <TwoLines name={SIZE_NAMES[size]} detail={`${size} px`} />, disabled: !available }))}
      value={String(plan.size)}
      onChange={(value) => {
        const choice = plan.sizeChoices.find(({ size }) => String(size) === value)
        if (choice) onChange(choice.size)
      }}
      disabled={disabled}
    />
  )
}

export function RateChoice({ fps, onChange, hideLabel, disabled }: ChoiceProps & { fps: GifFrameRate; onChange: (fps: GifFrameRate) => void }) {
  return (
    <SegmentedControl
      label="Fluidez"
      hideLabel={hideLabel}
      columns="auto"
      options={GIF_FRAME_RATES.map((rate) => ({ value: String(rate), label: <TwoLines name={RATE_NAMES[rate]} detail={`${rate} quadros por s`} /> }))}
      value={String(fps)}
      onChange={(value) => {
        const rate = GIF_FRAME_RATES.find((item) => String(item) === value)
        if (rate) onChange(rate)
      }}
      disabled={disabled}
    />
  )
}

/** Duração à vontade: a moldura ganha pontas para puxar, e o início e o fim podem ser digitados. */
export const CUSTOM_LENGTH = 'custom'

interface LengthChoiceProps {
  value: string
  duration: number
  onChange: (length: number | typeof CUSTOM_LENGTH) => void
  disabled: boolean
}

export function LengthChoice({ value, duration, onChange, disabled }: LengthChoiceProps) {
  return (
    <SegmentedControl
      label="Duração"
      columns="auto"
      options={[
        ...GIF_LENGTHS.map((length) => ({ value: String(length), label: <span className="grid min-h-8.5 place-items-center px-1.5">{`${length} s`}</span>, disabled: !fitsLength(length, duration) })),
        { value: CUSTOM_LENGTH, label: <span className="px-1.5">Personalizada</span> },
      ]}
      value={value}
      onChange={(next) => onChange(next === CUSTOM_LENGTH ? CUSTOM_LENGTH : Number(next))}
      disabled={disabled}
    />
  )
}
