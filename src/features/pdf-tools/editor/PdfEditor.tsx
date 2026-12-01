import { ArrowUpRight, ChevronLeft, ChevronRight, Circle, Copy, Highlighter, Image as ImageIcon, MessageSquare, Minus, MousePointer2, Pencil, Redo2, Signature as SignatureIcon, Square, SquareDashed, Trash2, Type, Undo2, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Button, IconButton } from '../../../components/ui/Button'
import { ColorField } from '../../../components/ui/ColorField'
import { cx } from '../../../components/ui/cx'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { TextArea } from '../../../components/ui/TextArea'
import { Toggle } from '../../../components/ui/Toggle'
import { acceptOf } from '../../../core/file-kind'
import { LINE_HEIGHT, textHeight, textLines, type FontFamily, type PdfElement } from '../../../core/pdf/elements'
import type { PdfInfo } from '../common'
import { BrokenPage } from '../../kit/PdfPreview'
import { usePdfPages } from '../../kit/usePdfPages'
import { useEditHistory } from '../../editor/useEditHistory'
import { newElementId, resizeElement, type Handle } from './editor-state'
import { SignatureDialog, type Signature } from './SignatureDialog'

export type EditorTool = 'select' | 'text' | 'image' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'highlight' | 'cover' | 'ink' | 'note' | 'signature'

interface ToolInfo {
  icon: LucideIcon
  label: string
}

const TOOLS: Record<EditorTool, ToolInfo> = {
  select: { icon: MousePointer2, label: 'Selecionar' },
  text: { icon: Type, label: 'Texto' },
  signature: { icon: SignatureIcon, label: 'Assinatura' },
  image: { icon: ImageIcon, label: 'Imagem' },
  highlight: { icon: Highlighter, label: 'Destacar' },
  ink: { icon: Pencil, label: 'Desenhar' },
  rect: { icon: Square, label: 'Retângulo' },
  ellipse: { icon: Circle, label: 'Elipse' },
  line: { icon: Minus, label: 'Linha' },
  arrow: { icon: ArrowUpRight, label: 'Seta' },
  note: { icon: MessageSquare, label: 'Comentário' },
  cover: { icon: SquareDashed, label: 'Cobrir' },
}

const CSS_FONTS: Record<FontFamily, string> = { sans: 'Helvetica, Arial, sans-serif', serif: '"Times New Roman", Times, serif', mono: '"Courier New", Courier, monospace' }

const HANDLES: readonly Handle[] = ['nw', 'ne', 'sw', 'se']
const HANDLE_PLACE: Record<Handle, string> = { nw: '-top-2 -left-2 cursor-nwse-resize', ne: '-top-2 -right-2 cursor-nesw-resize', sw: '-bottom-2 -left-2 cursor-nesw-resize', se: '-right-2 -bottom-2 cursor-nwse-resize' }

const PAGE_SIDE = 1600
const MIN_DRAG = 4

const measure = document.createElement('canvas').getContext('2d')

/** Largura do texto com a mesma letra do arquivo (Helvetica tem as medidas da Arial; Times e Courier, idem). */
function textWidth(element: Extract<PdfElement, { kind: 'text' }>): number {
  if (!measure) return element.text.length * element.size * 0.5
  measure.font = `${element.italic ? 'italic ' : ''}${element.bold ? '700 ' : ''}${element.size}px ${CSS_FONTS[element.family]}`
  return Math.max(10, ...textLines(element.text).map((line) => measure.measureText(line).width))
}

const fitText = (element: Extract<PdfElement, { kind: 'text' }>): PdfElement => ({ ...element, width: textWidth(element) + 2, height: textHeight(element.text, element.size) })

interface PdfEditorProps {
  file: File
  info: PdfInfo
  elements: readonly PdfElement[]
  onChange: (elements: readonly PdfElement[]) => void
  busy: boolean
  tools: readonly EditorTool[]
}

type Gesture =
  | { kind: 'move'; id: string; startX: number; startY: number; origin: PdfElement }
  | { kind: 'resize'; id: string; handle: Handle; startX: number; startY: number; origin: PdfElement }
  | { kind: 'draw'; tool: EditorTool; startX: number; startY: number }
  | { kind: 'ink' }

/** Endereços temporários das imagens postas na página. */
function useBlobUrls(elements: readonly PdfElement[]): ReadonlyMap<Blob, string> {
  const [urls, setUrls] = useState<ReadonlyMap<Blob, string>>(new Map())
  const held = useRef(new Map<Blob, string>())
  useEffect(() => {
    const blobs = elements.flatMap((element) => (element.kind === 'image' ? [element.blob] : []))
    let changed = false
    for (const blob of blobs) {
      if (held.current.has(blob)) continue
      held.current.set(blob, URL.createObjectURL(blob))
      changed = true
    }
    if (changed) setUrls(new Map(held.current))
  }, [elements])
  useEffect(() => {
    const map = held.current
    return () => {
      for (const url of map.values()) URL.revokeObjectURL(url)
      map.clear()
    }
  }, [])
  return urls
}

function Shape({ element, urls }: { element: PdfElement; urls: ReadonlyMap<Blob, string> }) {
  const opacity = element.opacity ?? 1
  switch (element.kind) {
    case 'image': {
      const url = urls.get(element.blob)
      return url ? <img src={url} alt="" draggable={false} className="size-full" style={{ opacity }} /> : null
    }
    case 'highlight':
      return <div className="size-full mix-blend-multiply" style={{ backgroundColor: element.color, opacity }} />
    case 'cover':
      return <div className="size-full" style={{ backgroundColor: element.color }} />
    case 'note':
      return (
        <span className="grid size-full place-items-center rounded-sm bg-warning text-bg">
          <Icon icon={MessageSquare} size="sm" />
        </span>
      )
    case 'text':
      return null
    default: {
      const { width, height } = element
      const common = { fill: 'none', stroke: element.stroke, strokeWidth: element.line, opacity, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
      return (
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="size-full overflow-visible">
          {element.kind === 'rect' && <rect width={width} height={height} {...common} fill={element.fill ?? 'none'} />}
          {element.kind === 'ellipse' && <ellipse cx={width / 2} cy={height / 2} rx={width / 2} ry={height / 2} {...common} fill={element.fill ?? 'none'} />}
          {(element.kind === 'line' || element.kind === 'arrow') && <LinePath element={element} common={common} />}
          {element.kind === 'ink' && element.points.map((stroke, index) => <polyline key={index} points={stroke.map(([x, y]) => `${x * width},${y * height}`).join(' ')} {...common} />)}
        </svg>
      )
    }
  }
}

function LinePath({ element, common }: { element: Extract<PdfElement, { kind: 'line' | 'arrow' }>; common: object }) {
  const left = [0, element.up ? element.height : 0] as const
  const right = [element.width, element.up ? 0 : element.height] as const
  const [from, to] = element.flip ? [right, left] : [left, right]
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0])
  const head = Math.max(8, element.line * 4)
  const wing = (side: number) => `M${to[0]},${to[1]} L${to[0] + Math.cos(angle + Math.PI + side * 0.45) * head},${to[1] + Math.sin(angle + Math.PI + side * 0.45) * head}`
  return <path d={`M${from[0]},${from[1]} L${to[0]},${to[1]} ${element.kind === 'arrow' ? `${wing(-1)} ${wing(1)}` : ''}`} {...common} />
}

const describe = (element: PdfElement) => (element.kind === 'text' ? `Texto: ${element.text.slice(0, 40)}` : element.kind === 'note' ? 'Comentário' : TOOLS[element.kind].label)

/**
 * Editor sobre as páginas do PDF: uma página por vez, com os elementos no lugar exato em que vão para o arquivo.
 * Mouse, toque e teclado (setas movem, Delete apaga, Ctrl+Z desfaz).
 */
export function PdfEditor({ file, info, elements, onChange, busy, tools }: PdfEditorProps) {
  const { urls: pageUrls, request, broken } = usePdfPages(file, PAGE_SIDE)
  const [page, setPage] = useState(0)
  const [tool, setTool] = useState<EditorTool>('select')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [signing, setSigning] = useState(false)
  const [ink, setInk] = useState<Array<readonly [number, number]>>([])
  const [draft, setDraft] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const [scale, setScale] = useState(1)
  const surface = useRef<HTMLDivElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const hintId = useId()
  const history = useEditHistory(elements, onChange)
  const blobUrls = useBlobUrls(elements)
  const box = info.pages[page] ?? { width: 595, height: 842, rotation: 0 }
  const selected = elements.find((element) => element.id === selectedId)
  const url = pageUrls.get(page + 1)

  useEffect(() => {
    request(page + 1)
  }, [page, request, info])

  // Pontos → pixels da tela: a folha ocupa a largura disponível.
  useEffect(() => {
    const element = surface.current
    if (!element) return
    const observer = new ResizeObserver(() => setScale(element.clientWidth / box.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [box.width])

  const add = (element: PdfElement) => {
    history.change((current) => [...current, element])
    history.endGroup()
    setSelectedId(element.id)
    setTool('select')
  }
  const update = (id: string, changes: Partial<PdfElement>, step?: string) =>
    history.change(
      (current) => current.map((element) => {
        if (element.id !== id) return element
        const next = { ...element, ...changes } as PdfElement
        return next.kind === 'text' ? fitText(next) : next
      }),
      step,
    )
  const remove = (id: string) => {
    history.change((current) => current.filter((element) => element.id !== id))
    setSelectedId(null)
  }

  function toPoint(event: PointerEvent): [number, number] {
    const rect = surface.current?.getBoundingClientRect()
    if (!rect) return [0, 0]
    return [((event.clientX - rect.left) / rect.width) * box.width, ((event.clientY - rect.top) / rect.height) * box.height]
  }

  function place(kind: EditorTool, x: number, y: number, width: number, height: number, from: readonly [number, number], to: readonly [number, number]) {
    const base = { id: newElementId(), page, x, y, width, height }
    switch (kind) {
      case 'text':
        add(fitText({ ...base, kind: 'text', text: 'Texto', size: 14, color: '#000000', family: 'sans', bold: false, italic: false }))
        break
      case 'rect':
      case 'ellipse':
        add({ ...base, kind, stroke: '#d62466', fill: null, line: 2 })
        break
      case 'line':
      case 'arrow':
        add({ ...base, kind, stroke: '#d62466', line: 2, flip: to[0] < from[0], up: (to[1] < from[1]) !== (to[0] < from[0]) })
        break
      case 'highlight':
        add({ ...base, kind, color: '#ffe14d', opacity: 0.6 })
        break
      case 'cover':
        add({ ...base, kind, color: '#ffffff' })
        break
      case 'note':
        add({ ...base, width: 20, height: 20, kind, text: '' })
        break
      default:
        break
    }
  }

  function handleDown(event: PointerEvent<HTMLDivElement>) {
    if (busy || event.button !== 0) return
    const [x, y] = toPoint(event)
    if (tool === 'select' || tool === 'image' || tool === 'signature') {
      setSelectedId(null)
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    if (tool === 'ink') {
      gesture.current = { kind: 'ink' }
      setInk([[x, y]])
      return
    }
    gesture.current = { kind: 'draw', tool, startX: x, startY: y }
  }

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current
    if (!current) return
    const [x, y] = toPoint(event)
    if (current.kind === 'ink') setInk((points) => [...points, [x, y]])
    else if (current.kind === 'draw') setDraft({ x: Math.min(x, current.startX), y: Math.min(y, current.startY), width: Math.abs(x - current.startX), height: Math.abs(y - current.startY) })
    else if (current.kind === 'move') update(current.id, { x: current.origin.x + x - current.startX, y: current.origin.y + y - current.startY }, `move-${current.id}`)
    else {
      const resized = resizeElement(current.origin, current.handle, x - current.startX, y - current.startY, current.origin.kind === 'image' || current.origin.kind === 'ink')
      const changes = resized.kind === 'text' ? { x: resized.x, y: resized.y, size: Math.max(4, Math.round(((current.origin as { size: number }).size * resized.height) / current.origin.height)) } : resized
      update(current.id, changes, `resize-${current.id}`)
    }
  }

  function handleUp(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current
    gesture.current = null
    if (!current) return
    const [x, y] = toPoint(event)
    if (current.kind === 'ink') {
      const xs = ink.map(([px]) => px)
      const ys = ink.map(([, py]) => py)
      const area = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(1, Math.max(...xs) - Math.min(...xs)), height: Math.max(1, Math.max(...ys) - Math.min(...ys)) }
      if (ink.length > 1) {
        history.change((current) => [...current, { id: newElementId(), page, ...area, kind: 'ink', stroke: '#d62466', line: 2, points: [ink.map(([px, py]) => [(px - area.x) / area.width, (py - area.y) / area.height] as const)] }])
        history.endGroup()
      }
      setInk([])
    } else if (current.kind === 'draw') {
      const size = draft
      setDraft(null)
      const clicked = !size || (size.width < MIN_DRAG && size.height < MIN_DRAG)
      if (clicked) place(current.tool, x, y, current.tool === 'highlight' ? 120 : 100, current.tool === 'highlight' ? 16 : current.tool === 'line' || current.tool === 'arrow' ? 1 : 60, [x, y], [x + 100, y + 60])
      else place(current.tool, size.x, size.y, Math.max(1, size.width), Math.max(1, size.height), [current.startX, current.startY], [x, y])
    }
    history.endGroup()
  }

  function startMove(event: PointerEvent, element: PdfElement, handle?: Handle) {
    if (busy || tool !== 'select' || event.button !== 0) return
    event.stopPropagation()
    surface.current?.setPointerCapture(event.pointerId)
    setSelectedId(element.id)
    const [startX, startY] = toPoint(event)
    gesture.current = handle ? { kind: 'resize', id: element.id, handle, startX, startY, origin: element } : { kind: 'move', id: element.id, startX, startY, origin: element }
  }

  function handleKey(event: KeyboardEvent, element: PdfElement) {
    const step = event.shiftKey ? 10 : 1
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const move = moves[event.key]
    if (move) {
      event.preventDefault()
      update(element.id, { x: element.x + move[0], y: element.y + move[1] }, `keys-${element.id}`)
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      remove(element.id)
    }
  }

  function handleShortcuts(event: KeyboardEvent) {
    if (!(event.ctrlKey || event.metaKey) || (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(event.target.tagName))) return
    const key = event.key.toLowerCase()
    if (key === 'z' && !event.shiftKey) {
      event.preventDefault()
      history.undo()
    } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
      event.preventDefault()
      history.redo()
    }
  }

  async function addImage(blob: Blob) {
    const bitmap = await createImageBitmap(blob)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    placeCentered(size.width, size.height, 0.4, (base) => ({ ...base, kind: 'image', blob }))
  }

  function placeCentered(width: number, height: number, share: number, make: (base: { id: string; page: number; x: number; y: number; width: number; height: number }) => PdfElement) {
    const factor = Math.min((box.width * share) / width, (box.height * share) / height, 1)
    const w = width * factor
    const h = height * factor
    add(make({ id: newElementId(), page, x: (box.width - w) / 2, y: (box.height - h) / 2, width: w, height: h }))
  }

  function addSignature(signature: Signature) {
    setSigning(false)
    placeCentered(signature.width * 4, signature.height * 4, 0.3, (base) => (signature.kind === 'image' ? { ...base, kind: 'image', blob: signature.blob } : { ...base, kind: 'ink', stroke: signature.color, line: 1.6, points: signature.points }))
  }

  function choose(next: EditorTool) {
    if (next === 'image') imageInput.current?.click()
    else if (next === 'signature') setSigning(true)
    else setTool(next)
    if (next !== 'select') setSelectedId(null)
  }

  const here = elements.filter((element) => element.page === page)

  return (
    // Atalhos do editor inteiro; cada elemento tem os seus.
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className="grid gap-3" onKeyDown={handleShortcuts}>
      <div role="toolbar" aria-label="Ferramentas do editor" className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface-1 p-1">
        {tools.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === tool}
            disabled={busy}
            onClick={() => choose(id)}
            className={cx('pressable flex h-11 items-center gap-2 rounded-md px-3 text-sm font-medium disabled:opacity-40', id === tool ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-2 hover:text-fg')}
          >
            <Icon icon={TOOLS[id].icon} size="sm" />
            {TOOLS[id].label}
          </button>
        ))}
        <span className="ml-auto flex">
          <IconButton icon={Undo2} label="Desfazer" tooltipAlign="end" disabled={busy || !history.canUndo} onClick={history.undo} />
          <IconButton icon={Redo2} label="Refazer" tooltipAlign="end" disabled={busy || !history.canRedo} onClick={history.redo} />
        </span>
      </div>
      <input
        ref={imageInput}
        type="file"
        hidden
        accept={acceptOf(['png', 'jpeg', 'webp'])}
        onChange={(event) => {
          const [chosen] = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (chosen) void addImage(chosen).catch((error: unknown) => import.meta.env.DEV && console.warn(error))
        }}
      />

      {selected && <Properties element={selected} busy={busy} onChange={(changes, step) => update(selected.id, changes, step)} onRemove={() => remove(selected.id)} onDuplicate={() => add({ ...selected, id: newElementId(), x: selected.x + 12, y: selected.y + 12 })} />}

      <div className="max-h-[75dvh] overflow-auto rounded-lg border border-border bg-bg p-2 sm:p-4">
        {/* Desenhar com o ponteiro; pelo teclado, os elementos são postos e movidos pelos botões e setas. */}
        <div
          ref={surface}
          role="group"
          aria-label={`Página ${page + 1}`}
          aria-describedby={hintId}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className={cx('relative mx-auto w-full max-w-4xl overflow-hidden bg-paper select-none', tool === 'select' ? '' : 'cursor-crosshair touch-none')}
          style={{ aspectRatio: box.width / box.height }}
        >
          {url && <img src={url} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full" />}
          {broken.has(page + 1) && <BrokenPage />}
          {here.map((element) => (
            <div
              key={element.id}
              role="button"
              tabIndex={busy ? -1 : 0}
              aria-label={describe(element)}
              aria-pressed={element.id === selectedId}
              onFocus={() => setSelectedId(element.id)}
              onKeyDown={(event) => handleKey(event, element)}
              onPointerDown={(event) => startMove(event, element)}
              className={cx('absolute', tool === 'select' ? 'cursor-move touch-none' : 'pointer-events-none', element.id === selectedId && 'outline-2 outline-offset-2 outline-accent')}
              style={{ left: element.x * scale, top: element.y * scale, width: element.width * scale, height: Math.max(element.height * scale, 2) }}
            >
              {element.kind === 'text' ? (
                <div
                  className="whitespace-pre"
                  style={{ fontFamily: CSS_FONTS[element.family], fontSize: element.size * scale, lineHeight: LINE_HEIGHT, fontWeight: element.bold ? 700 : 400, fontStyle: element.italic ? 'italic' : 'normal', color: element.color, opacity: element.opacity ?? 1 }}
                >
                  {element.text}
                </div>
              ) : (
                <Shape element={element} urls={blobUrls} />
              )}
              {element.id === selectedId &&
                element.kind !== 'note' &&
                HANDLES.map((handle) => <span key={handle} aria-hidden="true" onPointerDown={(event) => startMove(event, element, handle)} className={cx('absolute size-4 touch-none rounded-full border-2 border-accent bg-bg', HANDLE_PLACE[handle])} />)}
            </div>
          ))}
          {ink.length > 1 && (
            <svg viewBox={`0 0 ${box.width} ${box.height}`} className="pointer-events-none absolute inset-0 size-full">
              <polyline points={ink.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke="#d62466" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          {draft && <div className="pointer-events-none absolute border-2 border-accent bg-accent-soft" style={{ left: draft.x * scale, top: draft.y * scale, width: draft.width * scale, height: draft.height * scale }} />}
        </div>
      </div>

      <p id={hintId} className="text-xs text-fg-subtle">
        {tool === 'select' ? 'Toque num item para mudar. Setas movem, Delete apaga.' : 'Toque ou arraste na página para pôr.'}
      </p>

      {info.pages.length > 1 && (
        <nav aria-label="Páginas do PDF" className="flex items-center justify-center gap-2">
          <IconButton icon={ChevronLeft} label="Página anterior" disabled={page === 0} onClick={() => setPage(page - 1)} />
          <span className="text-sm text-fg-muted tabular-nums">{`Página ${page + 1} de ${info.pages.length}`}</span>
          <IconButton icon={ChevronRight} label="Próxima página" disabled={page === info.pages.length - 1} onClick={() => setPage(page + 1)} />
        </nav>
      )}

      <SignatureDialog open={signing} onClose={() => setSigning(false)} onDone={addSignature} />
    </div>
  )
}

interface PropertiesProps {
  element: PdfElement
  busy: boolean
  onChange: (changes: Partial<PdfElement>, step?: string) => void
  onRemove: () => void
  onDuplicate: () => void
}

const FAMILIES = [
  { value: 'sans', label: 'Sem serifa' },
  { value: 'serif', label: 'Com serifa' },
  { value: 'mono', label: 'Máquina' },
]

/** Ajustes do item escolhido. */
function Properties({ element, busy, onChange, onRemove, onDuplicate }: PropertiesProps) {
  const set = (changes: object, step?: string) => onChange(changes as Partial<PdfElement>, step)
  return (
    <section aria-label="Ajustes do item" className="grid gap-4 rounded-lg border border-border bg-surface-1 p-4 sm:grid-cols-2">
      {(element.kind === 'text' || element.kind === 'note') && (
        <Field label={element.kind === 'text' ? 'Texto' : 'Comentário'} className="sm:col-span-2">
          {(control) => <TextArea {...control} rows={2} value={element.text} disabled={busy} maxLength={2000} onChange={(event) => set({ text: event.currentTarget.value }, `text-${element.id}`)} />}
        </Field>
      )}
      {element.kind === 'text' && (
        <>
          <Field label="Letra">{(control) => <Select {...control} options={FAMILIES} value={element.family} disabled={busy} onChange={(family) => set({ family })} />}</Field>
          <Slider label="Tamanho" min={4} max={120} value={element.size} disabled={busy} formatValue={(value) => `${value} pt`} onChange={(size) => set({ size }, `size-${element.id}`)} />
          <Toggle label="Negrito" checked={element.bold} disabled={busy} onChange={(bold) => set({ bold })} />
          <Toggle label="Itálico" checked={element.italic} disabled={busy} onChange={(italic) => set({ italic })} />
        </>
      )}
      {(element.kind === 'text' || element.kind === 'highlight' || element.kind === 'cover') && <ColorField label="Cor" value={element.color} disabled={busy} onChange={(color) => set({ color }, `color-${element.id}`)} />}
      {'stroke' in element && (
        <>
          <ColorField label="Cor do traço" value={element.stroke} disabled={busy} onChange={(stroke) => set({ stroke }, `stroke-${element.id}`)} />
          <Slider label="Espessura" min={0.5} max={20} step={0.5} value={element.line} disabled={busy} formatValue={(value) => `${value.toLocaleString('pt-BR')} pt`} onChange={(line) => set({ line }, `line-${element.id}`)} />
        </>
      )}
      {(element.kind === 'rect' || element.kind === 'ellipse') && (
        <>
          <Toggle label="Preencher" checked={element.fill !== null} disabled={busy} onChange={(filled) => set({ fill: filled ? '#ffd5e2' : null })} />
          {element.fill !== null && <ColorField label="Cor do fundo" value={element.fill} disabled={busy} onChange={(fill) => set({ fill }, `fill-${element.id}`)} />}
        </>
      )}
      {element.kind !== 'note' && element.kind !== 'cover' && (
        <Slider label="Opacidade" min={10} max={100} value={Math.round((element.opacity ?? 1) * 100)} disabled={busy} formatValue={(value) => `${value}%`} onChange={(value) => set({ opacity: value / 100 }, `opacity-${element.id}`)} />
      )}
      {element.kind === 'cover' && <p className="text-xs text-fg-subtle sm:col-span-2">Cobrir só tapa o que está embaixo: o texto continua dentro do arquivo. Não use para esconder dados sigilosos.</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button size="sm" icon={Copy} disabled={busy} onClick={onDuplicate}>
          Duplicar
        </Button>
        <Button size="sm" variant="danger" icon={Trash2} disabled={busy} onClick={onRemove}>
          Excluir
        </Button>
      </div>
    </section>
  )
}
