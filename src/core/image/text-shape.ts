/**
 * A forma de um texto do Editar imagem: a fonte, onde cada pedaço dele cai e a área que ocupa. A mesma conta no
 * desenho (tela e arquivo, `workers/photo/paint-text.ts`), na caixa de pegar e na escrita sobre a foto. Medidas em
 * vezes o tamanho da letra viram pixels de quem chama; sem DOM: quem mede a fonte é `measure`.
 */
import { fontOf } from '../video/text'
import type { TextElement } from './photo-edit'

/** O que vale quando o texto não diz (os de antes de 28/12/2026 não têm estes campos). */
export const TEXT_LOOK = { spacing: 0, leading: 1.2, curve: 0, outlineWidth: 0.14, backgroundRadius: 0.2, backgroundOpacity: 1 } as const

/** Limites dos controles, em vezes o tamanho da letra (a curva, de −1 a 1). */
export const TEXT_RANGE = { spacing: [-0.1, 0.6], leading: [0.7, 2.2], outlineWidth: [0.02, 0.4], blur: [0, 0.6], distance: [0, 0.3], backgroundRadius: [0, 0.8] } as const

/** Largura de um texto na fonte dada, em pixels. */
export type MeasureText = (text: string, font: string) => number

/** Até onde o desenho vai a partir do meio do pedaço, em pixels: em algumas letras, passa da linha e da largura. */
export interface TextReach {
  left: number
  right: number
  up: number
  down: number
}
export type MeasureReach = (text: string, font: string) => TextReach

export type TextShape = Pick<TextElement, 'text' | 'font' | 'bold' | 'align'> & Partial<Pick<TextElement, 'italic' | 'upper' | 'spacing' | 'leading' | 'curve'>>

/** Peso da letra: a do app é variável; as outras têm um arquivo normal e, quase todas, um negrito. */
export const textWeight = ({ font, bold }: Pick<TextShape, 'font' | 'bold'>): number => (font === 'inter' ? (bold ? 800 : 500) : bold ? 700 : 400)

/** A fonte para o canvas. Sem o arquivo do negrito ou do itálico, o navegador engrossa ou inclina a letra. */
export const canvasFont = (shape: TextShape, size: number): string => `${shape.italic ? 'italic ' : ''}${textWeight(shape)} ${size}px ${fontOf(shape.font).family}`

export const shownText = ({ text, upper }: Pick<TextShape, 'text' | 'upper'>): string => (upper ? text.toLocaleUpperCase('pt-BR') : text)

/** Um pedaço desenhado de uma vez, pelo meio: a linha inteira ou, com espaço ou curva, uma letra. */
export interface TextPiece {
  text: string
  x: number
  y: number
  /** Giro em radianos (na curva). */
  angle: number
  /** Largura do pedaço e a que ele ocupa até o próximo: o sublinhado não tem falhas. */
  width: number
  advance: number
  /** Meio do pedaço na linha, de 0 a 1 da largura do bloco: a cor do degradê. */
  share: number
  /** Raio da curva onde ele está, positivo com o arco para cima; 0 sem curva. */
  radius: number
}

export interface TextLayout {
  pieces: TextPiece[]
  /** A área do texto, em volta do centro. */
  width: number
  height: number
}

/** Letras como a pessoa as vê: um emoji ou um acento separado não se parte. */
const lettersOf = (text: string): string[] => (typeof Intl.Segmenter === 'function' ? Array.from(new Intl.Segmenter('pt-BR').segment(text), ({ segment }) => segment) : Array.from(text))

/** Com a curva no máximo, o texto quase fecha a volta: sobra um vão entre o fim e o começo. */
const FULL_TURN = Math.PI * 1.9

export function layoutText(shape: TextShape, size: number, measure: MeasureText): TextLayout {
  const font = canvasFont(shape, size)
  const { spacing = TEXT_LOOK.spacing, leading = TEXT_LOOK.leading, curve = TEXT_LOOK.curve } = shape
  const gap = spacing * size
  const step = leading * size
  const loose = gap !== 0 || curve !== 0
  const lines = shownText(shape)
    .split('\n')
    .map((text) => {
      const letters = loose ? lettersOf(text) : [text]
      return { text, letters, width: measure(text, font) + gap * Math.max(0, letters.length - 1) }
    })
  const widest = Math.max(1, ...lines.map((line) => line.width))
  const pieces: TextPiece[] = []
  for (const [index, line] of lines.entries()) {
    const start = shape.align === 'left' ? -widest / 2 : shape.align === 'right' ? widest / 2 - line.width : -line.width / 2
    const y = (index - (lines.length - 1) / 2) * step
    let before = ''
    for (const [count, letter] of line.letters.entries()) {
      const width = measure(letter, font)
      before += letter
      // Pelo fim do que já foi escrito, e não pela soma das letras: os pares que se encaixam ("AV") continuam encaixados.
      const x = start + (loose ? measure(before, font) : width) - width / 2 + count * gap
      pieces.push({ text: letter, x, y, angle: 0, width, advance: width + (count < line.letters.length - 1 ? gap : 0), share: x / widest + 0.5, radius: 0 })
    }
  }
  const block = { width: widest, height: lines.length * step }
  return curve === 0 ? { pieces, ...block } : bend(pieces, block, curve, size)
}

/** Põe os pedaços num arco: positivo, para cima; quanto maior, mais fechado. */
function bend(pieces: TextPiece[], block: { width: number; height: number }, curve: number, size: number): TextLayout {
  const angle = Math.abs(curve) * FULL_TURN
  const radius = block.width / angle
  const rise = radius * (1 - Math.cos(angle / 2))
  const up = curve > 0 ? 1 : -1
  const bent = pieces.map((piece) => {
    // A linha de baixo de um arco para cima fica mais perto do centro da volta; nunca passa dele.
    const own = Math.max(size * 0.3, radius - up * piece.y)
    const turn = piece.x / own
    return { ...piece, x: Math.sin(turn) * own, y: up * (radius - Math.cos(turn) * own - rise / 2), angle: up * turn, radius: up * own }
  })
  const chord = angle < Math.PI ? 2 * radius * Math.sin(angle / 2) + size * 0.6 : 2 * radius + size
  return { pieces: bent, width: chord, height: block.height + rise }
}

/** O traço embaixo ou no meio da letra, a `y` da linha: na curva, quem fica por dentro do arco é mais curto. */
export const lineShare = ({ radius }: TextPiece, y: number): number => (radius === 0 ? 1 : Math.max(0.05, (radius - y) / radius))

/* Medir na tela */

let screenMeasure: MeasureText | null = null
let screenReach: MeasureReach | null = null

/** Quem tem um canvas (a página) diz como medir; sem isso, `measuredText` responde `null` e vale a estimativa. */
export function setTextMeasure(measure: MeasureText | null, reach: MeasureReach | null = null): void {
  screenMeasure = measure
  screenReach = reach
}

/** A área que contém as letras desenhadas, em volta do mesmo centro do texto. */
function inkOf(pieces: readonly TextPiece[], font: string, reach: MeasureReach): { width: number; height: number } {
  let [x, y] = [0, 0]
  for (const piece of pieces) {
    const { left, right, up, down } = reach(piece.text, font)
    const [cos, sin] = [Math.cos(piece.angle), Math.sin(piece.angle)]
    for (const across of [-left, right]) {
      for (const along of [-up, down]) {
        x = Math.max(x, Math.abs(piece.x + across * cos - along * sin))
        y = Math.max(y, Math.abs(piece.y + across * sin + along * cos))
      }
    }
  }
  return { width: x * 2, height: y * 2 }
}

/** O bloco (linhas e larguras, como no desenho) e a área das letras desenhadas, que pode passar dele. */
export const measuredText = (shape: TextShape, size: number): { width: number; height: number; ink: { width: number; height: number } } | null => {
  if (!screenMeasure || shape.font === undefined) return null
  const { pieces, width, height } = layoutText(shape, size, screenMeasure)
  return { width, height, ink: screenReach ? inkOf(pieces, canvasFont(shape, size), screenReach) : { width: 0, height: 0 } }
}
