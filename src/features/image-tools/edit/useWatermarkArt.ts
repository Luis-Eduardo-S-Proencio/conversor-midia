import { useEffect, useState } from 'react'
import type { PhotoElement, WatermarkEdit } from '../../../core/image/photo-edit'
import type { TextFontId } from '../../../core/video/text'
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

function measureText(watermark: WatermarkEdit): number | null {
  measurer ??= document.createElement('canvas').getContext('2d')
  return measurer ? textProportion(measurer, watermark) : null
}

/** Logo e fontes da marca e dos textos, na página: o Worker carrega os dele para o arquivo. */
export function useWatermarkArt(watermark: WatermarkEdit, elements: readonly PhotoElement[]): WatermarkArt {
  const [logo, setLogo] = useState<{ file: File; logo: WatermarkLogo } | null>(null)
  const file = watermark.on && watermark.mark === 'image' ? watermark.image : null
  const fontIds: TextFontId[] = [...elements.flatMap((item) => (item.kind === 'text' ? [item.font] : [])), ...(watermark.on && watermark.mark === 'text' ? [watermark.font] : [])]
  const fonts = useFontsReady(fontIds)

  useEffect(() => {
    if (!file) return
    let alive = true
    let opened: ImageBitmap | null = null
    createImageBitmap(file).then(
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
