import { TEXT_LIMITS, type TextFontId, type VideoText } from '../../../core/video/text'
import { hasBold } from '../../../workers/text-font-files'

/**
 * O controle de tamanho vai de 0 a 100, e o texto, do menor ao maior tamanho permitido. A escala é quadrática: o começo
 * dela, onde estão os tamanhos mais usados, muda devagar.
 */
export const toSlider = (size: number) => Math.round(100 * Math.sqrt(Math.max(0, size - TEXT_LIMITS.minSize) / (TEXT_LIMITS.maxSize - TEXT_LIMITS.minSize)))
export const fromSlider = (value: number) => TEXT_LIMITS.minSize + (value / 100) ** 2 * (TEXT_LIMITS.maxSize - TEXT_LIMITS.minSize)

/** Outra letra; a que só tem um peso fica nele (engrossada pelo navegador, ela borra). */
export const withFont = (text: VideoText, font: TextFontId): VideoText => ({ ...text, font, bold: hasBold(font) ? text.bold : undefined })
