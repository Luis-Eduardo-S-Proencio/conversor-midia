import { Info } from 'lucide-react'
import { Icon } from '../../../components/ui/Icon'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Slider } from '../../../components/ui/Slider'
import { fitsImproved } from '../../../core/image/improve'
import type { Dimensions } from '../../../core/image/resize'
import { SaveFormatFields } from '../shared/SaveFormatFields'
import { DEFAULT_QUALITY, FACTORS, type ImproveOptionValues } from './settings'

interface ImproveOptionsProps {
  values: ImproveOptionValues
  onChange: (changes: Partial<ImproveOptionValues>) => void
  /** Medidas das imagens abertas. */
  images: readonly Dimensions[]
  webpSupported: boolean | undefined
  disabled?: boolean
}

const orOff = (value: number) => (value === 0 ? 'Não' : `${value}%`)

/** Quando só algumas passam do limite, as outras seguem; quando todas passam, o botão explica. */
function tooLargeNote(images: readonly Dimensions[], factor: number): string | undefined {
  const count = images.filter((image) => !fitsImproved(image, factor)).length
  if (count === 0 || count === images.length) return undefined
  return count === 1 ? 'Com este aumento, 1 das imagens passaria de 100 megapixels e não será feita.' : `Com este aumento, ${count} das imagens passariam de 100 megapixels e não serão feitas.`
}

/** Três coisas que podem ser usadas juntas: cada uma com a força dela, e o detalhe só quando está ligada. */
export function ImproveOptions({ values, onChange, images, webpSupported, disabled = false }: ImproveOptionsProps) {
  const tooLarge = tooLargeNote(images, Number(values.factor))
  return (
    <div className="grid gap-5">
      <Slider label="Nitidez" value={values.sharpen} min={0} max={300} step={10} resetTo={100} formatValue={orOff} onChange={(sharpen) => onChange({ sharpen })} disabled={disabled} />
      {values.sharpen > 0 && (
        <Slider
          label="Largura do contorno"
          value={values.radius}
          min={1}
          max={12}
          resetTo={2}
          formatValue={(value) => `${value} px`}
          hint="Maior para fotos grandes ou mais desfocadas."
          onChange={(radius) => onChange({ radius })}
          disabled={disabled}
        />
      )}
      <Slider
        label="Reduzir ruído"
        value={values.denoise}
        min={0}
        max={100}
        step={5}
        resetTo={50}
        formatValue={orOff}
        hint="Tira o grão e as manchas de cor de fotos escuras. Muita força apaga texturas finas."
        onChange={(denoise) => onChange({ denoise })}
        disabled={disabled}
      />
      <div className="grid gap-2">
        <SegmentedControl label="Tamanho" options={FACTORS} value={values.factor} columns={3} onChange={(factor) => onChange({ factor })} disabled={disabled} />
        {tooLarge && <p className="text-xs text-warning">{tooLarge}</p>}
      </div>
      {values.factor !== '1' && (
        <Slider
          label="Realce da ampliação"
          value={values.crisp}
          min={0}
          max={100}
          resetTo={40}
          formatValue={orOff}
          hint="Deixa os contornos firmes ao aumentar."
          onChange={(crisp) => onChange({ crisp })}
          disabled={disabled}
        />
      )}
      <SaveFormatFields
        format={values.format === 'webp' && webpSupported === false ? 'same' : values.format}
        quality={values.quality}
        defaultQuality={DEFAULT_QUALITY}
        onChange={onChange}
        webpSupported={webpSupported}
        disabled={disabled}
      />
      <p className="flex gap-2 text-xs text-fg-subtle">
        <Icon icon={Info} size="sm" className="mt-px" />
        <span>Tudo é feito por cálculo, sem inteligência artificial: realça e limpa o que existe na foto. O que ficou fora de foco não volta, e detalhes novos não são criados. Os metadados são removidos.</span>
      </p>
    </div>
  )
}
