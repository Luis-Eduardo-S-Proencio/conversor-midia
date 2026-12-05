/**
 * A aparência do vídeo editado além dos cortes: os textos, a cor (filtro e ajustes), as imagens, as legendas e a marca
 * d'água. O Worker desenha tudo isso em cada quadro, então qualquer item aqui faz o vídeo ser refeito ao salvar.
 */
import { colorMatrix, sanitizeColor, type ColorEffect } from './effects'
import { sanitizeImages, sanitizeMark, sanitizeSubtitles, type VideoImage, type VideoMark, type VideoSubtitles } from './overlays'
import { sanitizeTexts, type VideoText } from './text'

export interface VideoLook {
  texts: VideoText[]
  /** Filtro e ajustes de cor, no vídeo inteiro (o que vai por cima fica sem filtro). */
  color?: ColorEffect
  images?: VideoImage[]
  subtitles?: VideoSubtitles
  mark?: VideoMark
}

export const EMPTY_LOOK: VideoLook = { texts: [] }

/** Há algo a desenhar nos quadros (o vídeo precisa ser refeito). */
export const hasLook = (look: VideoLook | undefined): look is VideoLook =>
  Boolean(look && (look.texts.length > 0 || (look.color && colorMatrix(look.color)) || (look.images?.length ?? 0) > 0 || look.subtitles || look.mark))

/** As fontes que o desenho usa (para carregar antes). */
export const lookFonts = (look: VideoLook) => [...new Set([...look.texts.map((text) => text.font ?? 'inter'), ...(look.subtitles ? [look.subtitles.font] : []), ...(look.mark ? [look.mark.font] : [])])]

/** O que o Worker aceita: só itens válidos, dentro do vídeo. */
export function sanitizeLook(look: VideoLook | undefined, duration: number): VideoLook | undefined {
  if (!look) return undefined
  const texts = sanitizeTexts(Array.isArray(look.texts) ? look.texts : [], duration)
  const color = sanitizeColor(look.color)
  const images = sanitizeImages(look.images, duration)
  const subtitles = sanitizeSubtitles(look.subtitles)
  const mark = sanitizeMark(look.mark)
  const result: VideoLook = { texts, ...(color && { color }), ...(images.length > 0 && { images }), ...(subtitles && { subtitles }), ...(mark && { mark }) }
  return hasLook(result) ? result : undefined
}
