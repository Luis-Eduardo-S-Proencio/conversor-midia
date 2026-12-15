import { useLayoutEffect, useRef } from 'react'
import { PREVIEW_MAX_PIXELS, scalePlan, watermarkApplies, type FramePlan, type PhotoElement, type WatermarkEdit } from '../../../core/image/photo-edit'
import type { Dimensions } from '../../../core/image/resize'
import { paintElements, paintWatermark } from '../../../workers/photo/paint'
import type { WatermarkArt } from './useWatermarkArt'

interface ElementLayerProps {
  plan: FramePlan
  /** Medidas na tela (px do CSS). */
  size: Dimensions
  elements: readonly PhotoElement[]
  watermark: WatermarkEdit
  art: WatermarkArt
}

/**
 * Área máxima da camada (px do aparelho), a mesma da prévia da foto (`PREVIEW_MAX_PIXELS`): com zoom, o texto fica tão
 * nítido quanto a foto por baixo, sem passar do que o Safari do iPhone desenha.
 */
const MAX_PIXELS = PREVIEW_MAX_PIXELS

/**
 * Elementos e marca d'água por cima da prévia, desenhados na hora pelo mesmo código do arquivo (`paint.ts`): arrastar
 * não espera o Worker refazer a foto. Na resolução da tela (com a densidade do aparelho), então o texto fica nítido.
 */
export function ElementLayer({ plan, size, elements, watermark, art }: ElementLayerProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const mark = watermarkApplies(watermark) && (watermark.mark === 'text' || art.logo !== null)

  useLayoutEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context || size.width === 0) return
    const empty = elements.length === 0 && !mark
    // Sem nada para desenhar, um pixel só: com zoom, a camada vazia ocuparia dezenas de MB à toa.
    const density = empty ? 0 : Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (size.width * size.height)))
    const width = Math.max(1, Math.round(size.width * density))
    const height = Math.max(1, Math.round(size.height * density))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    } else {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, width, height)
    }
    if (empty) return
    const scaled = scalePlan(plan, width / plan.output.width)
    context.save()
    // Como no arquivo: elementos e marca no quadro, e a moldura corta o que passar dela.
    if (scaled.border) {
      const { line, inner, radius, x, y } = scaled.border
      context.beginPath()
      context.roundRect(line, line, inner.width, inner.height, radius)
      context.clip()
      context.translate(x, y)
    }
    paintElements(context, scaled, elements)
    if (mark) paintWatermark(context, scaled.content, watermark, art.logo)
    context.restore()
  }, [plan, size.width, size.height, elements, watermark, mark, art.logo, art.fonts])

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0" style={size} />
}
