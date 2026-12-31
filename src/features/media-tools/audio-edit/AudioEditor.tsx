import { Crop, Eraser, Gauge, Headphones, Pause, Play, Scissors, SlidersHorizontal, Undo2, Volume2, X, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { HOMES } from '../../../app/catalog/homes'
import { toolById } from '../../../app/tool-catalog'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { BusyNote } from '../../../components/ui/BusyNote'
import { Alert } from '../../../components/ui/Alert'
import { IconButton } from '../../../components/ui/Button'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { cx } from '../../../components/ui/cx'
import { Field } from '../../../components/ui/Field'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { useToast } from '../../../components/ui/toast-context'
import { incompleteAudio } from '../../../core/audio/incomplete'
import { subjectOf } from '../../../core/operation'
import { NEUTRAL_PROJECT, cutRange, cutsOf, excerpt, inOrder, isUntouched, keepRange, moveSound, planAudio, restoreRange, silentParts, splitPoints, splitProblem, toResult, toSource, type AudioProject, type SoundInput, type SoundTime, type TrackPlan } from '../../../core/audio/edit'
import { addRange, outside, totalLength, within, type TimeRange } from '../../../core/audio/ranges'
import { formatTime } from '../../../core/video/time'
import type { AudioTarget } from '../../../workers/media/pcm'
import type { RenderInput, RenderSource } from '../../../workers/media/render-audio'
import { EditorShell, type ShellPanel } from '../../editor/EditorShell'
import { useSessionOptions } from '../../editor/session-options'
import { useEditHistory } from '../../editor/useEditHistory'
import { useExport } from '../../editor/useExport'
import { useStamp } from '../../editor/useStamp'
import type { InputSpec } from '../../kit/types'
import { acceptFor } from '../../kit/useKitFiles'
import type { RunTask } from '../../kit/useRun'
import { missingAudioNote } from '../audio-support'
import { TARGET_NOTES, availableTargets, bitrateChoices, bitrateIn } from '../common'
import { CleanPanel, CutsPanel, SpeedPanel, VolumePanel } from './AudioPanels'
import { EXPORT_CHECKS, EXPORT_DEFAULTS, exportAudio, type SoundFile } from './export-audio'
import { PartButton } from './PartButton'
import { SoundStage } from './SoundStage'
import { SoundStrip } from './SoundStrip'
import { useAudioPreview } from './useAudioPreview'
import { useSoundAnalysis } from './useSoundAnalysis'

const TOOL = toolById('audio-edit')

/** No celular, a opção que cada grupo já traz aberta. */
const START_OPTIONS: Record<string, string> = { cortes: 'Trecho', volume: 'Volume', velocidade: 'Velocidade' }

const PANEL_ICONS: Record<string, LucideIcon> = { cortes: Scissors, volume: Volume2, velocidade: Gauge, limpeza: Eraser }

/** Menos que isso não conta como trecho, nem como o que sobra de um som. */
const TINY = 0.01
/** Perto do fim, tocar recomeça do começo. */
const END_MARGIN = 0.05
/** Mudar a edição enquanto toca espera um pouco antes de recomeçar o som. */
const REPLAY_MS = 150

const whole = (duration: number): TimeRange => ({ start: 0, end: duration })
const percent = (value: number) => `${Math.round(value * 100)}%`

/** O som como está no arquivo, para comparar. */
const originalTrack = (id: string, duration: number): TrackPlan => ({ sounds: [{ id, pieces: [whole(duration)], gain: 1 }], gap: 0, fadeIn: 0, fadeOut: 0, speed: 1, keepPitch: true, denoise: 0, duration })

interface AudioEditorProps {
  /** Os que abriram. */
  sounds: readonly SoundFile[]
  /** Todos, com os que ainda estão abrindo. */
  files: readonly SoundFile[]
  problems: readonly string[]
  onDismissProblems: () => void
  input: InputSpec
  onAdd: (files: File[]) => void
  onRemove: (id: string) => void
  /** Exportando: nenhum som entra nem sai. */
  onBusy: (busy: boolean) => void
}

/** O editor com pelo menos um som aberto. */
export function AudioEditor({ sounds, files, problems, onDismissProblems, input, onAdd, onRemove, onBusy }: AudioEditorProps) {
  const [project, setProject] = useState<AudioProject>(NEUTRAL_PROJECT)
  const history = useEditHistory(project, setProject)
  const { change } = history
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [marked, setMarked] = useState<{ id: string; range: TimeRange } | null>(null)
  const [cursor, setCursor] = useState<SoundTime | null>(null)
  const [original, setOriginal] = useState(false)
  const [spoken, setSpoken] = useState('')
  const [removing, setRemoving] = useState<SoundFile | null>(null)
  const toast = useToast()
  const [options, setOptions] = useSessionOptions('editar-audio', EXPORT_DEFAULTS, EXPORT_CHECKS)
  const preview = useAudioPreview()
  const { playing, play, stop, position } = preview

  /* Os sons, na ordem da edição, e o que se mediu deles */

  const { order } = project
  const ordered = useMemo(() => inOrder({ order }, sounds.map(({ id }) => id)).flatMap((id) => sounds.filter((sound) => sound.id === id)), [order, sounds])
  const current = ordered.find((sound) => sound.id === chosenId) ?? (ordered[0] as SoundFile)
  const duration = current.info?.duration ?? 0
  const many = ordered.length > 1

  const needsLevels = project.silence.on || project.volume.mode === 'normalize'
  const analysisSounds = useMemo(() => ordered.map(({ id, file }) => ({ id, file })), [ordered])
  const analysis = useSoundAnalysis(analysisSounds, { denoise: project.denoise.on ? project.denoise.strength : null, clean: project.denoise.on && needsLevels })
  const { measured } = analysis
  const denoiseOn = project.denoise.on

  const inputs = useMemo((): SoundInput[] => ordered.map(({ id, info }) => ({ id, duration: info?.duration ?? 0, levels: denoiseOn ? measured.clean(id) : measured.levels(id) })), [ordered, measured, denoiseOn])
  const sources = useMemo((): Record<string, RenderSource> => Object.fromEntries(ordered.map(({ id, file }) => [id, { file, ...(denoiseOn && measured.noise(id) && { noise: measured.noise(id) ?? undefined }) }])), [ordered, measured, denoiseOn])
  const plan = useMemo(() => planAudio(project, inputs), [project, inputs])

  const track = plan.tracks.find((item) => item.sounds.some(({ id }) => id === current.id)) ?? plan.tracks[0] ?? null
  const planned = plan.sounds[current.id]
  const measuredHere = inputs.find(({ id }) => id === current.id)?.levels != null
  const selection = useMemo(() => (marked?.id === current.id ? marked.range : whole(duration)), [marked, current.id, duration])
  const markedPart = selection.start > TINY || selection.end < duration - TINY

  // Um áudio que não veio inteiro é dito ao abrir.
  const incomplete = incompleteAudio(sounds.flatMap(({ file, info }) => (info ? [{ name: file.name, ...info }] : [])), true)
  useEffect(() => {
    if (incomplete) toast({ message: incomplete, action: { label: 'Entendi', onClick: () => {} } })
  }, [incomplete, toast])

  /* O que se ouve */

  const resultInput = useMemo((): RenderInput | null => (track ? { track, sources } : null), [track, sources])
  const originalInput = useMemo((): RenderInput => ({ track: originalTrack(current.id, duration), sources: { [current.id]: { file: current.file } } }), [current.id, current.file, duration])
  const shownInput = original ? originalInput : resultInput
  const excerptInput = useMemo((): RenderInput | null => {
    if (!shownInput) return null
    const part = excerpt(shownInput.track, current.id, selection)
    return part.duration > 0 ? { track: part, sources: shownInput.sources } : null
  }, [shownInput, current.id, selection])

  const playingAt = playing ? toSource(playing.input.track, preview.time) : null
  const playingId = playingAt?.id
  const shownCursor = playingAt ?? cursor
  const cursorTime = shownCursor?.id === current.id ? shownCursor.time : 0
  const time = playing ? preview.time : shownInput && cursor?.id === current.id ? (original ? cursor.time : toResult(shownInput.track, cursor)) : 0
  const length = playing ? playing.input.track.duration : (shownInput?.track.duration ?? 0)

  // Tocando os sons em sequência, a onda mostra o que toca.
  if (playingId && playingId !== current.id && ordered.some(({ id }) => id === playingId)) setChosenId(playingId)

  // Mudou a edição enquanto toca: recomeça do mesmo ponto do som, já com a mudança.
  useEffect(() => {
    if (!playing || playing.kind === 'original') return
    const fresh = playing.kind === 'result' ? resultInput : excerptInput
    if (fresh && fresh.track === playing.input.track && fresh.sources === playing.input.sources) return
    const timer = setTimeout(() => {
      const at = toSource(playing.input.track, position())
      const from = fresh && at ? toResult(fresh.track, at) : 0
      if (!fresh || fresh.track.duration - from < END_MARGIN) stop()
      else void play(playing.kind, fresh, from)
    }, REPLAY_MS)
    return () => clearTimeout(timer)
  }, [playing, resultInput, excerptInput, play, stop, position])

  function resume(kind: 'result' | 'original', at: SoundTime) {
    const target = kind === 'original' ? originalInput : resultInput
    if (!target) return
    const from = kind === 'original' ? (at.id === current.id ? at.time : 0) : toResult(target.track, at)
    void play(kind, target, from >= target.track.duration - END_MARGIN ? 0 : from)
  }

  function togglePlay() {
    if (playing) {
      stop()
      if (playingAt) setCursor(playingAt)
      return
    }
    resume(original ? 'original' : 'result', cursor?.id === current.id ? cursor : { id: current.id, time: 0 })
  }

  function seek(seconds: number) {
    const at = { id: current.id, time: seconds }
    setCursor(at)
    if (playing) resume(playing.kind === 'original' ? 'original' : 'result', at)
  }

  function toggleOriginal(next: boolean) {
    setOriginal(next)
    if (playing && playingAt) resume(next ? 'original' : 'result', playingAt)
  }

  function remove(id: string) {
    if (playing) stop()
    onRemove(id)
  }

  /** Desfazer não traz um áudio de volta: com edição só dele (ou com a edição toda, se é o único), pergunta antes. */
  function requestRemove(id: string) {
    const target = ordered.find((sound) => sound.id === id)
    if (target && (cutsOf(project, id).length > 0 || (!many && !isUntouched(project, ordered)))) setRemoving(target)
    else remove(id)
  }

  function choose(id: string) {
    if (playing) stop()
    setChosenId(id)
  }

  /* Cortes */

  const sound = { id: current.id, duration }
  const cuts = cutsOf(project, current.id)
  const kept = outside(cuts, duration)
  const keptInside = totalLength(within(kept, selection))
  const wouldEmpty = keptInside > TINY && totalLength(outside(addRange(cuts, selection, duration), duration)) <= TINY
  const canCut = !original && keptInside > TINY && !wouldEmpty
  const canKeep = !original && markedPart && keptInside > TINY && totalLength(kept) - keptInside > TINY
  const canRestore = !original && markedPart && within(cuts, selection).length > 0

  function cut() {
    change((present) => cutRange(present, sound, selection))
    setMarked(null)
    setSpoken('Trecho removido.')
  }

  function keep() {
    change((present) => keepRange(present, sound, selection))
    setMarked(null)
    setSpoken('Apenas o trecho selecionado foi mantido.')
  }

  function restore(range: TimeRange) {
    change((present) => restoreRange(present, sound, range))
    setSpoken('Trecho restaurado.')
  }

  const changeProject = (changes: Partial<AudioProject>, group?: string) => change((present) => ({ ...present, ...changes }), group)

  const silences = !original && planned && project.silence.on ? silentParts(project, sound, planned.pieces) : []
  const splits =
    !original && track && project.split.mode !== 'none'
      ? splitPoints(project.split, track.duration).flatMap((point) => {
          const at = toSource(track, point)
          return at?.id === current.id ? [at.time] : []
        })
      : []
  const problemOfSplit = plan.tracks.map((item) => splitProblem(project.split, item.duration)).find((problem) => problem !== null) ?? null

  /* Exportação */

  const stamp = useStamp(useMemo(() => JSON.stringify([plan.tracks, project.split]), [plan.tracks, project.split]), options)
  const run = useCallback((task: RunTask) => exportAudio({ sounds: ordered, inputs, sources, project, options }, task), [ordered, inputs, sources, project, options])
  const exporter = useExport({ stamp, run, busyLabel: 'Exportando', doneLabel: plan.tracks.length > 1 || project.split.mode !== 'none' ? 'Áudios prontos' : 'Áudio pronto', subject: subjectOf(ordered.map((sound) => sound.file.name), { one: 'áudio', many: 'áudios' }) })
  const busy = exporter.phase === 'processing'
  useEffect(() => {
    onBusy(busy)
    if (busy) stop()
  }, [busy, onBusy, stop])

  const opening = files.some((item) => item.status === 'opening')
  const missing = (denoiseOn && ordered.some(({ id }) => !measured.noise(id))) || (needsLevels && inputs.some(({ levels }) => !levels))
  const failedName = ordered.find(({ id }) => analysis.failed.includes(id))?.file.name
  const blocker = opening
    ? 'Aguarde a abertura dos áudios.'
    : missing && failedName
      ? `Não foi possível analisar ${failedName}. Desative a redução de ruído e o nivelamento, ou remova esse áudio.`
      : missing
        ? 'Aguarde o fim da análise do áudio.'
        : plan.tracks.length === 0
          ? 'O resultado ficaria vazio. Altere as opções.'
          : (problemOfSplit ?? (isUntouched(project, ordered) ? 'Faça alguma alteração no áudio antes de exportar.' : undefined))

  /* O que está sendo medido */

  const { working } = analysis
  const waveStatus = measured.levels(current.id) ? null : analysis.failed.includes(current.id) ? 'Não foi possível exibir a forma de onda deste áudio.' : working?.kind === 'levels' && working.id === current.id ? `Lendo o áudio… ${percent(working.progress)}` : 'Lendo o áudio…'
  const workStatus = working && !(working.kind === 'levels' && working.id === current.id) ? `${working.label}${many ? ` (${working.name})` : ''}… ${percent(working.progress)}` : null

  /* Grupos */

  const contents: Record<string, ShellPanel['content']> = {
    cortes: <CutsPanel selection={selection} duration={duration} onSelection={(range) => setMarked({ id: current.id, range })} locked={busy} project={project} change={changeProject} name={current.file.name} cuts={cuts} onRestore={restore} count={ordered.length} splitProblem={problemOfSplit} />,
    volume: <VolumePanel project={project} change={changeProject} normalized={measuredHere && planned ? planned.gain : null} missing={planned?.missing ?? 0} />,
    velocidade: <SpeedPanel project={project} change={changeProject} duration={plan.tracks.reduce((sum, item) => sum + item.duration, 0)} />,
    limpeza: <CleanPanel project={project} change={changeProject} pauses={measuredHere && planned ? planned.silence : null} />,
  }
  const panels = (HOMES.find((home) => home.id === TOOL.id)?.panels ?? []).map(({ id, title }): ShellPanel => ({ id, title, icon: PANEL_ICONS[id] ?? SlidersHorizontal, content: contents[id], dock: { start: START_OPTIONS[id] } }))

  return (
    <>
      <EditorShell
        title={TOOL.title}
        fileName={many ? `${current.file.name} (${ordered.indexOf(current) + 1} de ${ordered.length})` : current.file.name}
        backTo="/audio"
        history={history}
        original={{ active: original, onChange: toggleOriginal }}
        actions={<ToolMenuButton media="audio" />}
        onDelete={canCut ? cut : undefined}
        preview={
          <div className="flex size-full flex-col gap-3">
            {problems.length > 0 && (
              <Alert variant="error" title="Alguns arquivos não foram abertos" action={<IconButton icon={X} label="Fechar aviso" tooltipAlign="end" onClick={onDismissProblems} />}>
                <ul className="grid gap-1">
                  {problems.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              </Alert>
            )}
            {/* Em tela baixa (celular deitado), os botões passam para o lado da onda: embaixo dela, ficavam por cima. */}
            <div className="flex min-h-0 flex-1 flex-col gap-3 short:flex-row">
              <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
                <div className="min-h-0 flex-1">
                  <SoundStage
                    key={current.id}
                    label={`${original ? 'Original' : 'Edição'}: ${current.file.name}`}
                    info={
                      <div className="flex min-w-0 items-center gap-3">
                        <IconButton variant="secondary" icon={playing ? Pause : Play} label={playing ? 'Pausar' : 'Ouvir'} tooltipAlign="start" className="shrink-0" disabled={busy || !shownInput} onClick={togglePlay} />
                        <div className="grid min-w-0">
                          <p className="text-sm text-fg tabular-nums">
                            {formatTime(Math.min(time, length))} <span className="text-fg-muted">de {formatTime(length)}</span>
                          </p>
                          <p className="text-caption font-normal text-fg-subtle tabular-nums">{original ? 'Original, sem as alterações' : markedPart ? `Trecho: ${formatTime(selection.start)} a ${formatTime(selection.end)}` : 'Arraste as alças para selecionar um trecho.'}</p>
                        </div>
                      </div>
                    }
                    duration={duration}
                    levels={measured.levels(current.id)}
                    status={waveStatus}
                    cuts={original ? [] : cuts}
                    silences={silences}
                    splits={splits}
                    selection={selection}
                    onSelection={(range) => setMarked({ id: current.id, range })}
                    cursor={cursorTime}
                    onSeek={seek}
                    following={playing !== null}
                    disabled={busy}
                  />
                </div>
                {workStatus && <BusyNote className="shrink-0 text-caption font-normal tabular-nums">{workStatus}</BusyNote>}
                {preview.error && (
                  <p role="alert" className="shrink-0 text-sm text-danger">
                    {preview.error}
                  </p>
                )}
              </div>
              {/* Com um grupo aberto ao lado, os botões (já fora de alcance) saem, e a largura fica para a onda. */}
              <div className={cx('flex shrink-0 flex-wrap items-center gap-2 cramped:grid', canRestore ? 'cramped:grid-cols-2' : 'cramped:grid-cols-3', 'short:flex short:min-h-0 short:flex-col short:flex-nowrap short:items-stretch short:gap-0.5 short:overflow-y-auto short:*:shrink-0 short:*:focus-visible:-outline-offset-2')}>
                <PartButton icon={Headphones} name="Ouvir" rest="o trecho" disabled={busy || !markedPart || !excerptInput} onClick={() => excerptInput && void play('excerpt', excerptInput, 0)} />
                {!original && (
                  <>
                    <PartButton icon={Scissors} name="Remover" rest="o trecho" disabled={busy || !canCut} onClick={cut} />
                    <PartButton icon={Crop} name="Manter" rest="apenas o trecho" disabled={busy || !canKeep} onClick={keep} />
                    {canRestore && <PartButton icon={Undo2} name="Restaurar" rest="o trecho" disabled={busy} onClick={() => restore(selection)} />}
                  </>
                )}
              </div>
            </div>
            {wouldEmpty && markedPart && !original && <p className="shrink-0 text-caption font-normal text-fg-subtle">Selecione apenas uma parte: não é possível remover o áudio inteiro.</p>}
            <p role="status" className="sr-only">
              {spoken}
            </p>
          </div>
        }
        footer={
          <SoundStrip
            sounds={[...ordered, ...files.filter((item) => item.status === 'opening')]}
            currentId={current.id}
            onSelect={choose}
            onMove={project.together && many ? (id, step) => change((present) => moveSound(present, ordered.map((item) => item.id), id, step)) : undefined}
            onRemove={requestRemove}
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
            <div className="grid gap-2">
              <SegmentedControl label="Salvar em" columns={4} options={availableTargets()} value={options.target} onChange={(target) => setOptions({ target: target as AudioTarget })} />
              <p className="text-xs text-fg-subtle">{TARGET_NOTES[options.target]}</p>
              {missingAudioNote() && <p className="text-xs text-fg-subtle">{missingAudioNote()}</p>}
            </div>
            {options.target !== 'wav' && <Field label="Qualidade">{(control) => <Select {...control} options={bitrateChoices(options.target)} value={bitrateIn(options)} onChange={(bitrate) => setOptions({ bitrate })} />}</Field>}
          </div>
        }
      />
      <ConfirmDialog
        open={removing !== null}
        title={`Remover ${removing?.file.name ?? ''}?`}
        description={many ? 'As partes removidas deste áudio serão perdidas. Não é possível desfazer.' : 'Todas as alterações serão perdidas. Não é possível desfazer.'}
        confirmLabel="Remover"
        cancelLabel="Manter o áudio"
        destructive
        onConfirm={() => {
          if (removing) remove(removing.id)
          setRemoving(null)
        }}
        onCancel={() => setRemoving(null)}
      />
    </>
  )
}
