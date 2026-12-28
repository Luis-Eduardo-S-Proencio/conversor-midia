import { TriangleAlert } from 'lucide-react'
import { SIZE_DESTINATIONS, SIZE_DESTINATION_IDS } from '../../../app/destinations'
import { Field } from '../../../components/ui/Field'
import { Input } from '../../../components/ui/Input'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { describeSizeChange, formatBytes, formatDimensions } from '../../../core/format'
import { COMPRESSION_LEVELS, LEVEL_SETTINGS, keepsOriginal, type CompressionLevel } from '../../../core/video/compress'
import { Note } from '../shared/Note'
import { MODE_HINTS, COMPRESS_MODES, type CompressMode, type SizeChoice } from './settings'
import type { CompressChoices, CompressionPlan } from './plan'

const SIZE_OPTIONS: ReadonlyArray<{ value: SizeChoice; label: string }> = [
  ...SIZE_DESTINATION_IDS.map((id) => ({ value: id, label: SIZE_DESTINATIONS[id].label })),
  { value: 'custom', label: 'Outro tamanho' },
]

const LEVEL_OPTIONS = COMPRESSION_LEVELS.map((value) => ({ value, label: LEVEL_SETTINGS[value].label }))

interface ModePickerProps {
  mode: CompressMode
  onChange: (mode: CompressMode) => void
  disabled: boolean
}

/** Os quatro modos, em duas linhas (cabem no celular), com o que o escolhido faz. */
export function ModePicker({ mode, onChange, disabled }: ModePickerProps) {
  return (
    <div className="grid gap-2">
      <SegmentedControl label="Modo" options={COMPRESS_MODES} value={mode} onChange={onChange} columns={2} disabled={disabled} />
      <p className="text-xs text-fg-muted">{MODE_HINTS[mode]}</p>
    </div>
  )
}

interface EstimateProps {
  plan: CompressionPlan
  originalBytes: number
}

/** O que o modo dá antes de começar: resolução final, tamanho estimado e o limite. */
function Estimate({ plan, originalBytes }: EstimateProps) {
  const { size, estimate, target, keepSmaller } = plan
  // Se não diminuir, sai o original: o resultado nunca é maior que ele, e a estimativa também não.
  const unchanged = estimate !== undefined && keepSmaller && keepsOriginal(estimate.bytes, originalBytes)
  return (
    <dl className="grid gap-2 border-t border-border pt-4 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-fg-muted">Resolução final</dt>
        <dd className="tabular-nums text-fg">{formatDimensions(size.width, size.height)}</dd>
      </div>
      {estimate && (
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-fg-muted">Tamanho estimado</dt>
          <dd className="whitespace-nowrap tabular-nums text-fg">{unchanged ? `${formatBytes(originalBytes)} · sem redução` : `${formatBytes(estimate.bytes)} · ${describeSizeChange(originalBytes, estimate.bytes).value}`}</dd>
        </div>
      )}
      {target && (
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-fg-muted">Limite</dt>
          <dd className="tabular-nums text-fg">{formatBytes(target.maxBytes)}</dd>
        </div>
      )}
    </dl>
  )
}

interface LevelOptionsProps {
  level: CompressionLevel
  onLevelChange: (level: CompressionLevel) => void
  plan: CompressionPlan
  originalBytes: number
  disabled: boolean
}

/** Modo Nível: Leve, Média ou Forte, e o aviso quando o vídeo já está bem comprimido. */
export function LevelOptions({ level, onLevelChange, plan, originalBytes, disabled }: LevelOptionsProps) {
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <SegmentedControl label="Nível" options={LEVEL_OPTIONS} value={level} onChange={onLevelChange} disabled={disabled} />
        <p className="text-xs text-fg-muted">{LEVEL_SETTINGS[level].hint}</p>
      </div>
      <Estimate plan={plan} originalBytes={originalBytes} />
      {plan.estimate && !plan.estimate.worthIt && (
        <Note icon={TriangleAlert} tone="text-warning">
          {plan.detailed
            ? `Este vídeo tem muito granulado ou ruído, que quase não comprime. ${level === 'strong' ? 'Em "Resolução", uma medida menor reduz mais.' : 'Experimente um nível mais forte.'}`
            : level === 'strong'
              ? 'Este vídeo já está bem comprimido: a redução deve ser pequena ou nenhuma.'
              : 'Neste nível, o tamanho quase não diminui, porque o vídeo já está bem comprimido. Experimente um nível mais forte.'}
        </Note>
      )}
    </div>
  )
}

interface SizeOptionsProps {
  choices: Pick<CompressChoices, 'size' | 'megabytes'>
  onChange: (next: Partial<CompressChoices>) => void
  plan: CompressionPlan
  originalBytes: number
  disabled: boolean
}

/** Modo "Até X MB": o limite de um destino (WhatsApp, e-mail, Discord) ou um tamanho escrito. */
export function SizeOptions({ choices, onChange, plan, originalBytes, disabled }: SizeOptionsProps) {
  const { size, megabytes } = choices
  const invalid = plan.blocked === 'invalid-size'
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <SegmentedControl label="Para enviar por" options={SIZE_OPTIONS} value={size} onChange={(next) => onChange({ size: next })} columns={2} disabled={disabled} />
        {size !== 'custom' && <p className="text-xs text-fg-muted">{SIZE_DESTINATIONS[size].summary}</p>}
      </div>
      {size === 'custom' && (
        <Field label="Tamanho máximo (MB)" hint="A resolução e a qualidade são ajustadas para o arquivo caber no limite." error={invalid && megabytes !== '' ? 'Informe um tamanho entre 0,1 e 1024 MB.' : undefined}>
          {(control) => (
            <Input {...control} inputMode="decimal" autoComplete="off" placeholder="Ex.: 10" value={megabytes} disabled={disabled} onChange={(event) => onChange({ megabytes: event.currentTarget.value })} />
          )}
        </Field>
      )}
      {!invalid && <Estimate plan={plan} originalBytes={originalBytes} />}
      {plan.blocked === 'too-detailed' && plan.target && (
        <Note icon={TriangleAlert} tone="text-warning">
          {`Este vídeo tem muito granulado ou ruído, que quase não comprime, e não cabe em ${formatBytes(plan.target.maxBytes)}. Escolha um tamanho maior ou corte um trecho no Editar vídeo.`}
        </Note>
      )}
      {plan.blocked === 'too-long' && plan.target && (
        <Note icon={TriangleAlert} tone="text-warning">
          {`Este vídeo é longo demais para caber em ${formatBytes(plan.target.maxBytes)} com qualidade aceitável. Corte um trecho no Editar vídeo e comprima o resultado.`}
        </Note>
      )}
    </div>
  )
}
