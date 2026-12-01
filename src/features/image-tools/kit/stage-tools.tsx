import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { ColorField } from '../../../components/ui/ColorField'
import { Field } from '../../../components/ui/Field'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { TextArea } from '../../../components/ui/TextArea'
import { Toggle } from '../../../components/ui/Toggle'
import { TEXT_FONTS, type TextFontId } from '../../../core/video/text'
import type { HideRegion, TextItem } from '../../../workers/image-tools.worker'
import type { ToolDefinition, WorkspaceProps } from '../../kit/types'
import { BoxStage } from './BoxStage'
import { FORMAT_DEFAULTS, editAll, formatFields, imageInput, inspectImage, type FormatOptions, type ImageInfo } from './common'
import { useImagePreview } from './useImagePreview'

/* Edições com áreas sobre a imagem: ocultar partes e adicionar texto. A prévia já mostra o resultado. */

let lastId = 0
const nextId = () => `area-${++lastId}`

/* Ocultar */

interface HideOptions extends FormatOptions {
  fileId: string
  regions: HideRegion[]
  strength: number
}

const MODES: ReadonlyArray<{ value: HideRegion['mode']; label: string }> = [
  { value: 'pixelate', label: 'Pixelar' },
  { value: 'blur', label: 'Desfocar' },
  { value: 'solid', label: 'Tapar' },
]

function HideWorkspace({ files: [item], options, onChange, busy }: WorkspaceProps<HideOptions, ImageInfo>) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { url } = useImagePreview(item?.file, { kind: 'hide', regions: options.regions, strength: options.strength / 100 })
  const selected = options.regions.find((region) => region.id === selectedId)
  const last = options.regions.at(-1)
  const update = (id: string, changes: Partial<HideRegion>) => onChange({ regions: options.regions.map((region) => (region.id === id ? { ...region, ...changes } : region)) })
  const add = (area: { x: number; y: number; width: number; height: number }) => {
    const region: HideRegion = { id: nextId(), mode: last?.mode ?? 'pixelate', color: last?.color ?? '#000000', ellipse: last?.ellipse ?? false, ...area }
    onChange({ regions: [...options.regions, region] })
    setSelectedId(region.id)
  }
  const remove = (id: string) => {
    onChange({ regions: options.regions.filter((region) => region.id !== id) })
    setSelectedId(null)
  }
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button icon={Plus} disabled={busy} onClick={() => add({ x: 0.35, y: 0.35, width: 0.3, height: 0.3 })}>
          Adicionar área
        </Button>
        <p className="text-xs text-fg-subtle">Ou arraste sobre o que quer esconder.</p>
      </div>
      <BoxStage
        url={url}
        alt="Imagem com as áreas escondidas"
        boxes={options.regions}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onChange={update}
        onRemove={remove}
        onDraw={add}
        nameOf={(region) => `Área ${options.regions.indexOf(region) + 1}`}
        resizable
        round={(region) => region.ellipse}
        busy={busy}
      />
      {selected && (
        <section aria-label="Ajustes da área" className="grid gap-4 rounded-lg border border-border bg-surface-1 p-4 sm:grid-cols-2">
          <SegmentedControl label="Como esconder" options={MODES} value={selected.mode} columns={3} disabled={busy} onChange={(mode) => update(selected.id, { mode })} />
          <Toggle label="Formato oval" checked={selected.ellipse} disabled={busy} onChange={(ellipse) => update(selected.id, { ellipse })} />
          {selected.mode === 'solid' && <ColorField label="Cor" value={selected.color} disabled={busy} onChange={(color) => update(selected.id, { color })} />}
          <Button variant="danger" size="sm" icon={Trash2} disabled={busy} onClick={() => remove(selected.id)} className="justify-self-start">
            Excluir área
          </Button>
        </section>
      )}
    </div>
  )
}

export const hide: ToolDefinition<HideOptions, ImageInfo> = {
  id: 'image-hide',
  lead: 'Esconda rostos, placas, nomes e números: pixele, desfoque ou tape quantas áreas quiser.',
  input: imageInput(1),
  inspect: inspectImage,
  Workspace: HideWorkspace,
  hideFileList: true,
  defaults: { ...FORMAT_DEFAULTS, fileId: '', regions: [], strength: 50 },
  onFiles: ([item], options) => (item && item.id !== options.fileId ? { fileId: item.id, regions: [] } : null),
  fields: [{ type: 'slider', key: 'strength', label: 'Intensidade', min: 0, max: 100, format: (v) => `${v}%` }, ...formatFields<HideOptions>()],
  caveat: 'O que é escondido é apagado dos pixels do arquivo final. Para números e documentos, tapar é o mais seguro.',
  validate: (options) => (options.regions.length === 0 ? 'Marque pelo menos uma área.' : null),
  action: 'Esconder',
  busyLabel: 'Escondendo',
  doneLabel: 'Áreas escondidas',
  async run(context) {
    const { outputs: _outputs, beforeBytes: _before, ...result } = await editAll(context, (options) => ({ kind: 'hide', regions: options.regions, strength: options.strength / 100 }), 'oculta')
    return result
  },
}

/* Texto */

interface TextOptions extends FormatOptions {
  fileId: string
  items: TextItem[]
}

const FONTS = TEXT_FONTS.map((font) => ({ value: font.id, label: font.name }))
const ALIGN: ReadonlyArray<{ value: TextItem['align']; label: string }> = [
  { value: 'left', label: 'Esquerda' },
  { value: 'center', label: 'Centro' },
  { value: 'right', label: 'Direita' },
]

const newText = (): TextItem => ({ id: nextId(), text: 'Seu texto', x: 0.5, y: 0.5, size: 0.1, color: '#ffffff', font: 'inter', bold: true, align: 'center', outline: '#000000', background: null, rotation: 0, opacity: 1 })

/** Área de toque do texto: larga o bastante para pegar com o dedo. */
function boxOf(item: TextItem, info: ImageInfo | undefined) {
  const ratio = info ? info.width / info.height : 1
  const lines = item.text.split('\n')
  const unit = ratio >= 1 ? { x: 1 / ratio, y: 1 } : { x: 1, y: ratio }
  const width = Math.min(1, Math.max(0.08, Math.max(...lines.map((line) => line.length)) * item.size * 0.55 * unit.x))
  const height = Math.max(0.06, lines.length * item.size * 1.2 * unit.y)
  return { id: item.id, x: item.x - width / 2, y: item.y - height / 2, width, height, item }
}

function TextWorkspace({ files: [file], options, onChange, busy }: WorkspaceProps<TextOptions, ImageInfo>) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { url } = useImagePreview(file?.file, { kind: 'text', items: options.items })
  const selected = options.items.find((item) => item.id === selectedId) ?? options.items.at(-1)
  const update = (id: string, changes: Partial<TextItem>) => onChange({ items: options.items.map((item) => (item.id === id ? { ...item, ...changes } : item)) })
  const remove = (id: string) => {
    onChange({ items: options.items.filter((item) => item.id !== id) })
    setSelectedId(null)
  }
  const boxes = options.items.map((item) => boxOf(item, file?.info))
  return (
    <div className="grid gap-3">
      <Button
        icon={Plus}
        disabled={busy}
        className="justify-self-start"
        onClick={() => {
          const item = { ...newText(), y: Math.min(0.9, 0.5 + options.items.length * 0.12) }
          onChange({ items: [...options.items, item] })
          setSelectedId(item.id)
        }}
      >
        Adicionar texto
      </Button>
      <BoxStage
        url={url}
        alt="Imagem com os textos"
        boxes={boxes}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onChange={(id, changes) => {
          const box = boxes.find((item) => item.id === id)
          if (box) update(id, { x: (changes.x ?? box.x) + box.width / 2, y: (changes.y ?? box.y) + box.height / 2 })
        }}
        onRemove={remove}
        nameOf={(box) => `Texto: ${box.item.text.slice(0, 40)}`}
        resizable={false}
        busy={busy}
      />
      {selected && (
        <section aria-label="Ajustes do texto" className="grid gap-4 rounded-lg border border-border bg-surface-1 p-4 sm:grid-cols-2">
          <Field label="Texto" className="sm:col-span-2">
            {(control) => <TextArea {...control} rows={2} value={selected.text} maxLength={300} disabled={busy} onChange={(event) => update(selected.id, { text: event.currentTarget.value })} />}
          </Field>
          <Field label="Letra">{(control) => <Select {...control} options={FONTS} value={selected.font} disabled={busy} onChange={(font) => update(selected.id, { font: font as TextFontId })} />}</Field>
          <Slider label="Tamanho" min={2} max={50} value={Math.round(selected.size * 100)} disabled={busy} formatValue={(value) => `${value}%`} onChange={(value) => update(selected.id, { size: value / 100 })} />
          <ColorField label="Cor" value={selected.color} disabled={busy} onChange={(color) => update(selected.id, { color })} />
          <SegmentedControl label="Alinhamento" options={ALIGN} value={selected.align} columns={3} disabled={busy} onChange={(align) => update(selected.id, { align })} />
          <Toggle label="Contorno" checked={selected.outline !== null} disabled={busy} onChange={(on) => update(selected.id, { outline: on ? '#000000' : null })} />
          {selected.outline !== null && <ColorField label="Cor do contorno" value={selected.outline} disabled={busy} onChange={(outline) => update(selected.id, { outline })} />}
          <Toggle label="Fundo" checked={selected.background !== null} disabled={busy} onChange={(on) => update(selected.id, { background: on ? '#000000' : null })} />
          {selected.background !== null && <ColorField label="Cor do fundo" value={selected.background} disabled={busy} onChange={(background) => update(selected.id, { background })} />}
          <Slider label="Inclinação" min={-180} max={180} value={selected.rotation} disabled={busy} formatValue={(value) => `${value}°`} onChange={(rotation) => update(selected.id, { rotation })} />
          <Slider label="Opacidade" min={10} max={100} value={Math.round(selected.opacity * 100)} disabled={busy} formatValue={(value) => `${value}%`} onChange={(value) => update(selected.id, { opacity: value / 100 })} />
          <Button variant="danger" size="sm" icon={Trash2} disabled={busy} onClick={() => remove(selected.id)} className="justify-self-start">
            Excluir texto
          </Button>
        </section>
      )}
    </div>
  )
}

export const text: ToolDefinition<TextOptions, ImageInfo> = {
  id: 'image-text',
  lead: 'Escreva sobre a foto: escolha letra, cor, contorno e fundo, e arraste para o lugar.',
  input: imageInput(1),
  inspect: inspectImage,
  Workspace: TextWorkspace,
  hideFileList: true,
  defaults: { ...FORMAT_DEFAULTS, fileId: '', items: [] },
  onFiles: ([item], options) => (item && item.id !== options.fileId ? { fileId: item.id, items: [newText()] } : null),
  fields: formatFields<TextOptions>(),
  validate: (options) => (options.items.every((item) => item.text.trim() === '') ? 'Escreva pelo menos um texto.' : null),
  action: 'Salvar imagem',
  busyLabel: 'Escrevendo na imagem',
  doneLabel: 'Imagem pronta',
  async run(context) {
    const { outputs: _outputs, beforeBytes: _before, ...result } = await editAll(context, (options) => ({ kind: 'text', items: options.items }), 'texto')
    return result
  },
}
