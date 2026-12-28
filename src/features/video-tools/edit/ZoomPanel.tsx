import { MapPin, Trash2, ZoomIn } from 'lucide-react'
import { PickList } from '../../../components/tool/PickList'
import { Button } from '../../../components/ui/Button'
import { DockSelection } from '../../../components/ui/dock'
import { Slider } from '../../../components/ui/Slider'
import { formatTime } from '../../../core/video/time'
import { ZOOM_LIMITS, type VideoZoom } from '../../../core/video/zoom'
import { Caption } from './EditPanels'

export interface ZoomPanelProps {
  zooms: readonly VideoZoom[]
  selected?: VideoZoom
  onSelect: (id: number | undefined) => void
  onAdd: () => void
  onChange: (id: number, update: (zoom: VideoZoom) => VideoZoom, group?: string) => void
  onRemove: (id: number) => void
  /** O ponto da linha, no original. */
  sourceTime: number
  /** Duração do original. */
  duration: number
  /** Velocidade do trecho do zoom escolhido: a duração mostrada é a do vídeo editado. */
  speed: number
  disabled: boolean
}

const percent = (value: number) => `${value}%`
const zoomName = ({ start, end }: VideoZoom) => `Zoom de ${formatTime(start)} a ${formatTime(end)}`

/** Zoom em um trecho: começa no ponto da linha, dura o que a pessoa escolher e volta ao normal sozinho. */
export function ZoomPanel({ zooms, selected, onSelect, onAdd, onChange, onRemove, sourceTime, duration, speed, disabled }: ZoomPanelProps) {
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <Button icon={ZoomIn} disabled={disabled || zooms.length >= ZOOM_LIMITS.max} onClick={onAdd}>
          Adicionar zoom neste ponto
        </Button>
        <Caption>O vídeo se aproxima no ponto da linha e depois volta ao normal.</Caption>
      </div>
      <PickList label="Zooms do vídeo" items={zooms.map((zoom) => ({ id: String(zoom.id), name: zoomName(zoom) }))} selectedId={selected ? String(selected.id) : null} onSelect={(id) => onSelect(id === null ? undefined : Number(id))} onRemove={(id) => onRemove(Number(id))} />
      {selected && (
        <DockSelection id={String(selected.id)} name={zoomName(selected)}>
          <section aria-label="Ajustes do zoom" className="grid gap-4">
            <Slider
              label="Duração"
              min={ZOOM_LIMITS.minDuration}
              max={Math.max(ZOOM_LIMITS.minDuration, Math.floor(Math.min(ZOOM_LIMITS.maxDuration, (duration - selected.start) / speed) * 10) / 10)}
              step={0.1}
              value={Math.round(((selected.end - selected.start) / speed) * 10) / 10}
              formatValue={(value) => `${value.toLocaleString('pt-BR')} s`}
              disabled={disabled}
              onChange={(length) => onChange(selected.id, (zoom) => ({ ...zoom, end: Math.min(duration, zoom.start + length * speed) }), 'duracao')}
            />
            <Slider
              label="Aproximação"
              min={ZOOM_LIMITS.minScale}
              max={ZOOM_LIMITS.maxScale}
              step={0.1}
              value={selected.scale}
              resetTo={ZOOM_LIMITS.defaultScale}
              formatValue={(value) => `${value.toLocaleString('pt-BR')}×`}
              disabled={disabled}
              onChange={(scale) => onChange(selected.id, (zoom) => ({ ...zoom, scale }), 'escala')}
            />
            <Slider label="Posição horizontal" value={Math.round(selected.x * 100)} resetTo={50} formatValue={percent} disabled={disabled} onChange={(value) => onChange(selected.id, (zoom) => ({ ...zoom, x: value / 100 }), 'x')} />
            <Slider label="Posição vertical" value={Math.round(selected.y * 100)} resetTo={50} formatValue={percent} disabled={disabled} onChange={(value) => onChange(selected.id, (zoom) => ({ ...zoom, y: value / 100 }), 'y')} />
            <Caption>Também é possível arrastar o vídeo para escolher a parte ampliada.</Caption>
            <div className="flex flex-wrap gap-2">
              <Button icon={MapPin} disabled={disabled} onClick={() => onChange(selected.id, (zoom) => ({ ...zoom, start: Math.min(sourceTime, duration - ZOOM_LIMITS.minDuration), end: Math.min(duration, sourceTime + zoom.end - zoom.start) }))}>
                Começar no ponto da linha
              </Button>
              <Button variant="danger" icon={Trash2} disabled={disabled} onClick={() => onRemove(selected.id)}>
                Excluir zoom
              </Button>
            </div>
          </section>
        </DockSelection>
      )}
    </div>
  )
}
