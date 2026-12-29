import {
  ArrowLeftRight,
  AudioLines,
  Captions,
  Clock,
  Copy,
  Crop,
  Ellipsis,
  FilePlus2,
  Film,
  FolderTree,
  Gauge,
  Images,
  Layers,
  Minus,
  Move,
  Music,
  Palette,
  Pause,
  PenLine,
  Play,
  Plus,
  Proportions,
  Rewind,
  Scissors,
  Snowflake,
  Sparkles,
  SquareSplitHorizontal,
  Trash2,
  Type,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FilePickerButton } from '../../../../components/tool/FilePickerButton'
import { IconButton } from '../../../../components/ui/Button'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { cx } from '../../../../components/ui/cx'
import { Icon } from '../../../../components/ui/Icon'
import type { Dimensions } from '../../../../core/image/resize'
import type { VideoProject } from '../../../../core/video/project'
import { formatTime } from '../../../../core/video/time'
import { isFreeze, pieceLength, type Edit, type Piece } from '../../../../core/video/timeline'
import type { PhoneSlot } from '../../../editor/EditorShell'
import type { ThumbnailSet } from '../settings'
import { BarButton, DoneButton, PanelFrame } from './controls'
import { PHONE_ZOOM, laneBlocks, seconds } from './lanes'
import { PHONE_PANELS, TEXT_TABS, panelNeeds } from './panels'
import { CutPanel, GhostButton, OrderPanel, PartHold, PartSpeed } from './PartPanels'
import { PhoneTimeline } from './PhoneTimeline'
import { TextPanels, WhenFields } from './TextPanels'
import type { PhoneEdit } from './usePhoneEdit'

interface PhoneEditorProps {
  slot: PhoneSlot
  edit: PhoneEdit
  project: VideoProject
  edges: readonly number[]
  /** O original à vista: a barra só mostra. */
  original: boolean
  wholeEdit: Edit
  onOriginal: (active: boolean) => void
  duration: number
  total: number
  time: number
  playing: boolean
  canPlay: boolean
  hasAudio: boolean
  output: Dimensions
  thumbnails?: ThumbnailSet
  videoOf: (piece: Piece) => string | undefined
  splits: readonly number[]
  onScrub: (time: number, keyboard?: boolean) => void
  onTouch: () => void
  accept: string
  onAdd: (files: File[]) => void
  /** Os painéis que são os mesmos do computador, pelo identificador. */
  contents: Readonly<Record<string, ReactNode>>
  disabled: boolean
}

/** As outras opções, atrás de "Mais": o que se usa menos, cada uma pelo próprio nome. */
const MORE: ReadonlyArray<{ panel: string; label: string; icon: LucideIcon }> = [
  { panel: 'velocidade', label: 'Velocidade', icon: Gauge },
  { panel: 'audio', label: 'Áudio do vídeo', icon: AudioLines },
  { panel: 'legendas', label: 'Legendas', icon: Captions },
  { panel: 'imagens', label: 'Imagens', icon: Images },
  { panel: 'marca', label: 'Marca d’água', icon: Layers },
  { panel: 'zoom', label: 'Zoom', icon: ZoomIn },
  { panel: 'recortar', label: 'Girar e recortar', icon: Crop },
  { panel: 'congelar', label: 'Congelar', icon: Snowflake },
  { panel: 'reverso', label: 'Ao contrário', icon: Rewind },
  { panel: 'arquivos', label: 'Dividir em arquivos', icon: FolderTree },
  { panel: 'videos', label: 'Vídeos', icon: Film },
]

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * O Editar vídeo no celular: embaixo da prévia, o tempo e o tocar; a barra do vídeo, dos textos e das músicas, para o
 * dedo; o que está selecionado; e os botões dele. Um painel aberto cobre só esta parte: o vídeo nunca sai do lugar.
 */
export function PhoneEditor(props: PhoneEditorProps) {
  const { slot, edit, project, edges, original, wholeEdit, onOriginal, duration, total, time, playing, canPlay, hasAudio, output, thumbnails, videoOf, splits, onScrub, onTouch, accept, onAdd, contents, disabled } = props
  const { active } = slot
  const { picked, piece, text, music } = edit
  const { cut, texts, sound } = project
  const { pieces } = cut
  const hintId = useId()
  const base = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)

  // De perto o bastante para acertar o dedo; um vídeo longo começa mais de longe, para não ser uma viagem até o fim.
  const [zoom, setZoom] = useState(24)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const element = base.current
    if (!element || duration <= 0) return
    const room = element.clientWidth
    setWidth(room)
    setZoom(Math.min(64, Math.max((room * 0.8) / duration, Math.min(24, (room * 6) / duration))))
  }, [duration])
  const zoomMin = total > 0 && width > 0 ? Math.min(PHONE_ZOOM.min, (width * 0.8) / total) : PHONE_ZOOM.min

  const blocks = useMemo(() => laneBlocks(pieces, texts, sound.music), [pieces, texts, sound.music])
  const textRows = Math.max(0, ...blocks.filter((block) => block.kind === 'text').map((block) => block.row + 1))
  const hasMusic = blocks.some((block) => block.kind === 'music')

  // O que o painel mostrava deixou de existir (Desfazer tirou o texto dele): o painel fecha.
  const need = active === null ? null : panelNeeds(active)
  const orphan = original ? active !== null : need !== null && picked?.kind !== need
  const { close } = slot
  useEffect(() => {
    if (orphan) close()
  }, [orphan, close])

  // De volta à barra pelo teclado, o foco fica no botão que abriu o painel (ou no primeiro).
  const last = useRef(active)
  useEffect(() => {
    const before = last.current
    last.current = active
    if (active !== null || before === null || document.activeElement !== document.body) return
    const target = bar.current?.querySelector<HTMLElement>(`[data-opens="${before}"]`) ?? bar.current?.querySelector('button')
    target?.focus({ preventScroll: true })
  }, [active])

  const index = piece ? pieces.indexOf(piece) : -1
  const context = original
    ? { color: 'bg-fg-subtle', name: 'Vídeo original', detail: 'sem as mudanças' }
    : piece
      ? { color: 'bg-fg', name: isFreeze(piece) ? `Parte ${index + 1} de ${pieces.length}, parada` : `Parte ${index + 1} de ${pieces.length}`, detail: seconds(pieceLength(piece)) }
      : text
        ? { color: 'bg-accent', name: `Texto: ${text.text.trim() || 'sem texto'}`, detail: seconds(edit.textTime.end - edit.textTime.start) }
        : music
          ? { color: 'bg-tone-audio', name: `Música: ${music.name}`, detail: seconds(edit.musicTime.end - edit.musicTime.start) }
          : null

  const opener = (panel: string, icon: LucideIcon, label: string) => <BarButton key={panel} icon={icon} label={label} data-opens={panel} aria-haspopup="dialog" disabled={disabled} onClick={() => edit.open(panel)} />
  const action = (icon: LucideIcon, label: string, onClick: () => void, extra: { danger?: boolean; disabled?: boolean } = {}) => <BarButton key={label} icon={icon} label={label} danger={extra.danger} disabled={disabled || extra.disabled} onClick={onClick} />
  const remove = action(Trash2, 'Excluir', edit.remove, { danger: true })
  const copy = action(Copy, 'Duplicar', edit.duplicate)

  const buttons = original
    ? [action(Undo2, 'Voltar à edição', () => onOriginal(false))]
    : piece
      ? isFreeze(piece)
        ? [opener('parte-tempo', Clock, 'Duração'), remove, copy, opener('ordem', ArrowLeftRight, 'Ordem')]
        : [
            action(SquareSplitHorizontal, 'Dividir', edit.split),
            remove,
            opener('parte-velocidade', Gauge, 'Velocidade'),
            action(edit.isMuted(piece) ? Volume2 : VolumeX, edit.isMuted(piece) ? 'Com áudio' : 'Sem áudio', edit.toggleMute, { disabled: !hasAudio || !sound.keep }),
            copy,
          ]
      : text
        ? [opener('texto-escrever', PenLine, 'Escrever'), opener('texto-estilo', Palette, 'Estilo'), opener('texto-lugar', Move, 'Lugar'), opener('texto-tempo', Clock, 'Tempo'), remove]
        : music
          ? [opener('musica-volume', Volume2, 'Volume'), opener('musica-tempo', Clock, 'Tempo'), copy, remove]
          : [
              opener('cortar', Scissors, 'Cortar'),
              action(Type, 'Texto', edit.addText),
              opener('musica', Music, 'Música'),
              opener('ordem', ArrowLeftRight, 'Ordem'),
              opener('efeitos', Sparkles, 'Filtros'),
              opener('formato', Proportions, 'Formato'),
              opener('mais', Ellipsis, 'Mais'),
            ]

  const addVideo = (
    <FilePickerButton accept={accept} icon={FilePlus2} disabled={disabled} onFiles={onAdd}>
      Adicionar vídeos
    </FilePickerButton>
  )

  function panelContent(id: string): ReactNode {
    if (text && id.startsWith('texto-')) {
      return (
        <TextPanels
          tab={id}
          text={text}
          output={output}
          span={edit.textTime}
          total={total}
          time={time}
          onChange={(change) => edit.changeText(text.id, change)}
          onSpan={edit.setWhen}
          onEverywhere={edit.setEverywhere}
          disabled={disabled}
        />
      )
    }
    switch (id) {
      case 'cortar':
        return <CutPanel pieces={pieces} thumbnails={thumbnails} total={total} time={time} mark={edit.mark} onMark={edit.setMark} onCut={edit.cutMark} disabled={disabled} />
      case 'ordem':
        return <OrderPanel pieces={pieces} texts={texts} thumbnails={thumbnails} selectedId={piece?.id} onPick={edit.showPiece} onMove={edit.reorder} add={addVideo} disabled={disabled} />
      case 'parte-velocidade':
      case 'parte-tempo':
        return piece && (isFreeze(piece) ? <PartHold piece={piece} onHold={edit.setHold} disabled={disabled} /> : <PartSpeed piece={piece} onSpeed={edit.setSpeed} />)
      case 'musica-tempo':
        return music && <WhenFields music span={edit.musicTime} total={total} time={time} onSpan={edit.setWhen} onEverywhere={edit.setEverywhere} disabled={disabled} />
      case 'mais':
        return (
          <div className="-my-1.5 grid grid-cols-4 gap-x-1.5 gap-y-0.5">
            {MORE.map(({ panel, label, icon }) => (
              <button
                key={panel}
                type="button"
                disabled={disabled}
                onClick={() => (panel === 'congelar' ? edit.freeze() : edit.open(panel))}
                className="pressable flex min-h-14 flex-col items-center justify-center gap-1 rounded-md px-0.5 text-center text-xs leading-tight font-medium text-fg"
              >
                <Icon icon={icon} />
                {label}
              </button>
            ))}
          </div>
        )
      default:
        return contents[id]
    }
  }

  const panel = orphan ? undefined : PHONE_PANELS.find(({ id }) => id === active)
  const isText = panel?.id.startsWith('texto-') ?? false
  const sheet = original ? wholeEdit : cut

  return (
    <div data-phone-zone="" className="relative flex shrink-0 flex-col border-t border-border bg-surface-1 pb-[env(safe-area-inset-bottom)] short:col-start-2 short:row-start-2 short:min-h-0 short:border-t-0 short:border-l">
      <div className="grid h-11 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-2">
        <p className="pl-1.5 text-[13px] text-fg-muted tabular-nums">
          <span className="font-semibold text-fg">{formatTime(time)}</span>
          <span aria-hidden="true"> / </span>
          <span>
            <span className="sr-only">Duração: </span>
            {formatTime(total)}
          </span>
        </p>
        <button type="button" aria-label={playing ? 'Pausar' : original ? 'Tocar o original' : 'Tocar o vídeo editado'} disabled={disabled || !canPlay} onClick={edit.togglePlay} className="pressable grid h-11 w-16 place-items-center rounded-full text-fg disabled:opacity-40">
          <Icon icon={playing ? Pause : Play} className="size-6 fill-current" />
        </button>
        <div className={cx('flex justify-end', active !== null && 'invisible')}>
          <IconButton icon={Minus} label="Diminuir o zoom da barra" disabled={zoom <= zoomMin + 0.01} onClick={() => setZoom(Math.max(zoomMin, zoom / PHONE_ZOOM.step))} />
          <IconButton icon={Plus} label="Aumentar o zoom da barra" tooltipAlign="end" disabled={zoom >= PHONE_ZOOM.max - 0.01} onClick={() => setZoom(Math.min(PHONE_ZOOM.max, zoom * PHONE_ZOOM.step))} />
        </div>
      </div>

      <div ref={base} inert={panel !== undefined} aria-hidden={panel !== undefined || undefined} className="flex min-h-0 flex-col short:flex-1">
        <PhoneTimeline
          key={original ? 'original' : 'edicao'}
          edit={sheet}
          edges={edges}
          thumbnails={thumbnails}
          videoOf={videoOf}
          isMuted={edit.isMuted}
          zoom={clamp(zoom, zoomMin, PHONE_ZOOM.max)}
          zoomMin={zoomMin}
          onZoom={setZoom}
          time={time}
          onScrub={onScrub}
          onTouch={onTouch}
          picked={original ? null : picked}
          onPick={edit.pick}
          onTrim={edit.trim}
          blocks={original ? [] : blocks}
          onBlock={edit.dragBlock}
          onRelease={edit.endGroup}
          silences={original ? [] : sound.silences}
          zooms={original ? [] : project.zooms}
          splits={original ? [] : splits}
          readOnly={original || disabled}
          label={original ? 'Linha do tempo do vídeo original' : 'Linha do tempo do vídeo editado'}
          hintId={hintId}
          add={
            !original && (
              <FilePickerButton accept={accept} icon={Plus} disabled={disabled} onFiles={onAdd} className="size-11 px-0">
                <span className="sr-only">Adicionar vídeos</span>
              </FilePickerButton>
            )
          }
          invites={
            original
              ? []
              : [
                  ...(textRows === 0 ? [{ row: 0, button: <GhostButton label="Adicionar texto" disabled={disabled} onClick={edit.addText} /> }] : []),
                  ...(!hasMusic && textRows < 2 ? [{ row: 1, button: <GhostButton label="Adicionar música" disabled={disabled} onClick={() => edit.open('musica')} /> }] : []),
                ]
          }
        />
        <p id={hintId} className="sr-only">
          Toque em uma parte, um texto ou uma música para selecionar. Arraste a barra, ou use as setas, para levar a linha a um ponto. Com algo selecionado, as pontas mudam o começo e o fim. Segure um texto ou uma música para mudar de lugar.
        </p>
        <p className="flex h-[30px] shrink-0 items-center justify-center gap-2 px-3 text-[13px] text-fg-muted">
          {context ? (
            <>
              <span aria-hidden="true" className={cx('size-2.5 shrink-0 rounded-[3px]', context.color)} />
              <span className="min-w-0 truncate font-semibold text-fg">{context.name}</span>
              <span className="shrink-0 tabular-nums">{context.detail}</span>
            </>
          ) : (
            'O que você quer fazer?'
          )}
        </p>
        <div ref={bar} role="toolbar" aria-label={context ? `Opções de ${context.name}` : 'Opções do vídeo'} className="flex h-16 shrink-0 border-t border-border">
          {context && !original && <DoneButton onClick={() => edit.pick(null)} />}
          <div className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">{buttons}</div>
        </div>
      </div>

      {panel && (
        <div className="absolute inset-x-0 top-11 bottom-0 z-30">
          <PanelFrame key={isText ? 'texto' : panel.id} title={isText ? 'Texto' : panel.title} tabs={isText ? { items: TEXT_TABS, active: panel.id, onSelect: slot.open } : undefined} onClose={slot.close}>
            {panelContent(panel.id)}
          </PanelFrame>
        </div>
      )}

      <ConfirmDialog
        open={edit.asking !== null}
        title="Levar os textos junto?"
        description="Cada texto continua na parte em que você colocou, mesmo na ordem nova."
        confirmLabel="Levar junto"
        cancelLabel="Não levar"
        onConfirm={() => edit.answerOrder(true)}
        onCancel={() => edit.answerOrder(false)}
        onDismiss={() => edit.answerOrder(true)}
      />
    </div>
  )
}
