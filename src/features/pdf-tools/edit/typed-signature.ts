import type { PageElement, TypedSignature } from '../../../core/pdf/edit'
import { TEXT_FONTS, fontOf, type TextFont, type TextFontId } from '../../../core/video/text'
import { ensureTextFont } from '../../shared/text-fonts'

/** As letras de uma assinatura digitada: primeiro as escritas à mão, depois as de documento. */
const FONT_IDS: readonly TextFontId[] = ['cursiva', 'convite', 'caneta', 'praia', 'letreiro', 'pincel', 'cartaz', 'classica', 'jornal', 'cinema', 'simples', 'maquina']

export const SIGNATURE_FONTS: readonly TextFont[] = FONT_IDS.flatMap((id) => TEXT_FONTS.filter((font) => font.id === id))

const TYPED_SIZE = 160
const PAD = 12

export interface TypedArt {
  blob: Blob
  typed: TypedSignature
}

/**
 * O PNG na hora: o `toBlob` do Chrome espera a página ficar ociosa (medido em 29/12/2026: até 772 ms com ela ocupada,
 * contra 5 ms), e a assinatura demorava a entrar.
 */
function pngOf(canvas: HTMLCanvasElement): Blob | null {
  const [head, data] = canvas.toDataURL('image/png').split(',')
  if (!data || !head?.startsWith('data:image/png')) return null
  return new Blob([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], { type: 'image/png' })
}

/** O nome na letra escolhida, com fundo transparente, do tamanho exato do texto. */
export async function drawTypedSignature(text: string, color: string, font: TextFontId): Promise<TypedArt | null> {
  await ensureTextFont(font)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return null
  const { family, weight = 700 } = fontOf(font)
  const face = `${weight} ${TYPED_SIZE}px ${family}`
  context.font = face
  const metrics = context.measureText(text)
  canvas.width = Math.ceil(metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight) + PAD * 2
  canvas.height = Math.ceil(metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) + PAD * 2
  // Mudar as medidas do canvas apaga a letra escolhida nele.
  context.font = face
  context.fillStyle = color
  context.fillText(text, PAD + metrics.actualBoundingBoxLeft, PAD + metrics.actualBoundingBoxAscent)
  const blob = pngOf(canvas)
  return blob && { blob, typed: { text, color, font, width: canvas.width, height: canvas.height } }
}

/** A assinatura com o desenho novo: o meio, o tamanho e o quanto ela foi esticada continuam. */
export function withTypedArt(element: PageElement, { blob, typed }: TypedArt): PageElement {
  const { typed: before } = element
  if (element.kind !== 'image' || !before) return element
  const width = (typed.width * element.width) / before.width
  const height = (typed.height * element.height) / before.height
  return { ...element, blob, typed, width, height, x: element.x + (element.width - width) / 2, y: element.y + (element.height - height) / 2 }
}
