import { useState, type CSSProperties, type ReactNode, type Ref, type RefObject } from 'react'
import { cx } from '../../../components/ui/cx'
import type { TrimRange } from '../../../core/video/trim'
import { useLoopVideo } from './useLoopVideo'

interface GifStageProps {
  /** Largura dividida pela altura do que está no palco. */
  ratio: number
  children: ReactNode
  className?: string
}

/** O lugar do vídeo e do GIF: a mídia ocupa o maior tamanho que cabe, sem cortar nem mudar de lugar entre um e outro. */
export function GifStage({ ratio, children, className }: GifStageProps) {
  return (
    <div className={cx('grid min-h-52 min-w-0 flex-1 short:min-h-40', className)}>
      <div className="grid place-items-center [container-type:size]">
        <div className="relative aspect-(--ratio) w-[min(100cqw,calc(100cqh*var(--ratio)))]" style={{ '--ratio': ratio } as CSSProperties}>
          {children}
        </div>
      </div>
    </div>
  )
}

interface LoopPreviewProps {
  src: string
  range: TrimRange
  hold: number | null
  playing: boolean
  playhead: RefObject<HTMLSpanElement | null>
  onRefused: () => void
  /** Uma cópia minúscula do quadro, para o fundo do celular. */
  backdrop: RefObject<HTMLCanvasElement | null>
  className: string
}

/** O trecho se repetindo sem som, como o GIF vai ficar; durante um arraste, o quadro do ponto arrastado. */
export function LoopPreview({ src, range, hold, playing, playhead, onRefused, backdrop, className }: LoopPreviewProps) {
  const { video, handleSeeked } = useLoopVideo({ range, hold, playing, playhead, onRefused })
  const [unplayable, setUnplayable] = useState(false)

  // Só com o vídeo parado em um ponto (ao abrir, ao soltar, a cada volta): refazer o desfoque a cada quadro gastaria bateria à toa.
  function paintBackdrop() {
    const canvas = backdrop.current
    if (!canvas || !video.current || hold !== null) return
    canvas.getContext('2d')?.drawImage(video.current, 0, 0, canvas.width, canvas.height)
  }

  if (unplayable) {
    return (
      <p className="grid size-full place-items-center rounded-lg border border-border bg-surface-1 p-5 text-center text-sm text-fg-muted">
        Este navegador não consegue exibir este vídeo, mas o GIF pode ser criado: escolha o trecho pelos quadros ou digite os tempos.
      </p>
    )
  }
  return (
    <video
      ref={video}
      src={src}
      muted
      playsInline
      disablePictureInPicture
      preload="auto"
      aria-label="Prévia do GIF"
      onLoadedData={paintBackdrop}
      onSeeked={() => {
        handleSeeked()
        paintBackdrop()
      }}
      onError={() => setUnplayable(true)}
      className={cx('size-full', className)}
    />
  )
}

/** Celular: a cor do próprio vídeo, desfocada, atrás de tudo. */
export function Backdrop({ ref }: { ref: Ref<HTMLCanvasElement> }) {
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden bg-bg">
      <canvas ref={ref} width={24} height={24} className="absolute -inset-16 h-[calc(100%+8rem)] w-[calc(100%+8rem)] opacity-75 blur-2xl saturate-125 forced-colors:hidden" />
      <span className="absolute inset-0 bg-bg/50" />
    </div>
  )
}
