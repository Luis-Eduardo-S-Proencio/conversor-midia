import { Info, Plus, Trash2 } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { ColorField } from '../../../components/ui/ColorField'
import { DockSelection } from '../../../components/ui/dock'
import { Icon } from '../../../components/ui/Icon'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Slider } from '../../../components/ui/Slider'
import { Toggle } from '../../../components/ui/Toggle'
import type { HideRegion } from '../../../core/image/photo-edit'
import { moveRegionTo, newRegionArea, regionBox, regionFromBox } from '../../../core/image/photo-elements'
import { PickList } from '../../../components/tool/PickList'
import type { PanelContext } from './panel-context'
import { PlaceFields } from './PlaceFields'

const MODES: ReadonlyArray<{ value: HideRegion['mode']; label: string }> = [
  { value: 'pixelate', label: 'Pixelar' },
  { value: 'blur', label: 'Desfocar' },
  { value: 'solid', label: 'Tarja' },
]

interface PrivacyPanelProps extends PanelContext {
  selectedId: string | null
  onSelect: (id: string | null) => void
  onAdd: (area: Pick<HideRegion, 'x' | 'y' | 'width' | 'height'>) => void
  onRemove: (id: string) => void
}

export function PrivacyPanel({ edit, plan, changeContent, selectedId, onSelect, onAdd, onRemove }: PrivacyPanelProps) {
  const { regions, strength } = edit
  const selected = regions.find((region) => region.id === selectedId)
  const update = (next: HideRegion, group?: string) => changeContent({ regions: regions.map((region) => (region.id === next.id ? next : region)) }, group && `${next.id}-${group}`)

  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <Button icon={Plus} onClick={() => onAdd(newRegionArea(plan))}>
          Adicionar área
        </Button>
        <p className="text-caption font-normal text-fg-subtle">Ou arraste sobre o que quer esconder.</p>
      </div>
      <PickList label="Áreas ocultas" items={regions.map((region, index) => ({ id: region.id, name: `Área ${index + 1}` }))} selectedId={selectedId} onSelect={onSelect} onRemove={onRemove} />
      {selected && (
        <DockSelection id={selected.id} name={`Área ${regions.indexOf(selected) + 1}`}>
          <section aria-label="Ajustes da área" className="grid gap-4">
            <SegmentedControl label="Como ocultar" options={MODES} value={selected.mode} columns={3} onChange={(mode) => update({ ...selected, mode })} />
            {selected.mode === 'solid' && <ColorField label="Cor" value={selected.color} onChange={(color) => update({ ...selected, color }, 'cor')} />}
            <Toggle label="Formato oval" checked={selected.ellipse} onChange={(ellipse) => update({ ...selected, ellipse })} />
            <PlaceFields plan={plan} box={regionBox(plan, selected)} onMove={(to, group) => update(moveRegionTo(plan, selected, to), group)} onResize={(box, group) => update({ ...selected, ...regionFromBox(plan, box) }, group)} />
            <Button variant="danger" icon={Trash2} onClick={() => onRemove(selected.id)} className="justify-self-start">
              Excluir área
            </Button>
          </section>
        </DockSelection>
      )}
      {regions.some((region) => region.mode !== 'solid') && <Slider label="Intensidade" value={strength} formatValue={(value) => `${value}%`} onChange={(value) => changeContent({ strength: value }, 'strength')} />}
      <p className="flex gap-2 text-xs text-fg-subtle">
        <Icon icon={Info} size="sm" className="mt-px" />
        <span>O conteúdo ocultado é apagado dos pixels do arquivo. Para números e documentos, a tarja é a opção mais segura. Confira o arquivo exportado antes de enviá-lo.</span>
      </p>
    </div>
  )
}
