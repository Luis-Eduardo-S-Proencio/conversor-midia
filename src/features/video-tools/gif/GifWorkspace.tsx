import { ImagePlay, Pause, Play, RefreshCw, SlidersHorizontal } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { TopAppBar } from '../../../components/layout/TopAppBar'
import { DownloadActions } from '../../../components/tool/DownloadActions'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { OperationError } from '../../../components/tool/OperationError'
import { OperationSlot } from '../../../components/tool/OperationPanel'
import { GifImage } from '../../../components/tool/ResultMedia'
import { ResultHeading } from '../../../components/tool/ResultHeading'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { Alert } from '../../../components/ui/Alert'
import { BusyNote } from '../../../components/ui/BusyNote'
import { Button, IconButton } from '../../../components/ui/Button'
import { cx } from '../../../components/ui/cx'
import { useMediaQuery } from '../../../components/ui/useMediaQuery'
import { useNoPullToRefresh } from '../../../components/ui/useNoPullToRefresh'
import { formatBytes, formatDimensions } from '../../../core/format'
import { codecLabel } from '../../../core/video/formats'
import { MAX_GIF_SECONDS } from '../../../core/video/gif'
import { lengthOf, rangeLength, withLength } from '../../../core/video/gif-range'
import { incompleteNotice } from '../../../core/video/messages'
import { formatTime } from '../../../core/video/time'
import { TIME_TOLERANCE, type TrimFocusRequest } from '../../../core/video/trim'
import { useVideoWorkspace } from '../shared/video-workspace'
import { CUSTOM_LENGTH, LengthChoice, RateChoice, SizeChoice } from './GifChoices'
import { Backdrop, GifStage, LoopPreview } from './GifStage'
import { Overview } from './Overview'
import { RangeFilm, type FilmControlProps } from './RangeFilm'
import { SlidingFilm } from './SlidingFilm'
import { TimeInputs } from './TimeInputs'
import { CARD_LAYOUT, GIF_NOTE, RATE_NAMES, SIZE_NAMES, secondsText } from './settings'
import { useFilm } from './useFilm'
import { useFocusWhen } from './useFocusWhen'
import type { GifPlan, GifTool } from './useGifTool'

/**
 * Criar GIF na janela inteira, escolhido pelo usuário em 28/12/2026 entre três protótipos: no celular, "Vidro" (o vídeo
 * sobre a cor dele e um cartão embaixo com o filme, as escolhas em três botões e Criar GIF); no computador e no tablet,
 * "Deslizar" (moldura parada, filme correndo por baixo), mais a duração personalizada, com pontas e campos.
 */
export function GifWorkspace({ gif }: { gif: GifTool }) {
  const parts = useVideoWorkspace()
  const { tool, plan } = gif
  const { state } = tool
  const { info, fileId, phase, result } = state
  const card = useMediaQuery(CARD_LAYOUT)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [wantsMotion, setWantsMotion] = useState<boolean>()
  const [resultMotion, setResultMotion] = useState<{ url: string; on: boolean }>()
  const [hold, setHold] = useState<number | null>(null)
  const playhead = useRef<HTMLSpanElement>(null)
  const backdrop = useRef<HTMLCanvasElement>(null)
  const createButton = useRef<HTMLButtonElement>(null)
  const film = useFilm(tool)
  useNoPullToRefresh()

  const busy = phase === 'processing'
  const done = phase === 'done' && result !== undefined
  const focusCreate = useFocusWhen(createButton, phase === 'ready')
  const stopMotion = useCallback(() => setWantsMotion(false), [])
  const playing = wantsMotion ?? !reducedMotion
  const animated = resultMotion?.url === result?.url ? (resultMotion?.on ?? !reducedMotion) : !reducedMotion
  const media = cx('block', card && 'rounded-lg shadow-3')

  const header = (
    <TopAppBar
      title="Criar GIF"
      detail={state.file?.name}
      note={GIF_NOTE}
      backTo="/videos"
      className={cx('shrink-0 border-border!', card ? 'bg-bg/55' : 'bg-bg-subtle')}
      actions={
        <>
          <FilePickerButton accept={tool.input.accept} multiple={false} onFiles={tool.selectFiles} disabled={busy} iconOnly={{ icon: RefreshCw, label: 'Trocar vídeo' }} />
          <span className="contents max-md:hidden">
            <ToolMenuButton media="video" />
          </span>
        </>
      }
    />
  )

  let stage: ReactNode
  if (phase === 'rejected') {
    stage = (
      <div className="grid flex-1 place-items-center p-5">
        <div className="grid w-full max-w-120 gap-4">
          <Alert variant="error" title="Não foi possível abrir o vídeo">
            {state.message}
          </Alert>
          <FilePickerButton variant="primary" size="lg" block accept={tool.input.accept} multiple={false} onFiles={tool.selectFiles}>
            Selecionar outro vídeo
          </FilePickerButton>
        </div>
      </div>
    )
  } else if (!info || !plan || !state.sourceUrl) {
    stage = (
      <div className="grid flex-1 place-items-center p-5">
        <BusyNote>Abrindo o vídeo…</BusyNote>
      </div>
    )
  } else {
    stage = (
      <GifStage ratio={info.width / info.height} className={card ? undefined : 'bg-stage p-5'}>
        {done ? (
          <GifImage key={result.url} src={result.url} name={result.name} playing={animated} className={cx('size-full', media)} />
        ) : (
          <LoopPreview key={fileId} src={state.sourceUrl} range={plan.range} hold={hold} playing={playing && !busy} playhead={playhead} onRefused={stopMotion} backdrop={backdrop} className={media} />
        )}
      </GifStage>
    )
  }

  const motionButton = done ? (
    <IconButton
      icon={animated ? Pause : Play}
      label={animated ? 'Pausar animação' : 'Reproduzir animação'}
      variant="secondary"
      tooltipSide="above"
      tooltipAlign="end"
      onClick={() => setResultMotion({ url: result.url, on: !animated })}
    />
  ) : (
    <IconButton icon={playing ? Pause : Play} label={playing ? 'Pausar' : 'Reproduzir'} variant="secondary" tooltipSide="above" tooltipAlign="start" disabled={busy} onClick={() => setWantsMotion(!playing)} />
  )

  let controls: ReactNode = null
  if (info && plan && phase !== 'rejected') {
    if (!info.canDecodeVideo) {
      controls = (
        <Alert variant="error" title="Criar GIF indisponível neste navegador">
          {`Para criar o GIF, o vídeo precisa ser lido quadro a quadro, e este navegador não lê vídeos ${codecLabel(info.codec)}. Use o Chrome, o Edge ou o Safari.`}
        </Alert>
      )
    } else if (done) {
      controls = (
        <div className="mx-auto grid w-full max-w-110 gap-3.5">
          <div className="flex items-center justify-between gap-3">
            <ResultHeading
              headingRef={parts.resultHeading}
              title="GIF criado"
              detail={[formatBytes(result.size), formatDimensions(plan.dimensions.width, plan.dimensions.height), secondsText(rangeLength(plan.range))].join(', ')}
            />
            {motionButton}
          </div>
          <DownloadActions getFiles={() => [tool.getResultFile()].filter((file) => file !== null)} downloadLabel="Baixar GIF" inline onSaved={parts.onSaved} />
          <div className="grid grid-cols-2 gap-2">
            <Button
              icon={SlidersHorizontal}
              onClick={() => {
                focusCreate()
                tool.invalidateResult()
              }}
            >
              Ajustar
            </Button>
            <Button variant="ghost" onClick={parts.onReset}>
              Outro vídeo
            </Button>
          </div>
        </div>
      )
    } else {
      const shared: ControlsProps = {
        gif,
        plan,
        duration: info.duration,
        busy,
        motionButton,
        create: (onProblem) => (
          <OperationSlot operation={parts.operation} onCancel={tool.cancel} centered>
            {(starting) => (
              <Button
                ref={createButton}
                variant="primary"
                block
                icon={ImagePlay}
                loading={starting}
                onClick={() => {
                  const field = gif.apply()
                  if (field) onProblem({ field })
                }}
              >
                Criar GIF
              </Button>
            )}
          </OperationSlot>
        ),
        film: {
          sheet: film,
          range: plan.range,
          duration: info.duration,
          onChange: gif.changeRange,
          onHold: setHold,
          held: hold !== null,
          playhead,
          disabled: busy,
        },
      }
      // Por vídeo: a duração personalizada e o botão aberto recomeçam com o próximo.
      controls = card ? <CardControls key={fileId} {...shared} /> : <DeskControls key={fileId} {...shared} />
    }
  }

  const incomplete = info && phase !== 'done' ? incompleteNotice(info) : null
  const notices = (
    <>
      {state.notice && (
        <Alert variant="warning" title="Um vídeo por vez" live={false}>
          {state.notice}
        </Alert>
      )}
      {incomplete && (
        <Alert variant="warning" title="Vídeo incompleto" live={false}>
          {incomplete}
        </Alert>
      )}
      {phase === 'failed' && <OperationError onRetry={() => void gif.apply()}>{state.message}</OperationError>}
    </>
  )

  if (card) {
    return (
      <div className="relative isolate flex min-h-dvh flex-col overflow-clip">
        <Backdrop ref={backdrop} />
        {header}
        <div className="flex flex-1 flex-col gap-3.5 p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] short:flex-row short:items-stretch">
          {stage}
          {controls && (
            <div className="relative grid min-w-0 shrink-0 gap-3 rounded-xl border border-border-strong bg-surface-1/88 p-3.5 short:w-90 short:self-end">
              {notices}
              {controls}
            </div>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="flex min-h-dvh flex-col [--gutter:20px]">
      {header}
      {stage}
      {controls && (
        <div className="shrink-0 border-t border-border bg-surface-1 px-5 pt-4 pb-4.5">
          <div className="mx-auto grid max-w-editor gap-3.5">
            {notices}
            {controls}
          </div>
        </div>
      )}
    </div>
  )
}

interface ControlsProps {
  gif: GifTool
  plan: GifPlan
  duration: number
  busy: boolean
  /** Pausar e reproduzir a prévia. */
  motionButton: ReactNode
  /** O botão principal; se os campos do trecho estiverem errados, avisa qual precisa de atenção. */
  create: (onProblem: (request: TrimFocusRequest) => void) => ReactNode
  film: FilmControlProps
}

const isLongest = (plan: GifPlan) => rangeLength(plan.range) >= MAX_GIF_SECONDS - TIME_TOLERANCE

/** Computador e tablet: a duração, e depois o momento, arrastando o filme por baixo da moldura. */
function DeskControls({ gif, plan, duration, busy, motionButton, create, film }: ControlsProps) {
  const [picked, setPicked] = useState(false)
  const [focusRequest, setFocusRequest] = useState<TrimFocusRequest>()
  const ready = plan.error ? undefined : lengthOf(plan.range)
  const custom = picked || ready === undefined
  const { range } = plan

  let hint = 'Arraste o filme até o momento que você quer'
  if (custom) hint = isLongest(plan) ? `Duração máxima: ${MAX_GIF_SECONDS} segundos` : 'Puxe as pontas ou digite o tempo'
  else if (plan.touched) hint = `De ${formatTime(range.start)} a ${formatTime(range.end)}`

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {motionButton}
        <div className="mr-auto text-sm text-fg-muted tabular-nums">
          <p className="text-label font-semibold text-fg">{`${secondsText(rangeLength(range))} de GIF`}</p>
          <p>{hint}</p>
        </div>
        {custom && <TimeInputs inline plan={plan} duration={duration} onField={gif.changeField} onRange={gif.changeRange} focusRequest={focusRequest} disabled={busy} />}
      </div>
      <div className="grid gap-1.5">
        {custom ? <RangeFilm {...film} className="my-0.75 h-16.5" /> : <SlidingFilm {...film} className="h-18" />}
        <Overview range={range} duration={duration} onChange={film.onChange} onHold={film.onHold} disabled={busy} />
      </div>
      <div className="flex flex-wrap items-end gap-3.5">
        <LengthChoice
          value={custom ? CUSTOM_LENGTH : String(ready)}
          duration={duration}
          onChange={(length) => {
            setPicked(length === CUSTOM_LENGTH)
            setFocusRequest(undefined)
            if (length !== CUSTOM_LENGTH) gif.changeRange(withLength(range, length, duration))
          }}
          disabled={busy}
        />
        <SizeChoice plan={plan} onChange={gif.changeSize} disabled={busy} />
        <RateChoice fps={plan.fps} onChange={gif.changeFps} disabled={busy} />
        <div className="ml-auto pb-1.25">{create(setFocusRequest)}</div>
      </div>
    </>
  )
}

type CardPanel = 'range' | 'size' | 'rate'

/** Celular: o filme com pontas e três botões que mostram a escolha atual e abrem, acima do cartão, o que a muda. */
function CardControls({ gif, plan, duration, busy, motionButton, create, film }: ControlsProps) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<CardPanel>()
  const [focusRequest, setFocusRequest] = useState<TrimFocusRequest>()
  const { dimensions, size, fps, range, error } = plan

  // Tocar fora do cartão fecha; no filme, não: os campos do trecho acompanham o arraste.
  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(undefined)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  const length = secondsText(rangeLength(range))
  const pills: Array<{ panel: CardPanel; name: string; value: string }> = [
    { panel: 'range', name: 'Trecho', value: error ? 'Corrigir' : isLongest(plan) ? `${length} (máx.)` : length },
    { panel: 'size', name: 'Tamanho', value: size ? SIZE_NAMES[size] : 'Original' },
    { panel: 'rate', name: 'Fluidez', value: RATE_NAMES[fps] },
  ]

  return (
    <div
      ref={root}
      className="grid min-w-0 gap-3"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        event.stopPropagation()
        root.current?.querySelector<HTMLElement>(`[aria-controls="${id}-${open}"]`)?.focus()
        setOpen(undefined)
      }}
    >
      <div className="grid gap-1">
        <RangeFilm {...film} className="my-0.75 h-14.5 short:h-12" />
        <Overview range={range} duration={duration} onChange={film.onChange} onHold={film.onHold} disabled={busy} />
      </div>
      <div className="grid grid-cols-[auto_repeat(3,minmax(0,1fr))] items-center gap-2 max-[22rem]:gap-1.5">
        {motionButton}
        {pills.map(({ panel, name, value }) => (
          <button
            key={panel}
            type="button"
            aria-expanded={open === panel}
            aria-controls={`${id}-${panel}`}
            disabled={busy}
            onClick={() => {
              setFocusRequest(undefined)
              setOpen(open === panel ? undefined : panel)
            }}
            className={cx(
              'pressable grid min-h-13 min-w-0 content-center rounded-md border bg-surface-3 px-1 text-center leading-tight text-fg disabled:opacity-40',
              panel === 'range' && error ? 'border-danger' : open === panel ? 'border-accent' : 'border-border-strong',
            )}
          >
            <span className="text-xs text-fg-muted">{name}</span> <span className={cx('truncate text-sm font-semibold tabular-nums', panel === 'range' && error && 'text-danger')}>{value}</span>
          </button>
        ))}
      </div>
      {open && (
        <div
          id={`${id}-${open}`}
          role="group"
          aria-label={pills.find(({ panel }) => panel === open)?.name}
          className="absolute inset-x-3 bottom-[calc(100%+0.625rem)] z-20 grid animate-enter gap-2.5 rounded-lg border border-border-strong bg-surface-1 p-3.5 shadow-3 short:right-[calc(100%+0.625rem)] short:bottom-0 short:left-auto short:w-76"
        >
          {open === 'range' && <TimeInputs plan={plan} duration={duration} onField={gif.changeField} onRange={gif.changeRange} focusRequest={focusRequest} disabled={busy} />}
          {open === 'size' && (
            <>
              <SizeChoice hideLabel plan={plan} onChange={gif.changeSize} disabled={busy} />
              {size && <p className="text-sm text-fg-muted">{`O GIF terá ${formatDimensions(dimensions.width, dimensions.height)} pixels.`}</p>}
            </>
          )}
          {open === 'rate' && (
            <>
              <RateChoice hideLabel fps={fps} onChange={gif.changeFps} disabled={busy} />
              <p className="text-sm text-fg-muted">{fps === 15 ? 'Movimento mais suave e arquivo maior.' : 'O padrão em GIFs, com arquivo menor.'}</p>
            </>
          )}
        </div>
      )}
      {create((request) => {
        setOpen('range')
        setFocusRequest(request)
      })}
    </div>
  )
}
