import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { IN_PROGRESS, operationPhase, operationStatus, shownPercent, type Operation } from '../../core/operation'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { Button } from '../ui/Button'
import { cx } from '../ui/cx'
import { ProgressLens } from '../ui/ProgressLens'
import { PANEL_DELAY, useDelayedFlag } from '../ui/useDelayedFlag'
import { useMediaQuery } from '../ui/useMediaQuery'
import { OperationPanel } from './OperationPanel'

/** O cabeçalho e, embaixo dele, a linha com o título da área: o que fica à vista acima do palco ao voltar para ele. */
const ABOVE_STAGE = 136

/** O vídeo da prévia ou, sem ele, a maior imagem dela. `null`: nada que já dê para desenhar. */
function pictureIn(preview: HTMLElement | null): { source: HTMLVideoElement | HTMLImageElement; width: number; height: number } | null {
  const video = preview?.querySelector('video')
  if (video) {
    video.pause()
    const drawable = video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0
    return drawable ? { source: video, width: video.videoWidth, height: video.videoHeight } : null
  }
  const area = (image: HTMLImageElement) => image.clientWidth * image.clientHeight
  const [image] = [...(preview?.querySelectorAll('img') ?? [])].filter((item) => item.complete && item.naturalWidth > 0).sort((a, b) => area(b) - area(a))
  return image ? { source: image, width: image.naturalWidth, height: image.naturalHeight } : null
}

/** Desenha a imagem no meio da área: `cover`, cobrindo tudo; senão, inteira. */
function draw(context: CanvasRenderingContext2D, source: CanvasImageSource, width: number, height: number, cover: boolean) {
  const { width: areaWidth, height: areaHeight } = context.canvas
  const scale = Math[cover ? 'max' : 'min'](areaWidth / width, areaHeight / height)
  context.drawImage(source, (areaWidth - width * scale) / 2, (areaHeight - height * scale) / 2, width * scale, height * scale)
}

/** A mesma imagem, bem pequena: esticada, sai desfocada (o `filter` do canvas não existe no Safari). */
function shrink(source: CanvasImageSource, width: number, height: number, side: number) {
  const canvas = document.createElement('canvas')
  const scale = side / Math.max(width, height)
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d')
  if (context) {
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
  }
  return canvas
}

interface PreviewFrameProps {
  preview: RefObject<HTMLElement | null>
  /** De 0 a 100. Sem valor, tudo cinza. */
  percent?: number
  onMissing: () => void
}

/**
 * O quadro da prévia, inteiro, sobre ele mesmo desfocado e escuro (as sobras de uma foto em pé não ficam vazias). Duas
 * vezes: em cores e, por cima, em cinza, numa janela que sai para a direita com a porcentagem. O `backdrop-filter` faria
 * o mesmo com uma só, mas o Firefox não o aplica aqui.
 */
function PreviewFrame({ preview, percent = 0, onMissing }: PreviewFrameProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const gray = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    const picture = pictureIn(preview.current)
    if (!canvas || !context || !picture) {
      onMissing()
      return
    }
    const { source, width, height } = picture
    const density = Math.min(2, window.devicePixelRatio)
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * density))
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * density))
    context.imageSmoothingQuality = 'high'
    const tiny = shrink(source, width, height, 12)
    const soft = shrink(tiny, tiny.width, tiny.height, 96)
    // Base opaca: sem ela, a cor de baixo apareceria através do cinza.
    context.fillStyle = '#0b0b0d'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.globalAlpha = 0.5
    draw(context, soft, soft.width, soft.height, true)
    context.globalAlpha = 1
    draw(context, source, width, height, false)
    if (!gray.current) return
    gray.current.width = canvas.width
    gray.current.height = canvas.height
    gray.current.getContext('2d')?.drawImage(canvas, 0, 0)
  }, [preview, onMissing])

  return (
    <>
      <canvas ref={ref} className="absolute inset-0 size-full object-cover" />
      {/* A janela anda para um lado e o quadro, para o outro, na mesma medida: a foto cinza não sai do lugar. */}
      <div className="op-slide absolute inset-0 overflow-hidden" style={{ transform: `translateX(${percent}%)` }}>
        <canvas ref={gray} className="op-slide op-gray absolute inset-0 size-full object-cover" style={{ transform: `translateX(${-percent}%)` }} />
      </div>
    </>
  )
}

interface OperationPictureProps {
  operation: Operation
  onCancel?: () => void
  /** O que aparece atrás, conforme a porcentagem; sem ele, a própria prévia, que continua à vista. */
  frame?: (percent: number | undefined) => ReactNode
}

/** O progresso sobre a foto ou o vídeo: tudo cinza no começo, e a cor volta da esquerda para a direita com a porcentagem. */
function OperationPicture({ operation, onCancel, frame }: OperationPictureProps) {
  const { title, subject, stage, value, parts, hint } = operation
  const root = useRef<HTMLDivElement>(null)
  const percent = shownPercent(value)
  const status = operationStatus(operation)
  const now = [percent !== undefined && status === IN_PROGRESS ? undefined : status, hint].filter(Boolean)

  useLayoutEffect(() => root.current?.focus({ preventScroll: true }), [])

  return (
    <div ref={root} tabIndex={-1} role="group" aria-label={title} data-operation={operationPhase(value)} className="op-picture absolute inset-0 isolate overflow-hidden outline-none">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        {frame?.(percent)}
        {percent === undefined ? (
          <div className="op-fill-search absolute inset-y-0 w-1/2" />
        ) : (
          <div className="op-slide absolute inset-0 border-l-2 border-accent" style={{ transform: `translateX(${percent}%)` }} />
        )}
        <div className="op-shade absolute inset-0" />
      </div>
      <div className="absolute inset-x-0 bottom-0 flex animate-enter flex-wrap items-center gap-x-4 gap-y-3 p-4">
        <ProgressLens label={stage ?? title} value={percent} parts={parts?.total} className="[--lens:4.75rem]" />
        {percent !== undefined && (
          <p aria-hidden="true" className="gauge-number text-[3.25rem]! font-bold text-fg tabular-nums">
            {percent}
            <span className="ml-0.5 text-xl font-semibold text-fg-subtle">%</span>
          </p>
        )}
        <div className="grid min-w-36 flex-1 gap-0.5">
          <p className="text-label text-balance text-fg">{title}</p>
          {subject && (
            <p className="truncate text-caption font-normal text-fg-muted" title={subject}>
              {subject}
            </p>
          )}
          {now.length > 0 && <p className="text-caption font-normal text-fg-muted tabular-nums">{now.join(' · ')}</p>}
        </div>
        {onCancel && (
          <Button className="ml-auto" onClick={onCancel}>
            Cancelar
          </Button>
        )}
      </div>
    </div>
  )
}

interface OperationStageProps {
  /** A operação em andamento; `null`, nenhuma. */
  operation: Operation | null
  onCancel?: () => void
  /**
   * `picture`: a prévia tem uma foto ou um vídeo, e o progresso fica sobre um quadro dela. `live`: sobre a própria
   * prévia, como está (a colagem, feita de várias fotos). Sem isso, o painel grande no lugar da prévia.
   */
  look?: 'picture' | 'live'
  /** A prévia. Continua montada, com a altura dela: ao cancelar, tudo volta como estava. */
  children?: ReactNode
}

/**
 * O lugar da prévia, que vira o progresso enquanto a ferramenta trabalha (escolha do usuário em 28/12/2026): no lugar do
 * botão, no fim das opções, o painel saía cortado, com Cancelar fora da tela. O botão continua onde está, ocupado
 * (`OperationSlot` com `onStage`). No celular nada muda: o painel abre no meio da tela.
 */
export function OperationStage({ operation, onCancel, look, children }: OperationStageProps) {
  const box = useRef<HTMLDivElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const phone = useMediaQuery(PHONE_HOME)
  const running = operation !== null
  const shown = useDelayedFlag(running, PANEL_DELAY) && !phone
  // A prévia não tinha o que desenhar (um TIFF que o navegador não mostra, o vídeo sem quadro): fica o painel.
  const [missing, setMissing] = useState(false)
  if (!running && missing) setMissing(false)
  const handleMissing = useCallback(() => setMissing(true), [])
  const pictured = look !== undefined && !missing && Boolean(children)

  // Quem clicou no fim de opções longas está longe daqui: a página volta até o progresso.
  useEffect(() => {
    const element = box.current
    if (!shown || !element) return
    const { top, bottom } = element.getBoundingClientRect()
    if (top >= ABOVE_STAGE / 2 && bottom <= window.innerHeight) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: Math.max(0, window.scrollY + top - ABOVE_STAGE), behavior: still ? 'auto' : 'smooth' })
  }, [shown])

  if (!children && !shown) return null
  return (
    <div ref={box} className={cx('min-w-0', shown && 'op-stage relative overflow-hidden rounded-lg', shown && (pictured ? 'op-stage-picture' : 'op-stage-panel'))}>
      {children && (
        <div ref={preview} inert={shown} className={shown ? (pictured && look === 'live' ? 'op-gray' : 'invisible') : undefined}>
          {children}
        </div>
      )}
      {shown &&
        operation &&
        (pictured ? (
          <OperationPicture key={operation.id} operation={operation} onCancel={onCancel} frame={look === 'picture' ? (percent) => <PreviewFrame preview={preview} percent={percent} onMissing={handleMissing} /> : undefined} />
        ) : (
          <div className="absolute inset-0">
            <OperationPanel key={operation.id} operation={operation} onCancel={onCancel} fill />
          </div>
        ))}
    </div>
  )
}
