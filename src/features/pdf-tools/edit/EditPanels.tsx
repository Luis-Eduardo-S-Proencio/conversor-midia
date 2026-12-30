import { ArrowDownLeft, ArrowDownRight, ArrowUpLeft, ArrowUpRight, ChevronLeft, ChevronRight, Circle, ClipboardPaste, Copy, FilePlus2, Highlighter, Image as ImageIcon, Info, ListChecks, MessageSquare, Minus, Pencil, RotateCcw, RotateCw, Slash, Square, SquareDashed, Trash2, TriangleAlert, Type, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { PickList } from '../../../components/tool/PickList'
import { Alert } from '../../../components/ui/Alert'
import { BusyNote } from '../../../components/ui/BusyNote'
import { Button } from '../../../components/ui/Button'
import { ColorField } from '../../../components/ui/ColorField'
import { CopyPasteChip } from '../../../components/ui/CopyPasteChip'
import { DockChip, DockFolder, DockOnly, DockOption, DockSelection, NotInDock } from '../../../components/ui/dock'
import { useDock } from '../../../components/ui/dock-context'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { Input } from '../../../components/ui/Input'
import { SegmentedControl, type SegmentedOption } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { TextArea } from '../../../components/ui/TextArea'
import { Toggle } from '../../../components/ui/Toggle'
import { acceptOf } from '../../../core/file-kind'
import { lineDirection, newEditId, pointLine, type EditPage, type FormEdit, type LineDirection, type PageElement, type TypedSignature } from '../../../core/pdf/edit'
import { toWinAnsi, type FontFamily } from '../../../core/pdf/elements'
import { positionsText } from '../../../core/pdf/page-ranges'
import { HEADER_PLACES, numbersHint, type HeaderChoice, type NumbersChoice, type Size, type StampChoices, type WatermarkChoice } from '../../../core/pdf/stamps'
import type { TextFontId } from '../../../core/video/text'
import type { FormField } from '../../../workers/pdf/forms'
import { OptionFields } from '../../kit/OptionFields'
import type { FieldSpec } from '../../kit/types'
import { problemOf, takeImage } from '../../shared/take-file'
import { fitText, fittedBox, itemName, keepsRatio, newItem, panelOf, type ItemPanel, type NewKind } from './page-items'
import type { Pen } from './PdfStage'
import { SignatureFontField } from './SignatureFontField'
import { SignaturePad, type Signature } from './SignaturePad'
import { drawTypedSignature, withTypedArt } from './typed-signature'
import type { FreeMargins } from './useFreeMargins'

const percent = (value: number) => `${value}%`
const points = (value: number) => `${value.toLocaleString('pt-BR')} pt`
const share = (value: number, total: number) => Math.round((value / total) * 100)

const FAMILIES: ReadonlyArray<{ value: FontFamily; label: string }> = [
  { value: 'sans', label: 'Helvetica (sem serifa)' },
  { value: 'serif', label: 'Times (com serifa)' },
  { value: 'mono', label: 'Courier (máquina)' },
]

const way = (icon: LucideIcon, name: string, className?: string) => (
  <span className="inline-flex items-center justify-center">
    <Icon icon={icon} size="sm" className={className} />
    <span className="sr-only">{name}</span>
  </span>
)

const ARROW_WAYS: ReadonlyArray<SegmentedOption<LineDirection>> = [
  { value: 'ne', label: way(ArrowUpRight, 'Para cima e para a direita') },
  { value: 'se', label: way(ArrowDownRight, 'Para baixo e para a direita') },
  { value: 'sw', label: way(ArrowDownLeft, 'Para baixo e para a esquerda') },
  { value: 'nw', label: way(ArrowUpLeft, 'Para cima e para a esquerda') },
]

const LINE_WAYS: ReadonlyArray<SegmentedOption<LineDirection>> = [
  {
    value: 'ne',
    label: (
      <span className="inline-flex items-center gap-1.5">
        <Icon icon={Slash} size="sm" />
        Subindo
      </span>
    ),
  },
  {
    value: 'se',
    label: (
      <span className="inline-flex items-center gap-1.5">
        <Icon icon={Slash} size="sm" className="-scale-x-100" />
        Descendo
      </span>
    ),
  },
]

/* Os itens da página: escolher, ajustar, duplicar e apagar */

export interface ItemsProps {
  page: EditPage
  /** Medidas da página como aparece. */
  size: Size
  selectedId: string | null
  onSelect: (id: string | null) => void
  onAdd: (element: PageElement) => void
  onUpdate: (element: PageElement, group?: string) => void
  onRemove: (id: string) => void
  /** O que foi copiado, para colar nesta página ou em outra. */
  copied: PageElement | null
  onCopy: (element: PageElement) => void
  onPaste: (element: PageElement) => void
  busy: boolean
}

interface ItemFieldsProps extends Pick<ItemsProps, 'size' | 'busy' | 'copied' | 'onCopy' | 'onPaste'> {
  item: PageElement
  onUpdate: (element: PageElement, group?: string) => void
  onRemove: () => void
  onDuplicate: () => void
  /** O texto acabou de entrar: já pronto para escrever. */
  fresh: boolean
}

/** A letra de uma assinatura digitada que já está na página: a imagem é refeita, no mesmo lugar. */
function PlacedSignatureFont({ item, onUpdate }: Pick<ItemFieldsProps, 'item' | 'onUpdate'>) {
  const [failed, setFailed] = useState(false)
  // A letra pode demorar a chegar: vale a última escolhida, na assinatura como ela estiver nessa hora.
  const latest = useRef(item)
  const wanted = useRef<TextFontId | null>(null)
  useLayoutEffect(() => {
    latest.current = item
  })
  useEffect(
    () => () => {
      wanted.current = null
    },
    [],
  )
  const { typed } = item
  if (!typed) return null

  async function pick(font: TextFontId, { text, color }: TypedSignature) {
    wanted.current = font
    const art = await drawTypedSignature(text, color, font)
    if (wanted.current !== font) return
    setFailed(!art)
    if (art) onUpdate(withTypedArt(latest.current, art))
  }

  return (
    <>
      <SignatureFontField text={typed.text} value={typed.font} onChange={(font) => void pick(font, typed)} />
      {failed && (
        <p role="alert" className="text-sm text-danger">
          Não foi possível trocar a letra. Tente novamente.
        </p>
      )}
    </>
  )
}

/** Ajustes do item escolhido; lugar e tamanho também sem arrastar (WCAG 2.5.7). */
function ItemFields({ item, size, busy, copied, onCopy, onPaste, onUpdate, onRemove, onDuplicate, fresh }: ItemFieldsProps) {
  const docked = useDock() !== null
  const area = useRef<HTMLTextAreaElement>(null)
  // Na barra do celular, quem abre Escrever (sozinho, no item novo) dá o foco.
  useEffect(() => {
    if (!fresh || docked || !matchMedia('(pointer: fine)').matches) return
    area.current?.focus()
    area.current?.select()
  }, [fresh, docked])
  const writing = useCallback((element: HTMLTextAreaElement | null) => {
    element?.focus({ preventScroll: true })
    if (fresh) element?.select()
  }, [fresh])

  const set = (changes: object, group?: string) => {
    const next = { ...item, ...changes } as PageElement
    onUpdate(next.kind === 'text' ? fitText(next) : next, group && `${item.id}-${group}`)
  }
  const ratio = item.width / Math.max(1, item.height)
  // Na barra do celular, a cor vem logo no começo, junto de Copiar e Excluir.
  const colorField =
    item.kind === 'text' || item.kind === 'highlight' || item.kind === 'cover' ? (
      <ColorField label="Cor" value={item.color} disabled={busy} onChange={(color) => set({ color }, 'cor')} />
    ) : 'stroke' in item ? (
      <ColorField label="Cor do traço" value={item.stroke} disabled={busy} onChange={(stroke) => set({ stroke }, 'traco')} />
    ) : null

  return (
    <section aria-label="Ajustes do item" className="grid scroll-mt-2 gap-4">
      {(item.kind === 'text' || item.kind === 'note') && (
        <DockOption label="Escrever" autoOpen={fresh}>
          <Field label={item.kind === 'text' ? 'Texto' : 'Comentário'} hint={item.kind === 'text' && replacedHint(item.text)}>
            {(control) => <TextArea {...control} ref={docked ? writing : area} rows={2} value={item.text} disabled={busy} maxLength={2000} onChange={(event) => set({ text: event.currentTarget.value }, 'texto')} />}
          </Field>
        </DockOption>
      )}
      <DockOnly>
        {colorField}
        <CopyPasteChip copied={copied?.id === item.id} disabled={busy} onCopy={() => onCopy(item)} onPaste={() => onPaste(item)} />
        <DockChip label="Excluir" icon={Trash2} danger disabled={busy} onClick={onRemove} />
      </DockOnly>
      {item.kind === 'text' && (
        <>
          <Field label="Letra">{(control) => <Select {...control} options={FAMILIES} value={item.family} disabled={busy} onChange={(family) => set({ family })} />}</Field>
          <Slider label="Tamanho da fonte" min={4} max={120} value={item.size} disabled={busy} formatValue={(value) => `${value} pt`} onChange={(value) => set({ size: value }, 'tamanho')} />
          <Toggle label="Negrito" checked={item.bold} disabled={busy} onChange={(bold) => set({ bold })} />
          <Toggle label="Itálico" checked={item.italic} disabled={busy} onChange={(italic) => set({ italic })} />
        </>
      )}
      <PlacedSignatureFont item={item} onUpdate={onUpdate} />
      <NotInDock>{'stroke' in item ? null : colorField}</NotInDock>
      {'stroke' in item && (
        <>
          <NotInDock>{colorField}</NotInDock>
          <Slider label="Espessura" min={0.5} max={20} step={0.5} value={item.line} disabled={busy} formatValue={points} onChange={(line) => set({ line }, 'espessura')} />
        </>
      )}
      {item.kind === 'arrow' && <SegmentedControl label="Direção" columns={4} options={ARROW_WAYS} value={lineDirection(item)} disabled={busy} onChange={(direction) => set(pointLine(direction))} />}
      {/* Na linha, só a inclinação aparece: a ponta de onde ela sai não muda nada. */}
      {item.kind === 'line' && <SegmentedControl label="Inclinação" options={LINE_WAYS} value={item.up ? 'ne' : 'se'} disabled={busy} onChange={(direction) => set(pointLine(direction))} />}
      {(item.kind === 'rect' || item.kind === 'ellipse') && (
        <>
          <Toggle label="Preencher" checked={item.fill !== null} disabled={busy} onChange={(filled) => set({ fill: filled ? '#ffd5e2' : null })} />
          {item.fill !== null && <ColorField label="Cor do fundo" value={item.fill} disabled={busy} onChange={(fill) => set({ fill }, 'fundo')} />}
        </>
      )}
      {item.kind !== 'note' && item.kind !== 'cover' && (
        <Slider label="Opacidade" min={10} max={100} value={Math.round((item.opacity ?? 1) * 100)} disabled={busy} formatValue={percent} onChange={(value) => set({ opacity: value / 100 }, 'opacidade')} />
      )}
      <Slider label="Posição horizontal" value={share(item.x, size.width)} disabled={busy} formatValue={percent} onChange={(value) => set({ x: (value / 100) * size.width }, 'x')} />
      <Slider label="Posição vertical" value={share(item.y, size.height)} disabled={busy} formatValue={percent} onChange={(value) => set({ y: (value / 100) * size.height }, 'y')} />
      {item.kind !== 'text' && item.kind !== 'note' && keepsRatio(item) && (
        <Slider label="Tamanho" min={1} value={share(item.width, size.width)} disabled={busy} formatValue={percent} onChange={(value) => set({ width: (value / 100) * size.width, height: (value / 100) * size.width / ratio }, 'tamanho')} />
      )}
      {item.kind !== 'text' && item.kind !== 'note' && (!keepsRatio(item) || item.signature) && (
        <>
          <Slider label="Largura" min={1} value={share(item.width, size.width)} disabled={busy} formatValue={percent} onChange={(value) => set({ width: (value / 100) * size.width }, 'largura')} />
          <Slider label="Altura" min={0} value={share(item.height, size.height)} disabled={busy} formatValue={percent} onChange={(value) => set({ height: (value / 100) * size.height }, 'altura')} />
        </>
      )}
      {item.kind === 'cover' && <p className="text-xs text-fg-subtle">A cobertura apenas oculta o conteúdo visualmente: o texto continua no arquivo. Não use para ocultar dados sigilosos.</p>}
      <NotInDock>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={Copy} disabled={busy} onClick={onDuplicate}>
          Duplicar
        </Button>
        <Button size="sm" variant="danger" icon={Trash2} disabled={busy} onClick={onRemove}>
          Excluir
        </Button>
      </div>
      </NotInDock>
    </section>
  )
}

/** A lista do que este grupo pôs na página e os ajustes do escolhido. */
function PageItems({ panel, label, page, size, selectedId, onSelect, onAdd, onUpdate, onRemove, copied, onCopy, onPaste, busy, freshId }: ItemsProps & { panel: ItemPanel; label: string; freshId: string | null }) {
  const settings = useRef<HTMLDivElement>(null)
  const mine = page.elements.filter((element) => panelOf(element) === panel)
  const selected = mine.find((element) => element.id === selectedId)

  // Os ajustes do que acabou de entrar ficam à vista, mesmo com a lista comprida.
  useEffect(() => {
    if (freshId !== null && freshId === selectedId) settings.current?.scrollIntoView({ block: 'start' })
  }, [freshId, selectedId])

  return (
    <>
      <PickList label={label} items={mine.map((element) => ({ id: element.id, name: itemName(element, page.elements) }))} selectedId={selected?.id ?? null} onSelect={onSelect} onRemove={onRemove} />
      {copied && !selected && panelOf(copied) === panel && (
        <DockOnly>
          <DockChip label="Colar" icon={ClipboardPaste} disabled={busy} onClick={() => onPaste(copied)} />
        </DockOnly>
      )}
      {selected && (
        <DockSelection id={selected.id} name={itemName(selected, page.elements)}>
          <div ref={settings} className="scroll-mt-2">
            <ItemFields
              key={selected.id}
              item={selected}
              size={size}
              busy={busy}
              fresh={freshId === selected.id}
              copied={copied}
              onCopy={onCopy}
              onPaste={onPaste}
              onUpdate={onUpdate}
              onRemove={() => onRemove(selected.id)}
              onDuplicate={() => onAdd({ ...selected, id: newEditId('elemento'), x: selected.x + 12, y: selected.y + 12 })}
            />
          </div>
        </DockSelection>
      )}
    </>
  )
}

const TOOL_BUTTON = 'px-2 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent'

/** Inserir: texto, imagem, formas e comentários. */
export function InsertPanel(props: ItemsProps & { freshId: string | null }) {
  const { size, onAdd, busy } = props
  const [error, setError] = useState('')
  const tools: ReadonlyArray<{ kind: NewKind; label: string; icon: LucideIcon }> = [
    { kind: 'text', label: 'Texto', icon: Type },
    { kind: 'rect', label: 'Retângulo', icon: Square },
    { kind: 'ellipse', label: 'Elipse', icon: Circle },
    { kind: 'line', label: 'Linha', icon: Minus },
    { kind: 'arrow', label: 'Seta', icon: ArrowUpRight },
    { kind: 'note', label: 'Comentário', icon: MessageSquare },
  ]

  async function addImage([file]: File[]) {
    if (!file) return
    setError('')
    try {
      const image = await takeImage(file)
      onAdd({ id: newEditId('elemento'), kind: 'image', blob: image.file, ...fittedBox(size, image.width, image.height, 0.4) })
    } catch (failure) {
      setError(problemOf(failure, 'Não foi possível ler esta imagem.'))
    }
  }

  return (
    <div className="grid gap-5">
      <div role="group" aria-label="Adicionar" className="grid grid-cols-2 gap-2">
        {tools.map(({ kind, label, icon }) => (
          <Button key={kind} icon={icon} aria-label={`Adicionar ${label.toLowerCase()}`} disabled={busy} onClick={() => onAdd(newItem(kind, size))} className="px-2">
            {label}
          </Button>
        ))}
        <FilePickerButton icon={ImageIcon} accept={acceptOf(['png', 'jpeg', 'webp'])} multiple={false} disabled={busy} onFiles={(files) => void addImage(files)} aria-label="Adicionar imagem" className="px-2">
          Imagem
        </FilePickerButton>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <PageItems {...props} panel="inserir" label="Itens desta página" />
      <p className="text-xs text-fg-subtle">O que você coloca entra por cima da página. O texto que já existe no PDF não é reescrito: para isso, converta para Word, em Converter PDF.</p>
    </div>
  )
}

/** Marcar: destacar, desenhar e cobrir. */
export function MarkPanel(props: ItemsProps & { freshId: string | null; drawing: boolean; onDrawing: (drawing: boolean) => void; pen: Pen; onPen: (pen: Pen) => void }) {
  const { size, onAdd, busy, drawing, onDrawing, pen, onPen } = props
  const add = (kind: NewKind) => {
    onDrawing(false)
    onAdd(newItem(kind, size))
  }
  return (
    <div className="grid gap-5">
      <div role="group" aria-label="Adicionar" className="grid grid-cols-2 gap-2">
        <Button icon={Highlighter} aria-label="Adicionar destaque" disabled={busy} onClick={() => add('highlight')} className="px-2">
          Destaque
        </Button>
        <Button icon={SquareDashed} aria-label="Adicionar cobertura" disabled={busy} onClick={() => add('cover')} className="px-2">
          Cobertura
        </Button>
        <Button icon={Pencil} aria-pressed={drawing} disabled={busy} onClick={() => onDrawing(!drawing)} className={TOOL_BUTTON}>
          Desenhar
        </Button>
      </div>
      {drawing && (
        <section aria-label="Caneta" className="grid gap-4">
          <p className="text-caption font-normal text-fg-subtle">Arraste sobre a página para desenhar.</p>
          <ColorField label="Cor da caneta" value={pen.color} onChange={(color) => onPen({ ...pen, color })} />
          <Slider label="Espessura da caneta" min={0.5} max={20} step={0.5} value={pen.line} formatValue={points} onChange={(line) => onPen({ ...pen, line })} />
        </section>
      )}
      <PageItems {...props} panel="marcar" label="Marcas desta página" />
    </div>
  )
}

/** A assinatura na página: 4× as medidas da área de desenhar, sem passar de 30% da página. */
function signatureItem(signature: Signature, page: Size): PageElement {
  const box = fittedBox(page, signature.width * 4, signature.height * 4, 0.3)
  const id = newEditId('elemento')
  return signature.kind === 'image' ? { id, kind: 'image', blob: signature.blob, ...box, signature: true, ...(signature.typed && { typed: signature.typed }) } : { id, kind: 'ink', stroke: signature.color, line: 1.6, points: signature.points, ...box, signature: true }
}

/** Assinar: desenhar, digitar ou usar uma imagem, e pôr na página. */
export function SignPanel(props: ItemsProps & { freshId: string | null }) {
  const { size, onAdd, busy } = props
  return (
    <div className="grid gap-5">
      <SignaturePad disabled={busy} onDone={(signature) => onAdd(signatureItem(signature, size))} />
      <PageItems {...props} panel="assinar" label="Assinaturas desta página" />
    </div>
  )
}

/* Formulário */

export type FormState = { status: 'loading' } | { status: 'none' } | { status: 'failed' } | { status: 'ready'; fields: readonly FormField[] }

/** Avisa enquanto a pessoa digita: a página mostra a letra, mas as fontes do PDF não a têm, e ela sairia como "?". */
const replacedHint = (text: string) => toWinAnsi(text).replaced > 0 && <span className="text-warning">Alguns caracteres não existem nas fontes do PDF e serão substituídos por &quot;?&quot;.</span>

/** As respostas de uma lista que aceita várias: um botão de ligar para cada uma. */
function ManyControl({ field, value, disabled, onChange }: { field: FormField; value: string; disabled: boolean; onChange: (value: string) => void }) {
  const heading = useId()
  const chosen = new Set(value.split('\n'))
  const options = field.options ?? []
  return (
    <DockFolder title={field.name} icon={ListChecks}>
      <div role="group" aria-labelledby={heading} className="grid gap-1">
        <p id={heading} className="text-sm font-medium text-fg">
          {labelOf(field)}
        </p>
        {options.map((option) => (
          <Toggle key={option} label={option} checked={chosen.has(option)} disabled={disabled} onChange={(checked) => onChange(options.filter((other) => (other === option ? checked : chosen.has(other))).join('\n'))} />
        ))}
      </div>
    </DockFolder>
  )
}

const labelOf = (field: FormField) => (field.required ? `${field.name} (obrigatório)` : field.name)

function FieldControl({ field, value, disabled, onChange }: { field: FormField; value: string; disabled: boolean; onChange: (value: string) => void }) {
  if (field.kind === 'check') return <Toggle label={field.name} checked={value !== ''} disabled={disabled} onChange={(checked) => onChange(checked ? 'sim' : '')} />
  if (field.many) return <ManyControl field={field} value={value} disabled={disabled} onChange={onChange} />
  return (
    <Field label={labelOf(field)} hint={field.kind === 'text' && replacedHint(value)}>
      {(control) =>
        field.kind === 'choice' || field.kind === 'list' ? (
          <Select {...control} options={[{ value: '', label: 'Nenhum' }, ...(field.options ?? []).map((option) => ({ value: option, label: option }))]} value={value} disabled={disabled} onChange={onChange} />
        ) : field.multiline ? (
          <TextArea {...control} value={value} maxLength={field.maxLength} disabled={disabled} onChange={(event) => onChange(event.currentTarget.value)} />
        ) : (
          <Input {...control} value={value} maxLength={field.maxLength} disabled={disabled} autoComplete="off" onChange={(event) => onChange(event.currentTarget.value)} />
        )
      }
    </Field>
  )
}

/** Formulário: os campos do PDF, com as respostas; travar faz deles texto fixo. */
export function FormPanel({ state, form, onChange, busy }: { state: FormState; form: FormEdit; onChange: (form: FormEdit, group?: string) => void; busy: boolean }) {
  if (state.status === 'loading') return <BusyNote>Lendo os campos do formulário…</BusyNote>
  if (state.status === 'failed') return <p className="text-secondary text-fg-muted">Não foi possível ler os campos deste formulário.</p>
  if (state.status === 'none') return <p className="text-secondary text-fg-muted">Este PDF não tem campos de formulário. Para escrever por cima da página, use Inserir.</p>
  return (
    <div className="grid gap-5">
      <section aria-label="Campos do formulário" className="grid gap-4">
        {state.fields.map((field) => (
          <FieldControl key={field.name} field={field} value={form.values[field.name] ?? field.value} disabled={busy} onChange={(value) => onChange({ ...form, values: { ...form.values, [field.name]: value } }, `campo-${field.name}`)} />
        ))}
      </section>
      <Toggle label="Bloquear as respostas" hint="Os campos são convertidos em texto fixo e não poderão mais ser alterados." checked={form.flatten} disabled={busy} onChange={(flatten) => onChange({ ...form, flatten })} />
    </div>
  )
}

/* Páginas */

interface PagesPanelProps {
  count: number
  /** Posição da página à mostra, a partir de 0. */
  index: number
  onTurn: (degrees: number) => void
  onTurnAll: (degrees: number) => void
  onMove: (to: number) => void
  onDuplicate: () => void
  onBlank: () => void
  onRemove: () => void
  busy: boolean
}

/** Páginas: girar, mudar de lugar, duplicar, excluir e pôr página em branco (a que está à mostra). */
export function PagesPanel({ count, index, onTurn, onTurnAll, onMove, onDuplicate, onBlank, onRemove, busy }: PagesPanelProps) {
  const heading = useId()
  return (
    <div className="grid gap-5">
      <section aria-labelledby={heading} className="grid gap-3">
        <h3 id={heading} className="text-label font-semibold text-fg tabular-nums">{`Página ${index + 1} de ${count}`}</h3>
        {/* Em pares (girar, mover, duplicar e página nova), como o Girar e espelhar do Editar imagem: na folha, os nomes cabem na
            metade desde 360 px; no painel do computador (340 px), não, e ficam um embaixo do outro. */}
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
          <Button icon={RotateCcw} disabled={busy} onClick={() => onTurn(-90)} className="px-2">
            Girar à esquerda
          </Button>
          <Button icon={RotateCw} disabled={busy} onClick={() => onTurn(90)} className="px-2">
            Girar à direita
          </Button>
          <Button icon={ChevronLeft} disabled={busy || index === 0} onClick={() => onMove(index - 1)} className="px-2">
            Para trás
          </Button>
          <Button icon={ChevronRight} disabled={busy || index === count - 1} onClick={() => onMove(index + 1)} className="px-2">
            Para a frente
          </Button>
          <Button icon={Copy} disabled={busy} onClick={onDuplicate} className="px-2">
            Duplicar
          </Button>
          <Button icon={FilePlus2} disabled={busy} onClick={onBlank} className="px-2">
            Nova página
          </Button>
          <Button variant="danger" icon={Trash2} disabled={busy || count === 1} onClick={onRemove} className="col-span-full">
            Excluir a página
          </Button>
        </div>
      </section>
      <section aria-label="Todas as páginas" className="grid gap-3">
        <h3 className="text-label font-semibold text-fg">Todas as páginas</h3>
        <div className="grid gap-2">
          <Button icon={RotateCcw} disabled={busy} onClick={() => onTurnAll(-90)} className="px-2">
            Girar todas à esquerda
          </Button>
          <Button icon={RotateCw} disabled={busy} onClick={() => onTurnAll(90)} className="px-2">
            Girar todas à direita
          </Button>
        </div>
      </section>
      <p className="text-xs text-fg-subtle">
        Toque em uma miniatura abaixo para exibir a página.<span className="max-lg:hidden"> Arraste uma miniatura com o mouse para alterar a ordem.</span> Os itens adicionados à página são movidos junto com ela.
      </p>
    </div>
  )
}

/* Em todas as páginas: numeração, cabeçalho e rodapé, marca d'água */

const PAGES_FIELD = { type: 'text', key: 'pages', label: 'Páginas', placeholder: 'Todas', hint: 'Deixe em branco para todas, ou informe como 2-, 1-3, 5.' } as const

function lookFields<O extends NumbersChoice | HeaderChoice>(): FieldSpec<O>[] {
  const on = (options: O) => options.on
  return [
    { type: 'select', key: 'family' as Extract<keyof O, string>, label: 'Fonte', options: FAMILIES, when: on },
    { type: 'number', key: 'size' as Extract<keyof O, string>, label: 'Tamanho', min: 6, max: 72, unit: 'pt', when: on },
    { type: 'number', key: 'margin' as Extract<keyof O, string>, label: 'Distância da borda', min: 0, max: 200, unit: 'pt', when: on },
    { type: 'color', key: 'color' as Extract<keyof O, string>, label: 'Cor', when: on },
    { ...PAGES_FIELD, key: 'pages' as Extract<keyof O, string>, when: on },
  ]
}

const numberFields = (total: number): readonly FieldSpec<NumbersChoice>[] => [
  { type: 'toggle', key: 'on', label: 'Numerar as páginas' },
  {
    type: 'select',
    key: 'style',
    label: 'Formato',
    options: [
      { value: 'n', label: '1' },
      { value: 'n-total', label: '1 de 10' },
      { value: 'page-n', label: 'Página 1' },
      { value: 'page-n-total', label: 'Página 1 de 10' },
      { value: 'dash', label: '– 1 –' },
      { value: 'custom', label: 'Personalizado' },
    ],
    when: ({ on }) => on,
  },
  {
    type: 'text',
    key: 'format',
    label: 'Texto da numeração',
    maxLength: 80,
    hint: 'Use {pagina} no lugar do número e {total} no lugar do total.',
    error: ({ format }) => (format.includes('{pagina}') ? null : 'Inclua {pagina} no texto, no lugar do número.'),
    when: ({ on, style }) => on && style === 'custom',
  },
  {
    type: 'segmented',
    key: 'vertical',
    label: 'Altura',
    options: [
      { value: 'top', label: 'No topo' },
      { value: 'bottom', label: 'No rodapé' },
    ],
    when: ({ on }) => on,
  },
  {
    type: 'segmented',
    key: 'horizontal',
    label: 'Lado',
    columns: 3,
    options: [
      { value: 'left', label: 'Esquerda' },
      { value: 'center', label: 'Centro' },
      { value: 'right', label: 'Direita' },
    ],
    when: ({ on }) => on,
  },
  { type: 'toggle', key: 'skipFirst', label: 'Não numerar a primeira página', when: ({ on }) => on && total > 1 },
  { type: 'number', key: 'from', label: 'Numerar a partir da página', min: 1, max: Math.max(1, total), when: ({ on }) => on && total > 1 },
  { type: 'number', key: 'start', label: 'Primeiro número', min: 0, max: 9999, hint: (options) => numbersHint(options, total), when: ({ on }) => on },
  ...lookFields<NumbersChoice>(),
  { type: 'toggle', key: 'bold', label: 'Negrito', when: ({ on }) => on },
  { type: 'toggle', key: 'avoid', label: 'Não cobrir o conteúdo', hint: 'Onde houver algo no lugar do número, ele fica mais perto ou mais longe da borda.', when: ({ on }) => on },
]

const HEADER_FIELDS: readonly FieldSpec<HeaderChoice>[] = [
  { type: 'toggle', key: 'on', label: 'Adicionar cabeçalho e rodapé' },
  { type: 'note', text: 'Use {pagina}, {total}, {data} e {arquivo} no texto: cada página exibe o próprio valor.', when: ({ on }) => on },
  ...HEADER_PLACES.map(([key, , , label]): FieldSpec<HeaderChoice> => ({ type: 'text', key, label, maxLength: 200, when: ({ on }) => on })),
  { type: 'toggle', key: 'bold', label: 'Negrito', when: ({ on }) => on },
  ...lookFields<HeaderChoice>(),
]

const WATERMARK_FIELDS: readonly FieldSpec<WatermarkChoice>[] = [
  { type: 'toggle', key: 'on', label: 'Adicionar marca-d’água' },
  {
    type: 'segmented',
    key: 'kind',
    label: 'Marca',
    options: [
      { value: 'text', label: 'Texto' },
      { value: 'image', label: 'Imagem' },
    ],
    when: ({ on }) => on,
  },
  { type: 'text', key: 'text', label: 'Texto da marca', maxLength: 80, when: ({ on, kind }) => on && kind === 'text' },
  { type: 'select', key: 'family', label: 'Fonte da marca', options: FAMILIES, when: ({ on, kind }) => on && kind === 'text' },
  { type: 'toggle', key: 'bold', label: 'Marca em negrito', when: ({ on, kind }) => on && kind === 'text' },
  { type: 'color', key: 'color', label: 'Cor da marca', when: ({ on, kind }) => on && kind === 'text' },
  { type: 'file', key: 'image', label: 'Imagem da marca', kinds: ['png', 'jpeg', 'webp'], button: 'Escolher imagem', hint: 'Prefira PNG com fundo transparente.', when: ({ on, kind }) => on && kind === 'image' },
  { type: 'slider', key: 'opacity', label: 'Opacidade', min: 5, max: 100, format: percent, when: ({ on }) => on },
  { type: 'note', text: 'Com esta opacidade, a marca pode dificultar a leitura. Reduza a opacidade ou coloque a marca atrás do conteúdo.', when: ({ on, opacity, behind }) => on && !behind && opacity > 60 },
  { type: 'slider', key: 'scale', label: 'Tamanho da marca', min: 5, max: 100, format: (value) => `${value}% da largura`, when: ({ on }) => on },
  { type: 'slider', key: 'rotation', label: 'Inclinação', min: -90, max: 90, step: 5, format: (value) => `${value}°`, when: ({ on }) => on },
  {
    type: 'segmented',
    key: 'layout',
    label: 'Repetição',
    options: [
      { value: 'single', label: 'Uma vez' },
      { value: 'tile', label: 'Em toda a página' },
    ],
    when: ({ on }) => on,
  },
  {
    type: 'select',
    key: 'place',
    label: 'Lugar',
    when: ({ on, layout }) => on && layout === 'single',
    options: [
      { value: 'middle-center', label: 'No centro' },
      { value: 'top-left', label: 'Superior, à esquerda' },
      { value: 'top-center', label: 'Superior, no centro' },
      { value: 'top-right', label: 'Superior, à direita' },
      { value: 'middle-left', label: 'Centro, à esquerda' },
      { value: 'middle-right', label: 'Centro, à direita' },
      { value: 'bottom-left', label: 'Inferior, à esquerda' },
      { value: 'bottom-center', label: 'Inferior, no centro' },
      { value: 'bottom-right', label: 'Inferior, à direita' },
    ],
  },
  { type: 'toggle', key: 'behind', label: 'Atrás do conteúdo', hint: 'Em páginas escaneadas ou com fundo colorido, a marca pode ficar oculta.', when: ({ on }) => on },
  { ...PAGES_FIELD, key: 'pages', when: ({ on }) => on },
]

type StampKey = keyof StampChoices

interface StampsPanelProps {
  stamps: StampChoices
  onChange: (stamps: StampChoices, group?: string) => void
  busy: boolean
  /** Páginas do resultado. */
  total: number
  /** O que a busca de lugar livre para o número achou. */
  free: FreeMargins
  /** Só uma das marcas (Numerar páginas, Adicionar marca-d'água): ela já está ligada, e o botão de ligar não aparece. */
  only?: StampKey
}

const SECTIONS: ReadonlyArray<{ key: StampKey; title: string }> = [
  { key: 'numbers', title: 'Números nas páginas' },
  { key: 'header', title: 'Cabeçalho e rodapé' },
  { key: 'watermark', title: 'Marca-d’água' },
]

/** Sem o botão de ligar, quando a tela é só daquela marca. */
const without = <O extends { on: boolean }>(fields: readonly FieldSpec<O>[], alone: boolean) => (alone ? fields.filter((field) => field.type === 'note' || field.key !== 'on') : fields)

/** O que a numeração precisou mudar para não cobrir o conteúdo. */
function FreeNote({ free: { margins, blocked } }: { free: FreeMargins }) {
  const moved = Object.keys(margins).length
  if (moved === 0 && blocked.length === 0) return null
  return (
    <DockOption label="Aviso" icon={blocked.length > 0 ? TriangleAlert : Info} autoOpen={blocked.length > 0}>
      <Alert variant={blocked.length > 0 ? 'warning' : 'info'} title={blocked.length > 0 ? 'Falta espaço para o número' : 'Número ajustado'}>
        {blocked.length > 0
          ? `${blocked.length === 1 ? 'Na' : 'Nas'} ${positionsText(blocked)} não há espaço livre nesta posição, e o número fica sobre o conteúdo. Escolha outra posição ou um tamanho menor.`
          : `${moved === 1 ? 'Em 1 página' : `Em ${moved} páginas`}, a distância da borda mudou para não cobrir o conteúdo.`}
      </Alert>
    </DockOption>
  )
}

/** Em todas as páginas: o que se repete em cada página, visto na prévia. */
export function StampsPanel({ stamps, onChange, busy, total, free, only }: StampsPanelProps) {
  const change = <K extends StampKey>(key: K, changes: Partial<StampChoices[K]>) => onChange({ ...stamps, [key]: { ...stamps[key], ...changes } }, `${key}-${Object.keys(changes).join()}`)
  return (
    <div className="grid gap-6">
      {SECTIONS.filter(({ key }) => only === undefined || key === only).map(({ key, title }) => {
        const section = (
        <section key={key} aria-label={title} className="grid gap-4">
          {only === undefined && <h3 className="text-label font-semibold text-fg">{title}</h3>}
          {key === 'numbers' && stamps.numbers.on && stamps.numbers.avoid && <FreeNote free={free} />}
          {key === 'numbers' && <OptionFields fields={without(numberFields(total), only !== undefined)} options={stamps.numbers} disabled={busy} onChange={(changes) => change('numbers', changes)} />}
          {key === 'header' && <OptionFields fields={HEADER_FIELDS} options={stamps.header} disabled={busy} onChange={(changes) => change('header', changes)} />}
          {key === 'watermark' && <OptionFields fields={without(WATERMARK_FIELDS, only !== undefined)} options={stamps.watermark} disabled={busy} onChange={(changes) => change('watermark', changes)} />}
        </section>
        )
        return only === undefined ? (
          <DockFolder key={key} title={title}>
            {section}
          </DockFolder>
        ) : (
          section
        )
      })}
    </div>
  )
}
