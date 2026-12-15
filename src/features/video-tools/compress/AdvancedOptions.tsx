import { TriangleAlert } from 'lucide-react'
import { Field } from '../../../components/ui/Field'
import { Select } from '../../../components/ui/Select'
import { Toggle } from '../../../components/ui/Toggle'
import { formatBytes } from '../../../core/format'
import { COMPRESS_FRAME_RATES, CUSTOM_BITRATE_KBPS, advancedProblem, type AdvancedChoice } from '../../../core/video/compress'
import { NumberInput } from '../../kit/OptionFields'
import { Note } from '../shared/Note'
import type { CompressionPlan } from './plan'

/** Rótulos dos quadros por segundo, os mesmos da ferramenta FPS e bitrate. "0" mantém os do original. */
const FRAME_RATE_LABELS: Partial<Record<number, string>> = { 24: '24 (cinema)', 15: '15 (menor)' }
const FRAME_RATE_OPTIONS = [
  { value: '0', label: 'Manter' },
  ...COMPRESS_FRAME_RATES.map((rate) => ({ value: String(rate), label: FRAME_RATE_LABELS[rate] ?? String(rate) })),
]

const decimal = (value: number, digits: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: digits })

interface AdvancedOptionsProps {
  choice: AdvancedChoice
  onChange: (choice: AdvancedChoice) => void
  plan: CompressionPlan
  /** Quadros por segundo do original. */
  frameRate: number
  /** Taxa média do arquivo original (vídeo e som), em bits por segundo. */
  originalBitrate: number
  /** O codificador respeita a taxa pedida (o H.264 do Firefox do Playwright não respeita). */
  controlsSize: boolean
  disabled?: boolean
}

/** Modo Avançado (era FPS e bitrate): quadros por segundo e taxa do vídeo, nas mesmas medidas. */
export function AdvancedOptions({ choice, onChange, plan, frameRate, originalBitrate, controlsSize, disabled = false }: AdvancedOptionsProps) {
  const problem = advancedProblem(choice)
  return (
    <div className="grid gap-5">
      <p className="text-sm text-fg-muted">{`Original: ${decimal(frameRate, 1)} quadros por segundo e ${decimal(Math.round(originalBitrate / 1000), 0)} kbit/s.`}</p>
      <Field label="Quadros por segundo" hint="Aumentar o valor apenas repete quadros, sem deixar o vídeo mais fluido.">
        {(control) => (
          <Select
            {...control}
            options={FRAME_RATE_OPTIONS}
            value={String(choice.frameRate ?? 0)}
            disabled={disabled}
            onChange={(value) => onChange({ ...choice, frameRate: value === '0' ? null : Number(value) })}
          />
        )}
      </Field>
      <Toggle
        label="Escolher a taxa de bits"
        hint="Desativado, a taxa de bits acompanha a qualidade do original."
        checked={choice.customBitrate}
        disabled={disabled}
        onChange={(customBitrate) => onChange({ ...choice, customBitrate })}
      />
      {choice.customBitrate && (
        <NumberInput
          label="Taxa do vídeo"
          value={choice.bitrateKbps}
          min={CUSTOM_BITRATE_KBPS.min}
          max={CUSTOM_BITRATE_KBPS.max}
          unit="kbit/s"
          hint={plan.estimate ? `Cerca de ${formatBytes(plan.estimate.bytes)}.` : undefined}
          disabled={disabled}
          onChange={(bitrateKbps) => onChange({ ...choice, bitrateKbps })}
        />
      )}
      {choice.customBitrate && !controlsSize && (
        <Note icon={TriangleAlert} tone="text-warning">
          Este navegador recodifica o vídeo sem respeitar a taxa definida, por isso o tamanho final pode ser diferente do esperado. No Chrome, no Edge e no Safari, a taxa é respeitada.
        </Note>
      )}
      {problem && (
        <Note icon={TriangleAlert} tone="text-warning">
          {problem}
        </Note>
      )}
    </div>
  )
}
