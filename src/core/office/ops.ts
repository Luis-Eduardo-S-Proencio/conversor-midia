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

/** Degradê: as cores ao longo de uma reta (o ângulo, em graus, no sentido horário) ou, com `from`, de um ponto para fora. */
export interface Gradient {
  stops: ReadonlyArray<{ at: number; color: string }>
  angle: number
  /** Em frações da forma. */
  from?: { x: number; y: number }
}

interface ShapePaint {
  fill?: string
  gradient?: Gradient
  stroke?: string
  line?: number
  dash?: readonly number[]
  opacity?: number
}

export type Op =
  /** `y` é a linha de base. */
  | { op: 'text'; x: number; y: number; text: string; font: FontKey; size: number; color: string; link?: string }
  | ({ op: 'rect'; x: number; y: number; width: number; height: number } & ShapePaint)
  | ({ op: 'ellipse'; x: number; y: number; width: number; height: number } & ShapePaint)
  | { op: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; width: number; dash?: readonly number[] }
  /** Caminho SVG com a origem em (x, y); `box` são as medidas da forma, para o degradê. */
  | ({ op: 'path'; x: number; y: number; d: string; box?: { width: number; height: number } } & ShapePaint)
  | { op: 'image'; x: number; y: number; width: number; height: number; image: string; crop?: { left: number; top: number; right: number; bottom: number } }
  /** Girado (graus, sentido horário) e espelhado em volta do centro. */
  | { op: 'group'; cx: number; cy: number; rotation: number; flipH?: boolean; flipV?: boolean; ops: Op[] }
  /** Janela da página que mostra parte de um desenho maior, na escala dada: `left` e `top` são o ponto dele no canto. */
  | { op: 'view'; x: number; y: number; width: number; height: number; left: number; top: number; scale: number; ops: readonly Op[] }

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
