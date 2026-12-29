import { Info } from 'lucide-react'
import { Icon } from '../../../components/ui/Icon'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Slider } from '../../../components/ui/Slider'
import { formatBytes } from '../../../core/format'
import { MAX_IMPROVED_LABEL, fitsImproved } from '../../../core/image/improve'
import type { Dimensions } from '../../../core/image/resize'
import { SLOW_PIXELS, upscaleMinutes, type UpscaleDevice } from '../../../core/image/upscale-model'
import { SaveFormatFields } from '../shared/SaveFormatFields'
import { DEFAULT_QUALITY, FACTORS, UPSCALE_METHODS, upscalesWithAi, type ImproveOptionValues } from './settings'
import { upscaleDownloadBytes } from './useImproveTool'

interface ImproveOptionsProps {
  values: ImproveOptionValues
  onChange: (changes: Partial<ImproveOptionValues>) => void
  /** Medidas das imagens abertas. */
  images: readonly Dimensions[]
  /** Falso no celular: a escolha não aparece, e a ampliação é por cálculo. */
  aiAvailable?: boolean
  /** Onde o modelo roda: muda o tamanho a baixar e o tempo estimado. */
  device?: UpscaleDevice
  webpSupported: boolean | undefined
  disabled?: boolean
}

const orOff = (value: number) => (value === 0 ? 'Não' : `${value}%`)

/** Quando só algumas passam do limite, as outras seguem; quando todas passam, o botão explica. */
function tooLargeNote(images: readonly Dimensions[], factor: number): string | undefined {
  const count = images.filter((image) => !fitsImproved(image, factor)).length
  if (count === 0 || count === images.length) return undefined
  return count === 1 ? `Com este aumento, 1 das imagens ultrapassaria ${MAX_IMPROVED_LABEL}, o máximo que um navegador consegue gerar, e não será processada.` : `Com este aumento, ${count} das imagens ultrapassariam ${MAX_IMPROVED_LABEL}, o máximo que um navegador consegue gerar, e não serão processadas.`
}

const MATH_NOTE = 'O processamento é feito por cálculo, sem inteligência artificial: realça e limpa o que já existe na foto. Áreas fora de foco não são recuperadas, e nenhum detalhe novo é criado. Os metadados são removidos.'

const aiNote = (device: UpscaleDevice) => `Na primeira vez, o modelo de inteligência artificial (${formatBytes(upscaleDownloadBytes(device))}) é baixado e fica guardado no aparelho; a foto não sai dele. O modelo remove o ruído e os artefatos de compressão e recria detalhes finos, que podem não corresponder aos reais (letras pequenas, rostos distantes): o resultado não serve como prova nem para identificar pessoas. O processamento é bem mais demorado que o cálculo. Os metadados são removidos.`

const WHERE: Record<UpscaleDevice, string> = {
  cpu: 'em um computador e mais tempo em um tablet',
  gpu: 'com a placa de vídeo deste computador, ou mais se ela for antiga',
}

/** Com várias fotos, o tempo é o da maior. As que passam do tamanho máximo não contam: não são processadas. */
function slowNote(images: readonly Dimensions[], factor: number, device: UpscaleDevice): string | undefined {
  const largest = images.filter((image) => fitsImproved(image, factor)).reduce<Dimensions | undefined>((a, b) => (a && a.width * a.height >= b.width * b.height ? a : b), undefined)
  if (!largest || largest.width * largest.height <= SLOW_PIXELS[device]) return undefined
  return `Foto grande: com a inteligência artificial, o processamento ${images.length > 1 ? 'da maior foto ' : ''}leva cerca de ${upscaleMinutes(largest, device)} minutos ${WHERE[device]}. Para um resultado mais rápido, selecione "Cálculo".`
}

/** Três coisas que podem ser usadas juntas: cada uma com a força dela, e o detalhe só quando está ligada. */
export function ImproveOptions({ values, onChange, images, aiAvailable = true, device = 'cpu', webpSupported, disabled = false }: ImproveOptionsProps) {
  const tooLarge = tooLargeNote(images, Number(values.factor))
  // O modelo já tira o ruído ao ampliar: o controle fica no lugar (sem a tela pular), desligado.
  const ai = upscalesWithAi(values)
  const slow = ai ? slowNote(images, Number(values.factor), device) : undefined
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
          hint="Use valores maiores para fotos grandes ou mais desfocadas."
          onChange={(radius) => onChange({ radius })}
          disabled={disabled}
        />
      )}
      <Slider
        label="Reduzir ruído"
        value={ai ? 0 : values.denoise}
        min={0}
        max={100}
        step={5}
        resetTo={50}
        formatValue={ai ? () => 'Pelo modelo' : orOff}
        hint={ai ? 'A inteligência artificial já remove o ruído ao ampliar.' : 'Remove o granulado e as manchas de cor de fotos escuras. Intensidade alta pode apagar texturas finas.'}
        onChange={(denoise) => onChange({ denoise })}
        disabled={disabled || ai}
      />
      <div className="grid gap-2">
        <SegmentedControl label="Tamanho" options={FACTORS} value={values.factor} columns={3} onChange={(factor) => onChange({ factor })} disabled={disabled} />
        {tooLarge && <p className="text-xs text-warning">{tooLarge}</p>}
      </div>
      {values.factor !== '1' && aiAvailable && (
        <div className="grid gap-2">
          <SegmentedControl label="Como ampliar" options={UPSCALE_METHODS} value={values.method} columns="auto" onChange={(method) => onChange({ method })} disabled={disabled} />
          {slow && <p className="text-xs text-warning">{slow}</p>}
        </div>
      )}
      {values.factor !== '1' && !ai && (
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
