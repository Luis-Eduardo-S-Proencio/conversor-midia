/** Estilos prontos do texto do Editar imagem: a letra, a cor e os efeitos de uma vez. Depois, tudo continua ajustável. */
import type { TextElement } from './photo-edit'

type TextLook = Partial<Pick<TextElement, 'font' | 'bold' | 'italic' | 'underline' | 'strike' | 'upper' | 'spacing' | 'leading' | 'curve' | 'color' | 'gradient' | 'hollow' | 'outline' | 'outlineWidth' | 'shadow' | 'background' | 'backgroundOpacity' | 'backgroundRadius'>>

export interface TextStyle {
  id: string
  name: string
  look: TextLook
}

/** De onde todo estilo parte: o que ele não diz volta ao comum. */
const PLAIN: TextLook = { font: 'inter', bold: true, italic: false, underline: false, strike: false, upper: false, spacing: undefined, leading: undefined, curve: undefined, color: '#ffffff', gradient: null, hollow: false, outline: null, outlineWidth: undefined, shadow: null, background: null, backgroundOpacity: undefined, backgroundRadius: undefined }

const SOFT = { color: '#000000', blur: 0.15, distance: 0.06 } as const

export const PHOTO_TEXT_STYLES: readonly TextStyle[] = [
  { id: 'simples', name: 'Simples', look: { shadow: SOFT } },
  { id: 'contorno', name: 'Contorno', look: { outline: '#000000' } },
  { id: 'tarja', name: 'Tarja', look: { background: '#111111' } },
  { id: 'legenda', name: 'Legenda', look: { bold: false, background: '#000000', backgroundOpacity: 0.55 } },
  { id: 'neon', name: 'Neon', look: { font: 'redonda', shadow: { color: '#ff2d95', blur: 0.45, distance: 0 } } },
  { id: 'marca-texto', name: 'Marca-texto', look: { color: '#111111', background: '#ffd60a', backgroundRadius: 0.06 } },
  { id: 'titulo', name: 'Título', look: { font: 'condensada', bold: false, upper: true, spacing: 0.06, shadow: SOFT } },
  { id: 'elegante', name: 'Elegante', look: { font: 'classica', bold: false, italic: true, shadow: SOFT } },
  { id: 'assinatura', name: 'Assinatura', look: { font: 'cursiva', shadow: SOFT } },
  { id: 'retro', name: 'Retrô', look: { font: 'redonda', color: '#ffd60a', shadow: { color: '#c2255c', blur: 0, distance: 0.09 } } },
  { id: 'vazado', name: 'Vazado', look: { upper: true, spacing: 0.04, hollow: true, outline: '#ffffff', outlineWidth: 0.05 } },
  { id: 'degrade', name: 'Degradê', look: { color: '#ffd60a', gradient: '#ff2d95', outline: '#ffffff', outlineWidth: 0.1 } },
  { id: 'maquina', name: 'Máquina', look: { font: 'maquina', bold: false, color: '#2b2118', background: '#f4ead5', backgroundRadius: 0 } },
  { id: 'arco', name: 'Arco', look: { font: 'condensada', bold: false, upper: true, spacing: 0.08, curve: 0.28, outline: '#7a1f4b', outlineWidth: 0.12 } },
]

const lookOf = ({ look }: TextStyle): TextLook => ({ ...PLAIN, ...look })

/** O texto com o estilo: o que está escrito, o lugar, o tamanho e a inclinação ficam. */
export const withStyle = (element: TextElement, style: TextStyle): TextElement => ({ ...element, ...lookOf(style) })

/** O estilo que o texto tem agora, sem nenhum ajuste depois. */
export function styleOfText(element: TextElement): TextStyle | undefined {
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  return PHOTO_TEXT_STYLES.find((style) => Object.entries(lookOf(style)).every(([key, value]) => same(element[key as keyof TextLook] || null, value || null)))
}
