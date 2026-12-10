import { useLayoutEffect, useRef } from 'react'
import { scalePlan, watermarkApplies, type FramePlan, type PhotoElement, type WatermarkEdit } from '../../../core/image/photo-edit'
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

/** Acima disto, a camada não ganha nitidez que se veja e só gasta memória (lado maior, px do aparelho). */
const MAX_SIDE = 4096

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
    const density = Math.min(window.devicePixelRatio || 1, MAX_SIDE / Math.max(size.width, size.height))
    const width = Math.max(1, Math.round(size.width * density))
    const height = Math.max(1, Math.round(size.height * density))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    } else {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, width, height)
    }
    if (elements.length === 0 && !mark) return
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
