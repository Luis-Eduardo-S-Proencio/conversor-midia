/**
 * Recortar o objeto pela máscara do modelo (Remover fundo com inteligência artificial), sem halo. O modelo devolve, num
 * quadrado de 1024 px que cobre a foto esticada, a chance de cada ponto ser o objeto; aqui ela vira a transparência de
 * cada pixel da foto (ampliada sem degraus) e, no contorno, a cor do fundo é tirada dos pixels que misturam os dois.
 *
 * A cor do objeto e a do fundo perto de cada ponto vêm da fusão por desfoque (Forte e Pitié, "Approximate Fast
 * Foreground Colour Estimation", ICIP 2021), feita numa cópia reduzida da foto (`cutoutGuide`, com o lado maior de até
 * 1024 px): duas passadas, uma larga e uma estreita. Na foto inteira (`applyCutout`, em faixas), só a conta final, pixel
 * a pixel: sem planos da imagem inteira na memória.
 */
import { boxBlur, type Pixels } from './filters'

/** A saída do modelo: um byte por ponto (0 é fundo, 255 é objeto), num quadrado `side` × `side` sobre a foto esticada. */
export interface SubjectMask {
  data: Uint8Array
  side: number
}

/**
 * Abaixo disto, fundo; acima, objeto. Tira o véu fraco que o modelo às vezes deixa no fundo e os furinhos no objeto;
 * entre os dois, a transparência cresce em linha reta.
 */
const CLEAR = 0.04
const SOLID = 0.96

/** O lado maior da cópia reduzida em que as cores são estimadas. */
export const GUIDE_SIDE = 1024

/** Raios das duas passadas da fusão por desfoque, em pixels da foto inteira (os do artigo). */
const WIDE_RADIUS = 90
const NEAR_RADIUS = 6

const NONE = new Float32Array(1)

export function guideSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, GUIDE_SIDE / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Quanto do objeto há no pixel (x, y) de uma foto `width` × `height`, de 0 a 1: a máscara ampliada sem degraus. */
export function coverageAt({ data, side }: SubjectMask, width: number, height: number, x: number, y: number): number {
  const mx = Math.min(side - 1, Math.max(0, ((x + 0.5) * side) / width - 0.5))
  const my = Math.min(side - 1, Math.max(0, ((y + 0.5) * side) / height - 0.5))
  const x0 = Math.floor(mx)
  const y0 = Math.floor(my)
  const x1 = Math.min(side - 1, x0 + 1)
  const y1 = Math.min(side - 1, y0 + 1)
  const fx = mx - x0
  const fy = my - y0
  const top = (data[y0 * side + x0] ?? 0) * (1 - fx) + (data[y0 * side + x1] ?? 0) * fx
  const bottom = (data[y1 * side + x0] ?? 0) * (1 - fx) + (data[y1 * side + x1] ?? 0) * fx
  const value = (top * (1 - fy) + bottom * fy) / 255
  return Math.min(1, Math.max(0, (value - CLEAR) / (SOLID - CLEAR)))
}

/** As cores perto de cada ponto, na cópia reduzida: a do objeto e a do fundo, três planos de 0 a 255 cada. */
export interface CutoutGuide {
  width: number
  height: number
  fore: readonly Float32Array[]
  back: readonly Float32Array[]
}

interface Fused {
  fore: Float32Array[]
  blurredFore: Float32Array[]
  blurredBack: Float32Array[]
}

/** Uma passada da fusão por desfoque: a cor média do objeto e a do fundo em volta, e a do objeto em cada ponto. */
function fuse(image: readonly Float32Array[], alpha: Float32Array, fore: readonly Float32Array[], back: readonly Float32Array[], width: number, height: number, radius: number): Fused {
  const count = alpha.length
  const blurredAlpha = boxBlur(alpha, width, height, radius)
  const result: Fused = { fore: [], blurredFore: [], blurredBack: [] }
  for (let channel = 0; channel < 3; channel += 1) {
    const source = image[channel] ?? new Float32Array(count)
    const foreChannel = fore[channel] ?? source
    const backChannel = back[channel] ?? source
    const weightedFore = new Float32Array(count)
    const weightedBack = new Float32Array(count)
    for (let index = 0; index < count; index += 1) {
      const a = alpha[index] ?? 0
      weightedFore[index] = (foreChannel[index] ?? 0) * a
      weightedBack[index] = (backChannel[index] ?? 0) * (1 - a)
    }
    const blurredFore = boxBlur(weightedFore, width, height, radius)
    const blurredBack = boxBlur(weightedBack, width, height, radius)
    const estimate = new Float32Array(count)
    for (let index = 0; index < count; index += 1) {
      const a = alpha[index] ?? 0
      const shared = blurredAlpha[index] ?? 0
      const meanFore = (blurredFore[index] ?? 0) / (shared + 1e-5)
      const meanBack = (blurredBack[index] ?? 0) / (1 - shared + 1e-5)
      blurredFore[index] = meanFore
      blurredBack[index] = meanBack
      estimate[index] = Math.min(255, Math.max(0, meanFore + a * ((source[index] ?? 0) - a * meanFore - (1 - a) * meanBack)))
    }
    result.fore.push(estimate)
    result.blurredFore.push(blurredFore)
    result.blurredBack.push(blurredBack)
  }
  return result
}

/**
 * As cores do objeto e do fundo em volta, a partir de uma cópia reduzida da foto (`small`, com as medidas de
 * `guideSize`). `scale`: quanto a cópia é menor que a foto (os raios são medidos na foto inteira). Cerca de 80 bytes
 * por pixel da cópia: 60 MB com 1024 × 768.
 */
export function cutoutGuide(small: Pixels, mask: SubjectMask, scale: number): CutoutGuide {
  const { width, height, data } = small
  const count = width * height
  const alpha = new Float32Array(count)
  const [red, green, blue] = [new Float32Array(count), new Float32Array(count), new Float32Array(count)]
  const image = [red, green, blue]
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      alpha[index] = coverageAt(mask, width, height, x, y)
      red[index] = data[index * 4] ?? 0
      green[index] = data[index * 4 + 1] ?? 0
      blue[index] = data[index * 4 + 2] ?? 0
    }
  }
  const wide = fuse(image, alpha, image, image, width, height, Math.max(2, WIDE_RADIUS * scale))
  const near = fuse(image, alpha, wide.fore, wide.blurredBack, width, height, Math.max(1, NEAR_RADIUS * scale))
  return { width, height, fore: near.blurredFore, back: near.blurredBack }
}

/** Um plano da cópia reduzida lido no ponto (x, y) dela, sem degraus. */
function sample(plane: Float32Array, width: number, height: number, x: number, y: number): number {
  const gx = Math.min(width - 1, Math.max(0, x))
  const gy = Math.min(height - 1, Math.max(0, y))
  const x0 = Math.floor(gx)
  const y0 = Math.floor(gy)
  const x1 = Math.min(width - 1, x0 + 1)
  const y1 = Math.min(height - 1, y0 + 1)
  const fx = gx - x0
  const fy = gy - y0
  const top = (plane[y0 * width + x0] ?? 0) * (1 - fx) + (plane[y0 * width + x1] ?? 0) * fx
  const bottom = (plane[y1 * width + x0] ?? 0) * (1 - fx) + (plane[y1 * width + x1] ?? 0) * fx
  return top * (1 - fy) + bottom * fy
}

/**
 * Recorta uma faixa da foto: `band` são as linhas de `top` em diante de uma foto com `height` linhas. O fundo fica
 * transparente; no contorno, a transparência vem da máscara e a cor do fundo sai do pixel. Devolve quantos pixels
 * ficaram mais fundo que objeto.
 */
export function applyCutout(band: Pixels, top: number, height: number, mask: SubjectMask, guide: CutoutGuide): number {
  const { width, data } = band
  const toGuideX = guide.width / width
  const toGuideY = guide.height / height
  const fores = [0, 1, 2].map((channel) => guide.fore[channel] ?? NONE)
  const backs = [0, 1, 2].map((channel) => guide.back[channel] ?? NONE)
  let removed = 0
  for (let row = 0; row < band.height; row += 1) {
    const y = top + row
    const gy = (y + 0.5) * toGuideY - 0.5
    for (let x = 0; x < width; x += 1) {
      const at = (row * width + x) * 4
      const a = coverageAt(mask, width, height, x, y)
      if (a < 0.5) removed += 1
      if (a >= 1) continue
      if (a > 0) {
        const gx = (x + 0.5) * toGuideX - 0.5
        for (let channel = 0; channel < 3; channel += 1) {
          const fore = sample(fores[channel] ?? NONE, guide.width, guide.height, gx, gy)
          const back = sample(backs[channel] ?? NONE, guide.width, guide.height, gx, gy)
          data[at + channel] = fore + a * ((data[at + channel] ?? 0) - a * fore - (1 - a) * back)
        }
      }
      data[at + 3] = (data[at + 3] ?? 0) * a
    }
  }
  return removed
}

/** Só a transparência: o que a máscara não cobre some da faixa, sem mexer nas cores. */
export function applyKeep(band: Pixels, top: number, height: number, keep: SubjectMask): void {
  const { width, data } = band
  for (let row = 0; row < band.height; row += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (row * width + x) * 4 + 3
      if (data[at]) data[at] = (data[at] ?? 0) * coverageAt(keep, width, height, x, top + row)
    }
  }
}
