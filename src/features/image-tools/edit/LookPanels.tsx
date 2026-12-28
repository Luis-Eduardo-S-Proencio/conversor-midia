import { RotateCcw } from 'lucide-react'
import { FilterGrid } from '../../../components/tool/FilterGrid'
import { Button } from '../../../components/ui/Button'
import { ColorField } from '../../../components/ui/ColorField'
import { Slider } from '../../../components/ui/Slider'
import { NEUTRAL_ADJUSTMENTS, isAdjusted, type AdjustmentKey, type PhotoLook } from '../../../core/image/look'
import { CENTERED, FRAMING_ZOOM, borderApplies, type BorderEdit } from '../../../core/image/photo-edit'
import { OptionFields } from '../../kit/OptionFields'
import type { FieldSpec } from '../../kit/types'
import type { PanelContext } from './panel-context'

/** "+20", "−20", "0". */
const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0')
const percent = (value: number) => `${value}%`

const ADJUSTMENTS: ReadonlyArray<{ key: AdjustmentKey; label: string; min: number; format: (value: number) => string }> = [
  { key: 'exposure', label: 'Exposição', min: -100, format: signed },
  { key: 'brightness', label: 'Brilho', min: -100, format: signed },
  { key: 'contrast', label: 'Contraste', min: -100, format: signed },
  { key: 'saturation', label: 'Saturação', min: -100, format: signed },
  { key: 'temperature', label: 'Temperatura', min: -100, format: (value) => (value === 0 ? 'Neutra' : value > 0 ? `${value} quente` : `${-value} fria`) },
  { key: 'grayscale', label: 'Preto e branco', min: 0, format: percent },
  { key: 'sepia', label: 'Sépia', min: 0, format: percent },
]

export function AdjustPanel({ edit: { look }, changeShared }: PanelContext) {
  const change = (changes: Partial<PhotoLook>, group?: string) => changeShared({ look: { ...look, ...changes } }, group)
  return (
    <div className="grid gap-5">
      {ADJUSTMENTS.map(({ key, label, min, format }) => (
        <Slider key={key} label={label} min={min} max={100} value={look[key]} resetTo={0} formatValue={format} onChange={(value) => change({ [key]: value }, key)} />
      ))}
      {isAdjusted(look) && (
        <Button variant="ghost" icon={RotateCcw} className="justify-self-start" onClick={() => change(NEUTRAL_ADJUSTMENTS)}>
          Redefinir ajustes
        </Button>
      )}
      <p className="text-caption font-normal text-fg-subtle">Toque duas vezes em um controle para redefini-lo.</p>
    </div>
  )
}

/** Sem miniatura (foto que o navegador não mostra), um degradê: é conteúdo de exemplo, não cor da interface. */
const SAMPLE = 'linear-gradient(135deg, #e5484d 0%, #f5a524 30%, #46a758 60%, #3e63dd 100%)'

export function EffectsPanel({ edit: { look, blur }, changeShared, thumbnailUrl }: PanelContext & { thumbnailUrl?: string }) {
  const change = (changes: Partial<PhotoLook>, group?: string) => changeShared({ look: { ...look, ...changes } }, group)
  return (
    <div className="grid gap-5">
      <FilterGrid value={look.filter} onChange={(filter) => change({ filter, intensity: 100 })} sample={{ backgroundImage: thumbnailUrl ? `url(${thumbnailUrl})` : SAMPLE, backgroundPosition: 'center', aspectRatio: '1' }} />
      {look.filter !== 'original' && <Slider label="Força do filtro" value={look.intensity} resetTo={100} formatValue={percent} onChange={(intensity) => change({ intensity }, 'intensity')} />}
      <Slider label="Desfoque" value={blur} resetTo={0} formatValue={(value) => (value === 0 ? 'Não' : `${value}%`)} hint="Desfoca a foto inteira. Para ocultar apenas uma parte, use Privacidade." onChange={(value) => changeShared({ blur: value }, 'blur')} />
    </div>
  )
}

const BORDER_FIELDS: readonly FieldSpec<BorderEdit>[] = [
  {
    type: 'segmented',
    key: 'shape',
    label: 'Cantos',
    columns: 3,
    options: [
      { value: 'rect', label: 'Retos' },
      { value: 'rounded', label: 'Redondos' },
      { value: 'circle', label: 'Círculo' },
    ],
  },
  { type: 'slider', key: 'radius', label: 'Arredondamento', min: 1, max: 50, format: percent, when: ({ shape }) => shape === 'rounded' },
  { type: 'slider', key: 'width', label: 'Espessura da moldura', min: 0, max: 25, format: (value) => (value === 0 ? 'Sem moldura' : `${value}%`) },
  { type: 'color', key: 'color', label: 'Cor da moldura', when: ({ width }) => width > 0 },
  { type: 'note', text: 'Cantos arredondados exigem transparência: no formato original, JPG é salvo em PNG. Ao salvar em JPG, os cantos ficam brancos.', when: ({ shape }) => shape !== 'rect' },
]

export function BorderPanel({ edit: { border, framing }, changeShared, changeContent }: PanelContext) {
  const moved = framing.zoom !== CENTERED.zoom || framing.x !== CENTERED.x || framing.y !== CENTERED.y
  // Reduzida, a foto deixa aparecer a cor da moldura mesmo sem espessura.
  const shown = framing.zoom < 1 && border.width === 0
  return (
    <div className="grid gap-5">
      <OptionFields fields={BORDER_FIELDS} options={border} disabled={false} onChange={(changes) => changeShared({ border: { ...border, ...changes } }, `border-${Object.keys(changes).join()}`)} />
      {borderApplies(border) && (
        <section aria-label="Foto na moldura" className="grid gap-4">
          {shown && <ColorField label="Cor em volta da foto" value={border.color} onChange={(color) => changeShared({ border: { ...border, color } }, 'border-color')} />}
          <Slider label="Zoom da foto" min={FRAMING_ZOOM.min * 100} max={FRAMING_ZOOM.max * 100} resetTo={100} value={Math.round(framing.zoom * 100)} formatValue={percent} onChange={(value) => changeContent({ framing: { ...framing, zoom: value / 100 } }, 'framing-zoom')} />
          <Slider label="Posição horizontal da foto" value={Math.round(framing.x * 100)} resetTo={50} formatValue={percent} onChange={(value) => changeContent({ framing: { ...framing, x: value / 100 } }, 'framing-x')} />
          <Slider label="Posição vertical da foto" value={Math.round(framing.y * 100)} resetTo={50} formatValue={percent} onChange={(value) => changeContent({ framing: { ...framing, y: value / 100 } }, 'framing-y')} />
          <p className="text-caption font-normal text-fg-subtle">
            <span className="lg:hidden">Ou feche este painel e use os dedos na foto: um para mover, dois para ampliar ou reduzir.</span>
            <span className="max-lg:hidden">Ou arraste a foto para mover.</span>
          </p>
          {moved && (
            <Button onClick={() => changeContent({ framing: CENTERED })} className="justify-self-start">
              Centralizar a foto
            </Button>
          )}
        </section>
      )}
    </div>
  )
}
