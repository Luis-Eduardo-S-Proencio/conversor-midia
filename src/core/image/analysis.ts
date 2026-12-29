/**
 * O que o Melhorar imagem precisa saber antes de escolher o tratamento, medido nos próprios pixels: se é foto ou
 * desenho, quanto ruído tem, se foi esticada além da resolução de verdade (pixelada ou borrada) e se a luz e a cor
 * pedem ajuste. Só contas, sem canvas e sem modelo: leva milissegundos.
 */
import { boxBlur, type Pixels } from './filters.ts'

/** Foto: textura e degradês. Desenho: cores chapadas e contornos firmes (ilustração, logo, texto, captura de tela). */
export type ImageKind = 'photo' | 'drawing'

/** Quantas vezes a imagem foi esticada (1: não foi). */
export type StretchFactor = 1 | 2 | 3 | 4

export interface ImageFeatures {
  /** Parte dos blocos de cor chapada (0 a 1). */
  flat: number
  /** Quanto dos blocos chapados repete poucas cores (0 a 1): um céu é liso, mas muda de tom aos poucos. */
  repeated: number
  /** Parte dos blocos com contorno forte (0 a 1). */
  edged: number
  /** Neles, a parte que é do tom de fundo (0 a 1): numa página, o papel aparece entre as letras. */
  paper: number
  /** Parte dos pixels com textura fina, longe dos contornos (0 a 1). */
  texture: number
  /** Desvio do ruído na luminosidade (0 a 255). */
  noise: number
  stretch: StretchFactor
}

/** Lado das amostras: múltiplo de 12, para a grade de uma imagem pixelada 2, 3 ou 4 vezes cair no mesmo lugar. */
export const SAMPLE_SIDE = 240
const SAMPLE_GRID = 3

export interface SampleArea {
  x: number
  y: number
  width: number
  height: number
}

/** Onde medir: a imagem inteira, se for pequena; senão, nove pedaços espalhados, no tamanho real. */
export function sampleAreas(width: number, height: number): SampleArea[] {
  const along = (length: number): Array<[start: number, size: number]> => {
    if (length <= SAMPLE_SIDE * SAMPLE_GRID) {
      const parts: Array<[number, number]> = []
      for (let at = 0; at < length; at += SAMPLE_SIDE) parts.push([at, Math.min(SAMPLE_SIDE, length - at)])
      return parts
    }
    return Array.from({ length: SAMPLE_GRID }, (_, index) => [Math.floor((((length - SAMPLE_SIDE) * (index + 0.5)) / SAMPLE_GRID) / 12) * 12, SAMPLE_SIDE])
  }
  return along(height).flatMap(([y, rows]) => along(width).map(([x, columns]) => ({ x, y, width: columns, height: rows })))
}

function lumaOf({ width, height, data }: Pixels): Float32Array {
  const luma = new Float32Array(width * height)
  // O transparente conta como branco: a cor escondida embaixo dele não aparece.
  for (let pixel = 0; pixel < luma.length; pixel += 1) {
    const at = pixel * 4
    const alpha = (data[at + 3] ?? 255) / 255
    luma[pixel] = (0.299 * (data[at] ?? 0) + 0.587 * (data[at + 1] ?? 0) + 0.114 * (data[at + 2] ?? 0)) * alpha + 255 * (1 - alpha)
  }
  return luma
}

const BLOCK = 8
/** Desvio de um bloco de cor chapada, já com a sujeira do JPG. */
const FLAT_DEVIATION = 1.6
/** Tons a menos disto um do outro contam como o mesmo. */
const TONE_STEP = 2
/** Quantos tons um desenho repete nas áreas chapadas. */
const MAIN_TONES = 6
/** Diferença entre vizinhos que já é contorno, e a que ainda é textura. */
const EDGE_STEP = 28
const TEXTURE_STEP = 3

/** Distância do tom de fundo que ainda é ele, com a sujeira do JPG. */
const PAPER_REACH = 12

/** O tom mais comum da imagem: o do papel ou da tela, num texto. */
function commonTone(planes: ReadonlyArray<{ luma: Float32Array }>): number {
  const counts = new Float64Array(256)
  for (const { luma } of planes) for (const value of luma) counts[Math.round(value)] = (counts[Math.round(value)] ?? 0) + 1
  let [best, most] = [0, -1]
  for (let tone = 0; tone < 256; tone += 1) {
    const near = counts.subarray(Math.max(0, tone - 2), tone + 3).reduce((total, count) => total + count, 0)
    if (near > most) [best, most] = [tone, near]
  }
  return best
}

interface Tally {
  blocks: number
  flat: number
  edged: number
  paper: number
  pixels: number
  texture: number
  noises: number[]
  /** O mesmo, dos blocos com contorno ou com ruído tão forte que parece contorno. */
  roughs: number[]
  /** Quantos blocos chapados há de cada tom. */
  tones: Map<number, number>
}

/** Soma de um pedaço: blocos chapados, textura longe dos contornos e o ruído de cada bloco. */
function tally(luma: Float32Array, width: number, height: number, paper: number, sum: Tally): void {
  for (let top = 0; top + BLOCK + 1 < height; top += BLOCK) {
    for (let left = 0; left + BLOCK + 1 < width; left += BLOCK) {
      let [total, squares, steep, fine, grain, background, lowest, highest] = [0, 0, 0, 0, 0, 0, 255, 0]
      for (let y = top; y < top + BLOCK; y += 1) {
        for (let x = left; x < left + BLOCK; x += 1) {
          const at = y * width + x
          const value = luma[at] ?? 0
          const [right, below, across] = [luma[at + 1] ?? 0, luma[at + width] ?? 0, luma[at + width + 1] ?? 0]
          const step = Math.max(Math.abs(right - value), Math.abs(below - value))
          total += value
          squares += value * value
          if (Math.abs(value - paper) <= PAPER_REACH) background += 1
          lowest = Math.min(lowest, value)
          highest = Math.max(highest, value)
          if (step >= EDGE_STEP) steep += 1
          else if (step >= TEXTURE_STEP) fine += 1
          // Segunda diferença cruzada: zera em degradês e bordas retas, sobra o grão.
          grain += (value - right - below + across) ** 2
        }
      }
      const area = BLOCK * BLOCK
      const deviation = Math.sqrt(Math.max(0, squares / area - (total / area) ** 2))
      sum.blocks += 1
      if (deviation < FLAT_DEVIATION) {
        sum.flat += 1
        const tone = Math.round(total / area / TONE_STEP)
        sum.tones.set(tone, (sum.tones.get(tone) ?? 0) + 1)
      }
      if (steep === 0) {
        sum.pixels += area
        sum.texture += fine
      } else {
        sum.edged += 1
        sum.paper += background / area
      }
      // Estourado no branco ou no preto, o ruído some: o bloco não serve de medida.
      if (lowest > 6 && highest < 249) (steep === 0 ? sum.noises : sum.roughs).push(Math.sqrt(grain / area) / 2)
    }
  }
}

/** Com menos blocos sem contorno que isto (parte do total), o ruído é forte a ponto de estar em todos. */
const FEW_SMOOTH = 0.1

/** O ruído é o dos blocos mais lisos: nos outros, a textura de verdade se mistura a ele. */
function noiseOf({ noises, roughs }: Tally): number {
  const total = noises.length + roughs.length
  if (total === 0) return 0
  const sorted = (noises.length < total * FEW_SMOOTH ? [...noises, ...roughs] : noises).toSorted((a, b) => a - b)
  return sorted[Math.floor(sorted.length * 0.2)] ?? 0
}

/** Erro de encolher `scale` vezes e esticar de volta, de dois jeitos: em blocos (pixelada) e suave (borrada). */
function stretchError(luma: Float32Array, width: number, height: number, scale: number): { blocks: number; smooth: number; count: number } {
  const [columns, rows] = [Math.floor(width / scale), Math.floor(height / scale)]
  const small = new Float32Array(columns * rows)
  for (let y = 0; y < rows * scale; y += 1) {
    for (let x = 0; x < columns * scale; x += 1) {
      const to = Math.floor(y / scale) * columns + Math.floor(x / scale)
      small[to] = (small[to] ?? 0) + (luma[y * width + x] ?? 0) / (scale * scale)
    }
  }
  const at = (x: number, y: number) => small[Math.min(rows - 1, Math.max(0, y)) * columns + Math.min(columns - 1, Math.max(0, x))] ?? 0
  // Curva de Catmull-Rom entre os quatro vizinhos: a ampliação bicúbica comum.
  const curve = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  let [blocks, smooth, count] = [0, 0, 0]
  for (let y = scale; y < (rows - 1) * scale; y += 1) {
    const v = (y + 0.5) / scale - 0.5
    const row = Math.floor(v)
    for (let x = scale; x < (columns - 1) * scale; x += 1) {
      const value = luma[y * width + x] ?? 0
      blocks += (value - at(Math.floor(x / scale), Math.floor(y / scale))) ** 2
      const h = (x + 0.5) / scale - 0.5
      const column = Math.floor(h)
      const line = (offset: number) => curve(at(column - 1, row + offset), at(column, row + offset), at(column + 1, row + offset), at(column + 2, row + offset), h - column)
      smooth += (value - curve(line(-1), line(0), line(1), line(2), v - row)) ** 2
      count += 1
    }
  }
  return { blocks, smooth, count }
}

/** Parte do detalhe que pode se perder ao encolher e esticar de volta, para a imagem contar como esticada. */
const BLOCKS_LOSS = 0.25
const SMOOTH_LOSS: Record<2 | 3 | 4, number> = { 2: 0.2, 3: 0.32, 4: 0.4 }

function stretchOf(planes: ReadonlyArray<{ luma: Float32Array; width: number; height: number }>, noise: number): StretchFactor {
  let detail = 0
  let pixels = 0
  for (const { luma, width, height } of planes) {
    const soft = boxBlur(boxBlur(luma, width, height, 3), width, height, 3)
    for (let at = 0; at < luma.length; at += 1) detail += ((luma[at] ?? 0) - (soft[at] ?? 0)) ** 2
    pixels += luma.length
  }
  const energy = detail / Math.max(1, pixels) - noise * noise
  // Sem detalhe nenhum (cor lisa), não há o que comparar.
  if (energy < 4) return 1
  for (const scale of [4, 3, 2] as const) {
    let [blocks, smooth, count] = [0, 0, 0]
    for (const { luma, width, height } of planes) {
      const part = stretchError(luma, width, height, scale)
      blocks += part.blocks
      smooth += part.smooth
      count += part.count
    }
    if (count === 0) continue
    // O ruído também se perde ao encolher, e não é detalhe.
    const lost = noise * noise * (1 - 1 / (scale * scale))
    const loss = (error: number) => Math.sqrt(Math.max(0, error / count - lost) / energy)
    if (loss(blocks) < BLOCKS_LOSS || loss(smooth) < SMOOTH_LOSS[scale]) return scale
  }
  return 1
}

/**
 * Desenho: bastante cor chapada, repetindo poucos tons, e quase nenhuma textura entre os contornos; ou uma página de
 * texto, com contornos por toda parte e o papel à vista entre as letras (uma parede ou uma porta de uma cor só tem o
 * tom, mas não os contornos). Na dúvida, foto.
 */
export function kindOf({ flat, repeated, texture, edged, paper, noise }: ImageFeatures): ImageKind {
  const illustration = flat >= 0.3 && repeated >= 0.92 && flat > 2.6 * texture
  const page = paper >= 0.5 && edged >= 0.5 && noise < 4
  return illustration || page ? 'drawing' : 'photo'
}

/** As medidas da imagem, pelas amostras dela (`sampleAreas`). */
export function measureImage(samples: readonly Pixels[]): ImageFeatures {
  const sum: Tally = { blocks: 0, flat: 0, edged: 0, paper: 0, pixels: 0, texture: 0, noises: [], roughs: [], tones: new Map() }
  const planes = samples.map((sample) => ({ luma: lumaOf(sample), width: sample.width, height: sample.height }))
  const paper = commonTone(planes)
  for (const { luma, width, height } of planes) tally(luma, width, height, paper, sum)
  const noise = noiseOf(sum)
  const main = [...sum.tones.values()].toSorted((a, b) => b - a).slice(0, MAIN_TONES)
  return {
    flat: sum.blocks === 0 ? 1 : sum.flat / sum.blocks,
    repeated: sum.flat === 0 ? 0 : main.reduce((total, count) => total + count, 0) / sum.flat,
    edged: sum.blocks === 0 ? 0 : sum.edged / sum.blocks,
    paper: sum.edged === 0 ? 0 : sum.paper / sum.edged,
    texture: sum.pixels === 0 ? 0 : sum.texture / sum.pixels,
    noise,
    stretch: stretchOf(planes, noise),
  }
}
