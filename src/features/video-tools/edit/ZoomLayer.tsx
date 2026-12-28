import { useRef } from 'react'
import { dragZoom, type VideoZoom } from '../../../core/video/zoom'
import type { StageRect } from './FrameStage'

/** Um tremido do dedo não é arrasto (px da tela). */
const DRAG_THRESHOLD = 4

interface ZoomLayerProps {
  rect: StageRect
  zoom: VideoZoom
  onMove: (zoom: VideoZoom) => void
  onEnd: () => void
  /** Um toque sem arrastar. */
  onTap: () => void
}

/** Com um zoom escolhido, arrastar o vídeo muda a parte ampliada; no teclado, os controles do painel fazem o mesmo. */
export function ZoomLayer({ rect, zoom, onMove, onEnd, onTap }: ZoomLayerProps) {
  const drag = useRef<{ id: number; x: number; y: number; from: VideoZoom; moved: boolean } | null>(null)
  return (
    <div
      aria-hidden="true"
      className="absolute cursor-grab touch-none outline-2 outline-accent active:cursor-grabbing"
      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: zoom, moved: false }
      }}
      onPointerMove={(event) => {
        const current = drag.current
        if (!current || current.id !== event.pointerId) return
        const [dx, dy] = [event.clientX - current.x, event.clientY - current.y]
        if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
        current.moved = true
        onMove(dragZoom(current.from, dx / rect.width, dy / rect.height))
      }}
      onPointerUp={(event) => {
        const current = drag.current
        if (!current || current.id !== event.pointerId) return
        drag.current = null
        if (current.moved) onEnd()
        else onTap()
      }}
      onPointerCancel={() => {
        drag.current = null
        onEnd()
      }}
    />
  )
}
