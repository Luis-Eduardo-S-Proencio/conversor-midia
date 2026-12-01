/**
 * O que se põe sobre uma página do PDF. Medidas em pontos, na página como ela aparece (rotação aplicada),
 * com a origem no canto superior esquerdo: a tela e o arquivo usam as mesmas.
 */

export type FontFamily = 'sans' | 'serif' | 'mono'

interface Base {
  id: string
  /** Página, a partir de 0. */
  page: number
  x: number
  y: number
  width: number
  height: number
  /** De 0 a 1. */
  opacity?: number
}

export type PdfElement = Base &
  (
    | { kind: 'text'; text: string; size: number; color: string; family: FontFamily; bold: boolean; italic: boolean }
    | { kind: 'image'; blob: Blob }
    | { kind: 'rect' | 'ellipse'; stroke: string; fill: string | null; line: number }
    /** Da esquerda para a direita; `up`: sobe em vez de descer. */
    | { kind: 'line' | 'arrow'; stroke: string; line: number; up: boolean; flip: boolean }
    | { kind: 'highlight'; color: string }
    | { kind: 'cover'; color: string }
    | { kind: 'ink'; stroke: string; line: number; points: Array<Array<readonly [number, number]>> }
    | { kind: 'note'; text: string }
  )

export type ElementKind = PdfElement['kind']

/** Entrelinha e subida da letra, iguais na tela e no arquivo. */
export const LINE_HEIGHT = 1.25
export const ASCENT = 0.95

export const textLines = (text: string) => text.split(/\r?\n/)
export const textHeight = (text: string, size: number) => textLines(text).length * size * LINE_HEIGHT

/** "#rrggbb" → de 0 a 1. */
export function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
}

/**
 * Letras que as fontes padrão do PDF têm (Windows-1252). Aspas e travessões comuns já estão nela; o resto
 * vira "?" e a tela avisa.
 */
const EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ')
export function toWinAnsi(text: string): { text: string; replaced: number } {
  let replaced = 0
  const out = Array.from(text.normalize('NFC'), (char) => {
    const code = char.codePointAt(0) ?? 0
    if (char === '\n' || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || EXTRA.has(char)) return char
    if (char === '\t' || char === ' ' || char === ' ') return ' '
    if (char === '\r' || char === '​') return ''
    if (char === '‑' || char === '−') return '-'
    replaced += 1
    return '?'
  }).join('')
  return { text: out, replaced }
}
