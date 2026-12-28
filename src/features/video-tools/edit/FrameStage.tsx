import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cx } from '../../../components/ui/cx'
import type { Dimensions } from '../../../core/image/resize'
import type { VideoClip } from '../../../core/video/clips'
import { contentBox, frameMatrix, framedSize, leavesRoom, type VideoFrame } from '../../../core/video/frame'
import { zoomMatrix, type VideoZoom } from '../../../core/video/zoom'
import type { PlayerView } from './project-player'

/** Onde o quadro do vídeo aparece na prévia, em pixels da tela, dentro da área dela. */
export interface StageRect {
  left: number
  top: number
  width: number
  height: number
}

/** Lado maior do fundo borrado, como no arquivo: reduzido e esticado, ele fica borrado sem filtro nenhum. */
const BLUR_SIDE = 48
/** O véu escuro sobre o fundo borrado, como no arquivo. */
const BLUR_SHADE = 'rgb(0 0 0 / 0.35)'
/** Tocando, o fundo borrado muda até 15 vezes por segundo: basta para acompanhar, sem pesar. */
const BLUR_INTERVAL = 66

const sameRect = (a: StageRect | null, b: StageRect) => a !== null && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height

/** O quadro inteiro na área, sem cortar, centrado. */
function useStageRect(output: Dimensions) {
  const area = useRef<HTMLDivElement>(null)
  const [rect, setRect] = useState<StageRect | null>(null)
  const { width, height } = output
  useLayoutEffect(() => {
    const element = area.current
    if (!element) return
    const measure = () => {
      const scale = Math.min(element.clientWidth / width, element.clientHeight / height)
      if (!(scale > 0)) return
      const next = { width: width * scale, height: height * scale, left: (element.clientWidth - width * scale) / 2, top: (element.clientHeight - height * scale) / 2 }
      setRect((current) => (sameRect(current, next) ? current : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [width, height])
  return { area, rect }
}

/** A matriz de um vídeo no quadro, no CSS (a mesma conta do canvas do Worker). */
const cssMatrix = (matrix: readonly number[]) => `matrix(${matrix.join(', ')})`

interface ClipVideoProps {
  clip: VideoClip
  file: File
  frame: VideoFrame
  output: Dimensions
  fit: 'contain' | 'cover'
  active: boolean
  /** À vista: o vídeo da vez, sem a cópia invertida por cima. */
  shown: boolean
  label: string
  attach: (id: string, element: HTMLVideoElement | null) => void
  onError: (id: string) => void
  onClick?: () => void
}

/** O player de um vídeo aberto, no lugar dele no quadro: girado, recortado e encaixado como no arquivo. */
function ClipVideo({ clip, file, frame, output, fit, active, shown, label, attach, onError, onClick }: ClipVideoProps) {
  const element = useRef<HTMLVideoElement | null>(null)
  const { id } = clip
  const ref = useCallback(
    (node: HTMLVideoElement | null) => {
      element.current = node
      attach(id, node)
    },
    [attach, id],
  )

  // O vídeo vai ao player por uma URL temporária, liberada ao sair.
  useEffect(() => {
    const node = element.current
    if (!node) return
    const url = URL.createObjectURL(file)
    node.src = url
    return () => {
      node.removeAttribute('src')
      node.load()
      URL.revokeObjectURL(url)
    }
  }, [file])

  const box = contentBox(framedSize(clip, frame), output, fit)
  return (
    <div className={cx('absolute overflow-hidden', !shown && 'invisible')} style={{ left: box.x, top: box.y, width: box.width, height: box.height }}>
      <video
        ref={ref}
        playsInline
        preload="auto"
        aria-label={active ? label : undefined}
        aria-hidden={active ? undefined : true}
        tabIndex={-1}
        onError={() => onError(id)}
        onClick={onClick}
        className="absolute top-0 left-0 max-w-none origin-top-left object-fill"
        style={{ width: clip.width, height: clip.height, transform: cssMatrix(frameMatrix(clip, frame, box)) }}
      />
    </div>
  )
}

interface BlurBackdropProps {
  clip: VideoClip
  frame: VideoFrame
  output: Dimensions
  /** O player à vista agora (o do vídeo ou o da cópia invertida). */
  source: () => HTMLVideoElement | null
}

/**
 * O fundo borrado: o quadro reduzido a 48 px e esticado, com o véu escuro, como o Worker faz. Redesenhado enquanto
 * o vídeo muda; parado, só depois de cada busca terminar.
 */
function BlurBackdrop({ clip, frame, output, source }: BlurBackdropProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const small = useMemo(() => ({ width: BLUR_SIDE, height: Math.max(2, Math.round((BLUR_SIDE * output.height) / output.width)) }), [output.width, output.height])

  useEffect(() => {
    const context = canvas.current?.getContext('2d', { alpha: false })
    if (!context) return
    const box = contentBox(framedSize(clip, frame), small, 'cover')
    const place = frameMatrix(clip, frame, box)
    let frameId = 0
    let last = 0
    let drawn = ''
    const draw = (now: number) => {
      frameId = requestAnimationFrame(draw)
      if (now - last < BLUR_INTERVAL) return
      const video = source()
      if (!video || video.readyState < 2) return
      // Parado e já desenhado neste ponto: nada mudou.
      const key = `${video.currentSrc}|${video.currentTime}|${video.seeking}`
      if (video.paused && key === drawn) return
      last = now
      drawn = key
      context.setTransform(1, 0, 0, 1, box.x, box.y)
      context.transform(...place)
      context.drawImage(video, 0, 0, clip.width, clip.height)
    }
    frameId = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frameId)
  }, [clip, frame, small, source])

  return (
    <>
      <canvas ref={canvas} width={small.width} height={small.height} aria-hidden="true" className="absolute inset-0 size-full" />
      <div aria-hidden="true" className="absolute inset-0" style={{ background: BLUR_SHADE }} />
    </>
  )
}

export interface StageClip {
  clip: VideoClip
  file: File
}

interface FrameStageProps {
  clips: readonly StageClip[]
  /** O enquadramento mostrado (no original, nenhum; recortando, só o giro). */
  frame: VideoFrame
  /** Medidas do quadro mostrado (as do arquivo, na edição). */
  output: Dimensions
  view: PlayerView
  /** A aproximação deste instante. */
  zoom?: Pick<VideoZoom, 'scale' | 'x' | 'y'> | null
  /** "Vídeo praia.mp4, editado". */
  label: (clip: VideoClip) => string
  attachMain: (id: string, element: HTMLVideoElement | null) => void
  attachReversed: (element: HTMLVideoElement | null) => void
  onUnplayable: (id: string) => void
  onClick?: () => void
  /** O filtro de cor, sobre o vídeo e o fundo (não sobre o que vai por cima). */
  filter?: CSSProperties['filter']
  /** O que vai por cima do quadro (textos, imagens, a área de recorte), no retângulo dele. */
  children?: (rect: StageRect) => ReactNode
}

/**
 * A prévia do quadro do Editar vídeo: os players dos vídeos abertos (só o da vez à vista), cada um girado,
 * recortado e encaixado nas medidas do arquivo pela mesma conta do Worker, com o fundo borrado ou a cor onde
 * sobra espaço. Tudo em pixels do arquivo, reduzido pelo CSS ao tamanho da tela.
 */
export function FrameStage({ clips, frame, output, view, zoom, label, attachMain, attachReversed, onUnplayable, onClick, filter, children }: FrameStageProps) {
  const { area, rect } = useStageRect(output)
  const mains = useRef(new Map<string, HTMLVideoElement>())
  const reversed = useRef<HTMLVideoElement | null>(null)
  const fit = frame.fill === 'cover' ? 'cover' : 'contain'
  const current = clips[view.clip]?.clip ?? clips[0]?.clip
  const room = current !== undefined && leavesRoom(contentBox(framedSize(current, frame), output, fit), output)
  const currentId = current?.id
  const showsReversed = view.reversed

  const attach = useCallback(
    (id: string, element: HTMLVideoElement | null) => {
      if (element) mains.current.set(id, element)
      else mains.current.delete(id)
      attachMain(id, element)
    },
    [attachMain],
  )
  const attachCopy = useCallback(
    (element: HTMLVideoElement | null) => {
      reversed.current = element
      attachReversed(element)
    },
    [attachReversed],
  )
  const source = useCallback(() => (showsReversed ? reversed.current : currentId === undefined ? null : (mains.current.get(currentId) ?? null)), [showsReversed, currentId])

  const scale = rect ? rect.width / output.width : 0
  const box = current ? contentBox(framedSize(current, frame), output, fit) : null
  return (
    <div ref={area} className="relative size-full">
      <div
        aria-hidden={rect ? undefined : true}
        className={cx('absolute overflow-hidden bg-bg', !rect && 'invisible')}
        style={rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : undefined}
      >
        <div className="absolute top-0 left-0 origin-top-left" style={{ width: output.width, height: output.height, transform: `scale(${scale})${zoom ? ` ${cssMatrix(zoomMatrix(zoom, output))}` : ''}`, filter }}>
          {room && current && (frame.fill === 'blur' ? <BlurBackdrop clip={current} frame={frame} output={output} source={source} /> : <div aria-hidden="true" className="absolute inset-0" style={{ background: frame.color }} />)}
          {clips.map(({ clip, file }, index) => (
            <ClipVideo
              key={clip.id}
              clip={clip}
              file={file}
              frame={frame}
              output={output}
              fit={fit}
              active={index === view.clip}
              shown={index === view.clip && !view.reversed}
              label={label(clip)}
              attach={attach}
              onError={onUnplayable}
              onClick={onClick}
            />
          ))}
          {/* A cópia invertida do pedaço ao contrário: escondida sem sair do lugar, pronta para mostrar o quadro. */}
          <div className={cx('absolute overflow-hidden', !view.reversed && 'invisible')} style={box ? { left: box.x, top: box.y, width: box.width, height: box.height } : undefined}>
            <video
              ref={attachCopy}
              playsInline
              preload="auto"
              aria-hidden="true"
              tabIndex={-1}
              onClick={onClick}
              className="absolute top-0 left-0 max-w-none origin-top-left object-fill"
              style={current && box ? { width: current.width, height: current.height, transform: cssMatrix(frameMatrix(current, frame, box)) } : undefined}
            />
          </div>
        </div>
      </div>
      {rect && children?.(rect)}
    </div>
  )
}
