import { Info } from 'lucide-react'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import type { SourceFormat } from '../../../core/image/formats'
import { SaveFormatFields } from '../shared/SaveFormatFields'
import { COMPRESSION_LEVELS, COMPRESS_MODES, CUSTOM_QUALITY, DEFAULT_COMPRESS, SITE_SIDES, balancedQuality, type CompressSettings, type CompressionLevel } from './settings'

const LEVEL_OPTIONS = (Object.keys(COMPRESSION_LEVELS) as CompressionLevel[]).map((value) => ({
  value,
  label: COMPRESSION_LEVELS[value].label,
}))

interface CompressOptionsProps {
  settings: CompressSettings
  onChange: (changes: Partial<CompressSettings>) => void
  /** Formatos dos arquivos válidos: a nota sobre PNG só aparece quando importa. */
  formats: readonly SourceFormat[]
  webpSupported: boolean | undefined
  disabled?: boolean
}

const isPhoto = (format: SourceFormat) => format === 'jpeg' || format === 'heic' || format === 'avif'

function formatNote(formats: readonly SourceFormat[], webpSupported: boolean | undefined): string | undefined {
  if (webpSupported === false) {
    return formats.some((format) => !isPhoto(format))
      ? 'Neste navegador, PNG e WEBP sem transparência são salvos em JPG; com transparência, não podem ser comprimidos.'
      : undefined
  }
  if (formats.includes('png')) return 'PNG é salvo em WEBP, que mantém a transparência e ocupa bem menos espaço.'
  return formats.some((format) => format === 'gif' || format === 'bmp' || format === 'tiff') ? 'GIF, BMP e TIFF são salvos em WEBP, que ocupa bem menos espaço.' : undefined
}

function BalancedOptions({ settings, onChange, formats, webpSupported, disabled }: Required<CompressOptionsProps>) {
  const { level } = settings
  const note = formatNote(formats, webpSupported)
  return (
    <>
      <div className="grid gap-2">
        <SegmentedControl
          label="Nível de compressão"
          options={LEVEL_OPTIONS}
          value={level}
          columns={4}
          // "Livre" parte da qualidade do nível em que a pessoa estava.
          onChange={(next) => onChange({ level: next, ...(next === 'custom' && { customQuality: balancedQuality(settings) }) })}
          disabled={disabled}
        />
        <p className="text-xs text-fg-subtle">{COMPRESSION_LEVELS[level].hint}</p>
      </div>
      {level === 'custom' && (
        <Slider
          label="Qualidade"
          value={settings.customQuality}
          {...CUSTOM_QUALITY}
          resetTo={DEFAULT_COMPRESS.customQuality}
          formatValue={(value) => `${value}%`}
          onChange={(customQuality) => onChange({ customQuality })}
          hint="Valores menores geram arquivos menores, com mais perda de detalhes."
          disabled={disabled}
        />
      )}
      {note && <p className="text-xs text-fg-subtle">{note}</p>}
      <p className="flex gap-2 text-xs text-fg-subtle">
        <Icon icon={Info} size="sm" className="mt-px" />
        <span>A compressão remove metadados, como localização e data da foto. Se a versão reduzida ficar maior, a original é mantida.</span>
      </p>
    </>
  )
}

function SitesOptions({ settings, onChange, webpSupported, disabled }: Required<CompressOptionsProps>) {
  return (
    <>
      <Field label="Maior lado" hint="Imagens menores não são ampliadas.">
        {(control) => <Select {...control} options={SITE_SIDES} value={String(settings.side)} disabled={disabled} onChange={(side) => onChange({ side: Number(side) })} />}
      </Field>
      <SaveFormatFields
        // Sem WEBP no navegador, o campo mostra o que vai acontecer de verdade.
        format={settings.format === 'webp' && webpSupported === false ? 'same' : settings.format}
        quality={settings.siteQuality}
        defaultQuality={DEFAULT_COMPRESS.siteQuality}
        onChange={({ format, quality }) => onChange({ ...(format && { format }), ...(quality !== undefined && { siteQuality: quality }) })}
        webpSupported={webpSupported}
        disabled={disabled}
      />
      <p className="flex gap-2 text-xs text-fg-subtle">
        <Icon icon={Info} size="sm" className="mt-px" />
        <span>Informações ocultas do arquivo, como localização e data da foto, são removidas.</span>
      </p>
    </>
  )
}

export function CompressOptions({ settings, onChange, formats, webpSupported, disabled = false }: CompressOptionsProps) {
  const props = { settings, onChange, formats, webpSupported, disabled }
  return (
    <div className="grid gap-5">
      <SegmentedControl label="Modo" options={COMPRESS_MODES} value={settings.mode} onChange={(mode) => onChange({ mode })} disabled={disabled} />
      {settings.mode === 'balanced' ? <BalancedOptions {...props} /> : <SitesOptions {...props} />}
    </div>
  )
}
