import { Gauge, Pause, Play, Replace, Scissors, Snowflake, SlidersHorizontal, Sparkles, SquareSplitHorizontal, Trash2, Type, Volume2, ZoomIn, ZoomOut, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { HOMES } from '../../../app/catalog/homes'
import { toolById } from '../../../app/tool-catalog'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { filterIdBase } from '../../../components/tool/filter-id'
import { ColorFilterDefs } from '../../../components/tool/FilterGrid'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { Button, IconButton } from '../../../components/ui/Button'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { cx } from '../../../components/ui/cx'
import type { TimeRange } from '../../../core/audio/ranges'
import { splitPoints } from '../../../core/audio/edit'
import { colorMatrix, type ColorEffect } from '../../../core/video/effects'
import { projectChanges, renderPlans, startProject, videoSplitProblem, type VideoProject, type VideoSound } from '../../../core/video/project'
import { saveBlocker } from '../../../core/video/save-check'
import { TEXT_LIMITS, newText, setTextEdge, type VideoText } from '../../../core/video/text'
import { formatTime } from '../../../core/video/time'
import {
  canRemoveSelection,
  canSplitAt,
  editedDuration,
  editedTimeAt,
  freezeAt,
  initialEdit,
  isFreeze,
  moveSelectionEdge,
  offsetIn,
  pieceLength,
  pieceOffsets,
  removeSelection,
  selectPiece,
  setAllSpeeds,
  sourceTimeAt,
  splitAt,
  tidyPieces,
  updatePiece,
  type Edge,
  type Edit,
  type Piece,
  type Selection,
} from '../../../core/video/timeline'
import type { VideoInfo } from '../../../workers/video-protocol'
import { EditorShell, type PanelRequest, type ShellPanel } from '../../editor/EditorShell'
import { useEditHistory } from '../../editor/useEditHistory'
import { useExport } from '../../editor/useExport'
import { useStamp } from '../../editor/useStamp'
import type { RunTask } from '../../kit/useRun'
import { EditTimeline } from './EditTimeline'
import { EditPanel, SoundPanel, SpeedPanel, TextsPanel, type SpeedScope } from './EditPanels'
import { EffectsPanel } from './EffectsPanel'
import { ExportSummary } from './ExportSummary'
import { exportVideo } from './export-video'
import { TextLayer } from './TextLayer'
import { TextButton } from './TextPanel'
import { ZOOM_LEVELS, initialZoom } from './settings'
import { useProjectPlayer } from './useProjectPlayer'
import { useVideoPreview } from './useVideoPreview'

const TOOL = toolById('video-edit')

const PANEL_ICONS: Record<string, LucideIcon> = { edicao: Scissors, velocidade: Gauge, audio: Volume2, texto: Type, efeitos: Sparkles }

/** Os grupos que chegam na parte 3 da fase 5 (enquadramento) ainda não aparecem; o texto ainda não tem legendas. */
const READY_PANELS = new Set(['edicao', 'velocidade', 'audio', 'texto', 'efeitos'])
const PANEL_TITLES: Record<string, string> = { texto: 'Texto' }

/** Espera (ms) depois da última seta antes de falar o tempo: sem isso, cada toque de tecla seria anunciado. */
const SPEAK_DELAY = 400

/** Mudanças seguidas no mesmo texto (cada letra, cada arraste) ficam num passo só. */
const textGroup = (id: number) => `texto-${id}`

/** Muda o pedaço marcado (ou todos) para a velocidade escolhida. */
function withSpeed(cut: Edit, scope: SpeedScope, selected: Piece | undefined, speed: number): Edit {
  if (scope === 'all') return setAllSpeeds(cut, speed)
  return selected && !isFreeze(selected) ? updatePiece(cut, selected.id, (piece) => ({ ...piece, speed })) : cut
}

/** A marca ainda vale: o pedaço continua lá, com a parte marcada dentro dele (desfazer pode tê-lo mudado). */
function liveSelection(pieces: readonly Piece[], selection: Selection | undefined): Selection | undefined {
  if (!selection) return undefined
  const piece = pieces.find((item) => item.id === selection.id)
  return piece && selection.start >= piece.start - 1e-6 && selection.end <= Math.max(piece.end, piece.start) + 1e-6 ? selection : undefined
}

interface VideoEditorProps {
  file: File
  info: VideoInfo
  accept: string
  /** Outro vídeo no lugar deste. */
  onReplace: (files: File[]) => void
  /** Exportando: nenhum vídeo entra nem sai. */
  onBusy: (busy: boolean) => void
}

/**
 * Editar vídeo: o projeto inteiro (pedaços com velocidade, ao contrário e quadros parados, textos, cor, som e
 * divisão em arquivos) visto na hora no player, sem processar nada, e gravado de uma vez ao exportar.
 */
export function VideoEditor({ file, info, accept, onReplace, onBusy }: VideoEditorProps) {
  const { duration, hasAudio } = info
  const [project, setProject] = useState<VideoProject>(() => startProject(duration))
  const history = useEditHistory(project, setProject)
  const { change, endGroup } = history
  const [marked, setMarked] = useState<Selection>()
  const [textId, setTextId] = useState<number>()
  const [original, setOriginal] = useState(false)
  const [zoom, setZoom] = useState<number>(ZOOM_LEVELS[0])
  const [speedScope, setSpeedScope] = useState<SpeedScope>('all')
  const [panelRequest, setPanelRequest] = useState<PanelRequest>()
  const [spoken, setSpoken] = useState('')
  const [unplayable, setUnplayable] = useState(false)
  const [replacing, setReplacing] = useState<File[] | null>(null)
  const footer = useRef<HTMLDivElement>(null)
  const mainVideo = useRef<HTMLVideoElement>(null)
  const hintId = useId()
  const lookFilterId = `${filterIdBase(useId())}-look`

  const { cut, texts, color, sound } = project
  const { pieces } = cut
  const selection = liveSelection(pieces, marked)
  const selectedIndex = selection ? pieces.findIndex((piece) => piece.id === selection.id) : -1
  const selectedPiece = pieces[selectedIndex]
  const selectedText = texts.find((text) => text.id === textId)
  const preview = useVideoPreview(file, info, pieces)

  /* Prévia */

  const playback = useMemo(() => ({ pieces, sound, hasAudio, original, duration, proxies: preview.proxies }), [pieces, sound, hasAudio, original, duration, preview.proxies])
  const { player, time, playing, view } = useProjectPlayer(playback)
  const total = original ? duration : editedDuration(pieces)
  const shown = Math.min(time, total)
  const sourceNow = original ? shown : sourceTimeAt(pieces, shown).time

  const attachMain = useCallback(
    (element: HTMLVideoElement | null) => {
      mainVideo.current = element
      player.attachMain(element)
    },
    [player],
  )

  const attachReversed = useCallback((element: HTMLVideoElement | null) => player.attachReversed(element), [player])

  // O vídeo aberto e o som novo vão aos players por URLs temporárias, liberadas ao trocar ou sair.
  useEffect(() => {
    const element = mainVideo.current
    if (!element) return
    const url = URL.createObjectURL(file)
    element.src = url
    return () => {
      element.removeAttribute('src')
      element.load()
      URL.revokeObjectURL(url)
    }
  }, [file])

  const musicElement = useRef<HTMLAudioElement>(null)
  const attachMusic = useCallback(
    (element: HTMLAudioElement | null) => {
      musicElement.current = element
      player.attachMusic(element)
    },
    [player],
  )
  const musicFile = sound.music?.file
  useEffect(() => {
    const element = musicElement.current
    if (!element || !musicFile) return
    const url = URL.createObjectURL(musicFile)
    element.src = url
    return () => {
      element.pause()
      element.removeAttribute('src')
      element.load()
      URL.revokeObjectURL(url)
    }
  }, [musicFile])

  useLayoutEffect(() => {
    if (footer.current) setZoom(initialZoom(duration, footer.current.clientWidth))
  }, [duration])

  /** Tempo falado ao leitor de tela depois de mover a linha pelas setas (quando a pessoa para de apertar). */
  const speakTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(speakTimer.current), [])

  function scrub(at: number, keyboard = false) {
    player.seek(at)
    if (!keyboard) return
    window.clearTimeout(speakTimer.current)
    speakTimer.current = window.setTimeout(() => setSpoken(`${formatTime(at)} de ${formatTime(total)}`), SPEAK_DELAY)
  }

  const togglePlay = () => (playing ? player.pause() : player.play())

  /* Pedaços */

  function changeCut(next: Edit, message: string) {
    change((present) => ({ ...present, cut: next }))
    setMarked(undefined)
    setSpoken(message)
  }

  function split() {
    const next = splitAt(cut, shown)
    if (next) changeCut(next, `Dividido em ${formatTime(shown)}. Toque num pedaço para marcá-lo.`)
  }

  function remove() {
    if (!selection) return
    const next = removeSelection(cut, selection)
    if (!next) return
    const what = selectedPiece && isFreeze(selectedPiece) ? 'Quadro parado excluído.' : `Parte de ${formatTime(selection.start)} a ${formatTime(selection.end)} excluída.`
    changeCut(next, `${what} O vídeo agora tem ${formatTime(editedDuration(next.pieces))}.`)
  }

  function freeze() {
    const result = freezeAt(cut, shown)
    if (!result) return
    changeCut(result.edit, 'Quadro congelado por 2 segundos. O tempo parado muda no grupo Edição.')
    setMarked(selectPiece(result.edit, result.id))
    setTextId(undefined)
    setPanelRequest({ panel: 'edicao' })
  }

  /** Tocar num pedaço marca ele inteiro; tocar de novo no marcado desmarca. */
  function select(id: number) {
    endGroup()
    setMarked(selection?.id === id ? undefined : selectPiece(cut, id))
    setTextId(undefined)
  }

  /** Arrastar uma alça muda só a marca, e o player mostra o quadro daquela ponta. */
  function moveSelection(edge: Edge, sourceTime: number) {
    if (!selection || !selectedPiece) return
    const next = moveSelectionEdge(cut, selection, edge, sourceTime)
    setMarked(next)
    const offset = pieceOffsets(pieces)[selectedIndex] ?? 0
    // Na ponta de fim, o último quadro do pedaço (no fim exato já começa o seguinte).
    player.seek(Math.min(offset + pieceLength(selectedPiece) - 0.001, offset + offsetIn(selectedPiece, next[edge])))
  }

  /** O pedaço que Edição e Velocidade mudam: o marcado ou, com um pedaço só, ele. */
  const target = selectedPiece ?? (pieces.length === 1 ? pieces[0] : undefined)

  const changePiece = (update: (piece: Piece) => Piece, group?: string) => {
    if (target) change((present) => ({ ...present, cut: updatePiece(present.cut, target.id, update) }), group)
  }

  /* Textos */

  /** Abrir um texto que não aparece no ponto da linha leva a linha até onde ele começa. */
  function openText(id: number) {
    const text = texts.find((item) => item.id === id)
    if (text && !(sourceNow >= text.start && sourceNow < text.end)) scrub(Math.min(editedDuration(pieces), editedTimeAt(pieces, text.start) + 0.001))
    endGroup()
    setTextId(id)
    setMarked(undefined)
    setPanelRequest({ panel: 'texto' })
  }

  function addText() {
    if (texts.length >= TEXT_LIMITS.maxTexts) {
      setSpoken(`O limite é de ${TEXT_LIMITS.maxTexts} textos por vídeo.`)
      return
    }
    player.pause()
    const text = newText(project.nextTextId, sourceTimeAt(pieces, shown).time, duration)
    // Escrever no texto novo faz parte do mesmo passo: desfazer tira o texto inteiro.
    change((present) => ({ ...present, texts: [...present.texts, text], nextTextId: present.nextTextId + 1 }), textGroup(text.id))
    setTextId(text.id)
    setMarked(undefined)
    setPanelRequest({ panel: 'texto', force: true })
    setSpoken(`Texto novo, de ${formatTime(text.start)} a ${formatTime(text.end)} do vídeo original. Escreva no campo Texto.`)
  }

  const changeText = useCallback(
    (id: number, update: (text: VideoText) => VideoText) => change((present) => ({ ...present, texts: present.texts.map((text) => (text.id === id ? update(text) : text)) }), textGroup(id)),
    [change],
  )

  function duplicateText(id: number) {
    const source = texts.find((text) => text.id === id)
    if (!source || texts.length >= TEXT_LIMITS.maxTexts) return
    const copy = { ...source, id: project.nextTextId, y: Math.min(0.95, source.y + 0.1) }
    change((present) => ({ ...present, texts: [...present.texts, copy], nextTextId: present.nextTextId + 1 }), textGroup(copy.id))
    setTextId(copy.id)
    setSpoken('Texto duplicado.')
  }

  function removeText(id: number) {
    change((present) => ({ ...present, texts: present.texts.filter((text) => text.id !== id) }))
    setTextId(undefined)
    setSpoken('Texto excluído.')
  }

  function closeText() {
    endGroup()
    setTextId(undefined)
  }

  /* Cor, som e divisão */

  const changeColor = (update: (current: ColorEffect) => ColorEffect, key?: string) => change((present) => ({ ...present, color: update(present.color) }), key === undefined ? undefined : `cor-${key}`)
  const changeSound = (update: (current: VideoSound) => VideoSound, group?: string) => change((present) => ({ ...present, sound: update(present.sound) }), group)
  const changeSplit = (changes: Partial<VideoProject['split']>) => change((present) => ({ ...present, split: { ...present.split, ...changes } }), 'divisao')

  /* Exportação */

  const plans = useMemo(() => renderPlans(project, duration), [project, duration])
  const changes = useMemo(() => projectChanges(project, duration, hasAudio), [project, duration, hasAudio])
  const tidy = useMemo(() => tidyPieces(pieces, duration), [pieces, duration])
  const editedTotal = editedDuration(tidy)
  const splitProblem = videoSplitProblem(project.split, editedTotal)
  const blocker = saveBlocker(project, plans, duration, info) ?? undefined
  const stamp = useStamp(plans)
  const run = useCallback((task: RunTask) => exportVideo({ file, info, project }, task), [file, info, project])
  const exporter = useExport({ stamp, run, busyLabel: 'Exportando', doneLabel: plans.length > 1 ? 'Vídeos prontos' : 'Vídeo pronto' })
  const busy = exporter.phase === 'processing'
  useEffect(() => {
    onBusy(busy)
    if (busy) player.pause()
  }, [busy, onBusy, player])

  /* Grupos */

  const markedRange: TimeRange | null = selection && selectedPiece && !isFreeze(selectedPiece) ? { start: selection.start, end: selection.end } : null
  const replaceButton = (
    <FilePickerButton accept={accept} multiple={false} icon={Replace} className="justify-self-start" disabled={busy} onFiles={(files) => (history.canUndo ? setReplacing(files) : onReplace(files))}>
      Trocar de vídeo
    </FilePickerButton>
  )
  const contents: Record<string, ShellPanel['content']> = {
    edicao: <EditPanel info={info} target={target} total={editedTotal} split={project.split} splitProblem={splitProblem} onPiece={changePiece} onSplit={changeSplit} replace={replaceButton} disabled={busy} />,
    velocidade: (
      <SpeedPanel cut={cut} selected={selectedPiece} scope={speedScope} onScope={setSpeedScope} onSpeed={(speed) => change((present) => ({ ...present, cut: withSpeed(present.cut, speedScope, selectedPiece, speed) }))} />
    ),
    audio: <SoundPanel sound={sound} hasAudio={hasAudio} pieces={pieces} marked={markedRange} duration={duration} total={editedTotal} onSound={changeSound} disabled={busy} />,
    texto: (
      <TextsPanel
        texts={texts}
        selected={selectedText}
        sourceTime={sourceNow}
        onAdd={addText}
        onOpen={openText}
        onChange={changeText}
        onTime={(id, edge, at) => changeText(id, (text) => setTextEdge(text, edge, at, duration))}
        onDuplicate={duplicateText}
        onDelete={removeText}
        onClose={closeText}
        disabled={busy}
      />
    ),
    efeitos: <EffectsPanel color={color} onChange={changeColor} thumbnails={preview.thumbnails} duration={duration} sourceTime={sourceNow} disabled={busy} />,
  }
  const panels = (HOMES.find((home) => home.id === TOOL.id)?.panels ?? [])
    .filter(({ id }) => READY_PANELS.has(id))
    .map(({ id, title }): ShellPanel => ({ id, title: PANEL_TITLES[id] ?? title, icon: PANEL_ICONS[id] ?? SlidersHorizontal, content: contents[id] }))

  /* Prévia e barra */

  const matrix = original ? null : colorMatrix(color)
  const filterStyle = matrix ? { filter: `url(#${lookFilterId})` } : undefined
  const zoomIndex = ZOOM_LEVELS.findIndex((level) => level === zoom)
  const canSplit = !original && canSplitAt(cut, shown)
  const canDelete = !original && canRemoveSelection(cut, selection)
  const canFreeze = !original && freezeAt(cut, shown) !== null
  const splitMarks = useMemo(() => (splitProblem === null ? splitPoints(project.split, editedTotal) : []), [splitProblem, project.split, editedTotal])
  const reverseStatus =
    preview.reverseProgress !== null
      ? `Preparando a prévia ao contrário… ${Math.round(preview.reverseProgress * 100)}%`
      : preview.reverseFailed
        ? 'Neste navegador, a prévia ao contrário mostra os quadros sem som. O arquivo sai com o som invertido.'
        : null

  return (
    <>
      <EditorShell
        title={TOOL.title}
        fileName={file.name}
        backTo="/videos"
        history={history}
        original={{ active: original, onChange: setOriginal }}
        actions={<ToolMenuButton media="video" />}
        onDelete={canDelete ? remove : undefined}
        panelRequest={panelRequest}
        preview={
          <div className="flex size-full flex-col gap-2">
            {matrix && <ColorFilterDefs filters={[{ id: lookFilterId, matrix }]} />}
            <div className="relative min-h-0 flex-1">
              <video
                ref={attachMain}
                playsInline
                preload="auto"
                aria-label={original ? `Vídeo ${file.name}, original` : `Vídeo ${file.name}, como está ficando`}
                onClick={togglePlay}
                onError={() => setUnplayable(true)}
                className="size-full rounded-lg bg-bg object-contain"
                style={filterStyle}
              />
              <video
                ref={attachReversed}
                playsInline
                preload="auto"
                aria-hidden="true"
                tabIndex={-1}
                onClick={togglePlay}
                // Escondido sem sair do lugar: continua pronto para mostrar o quadro quando o pedaço chega.
                className={cx('absolute inset-0 size-full rounded-lg bg-bg object-contain', (view !== 'reversed' || original) && 'invisible')}
                style={filterStyle}
              />
              {/* O som novo: tocado junto, no lugar e no volume certos. */}
              <audio ref={attachMusic} preload="auto" className="hidden" />
              {!original && (
                <TextLayer
                  video={mainVideo}
                  texts={texts}
                  sourceTime={sourceNow}
                  selectedId={selectedText?.id}
                  onSelect={openText}
                  onMove={(id, x, y) => changeText(id, (text) => ({ ...text, x, y }))}
                  disabled={busy}
                />
              )}
            </div>
            {unplayable && <p className="shrink-0 text-sm text-fg-muted">Este navegador não consegue mostrar este vídeo, mas você ainda pode editá-lo pela barra abaixo.</p>}
            {reverseStatus && !original && <p className="shrink-0 text-caption font-normal text-fg-muted tabular-nums">{reverseStatus}</p>}
            <p role="status" className="sr-only">
              {spoken}
            </p>
          </div>
        }
        footer={
          <div ref={footer} className="grid gap-2 px-2 py-2 lg:px-3">
            <div className="flex items-center gap-1.5">
              <IconButton icon={playing ? Pause : Play} label={playing ? 'Pausar' : original ? 'Tocar o original' : 'Tocar o vídeo editado'} variant="secondary" tooltipAlign="start" onClick={togglePlay} disabled={busy || unplayable} />
              {!original && (
                <>
                  <Button icon={SquareSplitHorizontal} className="max-sm:px-3" onClick={split} disabled={busy || !canSplit}>
                    <span className="max-sm:sr-only">Dividir</span>
                  </Button>
                  <Button icon={Trash2} className="max-sm:px-3" onClick={remove} disabled={busy || !canDelete}>
                    <span className="max-sm:sr-only">Excluir</span>
                  </Button>
                  <Button icon={Snowflake} className="max-sm:px-3" onClick={freeze} disabled={busy || !canFreeze}>
                    <span className="max-sm:sr-only">Congelar</span>
                  </Button>
                  <TextButton onClick={addText} disabled={busy} />
                </>
              )}
            </div>
            <EditTimeline
              key={original ? 'original' : 'edicao'}
              edit={original ? initialEdit(duration) : cut}
              duration={duration}
              selection={original ? undefined : selection}
              thumbnails={preview.thumbnails}
              pixelsPerSecond={zoom}
              time={shown}
              onScrub={scrub}
              onSelect={select}
              onSelectionEdge={moveSelection}
              disabled={busy || original}
              hintId={hintId}
              label={original ? 'Linha do tempo do vídeo original' : 'Linha do tempo do vídeo editado'}
              silences={original ? [] : sound.silences}
              splits={original ? [] : splitMarks}
              texts={original ? [] : texts}
              selectedTextId={selectedText?.id}
              onSelectText={openText}
              onTextEdge={(id, edge, at) => changeText(id, (text) => setTextEdge(text, edge, at, duration))}
            />
            <div className="flex items-center justify-between gap-3 text-xs tabular-nums">
              <span className="text-fg">{formatTime(shown)}</span>
              <div className="flex gap-1">
                <IconButton icon={ZoomOut} size="sm" label="Diminuir o zoom da barra" onClick={() => setZoom(ZOOM_LEVELS[zoomIndex - 1] ?? zoom)} disabled={zoomIndex <= 0} />
                <IconButton icon={ZoomIn} size="sm" label="Aumentar o zoom da barra" tooltipAlign="end" onClick={() => setZoom(ZOOM_LEVELS[zoomIndex + 1] ?? zoom)} disabled={zoomIndex >= ZOOM_LEVELS.length - 1} />
              </div>
              <span className="text-fg-muted">
                <span className="sr-only">Duração: </span>
                {formatTime(total)}
              </span>
            </div>
            <p id={hintId} className="sr-only">
              Para tirar uma parte: toque no vídeo na barra, arraste as alças até cobrir só o que quer tirar e toque em Excluir. Arrastar a barra, ou as setas, leva a linha a um ponto; Dividir corta o vídeo ali, e Congelar para a imagem ali.
            </p>
          </div>
        }
        panels={panels}
        exporter={exporter}
        exportBlocker={blocker}
        exportOptions={<ExportSummary project={project} pieces={tidy} plans={plans} changes={changes} total={editedTotal} hasAudio={hasAudio} extraTracks={info.extraTracks} />}
      />
      <ConfirmDialog
        open={replacing !== null}
        title="Trocar de vídeo?"
        description="O que você mudou neste vídeo ainda não foi exportado e se perde."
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
