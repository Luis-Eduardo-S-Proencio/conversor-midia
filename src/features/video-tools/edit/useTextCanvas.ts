import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { canvasMeasure, drawText, layoutText, textFace, textsAt, type TextCanvas, type TextLayout, type VideoText } from '../../../core/video/text'
import { useFontsReady } from '../../shared/text-fonts'
import type { StageRect } from './FrameStage'

/**
 * Os textos do instante desenhados por cima do player, pelas mesmas funções que o Worker usa em cada quadro do arquivo.
 * Devolve o canvas, os textos à vista e onde cada um caiu, em px do canvas (`ratio` px do canvas por px da tela).
 */
export function useTextCanvas(rect: StageRect, texts: readonly VideoText[], sourceTime: number) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const fontsVersion = useFontsReady(texts.map(textFace))
  // Tocando, o tempo muda a cada quadro, mas o desenho só muda quando entra ou sai um texto (ou quando os textos mudam).
  const visibleIds = textsAt(texts, sourceTime)
    .map((text) => text.id)
    .join(',')
  const visible = useMemo(() => {
    const ids = new Set(visibleIds.split(',').filter(Boolean).map(Number))
    return texts.filter((text) => ids.has(text.id))
  }, [texts, visibleIds])
  const [layouts, setLayouts] = useState<ReadonlyMap<number, TextLayout>>(new Map())
  const ratio = typeof window === 'undefined' ? 1 : Math.min(2, window.devicePixelRatio || 1)

  // Desenha a cada mudança (tempo, textos, tamanho do player). O quadro de desenho tem a densidade da tela.
  useLayoutEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    const width = Math.max(1, Math.round(rect.width * ratio))
    const height = Math.max(1, Math.round(rect.height * ratio))
    if (element.width !== width) element.width = width
    if (element.height !== height) element.height = height
    context.clearRect(0, 0, width, height)
    const target = context as unknown as TextCanvas
    const measure = canvasMeasure(target)
    const next = new Map<number, TextLayout>()
    for (const text of visible) {
      const layout = layoutText(text, { width, height }, measure)
      drawText(target, text, layout)
      next.set(text.id, layout)
    }
    setLayouts(next)
  }, [rect, ratio, fontsVersion, visible])

  return { canvas, visible, layouts, ratio }
}
