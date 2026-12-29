/**
 * O que o modelo de inteligência artificial devolve, ancorado na imagem original. Sozinho, ele muda um pouco as cores
 * (um fundo cinza bem claro vira branco) e, nas fotos, apaga junto com o ruído a textura da pele e dos tecidos. A conta:
 * o resultado, encolhido de volta, tem de bater com a original. A diferença lenta (cor e luz) é devolvida inteira; a
 * diferença fina (textura e ruído, misturados), só na medida em que a imagem tem pouco ruído.
 */
import type { ImageKind } from './analysis'
import { boxBlur } from './filters'

/** O que fazer com a textura fina que o modelo apagou: pelo ruído da imagem, devolver mais ou não devolver. */
export type TextureChoice = 'auto' | 'keep' | 'smooth'

/** Até onde vai a cor e a luz: dois borrões deste raio, em pixels da original. */
const COLOR_RADIUS = 4
/** Pixels em volta que a conta olha (os dois borrões e a volta ao tamanho grande). */
export const ANCHOR_REACH = 2 * COLOR_RADIUS + 1

/** Parte da textura devolvida (0 a 1). `noise` é o desvio medido na imagem (`measureImage`). */
export function textureShare(kind: ImageKind, noise: number, choice: TextureChoice): number {
  // Num desenho, o que falta nas áreas chapadas é só sujeira do JPG.
  if (kind === 'drawing' || choice === 'smooth') return 0
  if (choice === 'keep') return 0.8
  return Math.min(0.5, Math.max(0, 0.6 - 0.2 * noise))
}

const LUMA = [0.299, 0.587, 0.114] as const

const spread = (plane: Float32Array, width: number, height: number) => boxBlur(boxBlur(plane, width, height, COLOR_RADIUS), width, height, COLOR_RADIUS)

/** Diferença a partir da qual um ponto já é de contorno, e não de cor. */
const EDGE_DIFFERENCE = 0.015

/** A diferença de cor em volta de cada ponto, com os contornos quase sem peso. */
function flatDifference(missing: Float32Array, width: number, height: number): Float32Array {
  const weights = missing.map((value) => 1 / (1 + (value / EDGE_DIFFERENCE) ** 4))
  const sums = spread(missing.map((value, at) => value * (weights[at] ?? 0)), width, height)
  const totals = spread(weights, width, height)
  return sums.map((sum, at) => sum / Math.max(0.05, totals[at] ?? 0))
}

/**
 * Ajusta `output` no lugar. `source`: a original, em três planos (vermelho, verde e azul) de 0 a 1; `output`: a saída do
 * modelo, `scale` vezes maior em cada lado, no mesmo arranjo. `flat` (desenhos): a cor é acertada só pelas áreas chapadas.
 * Num contorno, a diferença é o traço que o modelo firmou, e espalhada em volta viraria um halo.
 */
export function anchorToSource(output: Float32Array, source: Float32Array, width: number, height: number, scale: number, texture: number, flat = false): void {
  const area = width * height
  const wide = width * scale
  const plane = area * scale * scale
  const fine = new Float32Array(area)
  const slow: Float32Array[] = []
  for (let channel = 0; channel < 3; channel += 1) {
    // O resultado encolhido: a média de cada quadrado de `scale` × `scale`.
    const missing = new Float32Array(area)
    for (let y = 0; y < height * scale; y += 1) {
      const to = Math.floor(y / scale) * width
      const from = channel * plane + y * wide
      for (let x = 0; x < wide; x += 1) missing[to + Math.floor(x / scale)] = (missing[to + Math.floor(x / scale)] ?? 0) - Math.min(1, Math.max(0, output[from + x] ?? 0)) / (scale * scale)
    }
    for (let at = 0; at < area; at += 1) missing[at] = (missing[at] ?? 0) + (source[channel * area + at] ?? 0)
    const soft = flat ? flatDifference(missing, width, height) : spread(missing, width, height)
    // A textura volta só na luminosidade: a fina diferença de cor é quase toda ruído.
    if (texture > 0) for (let at = 0; at < area; at += 1) fine[at] = (fine[at] ?? 0) + (LUMA[channel] ?? 0) * ((missing[at] ?? 0) - (soft[at] ?? 0)) * texture
    slow.push(soft)
  }
  // De volta ao tamanho grande, entre os quatro vizinhos mais próximos.
  for (let y = 0; y < height * scale; y += 1) {
    const v = Math.min(height - 1, Math.max(0, (y + 0.5) / scale - 0.5))
    const top = Math.floor(v)
    const down = v - top
    const [upper, lower] = [top * width, Math.min(height - 1, top + 1) * width]
    for (let x = 0; x < wide; x += 1) {
      const h = Math.min(width - 1, Math.max(0, (x + 0.5) / scale - 0.5))
      const left = Math.floor(h)
      const right = Math.min(width - 1, left + 1)
      const across = h - left
      const [a, b, c, d] = [(1 - down) * (1 - across), (1 - down) * across, down * (1 - across), down * across]
      const detail = a * (fine[upper + left] ?? 0) + b * (fine[upper + right] ?? 0) + c * (fine[lower + left] ?? 0) + d * (fine[lower + right] ?? 0)
      for (let channel = 0; channel < 3; channel += 1) {
        const soft = slow[channel]
        if (!soft) continue
        const at = channel * plane + y * wide + x
        output[at] = Math.min(1, Math.max(0, output[at] ?? 0)) + detail + a * (soft[upper + left] ?? 0) + b * (soft[upper + right] ?? 0) + c * (soft[lower + left] ?? 0) + d * (soft[lower + right] ?? 0)
      }
    }
  }
}

/** Diferença média, por ponto, que já não é melhoria: o modelo (ou a placa de vídeo) errou a conta neste pedaço. */
const BROKEN_DIFFERENCE = 0.2

/** O pedaço encolhido ainda parece a original? Pega resultado preto, com números inválidos ou de outra coisa. */
export function matchesSource(output: Float32Array, source: Float32Array, width: number, height: number, scale: number): boolean {
  const area = width * height
  const plane = area * scale * scale
  let difference = 0
  for (let channel = 0; channel < 3; channel += 1) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let mean = 0
        for (let row = 0; row < scale; row += 1) for (let column = 0; column < scale; column += 1) mean += output[channel * plane + (y * scale + row) * width * scale + x * scale + column] ?? Number.NaN
        difference += Math.abs(mean / (scale * scale) - (source[channel * area + y * width + x] ?? 0))
      }
    }
  }
  // `NaN` em qualquer ponto torna a soma `NaN`, e a comparação, falsa.
  return difference / (3 * area) < BROKEN_DIFFERENCE
}
