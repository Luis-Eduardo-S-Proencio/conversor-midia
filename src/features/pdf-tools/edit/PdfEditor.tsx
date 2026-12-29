import { ClipboardList, FileStack, Hash, Highlighter, Layers, Plus, Signature as SignatureIcon, SlidersHorizontal, Stamp, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HOMES } from '../../../app/catalog/homes'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { Alert } from '../../../components/ui/Alert'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { addElement, duplicatePage, findElement, insertBlank, moveElement, movePage, newEditId, pageSize, projectChanged, projectProblem, removeElement, removePage, startPages, turnPage, updateElement, type EditPage, type PageElement, type PdfProject } from '../../../core/pdf/edit'
import { safeBaseName } from '../../../core/file-name'
import { SIGNED_PDF_WARNING } from '../../../core/pdf/digital-signature'
import { NO_STAMPS, resolveStamps, type Size, type StampChoices } from '../../../core/pdf/stamps'
import { isAbort } from '../../../core/user-error'
import { runPdf } from '../../../workers/pdf-client'
import { EditorShell, type PanelRequest, type ShellPanel } from '../../editor/EditorShell'
import { useEditHistory } from '../../editor/useEditHistory'
import { useExport } from '../../editor/useExport'
import { useStamp } from '../../editor/useStamp'
import type { KitFile } from '../../kit/types'
import type { RunTask } from '../../kit/useRun'
import { usePdfPages } from '../../kit/usePdfPages'
import type { PdfInfo } from '../common'
import { usePdfThumbnails } from '../organize/usePdfThumbnails'
import { FormPanel, InsertPanel, MarkPanel, PagesPanel, SignPanel, StampsPanel, type FormState } from './EditPanels'
import { exportPdf } from './export-pdf'
import { MARK_COLOR, panelOf } from './page-items'
import { PageStrip } from './PageStrip'
import { PdfStage, type Pen, type StageMode } from './PdfStage'
import { StampLayer } from './StampLayer'
import { NO_MARGINS, useFreeMargins, type MarginPage } from './useFreeMargins'

const PANEL_ICONS: Record<string, LucideIcon> = { inserir: Plus, marcar: Highlighter, assinar: SignatureIcon, formulario: ClipboardList, paginas: FileStack, 'todas-as-paginas': Layers }

/** Maior lado da página desenhada na prévia, em px. */
const PAGE_SIDE = 1600
const THUMBNAIL_SIDE = 160

const NO_FORM = { values: {}, flatten: false }

/** Numerar páginas e Adicionar marca-d'água: o editor só com aquela marca, já ligada. O grupo tem o nome que vai no endereço. */
export type EditorFocus = 'numerar' | 'marca-dagua'

const FOCUS: Record<EditorFocus, { stamp: 'numbers' | 'watermark'; title: string; icon: LucideIcon; start: string }> = {
  numerar: { stamp: 'numbers', title: 'Numeração', icon: Hash, start: 'Formato' },
  'marca-dagua': { stamp: 'watermark', title: 'Marca-d’água', icon: Stamp, start: 'Texto da marca' },
}

const startStamps = (focus?: EditorFocus): StampChoices => {
  if (!focus) return NO_STAMPS
  const { stamp } = FOCUS[focus]
  return { ...NO_STAMPS, [stamp]: { ...NO_STAMPS[stamp], on: true } }
}

export interface PdfEditorProps {
  /** "Editar PDF" ou "Inserir imagem de assinatura": o mesmo editor, aberto num grupo ou noutro. */
  title: string
  backTo: string
  item: KitFile<PdfInfo>
  /** O grupo aberto ao entrar. */
  startPanel?: string
  /** Só uma das marcas repetidas, no lugar de todos os grupos. */
  focus?: EditorFocus
  /** Inserir imagem de assinatura: o aviso de exportar sem nada pede a assinatura. */
  signing?: boolean
  accept: string
  /** Outro PDF no lugar deste. */
  onReplace: (files: File[]) => void
  /** Exportando: nada entra nem sai. */
  onBusy: (busy: boolean) => void
}

/** Endereços temporários das imagens postas nas páginas. */
function useImageUrls(images: readonly Blob[]): ReadonlyMap<Blob, string> {
  const [urls, setUrls] = useState<ReadonlyMap<Blob, string>>(new Map())
  const held = useRef(new Map<Blob, string>())
  useEffect(() => {
    let changed = false
    for (const blob of images) {
      if (held.current.has(blob)) continue
      held.current.set(blob, URL.createObjectURL(blob))
      changed = true
    }
    if (changed) setUrls(new Map(held.current))
  }, [images])
  useEffect(() => {
    const map = held.current
    return () => {
      for (const url of map.values()) URL.revokeObjectURL(url)
      map.clear()
    }
  }, [])
  return urls
}

/** Os campos do formulário, lidos uma vez ao abrir (só quando o PDF tem formulário). */
function useFormFields(file: File, hasForm: boolean): FormState {
  const [state, setState] = useState<FormState>(hasForm ? { status: 'loading' } : { status: 'none' })
  useEffect(() => {
    if (!hasForm) return
    const controller = new AbortController()
    runPdf('readForm', { file }, { signal: controller.signal }).then(
      (fields) => setState(fields.length > 0 ? { status: 'ready', fields } : { status: 'none' }),
      (error: unknown) => {
        if (isAbort(error)) return
        if (import.meta.env.DEV) console.warn(error)
        setState({ status: 'failed' })
      },
    )
    return () => controller.abort()
  }, [file, hasForm])
  return state
}

/** O editor com o PDF aberto: as páginas, o que se pôs nelas, o formulário e as marcas repetidas, com um histórico só. */
export function PdfEditor({ title, backTo, item, startPanel, focus, signing = false, accept, onReplace, onBusy }: PdfEditorProps) {
  const { file } = item
  const info = item.info as PdfInfo
  const sources = useMemo((): Size[] => info.pages.map(({ width, height }) => ({ width, height })), [info])
  const count = sources.length
  const [project, setProject] = useState<PdfProject>(() => ({ pages: startPages(count), form: NO_FORM, stamps: startStamps(focus) }))
  const history = useEditHistory(project, setProject)
  const { change, endGroup } = history
  const [shown, setShown] = useState(() => ({ id: project.pages[0]?.id ?? '', index: 0 }))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [freshId, setFreshId] = useState<string | null>(null)
  const [original, setOriginal] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [pen, setPen] = useState<Pen>({ color: MARK_COLOR, line: 2 })
  // O que foi copiado fica até sair do editor: dá para colar em outra página.
  const [copied, setCopied] = useState<PageElement | null>(null)
  const [panelRequest, setPanelRequest] = useState<PanelRequest>()
  const [replacing, setReplacing] = useState<File[] | null>(null)
  const formState = useFormFields(file, info.hasForm)
  const initialForm = useMemo((): Record<string, string> => (formState.status === 'ready' ? Object.fromEntries(formState.fields.map((field) => [field.name, field.value])) : {}), [formState])

  /* A página à mostra */

  const { pages } = project
  const found = pages.findIndex((page) => page.id === shown.id)
  // A página à mostra saiu (desfazer, excluir): fica a que tomou o lugar dela.
  const index = found >= 0 ? found : Math.min(shown.index, pages.length - 1)
  const current = pages[index] ?? pages[0]
  if (!current) throw new Error('PDF sem páginas')
  const page: EditPage = current
  // Página nova à mostra (cópia, em branco): daqui em diante, ela é seguida pelo identificador.
  if (found < 0 && shown.id !== page.id) setShown({ id: page.id, index })
  const size = pageSize(page, sources)
  const show = (id: string) => {
    setShown({ id, index: pages.findIndex((other) => other.id === id) })
    setSelectedId(null)
  }
  const selected = page.elements.find((element) => element.id === selectedId) ?? null

  const rendered = usePdfPages(file, PAGE_SIDE)
  const { request } = rendered
  useEffect(() => {
    if (page.source >= 0) request(page.source + 1)
  }, [page.source, request])
  const thumbnailFiles = useMemo(() => [{ id: item.id, file }], [item.id, file])
  const thumbnails = usePdfThumbnails(thumbnailFiles, THUMBNAIL_SIDE)
  const images = useMemo(() => pages.flatMap((each) => each.elements.flatMap((element) => (element.kind === 'image' ? [element.blob] : []))), [pages])
  const imageUrls = useImageUrls(images)
  const [date] = useState(() => new Date().toLocaleDateString('pt-BR'))
  // A numeração como foi pedida; a busca acha as páginas em que ela cairia sobre o conteúdo.
  const plainNumbers = useMemo(() => (project.stamps.numbers.avoid ? resolveStamps(project.stamps, pages.length, { fileName: '', date: '' }).numbers : null), [project.stamps, pages.length])
  const marginPages = useMemo(() => pages.map((each): MarginPage => ({ source: each.source, rotation: each.rotation, size: pageSize(each, sources) })), [pages, sources])
  const { found: free, settle } = useFreeMargins(file, plainNumbers, marginPages, index + 1)
  const stamps = useMemo(() => resolveStamps(project.stamps, pages.length, { fileName: safeBaseName(file.name, ''), date, margins: free.margins }), [project.stamps, pages.length, file.name, date, free])

  /* Mudanças: todas passam pelo histórico */

  const changePages = (next: (current: PdfProject['pages']) => PdfProject['pages'], group?: string) => change((present) => ({ ...present, pages: next(present.pages) }), group)

  function add(element: PageElement) {
    const target = page.id
    changePages((current) => addElement(current, target, element))
    endGroup()
    setSelectedId(element.id)
    setFreshId(element.id)
    setOriginal(false)
  }

  /** Cada colagem anda um pouco a partir da anterior. */
  function paste(element: PageElement) {
    const copy = { ...moveElement(element, 12, 12, size), id: newEditId('elemento') }
    add(copy)
    setFreshId(null)
    setCopied(copy)
    // Pelo teclado, o grupo aberto pode ser outro: os ajustes do que entrou aparecem.
    setPanelRequest({ panel: panelOf(copy) })
  }

  const update = (element: PageElement, group?: string) => changePages((current) => updateElement(current, element.id, () => element), group)

  function remove(id: string) {
    changePages((current) => removeElement(current, id))
    setSelectedId(null)
  }

  function select(id: string | null) {
    setSelectedId(id)
    setFreshId(null)
    const element = id === null ? null : findElement(pages, id)?.element
    // Tocar num item abre os ajustes dele.
    if (element) setPanelRequest({ panel: panelOf(element) })
  }

  function addInk(stroke: ReadonlyArray<readonly [number, number]>) {
    const xs = stroke.map(([x]) => x)
    const ys = stroke.map(([, y]) => y)
    const area = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(1, Math.max(...xs) - Math.min(...xs)), height: Math.max(1, Math.max(...ys) - Math.min(...ys)) }
    const target = page.id
    changePages((current) => addElement(current, target, { id: newEditId('elemento'), kind: 'ink', stroke: pen.color, line: pen.line, ...area, points: [stroke.map(([x, y]) => [(x - area.x) / area.width, (y - area.y) / area.height] as const)] }))
  }

  function nudge(dx: number, dy: number) {
    if (selected) update(moveElement(selected, dx, dy, size), `${selected.id}-setas`)
  }

  const turnShown = (degrees: number) => changePages((current) => current.map((each) => (each.id === page.id ? turnPage(each, degrees, sources) : each)))
  const turnAll = (degrees: number) => changePages((current) => current.map((each) => turnPage(each, degrees, sources)))

  function removeShown() {
    changePages((current) => removePage(current, page.id))
    setSelectedId(null)
  }

  function duplicateShown() {
    const at = index + 1
    changePages((current) => duplicatePage(current, page.id))
    setShown({ id: '', index: at })
  }

  function blankAfter() {
    const at = index + 1
    changePages((current) => insertBlank(current, page.id, sources))
    setShown({ id: '', index: at })
  }

  /* Exportação */

  const stamp = useStamp(project, initialForm)
  const run = useCallback(
    async (task: RunTask) => {
      if (plainNumbers) task.onStep('Procurando espaço livre para os números')
      const margins = plainNumbers ? await settle(task.signal) : NO_MARGINS
      return exportPdf({ file, project, count, initialForm, boxes: info.pages, free: margins }, task)
    },
    [file, project, count, initialForm, info, plainNumbers, settle],
  )
  const exporter = useExport({ stamp, run, busyLabel: 'Exportando', doneLabel: 'PDF pronto', subject: item.file.name })
  const busy = exporter.phase === 'processing'
  useEffect(() => onBusy(busy), [busy, onBusy])

  const blocker = projectProblem(project) ?? (projectChanged(project, count, initialForm) ? undefined : signing ? 'Coloque a assinatura na página antes de exportar.' : 'Faça alguma alteração no PDF antes de exportar.')

  /* Grupos */

  const items = { page, size, selectedId, onSelect: select, onAdd: add, onUpdate: update, onRemove: remove, copied, onCopy: setCopied, onPaste: paste, busy, freshId }
  const contents: Record<string, ShellPanel['content']> = {
    inserir: <InsertPanel {...items} />,
    marcar: <MarkPanel {...items} drawing={drawing} onDrawing={setDrawing} pen={pen} onPen={setPen} />,
    assinar: <SignPanel {...items} />,
    formulario: <FormPanel state={formState} form={project.form} busy={busy} onChange={(form, group) => change((present) => ({ ...present, form }), group)} />,
    paginas: (
      <PagesPanel
        count={pages.length}
        index={index}
        busy={busy}
        onTurn={turnShown}
        onTurnAll={turnAll}
        onMove={(to) => changePages((current) => movePage(current, page.id, to))}
        onDuplicate={duplicateShown}
        onBlank={blankAfter}
        onRemove={removeShown}
      />
    ),
    'todas-as-paginas': <StampsPanel stamps={project.stamps} total={pages.length} free={free} only={focus && FOCUS[focus].stamp} busy={busy} onChange={(next, group) => change((present) => ({ ...present, stamps: next }), group)} />,
  }
  /** No celular, na linha de cima da barra. */
  const formHint = { loading: 'Lendo os campos do formulário…', failed: 'Não foi possível ler os campos deste formulário.', none: 'Este PDF não tem campos de formulário.', ready: undefined }
  const hints: Record<string, string | undefined> = { marcar: drawing ? 'Arraste sobre a página para desenhar.' : undefined, formulario: formHint[formState.status], paginas: `Página ${index + 1} de ${pages.length}. Toque em uma miniatura para trocar.` }
  const panels = focus
    ? [{ id: focus as string, title: FOCUS[focus].title, icon: FOCUS[focus].icon, content: contents['todas-as-paginas'], dock: { start: FOCUS[focus].start } }]
    : (HOMES.find((home) => home.id === 'pdf-edit')?.panels ?? []).map(({ id, title: name }): ShellPanel => ({ id, title: name, icon: PANEL_ICONS[id] ?? SlidersHorizontal, content: contents[id], dock: { hint: hints[id], start: id === 'assinar' ? 'Desenhar' : undefined, hidesFooter: id === 'assinar' } }))

  function handlePanel(id: string | null) {
    if (id === null) {
      setDrawing(false)
      setSelectedId(null)
      return
    }
    // Outro grupo: desenhar acaba, e a escolha de antes só fica se for deste grupo.
    if (id !== 'marcar') setDrawing(false)
    setSelectedId((current) => {
      const element = current === null ? null : findElement(pages, current)?.element
      return element && panelOf(element) === id ? current : null
    })
  }

  const mode: StageMode = original ? 'view' : drawing ? 'draw' : 'select'
  const shownRotation = original ? 0 : page.rotation
  const base = page.source >= 0 ? (sources[page.source] ?? size) : size
  const stageSize = original && page.source >= 0 ? base : size

  return (
    <>
      <EditorShell
        title={title}
        icon={focus && FOCUS[focus].icon}
        fileName={file.name}
        backTo={backTo}
        history={history}
        original={{ active: original, onChange: setOriginal }}
        actions={<ToolMenuButton media="document" />}
        startPanel={startPanel}
        onPanelChange={handlePanel}
        panelRequest={panelRequest}
        onDelete={selected && mode === 'select' ? () => remove(selected.id) : undefined}
        onNudge={selected && mode === 'select' ? nudge : undefined}
        onCopy={selected && mode === 'select' ? () => setCopied(selected) : undefined}
        onPaste={copied && mode === 'select' && !busy ? () => paste(copied) : undefined}
        preview={
          <div className="flex size-full flex-col gap-2">
            <div className="min-h-0 flex-1">
              <PdfStage
                key={page.id}
                label={`Página ${index + 1}${original ? ', original' : ''}`}
                size={stageSize}
                base={page.source >= 0 ? base : stageSize}
                rotation={page.source >= 0 ? shownRotation : 0}
                imageUrl={page.source >= 0 ? rendered.urls.get(page.source + 1) : undefined}
                blank={page.source < 0}
                broken={page.source >= 0 && rendered.broken.has(page.source + 1)}
                elements={original ? [] : page.elements}
                imageUrls={imageUrls}
                mode={mode}
                selectedId={selectedId}
                pen={pen}
                overlay={original ? null : <StampLayer stamps={stamps} position={index + 1} size={size} />}
                onSelect={select}
                onElement={(next) => update(next, `${next.id}-gesto`)}
                onAddInk={addInk}
                onGestureEnd={endGroup}
              />
            </div>
          </div>
        }
        footer={
          <PageStrip
            pages={pages}
            sources={sources}
            fileId={item.id}
            thumbnails={thumbnails}
            currentId={page.id}
            onSelect={show}
            onMove={(id, to) => changePages((current) => movePage(current, id, to), 'arrastar-pagina')}
            onReplace={(files) => (history.canUndo ? setReplacing(files) : onReplace(files))}
            accept={accept}
            busy={busy}
          />
        }
        panels={panels}
        exporter={exporter}
        exportBlocker={blocker ?? undefined}
        exportOptions={
          <>
            {info.signed && (
              <Alert variant="warning" title={SIGNED_PDF_WARNING.title} live={false}>
                {SIGNED_PDF_WARNING.text}
              </Alert>
            )}
            <p className="text-secondary text-fg-muted">Todas as alterações são salvas em um único PDF. O arquivo original não é modificado.</p>
          </>
        }
      />
      <ConfirmDialog
        open={replacing !== null}
        title="Trocar de PDF?"
        description="As alterações feitas neste PDF ainda não foram exportadas e serão perdidas."
        confirmLabel="Trocar"
        cancelLabel="Continuar editando"
        destructive
        onConfirm={() => {
          if (replacing) onReplace(replacing)
          setReplacing(null)
        }}
        onCancel={() => setReplacing(null)}
      />
    </>
  )
}
