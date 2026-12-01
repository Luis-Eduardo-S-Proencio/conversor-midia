/**
 * O que se desenha numa página, em pontos e com a origem no canto superior esquerdo. O layout dos documentos do
 * Office dá estas operações; o Worker as grava no PDF.
 */

export type FontName = 'carlito' | 'arimo' | 'tinos' | 'cousine'

export interface FontKey {
  name: FontName
  bold: boolean
  italic: boolean
}

export type Op =
  /** `y` é a linha de base. */
  | { op: 'text'; x: number; y: number; text: string; font: FontKey; size: number; color: string; link?: string }
  | { op: 'rect'; x: number; y: number; width: number; height: number; fill?: string; stroke?: string; line?: number; opacity?: number }
  | { op: 'ellipse'; x: number; y: number; width: number; height: number; fill?: string; stroke?: string; line?: number; opacity?: number }
  | { op: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; width: number; dash?: readonly number[] }
  /** Caminho SVG com a origem em (x, y). */
  | { op: 'path'; x: number; y: number; d: string; fill?: string; stroke?: string; line?: number; opacity?: number }
  | { op: 'image'; x: number; y: number; width: number; height: number; image: string; crop?: { left: number; top: number; right: number; bottom: number } }
  /** Girado (graus, sentido horário) e espelhado em volta do centro. */
  | { op: 'group'; cx: number; cy: number; rotation: number; flipH?: boolean; flipV?: boolean; ops: Op[] }

export interface OpsPage {
  width: number
  height: number
  ops: Op[]
}

/** Largura de um texto na fonte e no tamanho pedidos. */
export type Measure = (text: string, font: FontKey, size: number) => number

interface FamilyInfo {
  pattern: RegExp
  font: FontName
  /** Subida e descida da letra original, em frações do tamanho: as linhas saem com a mesma altura. */
  ascent: number
  descent: number
}

/** Cada família do Office e a livre de mesmas medidas (Carlito = Calibri, Arimo = Arial, Tinos = Times, Cousine = Courier). */
const FAMILIES: readonly FamilyInfo[] = [
  { pattern: /cambria|caladea/i, font: 'tinos', ascent: 0.95, descent: 0.222 },
  { pattern: /times|tinos|georgia|garamond|palatino|book antiqua|century|baskerville|serif(?!.*sans)|roman|didot|bodoni|constantia/i, font: 'tinos', ascent: 0.891, descent: 0.258 },
  { pattern: /courier|consolas|mono|cousine|lucida console|menlo/i, font: 'cousine', ascent: 0.833, descent: 0.3 },
  { pattern: /calibri|carlito|candara|corbel|aptos/i, font: 'carlito', ascent: 0.952, descent: 0.269 },
  { pattern: /segoe|selawik/i, font: 'arimo', ascent: 1.079, descent: 0.251 },
  { pattern: /verdana|tahoma|dejavu/i, font: 'arimo', ascent: 1.005, descent: 0.21 },
]
const ARIAL: FamilyInfo = { pattern: /./, font: 'arimo', ascent: 0.905, descent: 0.245 }

const cache = new Map<string, FamilyInfo>()

export function familyOf(name: string): FamilyInfo {
  let info = cache.get(name)
  if (!info) {
    info = FAMILIES.find((family) => family.pattern.test(name)) ?? ARIAL
    cache.set(name, info)
  }
  return info
}
