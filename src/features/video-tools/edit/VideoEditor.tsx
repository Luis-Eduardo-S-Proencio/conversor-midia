import { Crop, FilePlus2, Gauge, Pause, Play, Replace, Scissors, Snowflake, SlidersHorizontal, Sparkles, SquareSplitHorizontal, Trash2, Type, Volume2, ZoomIn, ZoomOut, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import { useSearchParams } from 'react-router'
import { HOMES } from '../../../app/catalog/homes'
import { toolById } from '../../../app/tool-catalog'
import { CropArea } from '../../../components/tool/CropArea'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { filterIdBase } from '../../../components/tool/filter-id'
import { ColorFilterDefs } from '../../../components/tool/FilterGrid'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { BusyNote } from '../../../components/ui/BusyNote'
import { Button, IconButton } from '../../../components/ui/Button'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { useToast } from '../../../components/ui/toast-context'
import { useMediaQuery } from '../../../components/ui/useMediaQuery'
import { subjectOf } from '../../../core/operation'
import { aspectRatio, parseAspect, type AspectChoice } from '../../../core/crop-fields'
import type { TimeRange } from '../../../core/audio/ranges'
import { splitPoints } from '../../../core/audio/edit'
import { centeredAspectCrop, type CropRect } from '../../../core/image/crop'
import type { OrientationStep } from '../../../core/image/orientation'
import type { Dimensions } from '../../../core/image/resize'
import { codecLabel } from '../../../core/video/formats'
import { MIN_VIDEO_CROP_SIDE } from '../../../core/video/crop'
import { colorMatrix, type ColorEffect } from '../../../core/video/effects'
import { PLAIN_FRAME, cropFraction, cropPixels, framedSize, outputSize, turnFrame, type VideoFrame } from '../../../core/video/frame'
import { incompleteNotice } from '../../../core/video/messages'
import { freeCorner, type VideoImage, type VideoMark, type VideoSubtitles } from '../../../core/video/overlays'
import { setMusicEdge } from '../../../core/video/music'
import { addClips, clipsOf, leadClip, piecesHaveAudio, projectChanges, projectEdges, removeClip, renderPlans, startProject, videoSplitProblem, type VideoProject, type VideoSound } from '../../../core/video/project'
import { saveBlocker } from '../../../core/video/save-check'
import { FRAMES_DEFAULTS, coverTime, frameTimes, type CoverChoice, type FramesChoice } from '../../../core/video/stills'
import { TEXT_LIMITS, newText, setTextEdge, type VideoText } from '../../../core/video/text'
import { formatTime } from '../../../core/video/time'
import { ZOOM_LIMITS, newZoom, zoomAt, type VideoZoom } from '../../../core/video/zoom'
import {
  canRemoveSelection,
  canSplitAt,
  editedDuration,
  editedTimeAt,
  freezeAt,
  isFreeze,
  movePiece,
  newSpanAt,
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
import { clipsEdit, pieceClip } from '../../../core/video/clips'
import type { VideoInfo } from '../../../workers/video-protocol'
import { EditorShell, WIDE, type PanelRequest, type ShellPanel } from '../../editor/EditorShell'
import { useEditHistory } from '../../editor/useEditHistory'
import { useExport } from '../../editor/useExport'
import { useStamp } from '../../editor/useStamp'
import type { KitFile } from '../../kit/types'
import type { RunTask } from '../../kit/useRun'
import { clipOf, type ClipFile } from './clip-files'
import { EditTimeline } from './EditTimeline'
import { MusicSection, MusicVolume } from './MusicPanel'
import { Caption, EditPanel, Section, SoundPanel, SpeedPanel, TextsPanel, type SpeedScope } from './EditPanels'
import { EffectsPanel } from './EffectsPanel'
import { ExportOptions } from './ExportSummary'
import { exportCover, exportFrames, exportVideo } from './export-video'
import { FramePanel, type FrameTab } from './FramePanel'
import { FrameStage } from './FrameStage'
import { OverlayLayer } from './OverlayLayer'
import { ImagesSection, MarkSection, SubtitlesSection } from './OverlayPanels'
import { PHONE_PANELS } from './phone/panels'
import { PhoneEditor } from './phone/PhoneEditor'
import { PhoneTextLayer } from './phone/PhoneTextLayer'
import type { Picked } from './phone/lanes'
import { usePhoneEdit } from './phone/usePhoneEdit'
import { TextLayer } from './TextLayer'
import { ZoomLayer } from './ZoomLayer'
import { TextButton } from './TextPanel'
import { TARGET_QUERIES, ZOOM_LEVELS, initialZoom, type ExportTarget } from './settings'
import { useProjectPlayer } from './useProjectPlayer'
import { useVideoPreview } from './useVideoPreview'

const TOOL = toolById('video-edit')

const PANEL_ICONS: Record<string, LucideIcon> = { edicao: Scissors, velocidade: Gauge, audio: Volume2, texto: Type, efeitos: Sparkles, enquadramento: Crop }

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

/** Os vídeos prontos, como o editor os usa, pelo identificador. */
function readySources(files: ReadonlyArray<KitFile<VideoInfo>>): Map<string, ClipFile> {
  return new Map(files.flatMap(({ id, file, info, status }) => (status === 'ready' && info ? [[id, { clip: clipOf(id, file, info), file, info }] as const] : [])))
}

/** O vídeo girado (sem recorte): os campos e a área do recorte são em pixels dele. */
const orientedOf = (clip: Dimensions, frame: VideoFrame) => framedSize(clip, { orientation: frame.orientation, crop: null })

/** O projeto ao abrir: os vídeos prontos e, se um atalho pediu uma proporção (?proporcao=9:16), o recorte nela. */
function openingProject(sources: readonly ClipFile[], aspect: AspectChoice | undefined): VideoProject {
  const project = startProject(sources.map(({ clip }) => clip))
  const ratio = aspect ? aspectRatio(aspect) : undefined
  const [lead] = sources
  if (!ratio || !lead) return project
  const size = orientedOf(lead.clip, project.frame)
  return { ...project, frame: { ...project.frame, crop: cropFraction(centeredAspectCrop(size, ratio), size) } }
}

/** O que a página entrega ao editor depois de abrir: os vídeos novos entram no fim. */
export interface VideoEditorHandle {
  receive: (files: ReadonlyArray<KitFile<VideoInfo>>) => void
}

/** No celular, os painéis que mudam uma parte do vídeo: abertos sem nada selecionado, valem para a que está na linha. */
const PART_PANELS = new Set(['edicao', 'audio', 'reverso', 'imagens', 'ordem'])

interface VideoEditorProps {
  /** Os arquivos abertos (prontos, abrindo e recusados), na ordem em que entraram. */
  files: ReadonlyArray<KitFile<VideoInfo>>
  problems: readonly string[]
  onDismissProblems: () => void
  accept: string
  onAdd: (files: File[]) => void
  /** Outros vídeos no lugar destes (começar de novo). */
  onReplace: (files: File[]) => void
  /** Exportando: nenhum vídeo entra nem sai. */
  onBusy: (busy: boolean) => void
  ref?: Ref<VideoEditorHandle>
}

/**
 * Editar vídeo: o projeto inteiro (os vídeos abertos, um depois do outro; pedaços com velocidade, ao contrário e
 * quadros parados; textos, imagens, legendas e marca d'água; cor; enquadramento; som; divisão em arquivos) visto na
 * hora no player, sem processar nada, e gravado de uma vez ao exportar, como vídeo, quadros ou capa.
 */
export function VideoEditor({ files, problems, onDismissProblems, accept, onAdd, onReplace, onBusy, ref }: VideoEditorProps) {
  const [params] = useSearchParams()
  const sources = useMemo(() => readySources(files), [files])
  const [startAspect] = useState(() => parseAspect(params.get('proporcao')))
  const [project, setProject] = useState<VideoProject>(() => openingProject([...sources.values()], startAspect))
  const history = useEditHistory(project, setProject)
  const { change, endGroup } = history
  const known = useRef(new Set(project.clips.map((clip) => clip.id)))
  const [marked, setMarked] = useState<Selection>()
  const [textId, setTextId] = useState<number>()
  const [musicId, setMusicId] = useState<number>()
  const [zoomId, setZoomId] = useState<number>()
  const [original, setOriginal] = useState(false)
  const [zoom, setZoom] = useState<number>(ZOOM_LEVELS[0])
  /** O que a pessoa escolheu em "Vale para"; sem escolha, o segmento selecionado ou, sem nenhum, o vídeo todo. */
  const [chosenScope, setChosenScope] = useState<SpeedScope>()
  const [panelRequest, setPanelRequest] = useState<PanelRequest>()
  const wide = useMediaQuery(WIDE)
  const toast = useToast()
  const [activePanel, setActivePanel] = useState<string | null>(null)
  const [frameTab, setFrameTab] = useState<FrameTab>(() => ({ proporcao: 'ratio', zoom: 'zoom' } as const)[params.get('aba') ?? ''] ?? 'crop')
  const [aspect, setAspect] = useState<AspectChoice>(startAspect ?? 'free')
  const [spoken, setSpoken] = useState('')
  /** Tempo falado ao leitor de tela depois de mover a linha pelas setas (quando a pessoa para de apertar). */
  const speakTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(speakTimer.current), [])
  // O aviso de uma ação vale mais que o tempo ainda por falar: sem cancelar, Congelar logo depois das setas era
  // anunciado e, um instante depois, trocado pelo tempo.
  const say = useCallback((message: string) => {
    window.clearTimeout(speakTimer.current)
    setSpoken(message)
  }, [])
  const [unplayable, setUnplayable] = useState<ReadonlySet<string>>(new Set())
  const [replacing, setReplacing] = useState<File[] | null>(null)
  const [target, setTarget] = useState<ExportTarget>(() => TARGET_QUERIES[params.get('saida') ?? ''] ?? 'video')
  const [frames, setFrames] = useState<FramesChoice>(FRAMES_DEFAULTS)
  const [coverAt, setCoverAt] = useState<string | null>(null)
  const [coverLook, setCoverLook] = useState<Omit<CoverChoice, 'at'>>({ side: 0, format: 'jpeg' })
  const footer = useRef<HTMLDivElement>(null)
  const hintId = useId()
  const lookFilterId = `${filterIdBase(useId())}-look`

  const { clips, cut, texts, color, sound, frame, zooms } = project
  const { pieces } = cut
  const edges = useMemo(() => projectEdges({ clips }), [clips])
  const duration = edges.at(-1) ?? 0
  const queue = useMemo(() => clips.flatMap((clip) => sources.get(clip.id) ?? []), [clips, sources])
  // Um vídeo que não veio inteiro é dito ao abrir, e de novo na lista dos vídeos e ao exportar.
  const incomplete = queue.flatMap(({ clip, info }) => incompleteNotice(info, clip.name) ?? [])
  const latestIncomplete = incomplete.at(-1)
  useEffect(() => {
    if (latestIncomplete) toast({ message: latestIncomplete, action: { label: 'Entendi', onClick: () => {} } })
  }, [latestIncomplete, toast])
  const sourceOf = (clip: { id: string } | undefined) => (clip ? sources.get(clip.id) : undefined)

  // Os vídeos que terminaram de abrir entram no fim, todos de uma vez (quando nenhum ainda está abrindo), num passo de desfazer.
  useImperativeHandle(
    ref,
    () => ({
      receive(all) {
        if (all.some((item) => item.status === 'opening')) return
        const fresh = [...readySources(all).values()].filter(({ clip }) => !known.current.has(clip.id))
        if (fresh.length === 0) return
        for (const { clip } of fresh) known.current.add(clip.id)
        change((present) => addClips(present, fresh.map(({ clip }) => clip)))
        const message = fresh.length === 1 ? `${fresh[0]?.clip.name} foi adicionado ao fim do vídeo.` : `${fresh.length} vídeos foram adicionados ao fim do vídeo.`
        // No celular, o fim da barra costuma estar fora da vista: o aviso aparece na tela.
        if (wide) say(message)
        else toast({ message })
      },
    }),
    [change, say, toast, wide],
  )

  // No celular, o que se marca é sempre a parte inteira (as pontas dela já são o corte).
  const selection = wide ? liveSelection(pieces, marked) : marked && selectPiece(cut, marked.id)
  const selectedIndex = selection ? pieces.findIndex((piece) => piece.id === selection.id) : -1
  const selectedPiece = pieces[selectedIndex]
  const speedScope = chosenScope ?? (selectedPiece && !isFreeze(selectedPiece) ? 'piece' : 'all')
  const selectedText = texts.find((text) => text.id === textId)
  const selectedZoom = zooms.find((item) => item.id === zoomId)
  const selectedMusic = sound.music.find((music) => music.id === musicId)
  const preview = useVideoPreview(queue, edges, pieces)

  /* Prévia */

  const playback = useMemo(() => ({ pieces, sound, clips, original, proxies: preview.proxies }), [pieces, sound, clips, original, preview.proxies])
  const { player, time, playing, view } = useProjectPlayer(playback)
  const wholeEdit = useMemo(() => clipsEdit(clips), [clips])
  const total = original ? duration : editedDuration(pieces)
  const shown = Math.min(time, total)
  const sourceNow = original ? shown : sourceTimeAt(pieces, shown).time

  useLayoutEffect(() => {
    if (footer.current) setZoom(initialZoom(duration, footer.current.clientWidth))
  }, [duration])

  function scrub(at: number, keyboard = false) {
    player.seek(at)
    if (!keyboard) return
    window.clearTimeout(speakTimer.current)
    speakTimer.current = window.setTimeout(() => setSpoken(`${formatTime(at)} de ${formatTime(total)}`), SPEAK_DELAY)
  }

  /* No celular, uma coisa selecionada de cada vez, e a tela própria dele (phone/) */

  const picked: Picked | null = selectedPiece ? { kind: 'video', id: selectedPiece.id } : selectedText ? { kind: 'text', id: selectedText.id } : selectedMusic ? { kind: 'music', id: selectedMusic.id } : null
  function setPicked(next: Picked | null) {
    setMarked(next?.kind === 'video' ? { id: next.id, start: 0, end: 0 } : undefined)
    setTextId(next?.kind === 'text' ? next.id : undefined)
    setMusicId(next?.kind === 'music' ? next.id : undefined)
    setChosenScope(undefined)
  }
  const openPanel = (panel: string | null) => setPanelRequest({ panel: panel ?? '' })
  const phone = usePhoneEdit({ project, duration, total, time: shown, sourceTime: sourceNow, playing, player, change, endGroup, picked, onPick: setPicked, active: activePanel, onOpen: openPanel })

  function changePanel(next: string | null) {
    const before = activePanel
    setActivePanel(next)
    if (wide) return
    // O que se fez num painel é um passo; o gesto seguinte, outro.
    endGroup()
    if (before?.startsWith('texto-') && !next?.startsWith('texto-')) phone.dropEmptyTexts()
    if (next && PART_PANELS.has(next)) phone.pickUnderLine()
    else if (next === null && before && PART_PANELS.has(before)) setPicked(null)
  }

  const togglePlay = () => (wide ? (playing ? player.pause() : player.play()) : phone.togglePlay())

  /** Um toque na prévia, fora dos textos: fecha o que está aberto, larga o selecionado ou, sem nada disso, toca. */
  function tapStage() {
    if (activePanel === null && picked) setPicked(null)
    else if (activePanel === null || activePanel === 'cortar' || playing) togglePlay()
    else openPanel(null)
  }

  /* Pedaços */

  function changeCut(next: Edit, message: string) {
    change((present) => ({ ...present, cut: next }))
    setMarked(undefined)
    say(message)
  }

  function split() {
    const next = splitAt(cut, shown)
    if (next) changeCut(next, `Dividido em ${formatTime(shown)}. Toque em um segmento para selecioná-lo.`)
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
    changeCut(result.edit, 'Quadro congelado por 2 segundos. A duração pode ser alterada no grupo Edição.')
    setMarked(selectPiece(result.edit, result.id))
    setTextId(undefined)
    setPanelRequest({ panel: 'edicao' })
  }

  /** Muda o pedaço marcado de lugar; a marca vai junto, e a linha vai para o começo dele. */
  function moveSelected(direction: -1 | 1) {
    if (!selectedPiece) return
    const next = movePiece(cut, selectedPiece.id, direction)
    if (!next) return
    change((present) => ({ ...present, cut: next }))
    const index = next.pieces.findIndex((piece) => piece.id === selectedPiece.id)
    player.seek(pieceOffsets(next.pieces)[index] ?? 0)
    say(`Segmento movido para a posição ${index + 1} de ${next.pieces.length}.`)
  }

  /** Tocar num pedaço marca ele inteiro; tocar de novo no marcado desmarca. */
  function select(id: number) {
    endGroup()
    setMarked(selection?.id === id ? undefined : selectPiece(cut, id))
    setChosenScope(undefined)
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
  const pieceTarget = selectedPiece ?? (pieces.length === 1 ? pieces[0] : undefined)

  const changePiece = (update: (piece: Piece) => Piece, group?: string) => {
    if (pieceTarget) change((present) => ({ ...present, cut: updatePiece(present.cut, pieceTarget.id, update) }), group)
  }

  /* Vídeos */

  function removeVideo(id: string) {
    const index = clips.findIndex((clip) => clip.id === id)
    const next = removeClip(project, index)
    if (!next) return
    change(next)
    setMarked(undefined)
    say(`${clips[index]?.name ?? 'O vídeo'} foi removido da edição. Use Desfazer para restaurá-lo.`)
  }

  /* Textos */

  /** Abrir um texto que não aparece no ponto da linha leva a linha até onde ele começa. */
  function openText(id: number) {
    if (!wide) {
      phone.pick({ kind: 'text', id })
      openPanel('texto-escrever')
      return
    }
    const text = texts.find((item) => item.id === id)
    if (text && !(sourceNow >= text.start && sourceNow < text.end)) scrub(Math.min(editedDuration(pieces), editedTimeAt(pieces, text.start) + 0.001))
    endGroup()
    setTextId(id)
    setMarked(undefined)
    setPanelRequest({ panel: 'texto' })
  }

  function addText() {
    if (!wide) return phone.addText()
    if (texts.length >= TEXT_LIMITS.maxTexts) {
      say(`O limite é de ${TEXT_LIMITS.maxTexts} textos por vídeo.`)
      return
    }
    player.pause()
    const span = newSpanAt(pieces, shown, TEXT_LIMITS.defaultDuration, TEXT_LIMITS.leastDuration)
    const text = { ...newText(project.nextTextId, span.start, duration), start: span.start, end: Math.min(duration, span.end) }
    // No fim exato do vídeo nenhum texto aparece mais: a linha volta um pouco, para a pessoa ver o que escreve.
    if (sourceNow >= text.end) player.seek(Math.max(0, shown - 0.05))
    // Escrever no texto novo faz parte do mesmo passo: desfazer tira o texto inteiro.
    change((present) => ({ ...present, texts: [...present.texts, text], nextTextId: present.nextTextId + 1 }), textGroup(text.id))
    setTextId(text.id)
    setMarked(undefined)
    setPanelRequest({ panel: 'texto' })
    say(`Novo texto, de ${formatTime(text.start)} a ${formatTime(text.end)} do vídeo original. Digite no campo Texto.`)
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
    say('Texto duplicado.')
  }

  function removeText(id: number) {
    change((present) => ({ ...present, texts: present.texts.filter((text) => text.id !== id) }))
    setTextId(undefined)
    say('Texto excluído.')
  }

  function closeText() {
    endGroup()
    setTextId(undefined)
  }

  /* Imagens, legendas e marca d'água */

  const takenPlaces = ({ images, mark }: VideoProject) => [...images, ...(mark ? [mark] : [])].map((item) => item.place)
  const addImage = (image: Omit<VideoImage, 'id'>) => {
    change((present) => ({ ...present, images: [...present.images, { ...image, id: present.nextImageId, place: freeCorner(takenPlaces(present)) }], nextImageId: present.nextImageId + 1 }))
    say(`${image.name} foi adicionada ao vídeo.`)
  }
  const changeImage = (id: number, update: (image: VideoImage) => VideoImage, group?: string) => change((present) => ({ ...present, images: present.images.map((image) => (image.id === id ? update(image) : image)) }), group)
  const removeImage = (id: number) => change((present) => ({ ...present, images: present.images.filter((image) => image.id !== id) }))
  const changeSubtitles = (update: (current: VideoSubtitles | null) => VideoSubtitles | null, group?: string) => change((present) => ({ ...present, subtitles: update(present.subtitles) }), group)
  const changeMark = (update: (current: VideoMark | null) => VideoMark | null, group?: string) => change((present) => ({ ...present, mark: update(present.mark) }), group)

  /* Enquadramento */

  const lead = leadClip(project, tidyPieces(pieces, edges)) ?? clips[0]
  const leadOriented = lead ? orientedOf(lead, frame) : { width: 1, height: 1 }
  const changeFrame = (update: (current: VideoFrame) => VideoFrame, group?: string) => change((present) => ({ ...present, frame: update(present.frame) }), group)

  function turn(step: OrientationStep) {
    changeFrame((current) => turnFrame(current, step))
    // Girando de lado, a proporção do recorte troca de sentido: a escolha volta a Livre (o quadrado continua).
    if ((step === 'rotate-left' || step === 'rotate-right') && aspect !== '1:1') setAspect('free')
  }

  /** A área arrastada sobre o vídeo à vista, em frações: menor que 16 px do primeiro vídeo, não vale. */
  function dragCrop(rect: CropRect, size: Dimensions) {
    const next = cropFraction(rect, size)
    if (next && (next.width * leadOriented.width < MIN_VIDEO_CROP_SIDE || next.height * leadOriented.height < MIN_VIDEO_CROP_SIDE)) return
    changeFrame((current) => ({ ...current, crop: next }), 'recorte-area')
  }

  /* Zoom em trechos */

  /** A velocidade do pedaço em que o zoom começa: a duração que a pessoa escolhe é a do vídeo editado. */
  const speedAt = (at: number) => pieces.find((piece) => !isFreeze(piece) && at >= piece.start - 1e-6 && at < piece.end)?.speed ?? 1

  /** Escolher um zoom leva a linha ao meio dele, onde a aproximação aparece inteira. */
  function selectZoom(item: VideoZoom | undefined) {
    endGroup()
    setZoomId(item?.id)
    if (item && !(sourceNow >= item.start && sourceNow < item.end)) scrub(editedTimeAt(pieces, (item.start + item.end) / 2))
  }

  function addZoom() {
    player.pause()
    const item = newZoom(project.nextZoomId, sourceNow, duration, ZOOM_LIMITS.defaultDuration * speedAt(sourceNow))
    change((present) => ({ ...present, zooms: [...present.zooms, item], nextZoomId: present.nextZoomId + 1 }))
    setZoomId(item.id)
    scrub(editedTimeAt(pieces, (item.start + item.end) / 2))
    say(`Zoom de ${formatTime(item.start)} a ${formatTime(item.end)} do vídeo original.`)
  }

  const changeZoom = (id: number, update: (item: VideoZoom) => VideoZoom, group?: string) => change((present) => ({ ...present, zooms: present.zooms.map((item) => (item.id === id ? update(item) : item)) }), group && `zoom-${id}-${group}`)

  function removeZoom(id: number) {
    change((present) => ({ ...present, zooms: present.zooms.filter((item) => item.id !== id) }))
    setZoomId(undefined)
    say('Zoom excluído.')
  }

  /* Cor, som e divisão */

  const changeColor = (update: (current: ColorEffect) => ColorEffect, key?: string) => change((present) => ({ ...present, color: update(present.color) }), key === undefined ? undefined : `cor-${key}`)
  const changeSound = (update: (current: VideoSound) => VideoSound, group?: string) => change((present) => ({ ...present, sound: update(present.sound) }), group)

  /** Abrir um áudio que não toca no ponto da linha leva a linha até onde ele começa. */
  function selectMusic(id: number | undefined) {
    const music = sound.music.find((item) => item.id === id)
    if (music && !original && !(shown >= music.start && shown < music.end)) scrub(Math.min(editedDuration(pieces), music.start))
    endGroup()
    setMusicId(id)
  }

  /** Tocar em um bloco da faixa de áudios abre o painel Áudio com ele. */
  function openMusic(id: number) {
    selectMusic(id)
    setMarked(undefined)
    setPanelRequest({ panel: 'audio' })
  }

  /** As alças de um bloco da faixa: cada arraste é um passo de desfazer. */
  const changeMusicEdge = (id: number, edge: 'start' | 'end', value: number) =>
    changeSound((current) => ({ ...current, music: current.music.map((item) => (item.id === id ? setMusicEdge(item, edge, value, editedDuration(pieces)) : item)) }), `musica-${id}-${edge}`)
  const changeSplit = (changes: Partial<VideoProject['split']>) => change((present) => ({ ...present, split: { ...present.split, ...changes } }), 'divisao')

  /* Exportação */

  const plans = useMemo(() => renderPlans(project), [project])
  const changes = useMemo(() => projectChanges(project), [project])
  const tidy = useMemo(() => tidyPieces(pieces, edges), [pieces, edges])
  const editedTotal = editedDuration(tidy)
  const used = useMemo(() => clipsOf(project, tidy), [project, tidy])
  const hasAudio = piecesHaveAudio(project, pieces)
  const output = useMemo(() => (lead ? outputSize(lead, frame) : { width: 2, height: 2 }), [lead, frame])
  const splitProblem = videoSplitProblem(project.split, editedTotal)
  const capsOf = useCallback((clip: { id: string }) => {
    const info = sources.get(clip.id)?.info
    if (!info) throw new Error(`Vídeo sem dados: ${clip.id}`)
    return info
  }, [sources])
  const cover = useMemo<CoverChoice>(() => ({ ...coverLook, at: coverAt ?? formatTime(shown) }), [coverLook, coverAt, shown])
  const unreadable = used.find((clip) => !capsOf(clip).canDecodeVideo)
  const stillsProblem = unreadable ? `Este navegador não consegue ler a imagem de ${unreadable.name} (${codecLabel(capsOf(unreadable).codec)}). Use o Chrome, o Edge ou o Safari.` : null
  const times = target === 'frames' ? frameTimes(frames, editedTotal) : coverTime(cover.at, editedTotal)
  const blocker = (target === 'video' ? saveBlocker(project, plans, capsOf) : (stillsProblem ?? (times.ok ? null : times.message))) ?? undefined
  const stamp = useStamp(plans, target, frames, cover)
  const run = useCallback(
    (task: RunTask) => {
      const source = { project, files: sources }
      if (target === 'frames') return exportFrames(source, frames, task)
      if (target === 'cover') return exportCover(source, cover, task)
      return exportVideo(source, task)
    },
    [project, sources, target, frames, cover],
  )
  const labels = target === 'frames' ? { busyLabel: 'Lendo os quadros', doneLabel: 'Quadros prontos' } : target === 'cover' ? { busyLabel: 'Criando a capa', doneLabel: 'Capa pronta' } : { busyLabel: 'Exportando', doneLabel: plans.length > 1 ? 'Vídeos prontos' : 'Vídeo pronto' }
  const exporter = useExport({ stamp, run, ...labels, subject: subjectOf(clips.map((clip) => clip.name), { one: 'vídeo', many: 'vídeos' }) })
  const busy = exporter.phase === 'processing'
  useEffect(() => {
    onBusy(busy)
    if (busy) player.pause()
  }, [busy, onBusy, player])

  /* Grupos */

  const markedRange: TimeRange | null = selection && selectedPiece && !isFreeze(selectedPiece) ? { start: selection.start, end: selection.end } : null
  const moves = selectedPiece && pieces.length > 1 ? { back: movePiece(cut, selectedPiece.id, -1) !== null, forward: movePiece(cut, selectedPiece.id, 1) !== null } : null
  const videos = used.flatMap((clip) => sourceOf(clip) ?? [])
  const opening = files.filter((item) => item.status === 'opening').map((item) => item.file.name)
  const addButton = (
    <FilePickerButton accept={accept} icon={FilePlus2} disabled={busy} onFiles={onAdd}>
      Adicionar vídeos
    </FilePickerButton>
  )
  const replaceButton = (
    <FilePickerButton accept={accept} icon={Replace} variant="ghost" disabled={busy} onFiles={(chosen) => (history.canUndo ? setReplacing(chosen) : onReplace(chosen))}>
      Trocar de vídeo
    </FilePickerButton>
  )
  const textList = (
    <TextsPanel
      texts={texts}
      selected={wide ? selectedText : undefined}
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
  )
  const editPanel = (part?: 'segment' | 'files' | 'videos') => (
      <EditPanel
        part={part}
        phone={!wide}
        target={pieceTarget}
        moves={wide ? moves : null}
        onMove={moveSelected}
        total={editedTotal}
        split={project.split}
        splitProblem={splitProblem}
        onPiece={changePiece}
        onSplit={changeSplit}
        videos={videos}
        opening={opening}
        problems={problems}
        onDismissProblems={onDismissProblems}
        onRemoveVideo={removeVideo}
        add={addButton}
        replace={replaceButton}
        disabled={busy}
      />
  )
  const musicSection = (
          <MusicSection
            sound={sound}
            hasAudio={hasAudio}
            total={editedTotal}
            now={wide ? (original ? editedTimeAt(pieces, shown) : shown) : sound.music.length === 0 ? 0 : shown}
            selected={selectedMusic}
            onSelect={(id) => {
              if (wide) return selectMusic(id)
              // No celular, o áudio novo (ou o tocado na lista) fica selecionado na barra, com o volume aberto.
              phone.pick(id === undefined ? null : { kind: 'music', id })
              if (id !== undefined) openPanel('musica-volume')
            }}
            onSound={changeSound}
            onSay={wide ? say : phone.say}
            phone={!wide}
            disabled={busy}
          />
  )
  const framePanel = (only?: FrameTab) => (
      <FramePanel
        only={only}
        frame={frame}
        tab={frameTab}
        onTab={setFrameTab}
        oriented={leadOriented}
        leadName={clips.length > 1 ? lead?.name : undefined}
        aspect={aspect}
        onAspect={setAspect}
        onFrame={changeFrame}
        onTurn={turn}
        output={output}
        zoom={{ zooms, selected: selectedZoom, onSelect: (id) => selectZoom(zooms.find((item) => item.id === id)), onAdd: addZoom, onChange: changeZoom, onRemove: removeZoom, sourceTime: sourceNow, duration, speed: selectedZoom ? speedAt(selectedZoom.start) : 1 }}
        disabled={busy}
      />
  )
  const imagesSection = <ImagesSection images={project.images} marked={markedRange} onAdd={addImage} onChange={changeImage} onRemove={removeImage} disabled={busy} />
  const subtitlesSection = <SubtitlesSection subtitles={project.subtitles} onChange={changeSubtitles} disabled={busy} />
  const markSection = <MarkSection mark={project.mark} corner={freeCorner(takenPlaces(project))} onChange={changeMark} disabled={busy} />
  const contents: Record<string, ShellPanel['content']> = {
    edicao: editPanel(),
    velocidade: (
      <SpeedPanel cut={cut} selected={selectedPiece} scope={speedScope} onScope={setChosenScope} onSpeed={(speed) => change((present) => ({ ...present, cut: withSpeed(present.cut, speedScope, selectedPiece, speed) }))} />
    ),
    audio: (
      <SoundPanel
        sound={sound}
        hasAudio={hasAudio}
        pieces={pieces}
        marked={markedRange}
        duration={duration}
        total={editedTotal}
        onSound={changeSound}
        added={musicSection}
        disabled={busy}
      />
    ),
    texto: selectedText && wide ? (
      textList
    ) : (
      <div className="grid gap-5">
        <Section title="Textos">{textList}</Section>
        <Section title="Imagens">
          {imagesSection}
        </Section>
        <Section title="Legendas">
          {subtitlesSection}
        </Section>
        <Section title="Marca d’água">
          {markSection}
        </Section>
      </div>
    ),
    efeitos: <EffectsPanel phone={!wide} color={color} onChange={changeColor} thumbnails={preview.thumbnails} sourceTime={sourceNow} disabled={busy} />,
    enquadramento: framePanel(),
    // No celular, cada parte abre pelo próprio nome.
    ...(!wide && {
      musica: musicSection,
      'musica-volume': selectedMusic && <MusicVolume music={selectedMusic} mixable={hasAudio && sound.keep} total={editedTotal} now={shown} onSound={changeSound} disabled={busy} />,
      reverso: editPanel('segment'),
      arquivos: editPanel('files'),
      videos: editPanel('videos'),
      imagens: imagesSection,
      legendas: subtitlesSection,
      marca: markSection,
      zoom: framePanel('zoom'),
      recortar: framePanel('crop'),
      formato: framePanel('ratio'),
    }),
  }
  const panels: ShellPanel[] = wide
    ? (HOMES.find((home) => home.id === TOOL.id)?.panels ?? []).map(({ id, title }) => ({ id, title, icon: PANEL_ICONS[id] ?? SlidersHorizontal, content: contents[id] }))
    : PHONE_PANELS.map(({ id, title }) => ({ id, title, icon: PANEL_ICONS[id] ?? SlidersHorizontal, content: contents[id] }))

  // Um arquivo recusado: no celular, o motivo aparece na lista dos vídeos, que abre sozinha.
  const problemList = problems.join('\n')
  const [seenProblems, setSeenProblems] = useState('')
  if (problemList !== seenProblems) {
    setSeenProblems(problemList)
    if (!wide && problemList !== '') setPanelRequest({ panel: 'videos' })
  }

  /* Prévia e barra */

  // O quadro à vista: o original de cada vídeo; recortando, o vídeo girado inteiro, com a área por cima; senão, o arquivo.
  const shownClip = clips[view.clip] ?? lead
  const cropping = !original && (activePanel === 'recortar' || (activePanel === 'enquadramento' && frameTab === 'crop'))
  const stageFrame = original ? PLAIN_FRAME : cropping ? { ...frame, crop: null, ratio: 'original' as const } : frame
  const stageOutput = original || cropping ? (shownClip ? framedSize(shownClip, stageFrame) : output) : output
  const zoomNow = original || cropping ? null : zoomAt(zooms, sourceNow)
  // Escolhido e à vista, com o grupo aberto: arrastar o vídeo muda a parte ampliada.
  const zoomDrag = selectedZoom && zoomNow && !busy && (activePanel === 'zoom' || (frameTab === 'zoom' && activePanel === 'enquadramento')) && sourceNow >= selectedZoom.start && sourceNow < selectedZoom.end ? selectedZoom : undefined
  const matrix = original ? null : colorMatrix(color)
  const zoomIndex = ZOOM_LEVELS.findIndex((level) => level === zoom)
  const canSplit = !original && canSplitAt(cut, shown)
  const canDelete = !original && canRemoveSelection(cut, selection)
  const canFreeze = !original && freezeAt(cut, shown) !== null
  const splitMarks = useMemo(() => (splitProblem === null ? splitPoints(project.split, editedTotal) : []), [splitProblem, project.split, editedTotal])
  const reverseStatus =
    preview.reverseProgress !== null
      ? `Preparando a prévia ao contrário… ${Math.round(preview.reverseProgress * 100)}%`
      : preview.reverseFailed
        ? 'Neste navegador, a prévia ao contrário é exibida sem áudio. O arquivo final terá o áudio invertido.'
        : null
  const failed = shownClip && unplayable.has(shownClip.id) ? shownClip : undefined
  const many = clips.length > 1
  const videoOf = useCallback((piece: Piece) => (many ? clips[pieceClip(edges, piece)]?.name : undefined), [many, clips, edges])

  return (
    <>
      <EditorShell
        title={TOOL.title}
        fileName={many ? `${clips[0]?.name ?? ''} e mais ${clips.length - 1}` : (clips[0]?.name ?? '')}
        backTo="/videos"
        history={history}
        original={{ active: original, onChange: setOriginal }}
        actions={<ToolMenuButton media="video" />}
        onDelete={wide ? (canDelete ? remove : undefined) : picked && !original ? phone.remove : undefined}
        onPanelChange={changePanel}
        panelRequest={panelRequest}
        preview={
          <div className="flex size-full flex-col gap-2">
            {matrix && <ColorFilterDefs filters={[{ id: lookFilterId, matrix }]} />}
            <div className="relative min-h-0 flex-1">
              <FrameStage
                clips={queue}
                frame={stageFrame}
                output={stageOutput}
                view={view}
                zoom={zoomNow}
                label={(clip) => `Vídeo ${clip.name}, ${original ? 'original' : 'editado'}`}
                attachMain={player.attachMain}
                attachReversed={player.attachReversed}
                onUnplayable={(id) => setUnplayable((current) => new Set(current).add(id))}
                onClick={cropping ? undefined : wide ? togglePlay : tapStage}
                filter={matrix ? `url(#${lookFilterId})` : undefined}
              >
                {(rect) =>
                  cropping && shownClip ? (
                    <div className="absolute" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}>
                      <CropArea bare size={stageOutput} crop={cropPixels(frame.crop, stageOutput)} ratio={aspectRatio(aspect)} onChange={(area) => dragCrop(area, stageOutput)} onEnd={endGroup} disabled={busy}>
                        <div style={{ width: rect.width, height: rect.height }} />
                      </CropArea>
                    </div>
                  ) : (
                    !original && (
                      <>
                        {wide && zoomDrag && <ZoomLayer rect={rect} zoom={zoomDrag} onMove={(next) => changeZoom(next.id, () => next, 'arrastar')} onEnd={endGroup} onTap={togglePlay} />}
                        <OverlayLayer rect={rect} sourceTime={sourceNow} images={project.images} />
                        {wide ? (
                          <TextLayer rect={rect} texts={texts} sourceTime={sourceNow} selectedId={selectedText?.id} onSelect={openText} onMove={(id, x, y) => changeText(id, (text) => ({ ...text, x, y }))} disabled={busy} />
                        ) : (
                          <PhoneTextLayer
                            rect={rect}
                            texts={texts}
                            sourceTime={sourceNow}
                            selectedId={playing ? undefined : selectedText?.id}
                            onSelect={(id) => phone.pick({ kind: 'text', id })}
                            onChange={changeText}
                            onRelease={endGroup}
                            onWrite={() => phone.open('texto-escrever')}
                            onDuplicate={phone.duplicateText}
                            onDelete={phone.removeText}
                            onEmpty={tapStage}
                            disabled={busy}
                          />
                        )}
                        <OverlayLayer rect={rect} sourceTime={sourceNow} subtitles={project.subtitles} mark={project.mark} />
                        {!wide && zoomDrag && <ZoomLayer rect={rect} zoom={zoomDrag} onMove={(next) => changeZoom(next.id, () => next, 'arrastar')} onEnd={endGroup} onTap={togglePlay} />}
                      </>
                    )
                  )
                }
              </FrameStage>
            </div>
            {failed && <p className="shrink-0 text-sm text-fg-muted">{`Este navegador não consegue exibir ${failed.name}, mas você ainda pode editá-lo pela barra abaixo.`}</p>}
            {cropping && wide && <Caption>Arraste a área e os cantos sobre o vídeo.</Caption>}
            {zoomDrag && <Caption>Arraste o vídeo para escolher a parte ampliada.</Caption>}
            {reverseStatus &&
              !original &&
              (preview.reverseProgress !== null ? (
                <BusyNote className="shrink-0 text-caption font-normal tabular-nums">{reverseStatus}</BusyNote>
              ) : (
                <p className="shrink-0 text-caption font-normal text-fg-muted">{reverseStatus}</p>
              ))}
            <p role="status" className="sr-only">
              {spoken}
            </p>
          </div>
        }
        footer={
          <div ref={footer} className="grid gap-2 px-2 py-2 lg:px-3 short:grid-cols-[minmax(0,1fr)_auto] short:gap-y-1.5 short:py-1.5 short:[&>*]:min-w-0">
            <div className="flex items-center gap-1.5">
              <IconButton icon={playing ? Pause : Play} label={playing ? 'Pausar' : original ? 'Tocar o original' : 'Tocar o vídeo editado'} variant="secondary" tooltipAlign="start" onClick={togglePlay} disabled={busy || unplayable.size >= clips.length} />
              {!original && (
                <>
                  <Button icon={SquareSplitHorizontal} onClick={split} disabled={busy || !canSplit}>
                    Dividir
                  </Button>
                  <Button icon={Trash2} onClick={remove} disabled={busy || !canDelete}>
                    Excluir
                  </Button>
                  <Button icon={Snowflake} onClick={freeze} disabled={busy || !canFreeze}>
                    Congelar
                  </Button>
                  <TextButton onClick={addText} disabled={busy} />
                </>
              )}
            </div>
            <div className="min-w-0 short:col-span-full short:row-start-2">
            <EditTimeline
              key={original ? 'original' : 'edicao'}
              edit={original ? wholeEdit : cut}
              duration={duration}
              selection={original ? undefined : selection}
              thumbnails={preview.thumbnails}
              videoOf={videoOf}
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
              zooms={original ? [] : zooms}
              selectedTextId={selectedText?.id}
              onSelectText={openText}
              onTextEdge={(id, edge, at) => changeText(id, (text) => setTextEdge(text, edge, at, duration))}
              keepSound={original || sound.keep}
              music={original ? [] : sound.music}
              selectedMusicId={selectedMusic?.id}
              onSelectMusic={openMusic}
              onMusicEdge={changeMusicEdge}
            />
            </div>
            {/* Janela baixa: na mesma linha dos botões, para sobrar altura para o vídeo. */}
            <div className="flex items-center justify-between gap-3 text-xs tabular-nums short:col-start-2 short:row-start-1">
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
              Para remover uma parte: toque no vídeo na barra, arraste as alças até cobrir apenas o que deseja remover e toque em Excluir. Arrastar a barra, ou usar as setas, leva a linha a um ponto; Dividir corta o vídeo nesse ponto, e Congelar congela a imagem nele.
            </p>
          </div>
        }
        phone={(slot) => (
          <PhoneEditor
            slot={slot}
            edit={phone}
            project={project}
            edges={edges}
            original={original}
            wholeEdit={wholeEdit}
            onOriginal={setOriginal}
            duration={duration}
            total={total}
            time={shown}
            playing={playing}
            canPlay={unplayable.size < clips.length}
            hasAudio={hasAudio}
            output={output}
            thumbnails={preview.thumbnails}
            videoOf={videoOf}
            splits={splitMarks}
            onScrub={scrub}
            onTouch={() => player.pause()}
            accept={accept}
            onAdd={onAdd}
            contents={contents}
            disabled={busy}
          />
        )}
        panels={panels}
        exporter={exporter}
        exportBlocker={blocker}
        exportOptions={
          <ExportOptions
            target={target}
            onTarget={setTarget}
            frames={frames}
            onFrames={(patch) => setFrames((current) => ({ ...current, ...patch }))}
            cover={cover}
            onCover={({ at, ...rest }) => {
              if (at !== undefined) setCoverAt(at)
              if (Object.keys(rest).length > 0) setCoverLook((current) => ({ ...current, ...rest }))
            }}
            now={shown}
            project={project}
            pieces={tidy}
            plans={plans}
            changes={changes}
            total={editedTotal}
            hasAudio={hasAudio}
            videos={used.length}
            output={output}
            extraTracks={used.some((clip) => sources.get(clip.id)?.info.extraTracks === true)}
            incomplete={used.flatMap((clip) => incompleteNotice(sources.get(clip.id)?.info ?? clip, clip.name) ?? [])}
          />
        }
      />
      <ConfirmDialog
        open={replacing !== null}
        title="Trocar de vídeo?"
        description="As alterações ainda não foram exportadas e serão perdidas."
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
