import { ChoiceGrid } from '../../../components/ui/ChoiceGrid'
import type { TextFontId } from '../../../core/video/text'
import { useFontsReady } from '../../shared/text-fonts'
import { SIGNATURE_FONTS } from './typed-signature'

interface SignatureFontFieldProps {
  /** O nome da assinatura: a amostra é o começo dele. */
  text: string
  value: TextFontId
  onChange: (font: TextFontId) => void
}

/** A letra da assinatura digitada: cada opção mostra o próprio nome escrito nela. */
export function SignatureFontField({ text, value, onChange }: SignatureFontFieldProps) {
  useFontsReady(SIGNATURE_FONTS.map(({ id }) => id))
  const sample = text.trim().split(/\s+/)[0] || 'Abc'
  return (
    <ChoiceGrid<TextFontId>
      label="Letra"
      columns={3}
      value={value}
      onChange={onChange}
      optionClassName="pressable overflow-hidden rounded-md border border-border bg-surface-2 text-fg aria-checked:border-accent aria-checked:ring-1 aria-checked:ring-accent"
      options={SIGNATURE_FONTS.map(({ id, name, family, weight }) => ({
        value: id,
        name,
        content: () => (
          <span aria-hidden="true" className="grid h-15 content-center gap-0.5 px-1 text-center">
            <span className="h-7 overflow-hidden text-xl leading-7 text-ellipsis whitespace-nowrap" style={{ fontFamily: family, fontWeight: weight }}>
              {sample}
            </span>
            <span className="text-[11px] leading-4 font-medium whitespace-nowrap text-fg-muted">{name}</span>
          </span>
        ),
      }))}
    />
  )
}
