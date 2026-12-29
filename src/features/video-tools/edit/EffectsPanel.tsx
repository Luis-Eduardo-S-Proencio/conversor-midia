import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { FilterGrid } from '../../../components/tool/FilterGrid'
import { Button } from '../../../components/ui/Button'
import { Slider } from '../../../components/ui/Slider'
import { Tabs } from '../../../components/ui/Tabs'
import { ADJUSTMENTS, ADJUSTMENT_LIMIT, NO_ADJUSTMENTS, NO_COLOR, hasColorChange, type ColorEffect } from '../../../core/video/effects'
import { thumbnailAt, type ThumbnailSet } from './settings'

type PanelTab = 'filters' | 'adjust'

/**
 * Quadro de exemplo de cada filtro: a miniatura do ponto da linha ou, sem miniaturas (vídeo que o navegador
 * não lê), um degradê de cores. É conteúdo de exemplo, como as cores do texto, não cor da interface.
 */
const SAMPLE_GRADIENT = 'linear-gradient(135deg, #e5484d 0%, #f5a524 30%, #46a758 60%, #3e63dd 100%)'

/** "+20", "−20", "0". */
const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0')

interface EffectsPanelProps {
  color: ColorEffect
  /** `key`: o controle deslizante que mudou (mudanças seguidas no mesmo controle são um passo de desfazer). */
  onChange: (change: (current: ColorEffect) => ColorEffect, key?: string) => void
  thumbnails?: ThumbnailSet
  /** O ponto da linha no original (para a miniatura dos filtros). */
  sourceTime: number
  /** No celular, os filtros numa faixa: o painel é baixo. */
  phone?: boolean
  disabled: boolean
}

/**
 * Os efeitos do vídeo inteiro (o player já mostra cada mudança): filtros prontos com a força e ajustes de cor. A
 * velocidade fica no grupo Velocidade.
 */
export function EffectsPanel({ color, onChange, thumbnails, sourceTime, phone = false, disabled }: EffectsPanelProps) {
  const [tab, setTab] = useState<PanelTab>('filters')
  const adjusted = ADJUSTMENTS.some(({ id }) => color.adjust[id] !== 0)
  const active = hasColorChange(color)

  const shown = thumbnails ? thumbnailAt(thumbnails, sourceTime) : null
  const sample = shown
    ? {
        backgroundImage: `url(${shown.sheet.url})`,
        backgroundSize: `${shown.sheet.count * 100}% 100%`,
        backgroundPositionX: shown.sheet.count > 1 ? `${(shown.cell / (shown.sheet.count - 1)) * 100}%` : '0',
        aspectRatio: `${shown.sheet.width} / ${shown.sheet.height}`,
      }
    : { backgroundImage: SAMPLE_GRADIENT, aspectRatio: '16 / 9' }

  const setColor = (patch: Partial<ColorEffect>, key?: string) => onChange((current) => ({ ...current, ...patch }), key)

  return (
    <div className="grid gap-3">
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
                <FilterGrid row={phone} value={color.filter} onChange={(filter) => setColor({ filter, intensity: 100 })} sample={sample} />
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
                <p className="text-xs text-fg-muted">Toque duas vezes em um controle para redefini-lo. Os ajustes são aplicados sobre o filtro.</p>
                {adjusted && (
                  <Button size="sm" variant="ghost" icon={RotateCcw} className="justify-self-start pointer-coarse:h-11" disabled={disabled} onClick={() => setColor({ adjust: NO_ADJUSTMENTS })}>
                    Redefinir ajustes
                  </Button>
                )}
              </>
            ),
          },
        ]}
      />

      {active && (
        <div className="flex justify-end border-t border-border pt-3">
          <Button variant="danger" size="sm" icon={RotateCcw} className="pointer-coarse:h-11" disabled={disabled} onClick={() => onChange(() => NO_COLOR)}>
            Remover os efeitos
          </Button>
        </div>
      )}
    </div>
  )
}
