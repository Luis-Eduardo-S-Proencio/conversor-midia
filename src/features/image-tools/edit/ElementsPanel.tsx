import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowUpRight, BoxSelect, BringToFront, Circle, ClipboardPaste, Copy, ListChecks, Lock, PenLine, Pencil, SendToBack, Slash, Square, Trash2, Type, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, IconButton } from '../../../components/ui/Button'
import { ColorField } from '../../../components/ui/ColorField'
import { CopyPasteChip } from '../../../components/ui/CopyPasteChip'
import { DockChip, DockOnly, DockOption, DockSelection, NotInDock } from '../../../components/ui/dock'
import { Field } from '../../../components/ui/Field'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { Tabs } from '../../../components/ui/Tabs'
import { TextArea } from '../../../components/ui/TextArea'
import { Toggle } from '../../../components/ui/Toggle'
import { lengthForContent, shareOfContent, type FramePlan, type LineElement, type PhotoElement, type ShapeElement, type TextElement, type WatermarkEdit } from '../../../core/image/photo-edit'
import { TEXT_SHARE, elementBox, elementName, lineFromBox, moveElementTo, newLine, newShape, newText, shapeFromBox, type AlignEdge, type LayerMove } from '../../../core/image/photo-elements'
import { WATERMARK_PLACES } from '../../../core/image/watermark'
import { TEXT_FONTS, type TextFontId } from '../../../core/video/text'
import { OptionFields } from '../../kit/OptionFields'
import type { FieldSpec } from '../../kit/types'
import { nextId } from './edit-state'
import type { PanelContext } from './panel-context'
import { WATERMARK_ID, type Pen } from './PhotoStage'
import { PickList } from '../../../components/tool/PickList'
import { PlaceFields } from './PlaceFields'

const FONTS = TEXT_FONTS.map((font) => ({ value: font.id, label: font.name }))
const percent = (value: number) => `${Math.round(value)}%`
const degrees = (value: number) => `${value}°`

const ALIGN: ReadonlyArray<{ value: TextElement['align']; label: string }> = [
  { value: 'left', label: 'Esquerda' },
  { value: 'center', label: 'Centro' },
  { value: 'right', label: 'Direita' },
]

interface FieldsProps<E extends PhotoElement> {
  item: E
  plan: FramePlan
  onChange: (next: E, group?: string) => void
}

function OpacityField<E extends PhotoElement>({ item, onChange }: Pick<FieldsProps<E>, 'item' | 'onChange'>) {
  return <Slider label="Opacidade" min={10} value={Math.round(item.opacity * 100)} formatValue={percent} onChange={(value) => onChange({ ...item, opacity: value / 100 }, 'opacidade')} />
}

/** Na barra do celular, a cor vem logo no começo, junto de Copiar e Excluir. */
function ColorOfElement<E extends PhotoElement>({ item, onChange }: Pick<FieldsProps<E>, 'item' | 'onChange'>) {
  return (
    <NotInDock>
      <ColorField label="Cor" value={item.color} onChange={(color) => onChange({ ...item, color }, 'cor')} />
    </NotInDock>
  )
}

/** Espessura do traço, de 0,2% a 8% do lado menor. */
function ThicknessField({ plan, thickness, onChange }: { plan: FramePlan; thickness: number; onChange: (thickness: number) => void }) {
  return <Slider label="Espessura" min={1} max={40} value={Math.max(1, Math.round(shareOfContent(plan, thickness) * 500))} onChange={(value) => onChange(lengthForContent(plan, value / 500))} />
}

function TextFields({ item, plan, onChange, focusKey }: FieldsProps<TextElement> & { focusKey: string | null }) {
  const area = useRef<HTMLTextAreaElement>(null)
  // Texto novo: já pronto para escrever. No celular, a escrita é na própria foto.
  useEffect(() => {
    if (focusKey !== item.id || !matchMedia('(pointer: fine)').matches) return
    area.current?.focus()
    area.current?.select()
  }, [focusKey, item.id])
  return (
    <>
      <NotInDock>
        <Field label="Texto">{(control) => <TextArea {...control} ref={area} rows={2} value={item.text} maxLength={300} onChange={(event) => onChange({ ...item, text: event.currentTarget.value }, 'texto')} />}</Field>
      </NotInDock>
      <Field label="Letra">{(control) => <Select {...control} options={FONTS} value={item.font} onChange={(font) => onChange({ ...item, font: font as TextFontId })} />}</Field>
      <Slider label="Tamanho" min={TEXT_SHARE.min * 100} max={TEXT_SHARE.max * 100} value={Math.round(shareOfContent(plan, item.size) * 100)} formatValue={percent} onChange={(value) => onChange({ ...item, size: lengthForContent(plan, value / 100) }, 'tamanho')} />
      <ColorOfElement item={item} onChange={onChange} />
      <Toggle label="Negrito" checked={item.bold} onChange={(bold) => onChange({ ...item, bold })} />
      <SegmentedControl label="Alinhamento" options={ALIGN} value={item.align} columns={3} onChange={(align) => onChange({ ...item, align })} />
      <Toggle label="Contorno" checked={item.outline !== null} onChange={(on) => onChange({ ...item, outline: on ? '#000000' : null })} />
      {item.outline !== null && <ColorField label="Cor do contorno" value={item.outline} onChange={(outline) => onChange({ ...item, outline }, 'contorno')} />}
      <Toggle label="Fundo" checked={item.background !== null} onChange={(on) => onChange({ ...item, background: on ? '#000000' : null })} />
      {item.background !== null && <ColorField label="Cor do fundo" value={item.background} onChange={(background) => onChange({ ...item, background }, 'fundo')} />}
      <Slider label="Inclinação" min={-180} max={180} resetTo={0} value={item.rotation} formatValue={degrees} onChange={(rotation) => onChange({ ...item, rotation }, 'inclinacao')} />
    </>
  )
}

function ShapeFields({ item, plan, onChange }: FieldsProps<ShapeElement>) {
  return (
    <>
      <ColorOfElement item={item} onChange={onChange} />
      <Toggle label="Preencher" checked={item.filled} onChange={(filled) => onChange({ ...item, filled })} />
      {!item.filled && <ThicknessField plan={plan} thickness={item.thickness} onChange={(thickness) => onChange({ ...item, thickness }, 'espessura')} />}
      <Slider label="Inclinação" min={-180} max={180} resetTo={0} value={item.rotation} formatValue={degrees} onChange={(rotation) => onChange({ ...item, rotation }, 'inclinacao')} />
    </>
  )
}

function LineFields({ item, plan, onChange }: FieldsProps<LineElement>) {
  const box = elementBox(plan, item)
  const longest = Math.hypot(plan.output.width, plan.output.height)
  return (
    <>
      <ColorOfElement item={item} onChange={onChange} />
      <ThicknessField plan={plan} thickness={item.thickness} onChange={(thickness) => onChange({ ...item, thickness }, 'espessura')} />
      <Slider label="Comprimento" min={1} value={Math.round((box.width / longest) * 100)} formatValue={percent} onChange={(value) => onChange(lineFromBox(plan, item, { ...box, width: (value / 100) * longest }), 'comprimento')} />
      <Slider label="Direção" min={-180} max={180} value={Math.round(box.rotation)} formatValue={degrees} onChange={(rotation) => onChange(lineFromBox(plan, item, { ...box, rotation }), 'direcao')} />
    </>
  )
}

const WATERMARK_FIELDS: readonly FieldSpec<WatermarkEdit>[] = [
  { type: 'toggle', key: 'on', label: 'Adicionar marca d’água' },
  {
    type: 'segmented',
    key: 'mark',
    label: 'Marca',
    options: [
      { value: 'text', label: 'Texto' },
      { value: 'image', label: 'Logo' },
    ],
    when: ({ on }) => on,
  },
  { type: 'text', key: 'text', label: 'Texto da marca', maxLength: 80, when: ({ on, mark }) => on && mark === 'text' },
  { type: 'select', key: 'font', label: 'Letra', options: FONTS, when: ({ on, mark }) => on && mark === 'text' },
  { type: 'color', key: 'color', label: 'Cor', when: ({ on, mark }) => on && mark === 'text' },
  { type: 'file', key: 'image', label: 'Logotipo', kinds: ['png', 'jpeg', 'webp'], button: 'Escolher logotipo', hint: 'Imagens PNG com fundo transparente têm o melhor resultado.', when: ({ on, mark }) => on && mark === 'image' },
  { type: 'slider', key: 'scale', label: 'Tamanho', min: 5, max: 100, format: (value) => `${value}% da largura`, when: ({ on }) => on },
  { type: 'toggle', key: 'keepRatio', label: 'Manter a proporção', when: ({ on }) => on },
  { type: 'slider', key: 'stretch', label: 'Altura', min: 20, max: 400, format: (value) => `${value}% da original`, when: ({ on, keepRatio }) => on && !keepRatio },
  { type: 'slider', key: 'opacity', label: 'Opacidade', min: 5, max: 100, format: percent, when: ({ on }) => on },
  { type: 'slider', key: 'rotation', label: 'Inclinação', min: -180, max: 180, step: 1, format: degrees, when: ({ on }) => on },
  {
    type: 'segmented',
    key: 'layout',
    label: 'Repetição',
    options: [
      { value: 'single', label: 'Uma vez' },
      { value: 'tile', label: 'Em toda a foto' },
    ],
    when: ({ on }) => on,
  },
  { type: 'slider', key: 'x', label: 'Posição horizontal', min: 0, max: 100, format: percent, when: ({ on, layout }) => on && layout === 'single' },
  { type: 'slider', key: 'y', label: 'Posição vertical', min: 0, max: 100, format: percent, when: ({ on, layout }) => on && layout === 'single' },
]

/** Atalhos de lugar da marca d'água: a grade de 3 × 3 dos programas de imagem. Arrastar na prévia é o jeito livre. */
function WatermarkPlaces({ value, onChange }: { value: Pick<WatermarkEdit, 'x' | 'y'>; onChange: (place: Pick<WatermarkEdit, 'x' | 'y'>) => void }) {
  return (
    <DockOption label="Alinhar">
      <div role="group" aria-label="Alinhar a marca d’água" className="grid gap-2">
        <span className="text-sm font-medium text-fg">Alinhar</span>
        <div className="grid w-max grid-cols-3 gap-1 rounded-lg border border-border bg-surface-2 p-1">
          {WATERMARK_PLACES.map((place) => {
            const current = Math.round(value.x) === place.x && Math.round(value.y) === place.y
            return (
              <button
                key={place.label}
                type="button"
                aria-label={place.label}
                aria-pressed={current}
                onClick={() => onChange({ x: place.x, y: place.y })}
                className="pressable grid size-11 place-items-center rounded-md text-fg-subtle hover:bg-surface-hover hover:text-fg aria-pressed:bg-accent-soft aria-pressed:text-accent"
              >
                <span aria-hidden="true" className="size-2.5 rounded-full bg-current" />
              </button>
            )
          })}
        </div>
      </div>
    </DockOption>
  )
}

const ALIGN_EDGES: ReadonlyArray<{ edge: AlignEdge; label: string; icon: LucideIcon }> = [
  { edge: 'left', label: 'Alinhar à esquerda', icon: AlignStartVertical },
  { edge: 'center', label: 'Centralizar na horizontal', icon: AlignCenterVertical },
  { edge: 'right', label: 'Alinhar à direita', icon: AlignEndVertical },
  { edge: 'top', label: 'Alinhar ao topo', icon: AlignStartHorizontal },
  { edge: 'middle', label: 'Centralizar na vertical', icon: AlignCenterHorizontal },
  { edge: 'bottom', label: 'Alinhar à base', icon: AlignEndHorizontal },
]

function AlignButtons({ label, onAlign }: { label: string; onAlign: (edge: AlignEdge) => void }) {
  return (
    <DockOption label="Alinhar">
      <div role="group" aria-label={label} className="grid gap-2">
        <p className="text-sm font-medium text-fg">{label}</p>
        <div className="flex flex-wrap gap-1">
          {ALIGN_EDGES.map(({ edge, label: name, icon }, index) => (
            <IconButton key={edge} icon={icon} label={name} variant="secondary" tooltipSide="above" tooltipAlign={index === 0 ? 'start' : index === ALIGN_EDGES.length - 1 ? 'end' : 'center'} onClick={() => onAlign(edge)} />
          ))}
        </div>
      </div>
    </DockOption>
  )
}

type ElementsTab = 'elements' | 'watermark'

interface ElementsPanelProps extends PanelContext {
  selectedId: string | null
  /** Os escolhidos, o principal primeiro. */
  selectedIds: readonly string[]
  onSelect: (id: string | null) => void
  /** "Selecionar vários": tocar põe ou tira da escolha. */
  picking: boolean
  onPicking: (picking: boolean) => void
  onToggle: (id: string) => void
  onSelectAll: () => void
  /** Os escolhidos entre eles; um só, na foto. */
  onAlign: (edge: AlignEdge) => void
  onAdd: (element: PhotoElement) => void
  onUpdate: (element: PhotoElement, group?: string) => void
  onRemove: (id: string) => void
  onRemoveMany: (ids: readonly string[]) => void
  onDuplicate: (ids: readonly string[]) => void
  /** Há algo copiado para colar. */
  onPaste?: () => void
  /** Os escolhidos são os que acabaram de ser copiados ou colados. */
  copied: boolean
  onCopy: () => void
  /** Cola os escolhidos, como estão agora. */
  onPasteChosen: () => void
  /** Escrever na própria foto. */
  onWrite: (id: string) => void
  onLayer: (id: string, move: LayerMove) => void
  drawing: boolean
  onDrawing: (drawing: boolean) => void
  pen: Pen
  onPen: (pen: Pen) => void
  /** "Aplicar em": só a marca d'água vale para todas. */
  scope: ReactNode
}

export function ElementsPanel(props: ElementsPanelProps) {
  const { edit, changeShared, scope, selectedId } = props
  const [tab, setTab] = useState<ElementsTab>(selectedId === WATERMARK_ID ? 'watermark' : 'elements')
  // Tocar na marca d'água na prévia abre os ajustes dela; tocar num elemento, os dele.
  const [shownId, setShownId] = useState(selectedId)
  if (shownId !== selectedId) {
    setShownId(selectedId)
    if (selectedId !== null) setTab(selectedId === WATERMARK_ID ? 'watermark' : 'elements')
  }
  return (
    <Tabs<ElementsTab>
      label="Texto e elementos"
      value={tab}
      onChange={setTab}
      items={[
        { value: 'elements', label: 'Elementos', content: <ElementsTabContent {...props} /> },
        {
          value: 'watermark',
          label: 'Marca d’água',
          content: (
            <div className="grid gap-5">
              {scope}
              {selectedId === WATERMARK_ID && (
                <DockOnly>
                  <DockSelection id={WATERMARK_ID} name="Marca d’água">
                    <DockChip label="Excluir" icon={Trash2} danger onClick={() => props.onRemove(WATERMARK_ID)} />
                  </DockSelection>
                </DockOnly>
              )}
              <OptionFields fields={WATERMARK_FIELDS} options={edit.watermark} disabled={false} onChange={(changes) => changeShared({ watermark: { ...edit.watermark, ...changes } }, `watermark-${Object.keys(changes).join()}`)} />
              {edit.watermark.on && edit.watermark.layout === 'single' && <WatermarkPlaces value={edit.watermark} onChange={(place) => changeShared({ watermark: { ...edit.watermark, ...place } })} />}
              {edit.watermark.on && edit.watermark.layout === 'single' && <p className="text-xs text-fg-subtle">Arraste a marca na prévia para colocar onde quiser; a alça de cima gira.</p>}
            </div>
          ),
        },
      ]}
    />
  )
}

function ElementsTabContent(props: ElementsPanelProps) {
  const { edit, plan, selectedId, selectedIds, onSelect, picking, onPicking, onToggle, onSelectAll, onAlign, onAdd, onUpdate, onRemove, onRemoveMany, onDuplicate, onPaste, copied, onCopy, onPasteChosen, onWrite, onLayer, drawing, onDrawing, pen, onPen, scope } = props
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const settings = useRef<HTMLElement>(null)
  const { elements } = edit
  const chosen = elements.filter(({ id }) => selectedIds.includes(id))
  const selected = chosen.length > 1 ? undefined : elements.find((element) => element.id === selectedId)
  const layer = selected ? elements.indexOf(selected) : -1

  function add(element: PhotoElement) {
    onDrawing(false)
    onAdd(element)
    setFocusKey(element.id)
  }

  // Os ajustes do que acabou de entrar ficam à vista, mesmo com a lista comprida.
  useEffect(() => {
    if (focusKey !== null) settings.current?.scrollIntoView({ block: 'start' })
  }, [focusKey])

  const tools: ReadonlyArray<{ label: string; icon: LucideIcon; create: (id: string) => PhotoElement }> = [
    { label: 'Texto', icon: Type, create: (id) => newText(plan, id, elements.filter(({ kind }) => kind === 'text').length) },
    { label: 'Retângulo', icon: Square, create: (id) => newShape(plan, id, 'rect', pen.color) },
    { label: 'Elipse', icon: Circle, create: (id) => newShape(plan, id, 'ellipse', pen.color) },
    { label: 'Linha', icon: Slash, create: (id) => newLine(plan, id, 'line', pen.color) },
    { label: 'Seta', icon: ArrowUpRight, create: (id) => newLine(plan, id, 'arrow', pen.color) },
  ]

  const actions = (
    <>
      <CopyPasteChip copied={copied} onCopy={onCopy} onPaste={onPasteChosen} />
      <DockChip label="Excluir" icon={Trash2} danger onClick={() => onRemoveMany(selectedIds)} />
    </>
  )

  return (
    <div className="grid gap-5">
      <div role="group" aria-label="Adicionar" className="grid grid-cols-2 gap-2">
        {tools.map(({ label, icon, create }) => (
          <Button key={label} icon={icon} aria-label={`Adicionar ${label.toLowerCase()}`} onClick={() => add(create(nextId()))} className="px-2">
            {label}
          </Button>
        ))}
        <Button icon={Pencil} aria-pressed={drawing} onClick={() => onDrawing(!drawing)} className="px-2 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent">
          Desenhar
        </Button>
        {onPaste && (
          <NotInDock>
            <Button icon={ClipboardPaste} onClick={onPaste} className="px-2">
              Colar
            </Button>
          </NotInDock>
        )}
        {/* Na barra do celular, com algo selecionado, colar é o próprio botão de copiar. */}
        {onPaste && chosen.length === 0 && (
          <DockOnly>
            <DockChip label="Colar" icon={ClipboardPaste} onClick={onPaste} />
          </DockOnly>
        )}
      </div>

      {drawing && (
        <section aria-label="Caneta" className="grid gap-4">
          <p className="text-caption font-normal text-fg-subtle">Arraste sobre a foto para desenhar.</p>
          <ColorField label="Cor da caneta" value={pen.color} onChange={(color) => onPen({ ...pen, color })} />
          <ThicknessField plan={plan} thickness={pen.thickness} onChange={(thickness) => onPen({ ...pen, thickness })} />
          <Slider label="Opacidade" min={10} value={Math.round(pen.opacity * 100)} formatValue={percent} onChange={(value) => onPen({ ...pen, opacity: value / 100 })} />
        </section>
      )}

      {elements.length > 1 && (
        <div role="group" aria-label="Escolher" className="grid grid-cols-2 gap-2">
          <Button icon={ListChecks} aria-pressed={picking} onClick={() => onPicking(!picking)} className="px-2 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent">
            Selecionar vários
          </Button>
          <Button icon={BoxSelect} disabled={chosen.length === elements.length} onClick={onSelectAll} className="px-2">
            Selecionar todos
          </Button>
        </div>
      )}
      {picking && elements.length > 1 && <p className="text-caption font-normal text-fg-subtle">Toque nos elementos, aqui ou na prévia, para colocar ou tirar da escolha.</p>}

      <PickList label="Elementos da foto" items={elements.map((element) => ({ id: element.id, name: elementName(element, elements) }))} selectedId={selectedId} selectedIds={selectedIds} onSelect={onSelect} onToggle={onToggle} toggling={picking} onRemove={onRemove} />

      {chosen.length > 1 && (
        <DockSelection id={selectedIds.join()} name={`${chosen.length} elementos`}>
          <section aria-label="Elementos escolhidos" className="grid gap-4">
            <p className="text-sm font-semibold text-fg">{chosen.length} elementos escolhidos</p>
            <DockOnly>{actions}</DockOnly>
            <AlignButtons label="Alinhar entre si" onAlign={onAlign} />
            <div role="group" aria-label="Organizar" className="grid grid-cols-2 gap-2">
              <NotInDock>
                <Button icon={Copy} onClick={() => onDuplicate(selectedIds)} className="px-2">
                  Duplicar
                </Button>
                <Button variant="danger" icon={Trash2} onClick={() => onRemoveMany(selectedIds)} className="px-2">
                  Excluir
                </Button>
              </NotInDock>
            </div>
            <p className="text-xs text-fg-subtle">Arraste um deles na prévia para mover todos; as setas do teclado também movem. Os travados ficam no lugar.</p>
          </section>
        </DockSelection>
      )}

      {selected && (
        <DockSelection id={selected.id} name={elementName(selected, elements)}>
          <section ref={settings} aria-label={selected.kind === 'text' ? 'Ajustes do texto' : 'Ajustes do elemento'} className="grid scroll-mt-2 gap-4">
            <DockOnly>
              {selected.kind === 'text' && <DockChip label="Escrever" icon={PenLine} onClick={() => onWrite(selected.id)} />}
              <ColorField label="Cor" value={selected.color} onChange={(color) => onUpdate({ ...selected, color }, 'cor')} />
              {actions}
            </DockOnly>
            {selected.kind === 'text' && <TextFields item={selected} plan={plan} onChange={(next, group) => onUpdate(next, group)} focusKey={focusKey} />}
            {(selected.kind === 'rect' || selected.kind === 'ellipse') && <ShapeFields item={selected} plan={plan} onChange={(next, group) => onUpdate(next, group)} />}
            {(selected.kind === 'line' || selected.kind === 'arrow') && <LineFields item={selected} plan={plan} onChange={(next, group) => onUpdate(next, group)} />}
            {selected.kind === 'draw' && (
              <>
                <ColorOfElement item={selected} onChange={(next, group) => onUpdate(next, group)} />
                <ThicknessField plan={plan} thickness={selected.thickness} onChange={(thickness) => onUpdate({ ...selected, thickness }, 'espessura')} />
              </>
            )}
            <OpacityField item={selected} onChange={(next, group) => onUpdate(next, group)} />
            <PlaceFields
              plan={plan}
              box={elementBox(plan, selected)}
              onMove={(to, group) => onUpdate(moveElementTo(plan, selected, to), group)}
              onResize={selected.kind === 'rect' || selected.kind === 'ellipse' ? (box, group) => onUpdate(shapeFromBox(plan, selected, box), group) : undefined}
            />
            {!selected.locked && <AlignButtons label="Alinhar na foto" onAlign={onAlign} />}
            <div role="group" aria-label="Organizar" className="grid grid-cols-2 gap-2">
              <NotInDock>
                <Button icon={Copy} onClick={() => onDuplicate([selected.id])} className="px-2">
                  Duplicar
                </Button>
              </NotInDock>
              <Button icon={Lock} aria-pressed={selected.locked === true} onClick={() => onUpdate({ ...selected, locked: !selected.locked })} className="px-2 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent">
                Travar
              </Button>
              <Button icon={BringToFront} disabled={layer === elements.length - 1} onClick={() => onLayer(selected.id, 'forward')} className="px-2">
                Para a frente
              </Button>
              <Button icon={SendToBack} disabled={layer === 0} onClick={() => onLayer(selected.id, 'backward')} className="px-2">
                Para trás
              </Button>
            </div>
            {selected.locked && <p className="text-xs text-fg-subtle">Travado: não sai do lugar ao arrastar na prévia. Os ajustes daqui continuam valendo.</p>}
            <NotInDock>
              <Button variant="danger" icon={Trash2} onClick={() => onRemove(selected.id)} className="justify-self-start">
                {selected.kind === 'text' ? 'Excluir texto' : 'Excluir elemento'}
              </Button>
            </NotInDock>
          </section>
        </DockSelection>
      )}
      {scope && <p className="text-xs text-fg-subtle">Os elementos valem só para esta foto; a marca d’água pode valer para todas.</p>}
    </div>
  )
}
