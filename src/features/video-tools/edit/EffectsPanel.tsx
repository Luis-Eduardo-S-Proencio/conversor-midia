import { Check, RotateCcw, Sparkles } from 'lucide-react'
import { useState, type ComponentProps } from 'react'
import { FilterGrid } from '../../../components/tool/FilterGrid'
import { Button, IconButton } from '../../../components/ui/Button'
import { ChoiceGrid } from '../../../components/ui/ChoiceGrid'
import { Icon } from '../../../components/ui/Icon'
import { cx } from '../../../components/ui/cx'
import { Slider } from '../../../components/ui/Slider'
import { Tabs } from '../../../components/ui/Tabs'
import {
  ADJUSTMENTS,
  ADJUSTMENT_LIMIT,
  NO_ADJUSTMENTS,
  NO_EFFECTS,
  SPEEDS,
  hasColorChange,
  speedLabel,
  type VideoEffects,
} from '../../../core/video/effects'
import { formatTime } from '../../../core/video/time'
import { thumbnailCell } from '../../../core/video/timeline'
import type { Thumbnails } from './useEditTool'

type PanelTab = 'filters' | 'adjust' | 'speed'

/**
 * Efeitos: abre os filtros, os ajustes e a velocidade do vídeo inteiro. Quadrado como o "T", só com o símbolo
 * de brilho; com algum efeito em uso, um ponto no acento no canto.
 */
export function EffectsButton({ active, className, ...props }: Omit<ComponentProps<'button'>, 'children'> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-label="Efeitos"
      className={cx(
        'group/fx pressable relative grid size-11 shrink-0 place-items-center rounded-md border border-border-strong bg-surface-3 text-fg shadow-1',
        'transition-colors duration-(--dur-2) not-disabled:hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40',
        'aria-expanded:border-accent',
        className,
      )}
      {...props}
    >
      <Icon icon={Sparkles} size="lg" />
      {active && <span aria-hidden="true" className="absolute -top-1 -right-1 size-3 rounded-full bg-accent-solid shadow-1 ring-2 ring-surface-1" />}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-full z-40 mt-2 hidden rounded-sm border border-border-strong bg-surface-3 px-2 py-1 text-caption font-medium whitespace-nowrap text-fg shadow-2 pointer-fine:group-hover/fx:block pointer-fine:group-focus-visible/fx:block"
      >
        {active ? 'Efeitos (em uso)' : 'Efeitos'}
      </span>
    </button>
  )
}

/**
 * Quadro de exemplo de cada filtro: a miniatura do ponto da linha ou, sem miniaturas (vídeo que o navegador
 * não lê), um degradê de cores. É conteúdo de exemplo, como as cores do texto, não cor da interface.
 */
const SAMPLE_GRADIENT = 'linear-gradient(135deg, #e5484d 0%, #f5a524 30%, #46a758 60%, #3e63dd 100%)'

const CHIP =
  'grid min-h-11 place-items-center rounded-md border border-border bg-surface-2 px-2 text-sm font-medium tabular-nums text-fg transition-colors duration-(--dur-2) ' +
  'hover:pointer-fine:border-border-strong aria-checked:border-accent aria-checked:bg-accent-solid aria-checked:text-on-accent forced-colors:aria-checked:outline'

/** "+20", "−20", "0". */
const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0')

interface EffectsPanelProps {
  effects: VideoEffects
  /** `key`: o controle deslizante que mudou (mudanças seguidas no mesmo controle são um passo de desfazer). */
  onChange: (change: (current: VideoEffects) => VideoEffects, key?: string) => void
  onClose: () => void
  thumbnails?: Thumbnails
  /** Duração do vídeo original e o ponto da linha nele (para a miniatura dos filtros). */
  duration: number
  sourceTime: number
  /** Duração do que fica, na velocidade normal. */
  editedDuration: number
  disabled: boolean
}

/**
 * Os efeitos, logo embaixo do player (o vídeo continua à vista e já mostra cada mudança): filtros prontos com
 * a força, ajustes de cor e a velocidade, todos valendo para o vídeo inteiro.
 */
export function EffectsPanel({ effects, onChange, onClose, thumbnails, duration, sourceTime, editedDuration, disabled }: EffectsPanelProps) {
  const [tab, setTab] = useState<PanelTab>('filters')
  const { color, speed } = effects
  const adjusted = ADJUSTMENTS.some(({ id }) => color.adjust[id] !== 0)
  const active = hasColorChange(color) || speed !== 1

  const sample = thumbnails
    ? {
        backgroundImage: `url(${thumbnails.url})`,
        backgroundSize: `${thumbnails.count * 100}% 100%`,
        backgroundPositionX: thumbnails.count > 1 ? `${(thumbnailCell(sourceTime, duration, thumbnails.count) / (thumbnails.count - 1)) * 100}%` : '0',
        aspectRatio: `${thumbnails.width} / ${thumbnails.height}`,
      }
    : { backgroundImage: SAMPLE_GRADIENT, aspectRatio: '16 / 9' }

  const setColor = (patch: Partial<VideoEffects['color']>, key?: string) => onChange((current) => ({ ...current, color: { ...current.color, ...patch } }), key)

  return (
    <section aria-label="Efeitos" className="grid animate-enter gap-3 rounded-xl border border-border-strong bg-surface-1 p-3 shadow-2 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-fg">Efeitos no vídeo inteiro</h3>
        <IconButton icon={Check} label="Concluir os efeitos" variant="primary" tooltipAlign="end" onClick={onClose} />
      </div>

      <Tabs<PanelTab>
        label="Efeitos do vídeo"
        value={tab}
        onChange={setTab}
        className="gap-4"
        items={[
          {
            value: 'filters',
            label: 'Filtros',
            content: (
              <>
                <FilterGrid value={color.filter} onChange={(filter) => setColor({ filter, intensity: 100 })} sample={sample} />
                {color.filter !== 'original' && (
                  <Slider
                    label="Força do filtro"
                    value={color.intensity}
                    onChange={(intensity) => setColor({ intensity }, 'intensity')}
                    formatValue={(value) => `${value}%`}
                    resetTo={100}
                    disabled={disabled}
                  />
                )}
              </>
            ),
          },
          {
            value: 'adjust',
            label: 'Ajustes',
            content: (
              <>
                {ADJUSTMENTS.map(({ id, name }) => (
                  <Slider
                    key={id}
                    label={name}
                    min={-ADJUSTMENT_LIMIT}
                    max={ADJUSTMENT_LIMIT}
                    value={color.adjust[id]}
                    onChange={(value) => setColor({ adjust: { ...color.adjust, [id]: value } }, id)}
                    formatValue={signed}
                    resetTo={0}
                    disabled={disabled}
                  />
                ))}
                <p className="text-xs text-fg-muted">Toque duas vezes num controle para voltar ao zero. Os ajustes valem por cima do filtro.</p>
                {adjusted && (
                  <Button size="sm" variant="ghost" icon={RotateCcw} className="justify-self-start pointer-coarse:h-11" disabled={disabled} onClick={() => setColor({ adjust: NO_ADJUSTMENTS })}>
                    Zerar ajustes
                  </Button>
                )}
              </>
            ),
          },
          {
            value: 'speed',
            label: 'Velocidade',
            content: (
              <>
                <ChoiceGrid
                  label="Velocidade"
                  columns={4}
                  value={String(speed)}
                  onChange={(value) => onChange((current) => ({ ...current, speed: Number(value) }))}
                  optionClassName={CHIP}
                  options={SPEEDS.map((option) => ({ value: String(option), name: speedLabel(option), content: () => speedLabel(option) }))}
                />
                <p className="text-sm text-fg-muted tabular-nums">
                  {speed === 1
                    ? `Na velocidade normal, o vídeo fica com ${formatTime(editedDuration)}.`
                    : `A ${speedLabel(speed)}, o vídeo fica com ${formatTime(editedDuration / speed)} (era ${formatTime(editedDuration)}). O som acompanha sem mudar o tom.`}
                </p>
              </>
            ),
          },
        ]}
      />

      {active && (
        <div className="flex justify-end border-t border-border pt-3">
          <Button variant="danger" size="sm" icon={RotateCcw} className="pointer-coarse:h-11" disabled={disabled} onClick={() => onChange(() => NO_EFFECTS)}>
            Tirar os efeitos
          </Button>
        </div>
      )}
    </section>
  )
}
