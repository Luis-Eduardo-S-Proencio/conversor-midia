import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { openBitmap } from '../../../core/image/open-bitmap'
import { cuesAt, drawImage, drawMark, drawSubtitles, imageShownAt, markLayout, type OverlayCanvas, type VideoImage, type VideoMark, type VideoSubtitles } from '../../../core/video/overlays'
import type { Cue } from '../../../core/video/subtitles'
import type { StageRect } from './FrameStage'
import { useFontsReady } from '../../shared/text-fonts'

/** As imagens abertas como bitmaps, uma vez cada; liberadas quando saem do projeto ou ao sair da tela. */
function useBitmaps(images: readonly VideoImage[]): ReadonlyMap<number, ImageBitmap> {
  const [bitmaps, setBitmaps] = useState<ReadonlyMap<number, ImageBitmap>>(new Map())
  const opened = useRef(new Map<number, { file: Blob; bitmap: ImageBitmap | null }>())

  useEffect(() => {
    const current = opened.current
    for (const image of images) {
      if (current.get(image.id)?.file === image.file) continue
      const entry: { file: Blob; bitmap: ImageBitmap | null } = { file: image.file, bitmap: null }
      current.set(image.id, entry)
      openBitmap(image.file).then(
        (bitmap) => {
          // Trocada ou tirada enquanto abria: não serve mais.
          if (current.get(image.id) !== entry) return bitmap.close()
          entry.bitmap = bitmap
          setBitmaps((map) => new Map(map).set(image.id, bitmap))
        },
        (error: unknown) => {
          if (import.meta.env.DEV) console.error(error) // a imagem só não aparece na prévia
        },
      )
    }
    const kept = new Set(images.map((image) => image.id))
    for (const [id, entry] of current) {
      if (kept.has(id)) continue
      entry.bitmap?.close()
      current.delete(id)
    }
  }, [images])

  useEffect(() => {
    const current = opened.current
    return () => {
      for (const entry of current.values()) entry.bitmap?.close()
      current.clear()
    }
  }, [])

  return bitmaps
}

const cueKey = (cue: Cue) => `${cue.start}-${cue.end}`

interface OverlayLayerProps {
  rect: StageRect
  /** Instante do original (a fila dos vídeos) que o player mostra. */
  sourceTime: number
  images?: readonly VideoImage[]
  subtitles?: VideoSubtitles | null
  mark?: VideoMark | null
}

/**
 * Imagens, legendas e marca d'água por cima do player, desenhadas pelas mesmas funções que o Worker usa em cada
 * quadro. As imagens ficam embaixo dos textos, e as legendas e a marca, em cima (duas camadas), como no arquivo.
 */
export function OverlayLayer({ rect, sourceTime, images = [], subtitles = null, mark = null }: OverlayLayerProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const bitmaps = useBitmaps(images)
  const fontsVersion = useFontsReady([...(subtitles ? [subtitles.font] : []), ...(mark ? [mark.font] : [])])
  const ratio = typeof window === 'undefined' ? 1 : Math.min(2, window.devicePixelRatio || 1)
  // Tocando, o tempo muda a cada quadro, mas o desenho só muda quando entra ou sai uma imagem ou uma legenda.
  const imagesKey = images
    .filter((image) => imageShownAt(image, sourceTime))
    .map((image) => image.id)
    .join(',')
  const cuesKey = subtitles
    ? cuesAt(subtitles, sourceTime)
        .map(cueKey)
        .join('|')
    : ''
  const visibleImages = useMemo(() => {
    const ids = new Set(imagesKey.split(',').filter(Boolean).map(Number))
    return images.filter((image) => ids.has(image.id))
  }, [images, imagesKey])
  const visibleCues = useMemo(() => {
    const keys = new Set(cuesKey.split('|'))
    return subtitles?.cues.filter((cue) => keys.has(cueKey(cue))) ?? []
  }, [subtitles, cuesKey])

  useLayoutEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    const size = { width: Math.max(1, Math.round(rect.width * ratio)), height: Math.max(1, Math.round(rect.height * ratio)) }
    if (element.width !== size.width) element.width = size.width
    if (element.height !== size.height) element.height = size.height
    context.clearRect(0, 0, size.width, size.height)
    const target = context as unknown as OverlayCanvas & Pick<CanvasRenderingContext2D, 'drawImage'>
    for (const image of visibleImages) {
      const bitmap = bitmaps.get(image.id)
      if (bitmap) drawImage(target, bitmap, image, size)
    }
    if (subtitles) drawSubtitles(target, subtitles, visibleCues, size)
    if (mark?.text.trim()) {
      const layout = markLayout(mark, size, (text, font) => {
        context.font = font
        return context.measureText(text).width
      })
      drawMark(target, mark, layout)
    }
  }, [rect, ratio, bitmaps, visibleImages, subtitles, visibleCues, mark, fontsVersion])

  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }} />
}
