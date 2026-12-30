import { Crop, EyeOff, Frame, SlidersHorizontal, Sparkles, Type, X, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import { useSearchParams } from 'react-router'
import { HOMES } from '../../../app/catalog/homes'
import { toolById } from '../../../app/tool-catalog'
import { CropArea } from '../../../components/tool/CropArea'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { Alert } from '../../../components/ui/Alert'
import { IconButton } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { useMediaQuery } from '../../../components/ui/useMediaQuery'
import { formatDimensions } from '../../../core/format'
import { subjectOf } from '../../../core/operation'
import { aspectRatio, parseAspect, type AspectChoice } from '../../../core/crop-fields'
import { centeredAspectCrop, fullCrop, isFullCrop, type CropRect } from '../../../core/image/crop'
import { orientedDimensions, type OrientationStep } from '../../../core/image/orientation'
import { NEUTRAL_EDIT, NO_BORDER, NO_WATERMARK, borderApplies, framePlan, lengthForContent, uncropped, watermarkApplies, watermarkProblem, type HideRegion, type PhotoContent, type PhotoEdit, type PhotoElement, type SharedEdit, type WatermarkEdit } from '../../../core/image/photo-edit'
import { PEN_SHARE, alignElements, duplicateElement, elementBox, elementName, moveElementTo, moveElementsBy, moveLayer, moveRegionTo, regionBox, type AlignEdge, type LayerMove } from '../../../core/image/photo-elements'
import { ORIGINAL_SIZE, sizeProblem } from '../../../core/image/size-edit'
import type { ImageFormatChoice } from '../../../workers/image-tools.worker'
import { EditorShell, WIDE, type PanelRequest, type ShellPanel } from '../../editor/EditorShell'
import { useSessionOptions } from '../../editor/session-options'
import { useEditHistory } from '../../editor/useEditHistory'
import { useExport } from '../../editor/useExport'
import { useStamp } from '../../editor/useStamp'
import { ColorPickContext } from '../../../components/ui/color-pick-context'
import { useToast } from '../../../components/ui/toast-context'
import { useSaveDraft } from '../../shared/useDraft'
import type { InputSpec } from '../../kit/types'
import { acceptFor } from '../../kit/useKitFiles'
import type { RunTask } from '../../kit/useRun'
import { CropPanel, type CropTab } from './CropPanel'
import { EMPTY_STATE, changeContent, changeShared, editOf, nextId, orient, type EditorState, type Scope } from './edit-state'
import { ElementsPanel } from './ElementsPanel'
import { EXPORT_CHECKS, EXPORT_DEFAULTS, FORMAT_CHOICES, QUALITY_RANGE, exportPhotos, keepsOriginal, type PhotoFile } from './export-photos'
import { AdjustPanel, BorderPanel, EffectsPanel } from './LookPanels'
import type { PanelContext } from './panel-context'
import { PhotoStage, WATERMARK_ID, type Pen, type StageMode } from './PhotoStage'
import { PhotoStrip } from './PhotoStrip'
import { PrivacyPanel } from './PrivacyPanel'
import { SelectionCapsule } from './SelectionCapsule'
import { usePhotoPreview } from './usePhotoPreview'
import { useWatermarkArt } from './useWatermarkArt'

const TOOL = toolById('image-edit')

const PANEL_ICONS: Record<string, LucideIcon> = { ajustes: SlidersHorizontal, recorte: Crop, texto: Type, efeitos: Sparkles, bordas: Frame, privacidade: EyeOff }

const SCOPES: ReadonlyArray<{ value: Scope; label: string }> = [
  { value: 'all', label: 'Todas as fotos' },
  { value: 'one', label: 'Apenas esta' },
]

/** Cor de formas e caneta novas: aparece sobre foto clara ou escura. */
const DRAW_COLOR = '#ff453a'

/** Quanto uma tecla de seta anda, em parte da imagem (com Shift, dez vezes isso). */
const NUDGE = 0.005

/** No celular, na linha de cima da barra: o que arrastar na foto faz agora. */
const MODE_HINTS: Partial<Record<StageMode, string>> = { crop: 'Arraste os cantos para recortar.', hide: 'Arraste sobre a área que deseja ocultar.', draw: 'Arraste para desenhar.' }

/** No celular, a opção que cada grupo já traz aberta. */
const START_OPTIONS: Record<string, string> = { ajustes: 'Brilho', efeitos: 'Filtro' }

interface PhotoEditorProps {
  /** As que abriram. */
  photos: readonly PhotoFile[]
  /** Todas, com as que ainda estão abrindo. */
  files: readonly PhotoFile[]
  /** O que a pessoa precisa saber sobre o que não abriu. */
  problems: readonly string[]
  onDismissProblems: () => void
  input: InputSpec
  onAdd: (files: File[]) => void
  onRemove: (id: string) => void
  /** Exportando: nenhuma foto entra nem sai. */
  onBusy: (busy: boolean) => void
  /** A edição que voltou de um rascunho. */
  recovered?: EditorState
  /** O editor fechou (a última foto saiu): o que voltou não vale para as próximas. */
  onClose: () => void
}

/** O editor com pelo menos uma foto aberta. */
export function PhotoEditor({ photos, files, problems, onDismissProblems, input, onAdd, onRemove, onBusy, recovered, onClose }: PhotoEditorProps) {
  const [params] = useSearchParams()
  // Um atalho pode pedir a proporção (?proporcao=9:16): as fotos já abrem recortadas nela.
  const [startAspect] = useState(() => parseAspect(params.get('proporcao')))
  const [state, setState] = useState<EditorState>(recovered ?? EMPTY_STATE)
  const history = useEditHistory(state, setState)
  const [returned] = useState(recovered !== undefined)
  useSaveDraft(TOOL.id, files, state, returned || history.canUndo)
  const toast = useToast()
  useEffect(() => {
    if (returned) toast({ message: 'Sua edição foi recuperada.', tone: 'success' })
  }, [returned, toast])
  // Só ao desmontar (no modo estrito do desenvolvimento, o estado já foi lido).
  useEffect(() => () => onClose(), [onClose])
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [scope, setScope] = useState<Scope>('all')
  const [original, setOriginal] = useState(false)
  // O escolhido principal (o dos ajustes) e, só entre elementos, os outros escolhidos junto: andam, alinham, duplicam e
  // saem juntos.
  const [selectedId, setPrimary] = useState<string | null>(null)
  const [others, setOthers] = useState<readonly string[]>([])
  const [picking, setPicking] = useState(false)
  const setSelectedId = useCallback((next: SetStateAction<string | null>) => {
    setPrimary(next)
    setOthers([])
  }, [])
  const [focusPanel, setFocusPanel] = useState<string | null>(null)
  const [panelRequest, setPanelRequest] = useState<PanelRequest>()
  const wide = useMediaQuery(WIDE)
  const [writingId, setWritingId] = useState<string | null>(null)
  // O conta-gotas espera um toque na foto; qualquer mudança na edição (desfazer, por exemplo) o encerra.
  const [picker, setPicker] = useState<{ use: (color: string) => void; state: EditorState } | null>(null)
  const pickColor = useCallback((use: (color: string) => void) => setPicker({ use, state }), [state])
  const endPick = useCallback(() => setPicker(null), [])
  // O que foi copiado fica até sair do editor: dá para colar em outra foto.
  const [copied, setCopied] = useState<readonly PhotoElement[]>([])
  const [cropTab, setCropTab] = useState<CropTab>('crop')
  const [aspect, setAspect] = useState<{ id: string; choice: AspectChoice }>()
  const [drawing, setDrawing] = useState(false)
  const [penChoice, setPenChoice] = useState<Pen | null>(null)
  const [options, setOptions] = useSessionOptions('editar-imagem', EXPORT_DEFAULTS, EXPORT_CHECKS)

  const photo = photos.find((item) => item.id === chosenId) ?? (photos[0] as PhotoFile)
  const size = photo.info ?? { width: 1, height: 1 }
  const many = photos.length > 1
  const { change, endGroup } = history

  // Foto nova com proporção pedida no endereço: não é um passo de desfazer, é como ela abre.
  const startRatio = startAspect && aspectRatio(startAspect)
  const untouched = startRatio ? photos.filter(({ id, info }) => info && !state.photos[id]) : []
  if (startRatio && untouched.length > 0) setState((current) => untouched.reduce((next, { id, info }) => (info ? changeContent(next, id, { crop: centeredAspectCrop(info, startRatio) }) : next), current))

  const edit = useMemo(() => editOf(state, photo.id), [state, photo.id])
  const plan = framePlan(size, edit)
  const elementIds = new Set(edit.elements.map(({ id }) => id))
  // Desfazer pode tirar um dos escolhidos: ele sai da escolha.
  const selectedIds = selectedId === null ? [] : [selectedId, ...others.filter((id) => id !== selectedId && elementIds.has(id))]
  const chosen = edit.elements.filter(({ id }) => selectedIds.includes(id))
  const grouped = chosen.length > 1
  const pen = penChoice ?? { color: DRAW_COLOR, thickness: lengthForContent(plan, PEN_SHARE), opacity: 1 }

  const mode: StageMode = original ? 'view' : focusPanel === 'recorte' && cropTab === 'crop' ? 'crop' : focusPanel === 'privacidade' ? 'hide' : focusPanel === 'texto' && drawing ? 'draw' : 'select'

  const stageEdit = useMemo(() => (original ? NEUTRAL_EDIT : mode === 'crop' ? uncropped(edit) : edit), [original, mode, edit])
  // O Worker refaz só a foto; elementos e marca d'água são desenhados na tela, na hora (ElementLayer). Mexer neles
  // não muda esta receita, então não pede outra prévia ao Worker.
  const { orientation, size: sizeEdit, look, blur, border, crop, regions, strength, framing } = stageEdit
  const baseEdit = useMemo<PhotoEdit>(() => ({ orientation, size: sizeEdit, look, blur, border, crop, regions, strength, framing, elements: [], watermark: NO_WATERMARK }), [orientation, sizeEdit, look, blur, border, crop, regions, strength, framing])
  const [detail, setDetail] = useState(0)
  const { bitmap, shown, error } = usePhotoPreview(photo.file, baseEdit, detail)
  const art = useWatermarkArt(stageEdit.watermark, stageEdit.elements)
  // As medidas na tela são as da receita já desenhada: a de agora chega um instante depois.
  const stagePlan = framePlan(size, shown ?? stageEdit)
  const isWhole = shown !== null && shown.crop === null && shown.size === ORIGINAL_SIZE && shown.border === NO_BORDER
  const stageMode: StageMode = mode === 'crop' && !isWhole ? 'view' : mode

  /* Mudanças */

  const changeSharedEdit = (changes: Partial<SharedEdit>, group?: string) => change((present) => changeShared(present, photo.id, many ? scope : 'all', changes), group && `${photo.id}-${group}`)
  const changePhoto = (changes: Partial<PhotoContent> | ((edit: PhotoContent) => Partial<PhotoContent>), group?: string) =>
    change((present) => changeContent(present, photo.id, typeof changes === 'function' ? changes(editOf(present, photo.id)) : changes), group && `${photo.id}-${group}`)

  const updateElement = (next: PhotoElement, group?: string) => changePhoto(({ elements }) => ({ elements: elements.map((item) => (item.id === next.id ? next : item)) }), group && `${next.id}-${group}`)
  const updateWatermark = (next: WatermarkEdit, group?: string) => changeSharedEdit({ watermark: next }, group && `watermark-${group}`)
  const updateElements = (list: readonly PhotoElement[], group?: string) => {
    const byId = new Map(list.map((item) => [item.id, item]))
    changePhoto(({ elements }) => ({ elements: elements.map((item) => byId.get(item.id) ?? item) }), group && `grupo-${group}`)
  }
  const updateRegion = (next: HideRegion, group?: string) => changePhoto(({ regions }) => ({ regions: regions.map((item) => (item.id === next.id ? next : item)) }), group && `${next.id}-${group}`)

  function addElement(element: PhotoElement) {
    changePhoto(({ elements }) => ({ elements: [...elements, element] }))
    setSelectedId(element.id)
    // No celular, o texto novo se escreve na própria foto.
    if (element.kind === 'text' && !wide) setWritingId(element.id)
  }

  /** Terminou de escrever na foto; sem nenhuma letra, o texto sai. */
  function endWriting() {
    setWritingId(null)
    endGroup()
    const written = edit.elements.find(({ id }) => id === writingId)
    if (written?.kind === 'text' && written.text.trim() === '') remove(written.id)
  }

  function paste(source = copied) {
    // Cada colagem anda um pouco a partir da anterior.
    const copies = source.map((element) => duplicateElement(plan, element, nextId()))
    if (copies.length === 0) return
    changePhoto(({ elements }) => ({ elements: [...elements, ...copies] }))
    setCopied(copies)
    choose(copies.map(({ id }) => id))
  }

  function addRegion(area: Pick<HideRegion, 'x' | 'y' | 'width' | 'height'>) {
    const last = edit.regions.at(-1)
    const region: HideRegion = { id: nextId(), mode: last?.mode ?? 'pixelate', color: last?.color ?? '#000000', ellipse: last?.ellipse ?? false, ...area }
    changePhoto(({ regions }) => ({ regions: [...regions, region] }))
    setSelectedId(region.id)
  }

  function remove(id: string) {
    setWritingId(null)
    if (id === WATERMARK_ID) {
      updateWatermark({ ...edit.watermark, on: false })
      setSelectedId(null)
      return
    }
    changePhoto(({ elements, regions }) => ({ elements: elements.filter((item) => item.id !== id), regions: regions.filter((item) => item.id !== id) }))
    setSelectedId(null)
  }

  function removeMany(ids: readonly string[]) {
    changePhoto(({ elements }) => ({ elements: elements.filter((item) => !ids.includes(item.id)) }))
    setSelectedId(null)
  }

  /** Copia cada um (na ordem das camadas), e as cópias ficam escolhidas no lugar deles. */
  function duplicate(ids: readonly string[]) {
    const copies = edit.elements.filter(({ id }) => ids.includes(id)).map((element) => duplicateElement(plan, element, nextId()))
    if (copies.length === 0) return
    changePhoto(({ elements }) => ({ elements: [...elements, ...copies] }))
    choose(copies.map(({ id }) => id))
  }

  function choose(ids: readonly string[]) {
    setPrimary(ids[0] ?? null)
    setOthers(ids.slice(1))
  }

  /** Põe ou tira da escolha, sem desfazer a dos outros (Shift, Ctrl ou ⌘, ou "Escolher vários"). Só entre elementos. */
  function toggle(id: string) {
    if (!elementIds.has(id) || selectedId === null || !elementIds.has(selectedId)) return select(id)
    choose(selectedIds.includes(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id])
  }

  const align = (edge: AlignEdge) => updateElements(alignElements(plan, chosen, edge))

  const reorder = (id: string, move: LayerMove) => changePhoto(({ elements }) => ({ elements: moveLayer(elements, id, move) }))

  function changeCrop(crop: CropRect, group?: string) {
    changePhoto({ crop: isFullCrop(crop, plan.oriented) ? null : crop }, group)
  }

  function turn(step: OrientationStep) {
    change((present) => orient(present, photos.flatMap(({ id, info }) => (info ? [{ id, size: info }] : [])), photo.id, many ? scope : 'all', step))
    // Deitada, a proporção escolhida já não é a mesma.
    if (step === 'rotate-left' || step === 'rotate-right') setAspect({ id: photo.id, choice: 'free' })
  }

  function select(id: string | null) {
    // Tocar num dos escolhidos (para arrastar todos) não desfaz a escolha.
    if (id === null || !selectedIds.includes(id)) setSelectedId(id)
    // Tocar num elemento abre os ajustes dele.
    if (id !== null && mode === 'select' && focusPanel !== 'texto') setPanelRequest({ panel: 'texto' })
  }

  function nudge(dx: number, dy: number) {
    if (grouped) return updateElements(moveElementsBy(plan, movable, dx * NUDGE * plan.output.width, dy * NUDGE * plan.output.height), 'setas')
    const step = (box: { x: number; y: number }) => ({ x: box.x + dx * NUDGE * plan.output.width, y: box.y + dy * NUDGE * plan.output.height })
    const element = edit.elements.find((item) => item.id === selectedId)
    if (element) updateElement(moveElementTo(plan, element, step(elementBox(plan, element))), 'setas')
    const region = edit.regions.find((item) => item.id === selectedId)
    if (region) updateRegion(moveRegionTo(plan, region, step(regionBox(plan, region))), 'setas')
    // A marca anda no espaço livre dela (de 0 a 100): meio ponto por toque, cinco com Shift.
    if (selectedId === WATERMARK_ID) {
      const { x, y } = edit.watermark
      updateWatermark({ ...edit.watermark, x: Math.min(100, Math.max(0, x + dx * 0.5)), y: Math.min(100, Math.max(0, y + dy * 0.5)) }, 'setas')
    }
  }

  const movable = chosen.filter((element) => !element.locked)
  const markSelected = selectedId === WATERMARK_ID && mode === 'select' && watermarkApplies(edit.watermark) && edit.watermark.layout === 'single'
  const canNudge = grouped ? mode === 'select' && movable.length > 0 : markSelected || (selectedId !== null && (mode === 'select' || mode === 'hide') && [...edit.elements, ...edit.regions].some((item) => item.id === selectedId && !('locked' in item && item.locked)))
  const deleteSelected = grouped ? (mode === 'select' ? () => removeMany(selectedIds) : undefined) : canNudge && selectedId !== null ? () => remove(selectedId) : undefined

  /* Exportação */

  const stamp = useStamp(state, options, photos.map(({ id }) => id).join())
  const run = useCallback((task: RunTask) => exportPhotos(photos, state, options, task), [photos, state, options])
  const exporter = useExport({ stamp, run, busyLabel: 'Exportando', doneLabel: many ? 'Imagens prontas' : 'Imagem pronta', subject: subjectOf(photos.map((photo) => photo.file.name), { one: 'imagem', many: 'imagens' }) })
  const busy = exporter.phase === 'processing'
  useEffect(() => onBusy(busy), [busy, onBusy])

  const problem = photos.flatMap((item) => {
    const { size: wanted, watermark } = editOf(state, item.id)
    return sizeProblem(wanted) ?? watermarkProblem(watermark) ?? []
  })[0]
  const opening = files.some((item) => item.status === 'opening')
  const blocker = opening ? 'Aguarde a abertura das fotos.' : (problem ?? (photos.every((item) => keepsOriginal(item, state, options)) ? 'Faça alguma alteração na foto (ou no formato) antes de exportar.' : undefined))

  /* Grupos */

  const framed = mode === 'select' && focusPanel === 'bordas' && borderApplies(edit.border)
  const hint = framed ? 'Arraste para mover a foto. Com dois dedos, amplie ou reduza.' : picking ? 'Toque nos elementos da foto para selecionar.' : MODE_HINTS[mode]
  // No celular, a medida que vai sair aparece aqui, sem abrir nada.
  const sizeHint = (
    <>
      {hint ?? 'Tamanho final:'} <span className="text-fg tabular-nums">{formatDimensions(plan.output.width, plan.output.height)}</span>
    </>
  )

  const context: PanelContext = { edit, plan, changeShared: changeSharedEdit, changeContent: changePhoto }
  const scopeField = many ? <SegmentedControl label="Aplicar em" options={SCOPES} value={scope} onChange={setScope} /> : null
  const aspectChoice = aspect?.id === photo.id ? aspect.choice : (startAspect ?? 'free')
  const penProps = { drawing, onDrawing: setDrawing, pen, onPen: setPenChoice }

  const contents: Record<string, ShellPanel['content']> = {
    ajustes: (
      <div className="grid gap-5">
        {scopeField}
        <AdjustPanel {...context} />
      </div>
    ),
    recorte: <CropPanel key={photo.id} {...context} tab={cropTab} onTab={setCropTab} aspect={aspectChoice} onAspect={(choice) => setAspect({ id: photo.id, choice })} onCrop={changeCrop} onTurn={turn} scope={scopeField} />,
    texto: (
      <ElementsPanel
        {...context}
        {...penProps}
        selectedId={selectedId}
        selectedIds={selectedIds}
        onSelect={setSelectedId}
        picking={picking}
        onPicking={setPicking}
        onToggle={toggle}
        onSelectAll={() => choose(edit.elements.map(({ id }) => id))}
        onAlign={align}
        onAdd={addElement}
        onUpdate={updateElement}
        onRemove={remove}
        onRemoveMany={removeMany}
        onDuplicate={duplicate}
        onPaste={copied.length > 0 ? () => paste() : undefined}
        onLayer={reorder}
        scope={scopeField}
      />
    ),
    efeitos: (
      <div className="grid gap-5">
        {scopeField}
        <EffectsPanel {...context} thumbnailUrl={photo.thumbnailUrl} />
      </div>
    ),
    bordas: (
      <div className="grid gap-5">
        {scopeField}
        <BorderPanel {...context} />
      </div>
    ),
    privacidade: <PrivacyPanel {...context} selectedId={selectedId} onSelect={setSelectedId} onAdd={addRegion} onRemove={remove} />,
  }
  const panels = (HOMES.find((home) => home.id === TOOL.id)?.panels ?? []).map(({ id, title }): ShellPanel => ({ id, title, icon: PANEL_ICONS[id] ?? SlidersHorizontal, content: contents[id], dock: { start: START_OPTIONS[id], hint: id === 'recorte' ? sizeHint : hint, hidesFooter: !many } }))

  function handlePanel(id: string | null) {
    if (id === null) return finishMode()
    // Trocar de grupo muda o que se pode tocar na prévia: a escolha de antes não vale.
    // Para o Texto, os elementos escolhidos continuam (os outros escolhidos junto também).
    if (id !== focusPanel) setPrimary((current) => (id === 'texto' && (current === WATERMARK_ID || edit.elements.some((item) => item.id === current)) ? current : null))
    if (id !== 'texto') {
      setDrawing(false)
      setPicking(false)
    }
    setFocusPanel(id)
  }

  function finishMode() {
    setFocusPanel(null)
    setDrawing(false)
    setPicking(false)
    setSelectedId(null)
  }

  function copy() {
    setCopied(chosen)
    toast({ message: chosen.length > 1 ? 'Elementos copiados.' : 'Elemento copiado.', tone: 'success' })
  }
  const gestureKey = useRef(0)

  const [first] = chosen
  const capsule = wide || mode !== 'select' ? null : first ? (
    <SelectionCapsule
      key={selectedIds.join()}
      name={grouped ? `${chosen.length} elementos` : elementName(first, edit.elements)}
      onWrite={!grouped && first.kind === 'text' ? () => setWritingId(first.id) : undefined}
      copy={{
        copied: chosen.every(({ id }) => copied.some((item) => item.id === id)),
        onCopy: () => setCopied(chosen),
        // Como está agora: o copiado pode ter mudado de cor ou de lugar desde a cópia.
        onPaste: () => paste(chosen),
      }}
      onRemove={() => removeMany(selectedIds)}
    />
  ) : selectedId === WATERMARK_ID && edit.watermark.on ? (
    <SelectionCapsule name="Marca d’água" onRemove={() => remove(WATERMARK_ID)} />
  ) : null

  return (
    <ColorPickContext value={pickColor}>
    <EditorShell
      title={TOOL.title}
      fileName={many ? `${photo.file.name} (${photos.indexOf(photo) + 1} de ${photos.length})` : photo.file.name}
      backTo="/imagens"
      history={history}
      original={{ active: original, onChange: setOriginal }}
      actions={<ToolMenuButton media="image" />}
      recovered={returned}
      onPanelChange={handlePanel}
      panelRequest={panelRequest}
      onDelete={deleteSelected}
      onNudge={canNudge ? nudge : undefined}
      onCopy={mode === 'select' && chosen.length > 0 ? copy : undefined}
      onPaste={mode === 'select' && copied.length > 0 ? () => paste() : undefined}
      preview={
        <div className="flex size-full flex-col gap-2">
          {problems.length > 0 && (
            <Alert variant="warning" title="Confira os arquivos" action={<IconButton icon={X} label="Fechar aviso" tooltipAlign="end" onClick={onDismissProblems} />}>
              <ul className="grid gap-1">
                {problems.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </Alert>
          )}
          <div className="min-h-0 flex-1">
            <PhotoStage
              key={photo.id}
              bitmap={bitmap}
              error={error}
              label={`${original ? 'Original' : 'Prévia'}: ${photo.file.name}`}
              plan={stagePlan}
              mode={stageMode}
              layer={{ elements: stageEdit.elements, watermark: stageEdit.watermark, art }}
              elements={edit.elements}
              regions={edit.regions}
              selectedId={selectedId}
              selectedIds={selectedIds}
              pen={pen}
              onSelect={select}
              onToggle={toggle}
              onElement={(next) => updateElement(next, `gesto-${gestureKey.current}`)}
              onElements={(list) => updateElements(list, `gesto-${gestureKey.current}`)}
              onWatermark={(next) => updateWatermark(next, `gesto-${gestureKey.current}`)}
              onDetail={setDetail}
              writingId={writingId}
              overlay={capsule}
              picking={picking && mode === 'select'}
              picker={picker?.state === state ? picker.use : undefined}
              onPicked={endPick}
              onWrite={setWritingId}
              onWriteEnd={endWriting}
              framing={framed ? edit.framing : undefined}
              onFraming={(next) => changePhoto({ framing: next }, `gesto-${gestureKey.current}`)}
              onRegion={(next) => updateRegion(next, `gesto-${gestureKey.current}`)}
              onAddRegion={addRegion}
              onAddStroke={(points) => changePhoto(({ elements }) => ({ elements: [...elements, { id: nextId(), kind: 'draw', points, ...pen }] }))}
              onGestureEnd={() => {
                gestureKey.current += 1
                endGroup()
              }}
              renderCrop={(picture) => (
                <CropArea bare size={stagePlan.oriented} crop={edit.crop ?? fullCrop(orientedDimensions(size, edit.orientation))} ratio={aspectRatio(aspectChoice)} onChange={(crop) => changeCrop(crop, 'area')} onEnd={endGroup}>
                  {picture}
                </CropArea>
              )}
            />
          </div>
        </div>
      }
      footer={
        <PhotoStrip
          photos={files}
          currentId={photo.id}
          onSelect={(id) => {
            setChosenId(id)
            setSelectedId(null)
          }}
          onRemove={onRemove}
          onAdd={onAdd}
          accept={acceptFor(input)}
          canAdd={files.length < (input.max ?? 1)}
          busy={busy}
        />
      }
      panels={panels}
      exporter={exporter}
      exportBlocker={blocker}
      exportOptions={
        <div className="grid gap-5">
          <Field label="Salvar em" hint={options.format === 'avif' ? 'AVIF gera o arquivo mais leve, mas leva mais tempo para salvar.' : undefined}>
            {(control) => <Select {...control} options={FORMAT_CHOICES} value={options.format} onChange={(format) => setOptions({ format: format as ImageFormatChoice })} />}
          </Field>
          {options.format !== 'png' && (
            <Slider label="Qualidade" min={QUALITY_RANGE.min} max={QUALITY_RANGE.max} value={options.quality} resetTo={EXPORT_DEFAULTS.quality} formatValue={(value) => `${value}%`} hint="Aplica-se a JPG, WEBP e AVIF. Uma foto JPG não é salva com qualidade acima da original, exceto se a dela for menor que 60%." onChange={(quality) => setOptions({ quality })} />
          )}
          <p className="text-caption font-normal text-fg-subtle">Informações ocultas do arquivo, como localização e data da foto, são removidas.</p>
        </div>
      }
    />
    </ColorPickContext>
  )
}
