import { useEffect, useState } from 'react'
import { openBitmap } from '../../../core/image/open-bitmap'
import type { PhotoElement, WatermarkEdit } from '../../../core/image/photo-edit'
import { setTextMeasure } from '../../../core/image/text-shape'
import type { TextFontId } from '../../../core/video/text'
import type { TextFace } from '../../../workers/text-font-files'
import { textProportion, type WatermarkLogo } from '../../../workers/photo/paint'
import { useFontsReady } from '../../shared/text-fonts'

/** O que a camada precisa além dos elementos: o logo aberto e a proporção da marca (para pegá-la na prévia). */
export interface WatermarkArt {
  logo: WatermarkLogo | null
  /** Altura ÷ largura da marca sem esticar; `null` enquanto o logo abre. */
  proportion: number | null
  /** Muda quando uma fonte termina de carregar: desenhe de novo. */
  fonts: number
}

let measurer: CanvasRenderingContext2D | null | undefined

function measuring(): CanvasRenderingContext2D | null {
  return (measurer ??= document.createElement('canvas').getContext('2d'))
}

// A caixa de pegar cada texto sai da fonte de verdade, com a curva, o espaçamento e o que a letra desenha além da linha.
setTextMeasure(
  (text, font) => {
    const context = measuring()
    if (!context) return 0
    context.font = font
    return context.measureText(text).width
  },
  (text, font) => {
    const context = measuring()
    if (!context) return { left: 0, right: 0, up: 0, down: 0 }
    context.save()
    context.font = font
    // Como em `paint-text.ts`: cada pedaço é desenhado pelo meio.
    context.textBaseline = 'middle'
    context.textAlign = 'center'
    const ink = context.measureText(text)
    context.restore()
    return { left: ink.actualBoundingBoxLeft, right: ink.actualBoundingBoxRight, up: ink.actualBoundingBoxAscent, down: ink.actualBoundingBoxDescent }
  },
)

function measureText(watermark: WatermarkEdit): number | null {
  const context = measuring()
  return context && textProportion(context, watermark)
}

/** Logo e fontes da marca e dos textos, na página: o Worker carrega os dele para o arquivo. */
export function useWatermarkArt(watermark: WatermarkEdit, elements: readonly PhotoElement[]): WatermarkArt {
  const [logo, setLogo] = useState<{ file: File; logo: WatermarkLogo } | null>(null)
  const file = watermark.on && watermark.mark === 'image' ? watermark.image : null
  const faces: Array<TextFontId | TextFace> = [...elements.flatMap((item) => (item.kind === 'text' ? [{ font: item.font, bold: item.bold, italic: item.italic ?? false }] : [])), ...(watermark.on && watermark.mark === 'text' ? [watermark.font] : [])]
  const fonts = useFontsReady(faces)

  useEffect(() => {
    if (!file) return
    let alive = true
    let opened: ImageBitmap | null = null
    openBitmap(file).then(
      (bitmap) => {
        if (!alive) return bitmap.close()
        opened = bitmap
        setLogo({ file, logo: { image: bitmap, width: bitmap.width, height: bitmap.height } })
      },
      (error: unknown) => {
        // O arquivo do Worker diz o que houve; na prévia, a marca só não aparece.
        if (import.meta.env.DEV) console.error(error)
      },
    )
    return () => {
      alive = false
      opened?.close()
    }
  }, [file])

  const current = logo?.file === file ? logo.logo : null
  // A cada desenho (uma medida de texto é barata): quando a fonte chega, `fonts` muda e a medida já é a dela.
  const proportion = current ? current.height / current.width : watermark.on && watermark.mark === 'text' ? measureText(watermark) : null

  return { logo: current, proportion, fonts }
}
