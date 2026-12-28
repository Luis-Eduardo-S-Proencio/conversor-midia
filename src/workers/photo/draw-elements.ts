/** Elementos e marca d'água do Editar imagem no arquivo: carrega fontes e logo e pinta pelo código comum (`paint.ts`). */
import { watermarkApplies, type FramePlan, type PhotoElement, type WatermarkEdit } from '../../core/image/photo-edit'
import { decodeImage } from '../decode-image'
import { textFontLoader } from '../text-font-files'
import { paintElements, paintWatermark } from './paint'
import type { Surface } from './surface'

const loadFont = textFontLoader((globalThis as { fonts?: FontFaceSet }).fonts)

export async function drawElements({ context }: Surface, plan: FramePlan, elements: readonly PhotoElement[]): Promise<void> {
  for (const item of elements) if (item.kind === 'text') await loadFont({ font: item.font, bold: item.bold, italic: item.italic })
  paintElements(context, plan, elements)
}

export async function drawWatermark({ canvas, context }: Surface, edit: WatermarkEdit): Promise<void> {
  if (!watermarkApplies(edit)) return
  if (edit.mark === 'text') await loadFont(edit.font)
  const bitmap = edit.mark === 'image' && edit.image ? await decodeImage(edit.image) : null
  try {
    paintWatermark(context, canvas, edit, bitmap && { image: bitmap, width: bitmap.width, height: bitmap.height })
  } finally {
    bitmap?.close()
  }
}
