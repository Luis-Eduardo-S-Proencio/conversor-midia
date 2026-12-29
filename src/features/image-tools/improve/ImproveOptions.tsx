import { Info } from 'lucide-react'
import { Icon } from '../../../components/ui/Icon'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Slider } from '../../../components/ui/Slider'
import { Toggle } from '../../../components/ui/Toggle'
import { formatBytes } from '../../../core/format'
import { MAX_IMPROVED_LABEL, fitsImproved } from '../../../core/image/improve'
import type { Dimensions } from '../../../core/image/resize'
import { SLOW_PIXELS, upscaleMinutes, type UpscaleDevice } from '../../../core/image/upscale-model'
import { SaveFormatFields } from '../shared/SaveFormatFields'
import { ADJUSTS, DEFAULT_QUALITY, FACTORS, KINDS, TEXTURES, UPSCALE_METHODS, factorFor, improvesWithAi, type FactorChoice, type ImproveOptionValues } from './settings'
import { upscaleDownloadBytes } from './useImproveTool'

interface ImproveOptionsProps {
  values: ImproveOptionValues
  onChange: (changes: Partial<ImproveOptionValues>) => void
  /** Medidas das imagens abertas. */
  images: readonly Dimensions[]
  /** Falso no celular: a escolha não aparece, e é sempre por cálculo. */
  aiAvailable?: boolean
  /** Onde o modelo roda: muda o tamanho a baixar e o tempo estimado. */
  device?: UpscaleDevice
  webpSupported: boolean | undefined
  disabled?: boolean
}

const orOff = (value: number) => (value === 0 ? 'Não' : `${value}%`)

/** Quando só algumas passam do limite, as outras seguem; quando todas passam, o botão explica. */
function tooLargeNote(images: readonly Dimensions[], factor: FactorChoice): string | undefined {
  const count = images.filter((image) => !fitsImproved(image, factorFor(factor, image))).length
  if (count === 0 || count === images.length) return undefined
  return count === 1 ? `Com este aumento, 1 das imagens ultrapassaria ${MAX_IMPROVED_LABEL}, o máximo que um navegador consegue gerar, e não será processada.` : `Com este aumento, ${count} das imagens ultrapassariam ${MAX_IMPROVED_LABEL}, o máximo que um navegador consegue gerar, e não serão processadas.`
}

const MATH_NOTE = 'O processamento é feito por cálculo, sem inteligência artificial: realça e limpa o que já existe na foto. Áreas fora de foco não são recuperadas, e nenhum detalhe novo é criado. Os metadados são removidos.'

const aiNote = (device: UpscaleDevice) => `Na primeira vez, os modelos de inteligência artificial (${formatBytes(upscaleDownloadBytes(device))}) são baixados e ficam guardados no aparelho; a imagem não sai dele. O modelo remove o ruído e os artefatos de compressão, firma os contornos e recria detalhes finos, que podem não corresponder aos reais (letras pequenas, rostos distantes): o resultado não serve como prova nem para identificar pessoas. O processamento é bem mais demorado que o cálculo. Os metadados são removidos.`

const WHERE: Record<UpscaleDevice, string> = {
  cpu: 'em um computador e mais tempo em um tablet',
  gpu: 'com a placa de vídeo deste computador, ou mais se ela for antiga',
}

/** Com várias fotos, o tempo é o da maior. As que passam do tamanho máximo não contam: não são processadas. */
function slowNote(images: readonly Dimensions[], { factor, kind }: ImproveOptionValues, device: UpscaleDevice): string | undefined {
  const largest = images.filter((image) => fitsImproved(image, factorFor(factor, image))).reduce<Dimensions | undefined>((a, b) => (a && a.width * a.height >= b.width * b.height ? a : b), undefined)
  if (!largest || largest.width * largest.height <= SLOW_PIXELS[device]) return undefined
  return `Foto grande: com a inteligência artificial, o processamento ${images.length > 1 ? 'da maior foto ' : ''}leva cerca de ${upscaleMinutes(largest, device, kind === 'drawing' ? 'drawing' : 'photo')} minutos ${WHERE[device]}. Para um resultado mais rápido, selecione "Cálculo".`
}

/**
 * Com a inteligência artificial, o tipo da imagem e a textura; com o cálculo, os ajustes automáticos ou cada força nas mãos
 * da pessoa. O tamanho e o formato valem para os dois.
 */
export function ImproveOptions({ values, onChange, images, aiAvailable = true, device = 'cpu', webpSupported, disabled = false }: ImproveOptionsProps) {
  const tooLarge = tooLargeNote(images, values.factor)
  const ai = improvesWithAi(values)
  const manual = !ai && values.adjust === 'manual'
  const slow = ai ? slowNote(images, values, device) : undefined
  const enlarges = values.factor !== '1' && (values.factor !== 'auto' || images.some((image) => factorFor('auto', image) > 1))
  return (
    <div className="grid gap-5">
      {aiAvailable && (
        <div className="grid gap-2">
          <SegmentedControl label="Como melhorar" options={UPSCALE_METHODS} value={values.method} columns="auto" onChange={(method) => onChange({ method })} disabled={disabled} />
          {slow && <p className="text-xs text-warning">{slow}</p>}
        </div>
      )}
      {ai ? (
        <>
          <SegmentedControl label="Tipo de imagem" options={KINDS} value={values.kind} columns="auto" onChange={(kind) => onChange({ kind })} disabled={disabled} />
          {values.kind !== 'drawing' && (
            <SegmentedControl label="Textura da foto" options={TEXTURES} value={values.texture} columns={3} onChange={(texture) => onChange({ texture })} disabled={disabled} />
          )}
          <Slider label="Nitidez adicional" value={values.extra} min={0} max={200} step={10} resetTo={0} formatValue={orOff} onChange={(extra) => onChange({ extra })} disabled={disabled} />
        </>
      ) : (
        <SegmentedControl label="Ajustes" options={ADJUSTS} value={values.adjust} columns={2} onChange={(adjust) => onChange({ adjust })} disabled={disabled} />
      )}
      {!manual && !(ai && values.kind === 'drawing') && (
        <Toggle
          label="Corrigir cor e luz"
          checked={values.tone}
          onChange={(tone) => onChange({ tone })}
          hint="Apenas em fotos escuras, sem contraste ou com uma cor dominante. As demais não mudam."
          disabled={disabled}
        />
      )}
      {manual && (
        <Slider label="Nitidez" value={values.sharpen} min={0} max={300} step={10} resetTo={100} formatValue={orOff} onChange={(sharpen) => onChange({ sharpen })} disabled={disabled} />
      )}
      {manual && values.sharpen > 0 && (
        <Slider
          label="Largura do contorno"
          value={values.radius}
          min={1}
          max={12}
          resetTo={2}
          formatValue={(value) => `${value} px`}
          hint="Use valores maiores para fotos grandes ou mais desfocadas."
          onChange={(radius) => onChange({ radius })}
          disabled={disabled}
        />
      )}
      {manual && (
        <Slider
          label="Reduzir ruído"
          value={values.denoise}
          min={0}
          max={100}
          step={5}
          resetTo={50}
          formatValue={orOff}
          hint="Remove o granulado e as manchas de cor de fotos escuras. Intensidade alta pode apagar texturas finas."
          onChange={(denoise) => onChange({ denoise })}
          disabled={disabled}
        />
      )}
      <div className="grid gap-2">
        <SegmentedControl label="Tamanho" options={FACTORS} value={values.factor} columns={3} onChange={(factor) => onChange({ factor })} disabled={disabled} />
        {tooLarge && <p className="text-xs text-warning">{tooLarge}</p>}
      </div>
      {manual && enlarges && (
        <Slider
          label="Realce da ampliação"
          value={values.crisp}
          min={0}
          max={100}
          resetTo={40}
          formatValue={orOff}
          hint="Mantém os contornos nítidos ao ampliar."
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
        <span>{ai ? aiNote(device) : MATH_NOTE}</span>
      </p>
    </div>
  )
}
