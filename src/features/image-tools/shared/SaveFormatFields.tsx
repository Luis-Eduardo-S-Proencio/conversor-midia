import { Field } from '../../../components/ui/Field'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { SAVE_FORMATS, hasQuality, type SaveFormat } from './save-format'

interface SaveFormatFieldsProps {
  format: SaveFormat
  /** De 30 a 100. */
  quality: number
  defaultQuality: number
  onChange: (changes: { format?: SaveFormat; quality?: number }) => void
  /** `undefined` enquanto o navegador ainda está sendo testado. */
  webpSupported: boolean | undefined
  disabled: boolean
}

const AVIF_NOTE = 'AVIF gera o arquivo mais leve, mas leva mais tempo para salvar.'
const NO_WEBP_NOTE = 'Este navegador não gera WEBP: imagens em WEBP são salvas em JPG ou, com transparência, em PNG.'

/** Em que formato e com que qualidade as imagens são gravadas. */
export function SaveFormatFields({ format, quality, defaultQuality, onChange, webpSupported, disabled }: SaveFormatFieldsProps) {
  const options = SAVE_FORMATS.map((option) => ({ ...option, disabled: option.value === 'webp' && webpSupported === false }))
  return (
    <>
      <Field label="Salvar em" hint={format === 'avif' ? AVIF_NOTE : webpSupported === false ? NO_WEBP_NOTE : undefined}>
        {(control) => <Select {...control} options={options} value={format} disabled={disabled} onChange={(value) => onChange({ format: value as SaveFormat })} />}
      </Field>
      {hasQuality(format) && (
        <Slider
          label="Qualidade"
          value={quality}
          min={30}
          max={100}
          resetTo={defaultQuality}
          formatValue={(value) => `${value}%`}
          onChange={(value) => onChange({ quality: value })}
          disabled={disabled}
        />
      )}
    </>
  )
}
