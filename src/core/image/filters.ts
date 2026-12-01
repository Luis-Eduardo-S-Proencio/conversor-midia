/** Contas sobre os pixels (RGBA): cor, nitidez, pixelar, desfocar e fundo. Sem canvas nem DOM. */

export interface Pixels {
  width: number
  height: number
  data: Uint8ClampedArray
}

export interface ColorSettings {
  /** De -100 a 100; 0 não muda. */
  brightness: number
  contrast: number
  saturation: number
  temperature: number
  /** De 0 a 100. */
  grayscale: number
  sepia: number
}

export const NEUTRAL_COLOR: ColorSettings = { brightness: 0, contrast: 0, saturation: 0, temperature: 0, grayscale: 0, sepia: 0 }

/** Ajustes de cor numa conta só, com tabelas para o que é por canal. */
export function adjustColor({ data }: Pixels, settings: ColorSettings): void {
  const { brightness, contrast, saturation, temperature, grayscale, sepia } = settings
  const factor = contrast >= 0 ? 1 + (contrast / 100) * 1.5 : 1 + contrast / 100
  const lift = (brightness / 100) * 128
  const table = new Uint8ClampedArray(256)
  for (let value = 0; value < 256; value += 1) table[value] = (value + lift - 128) * factor + 128
  const warm = (temperature / 100) * 40
  const red = new Uint8ClampedArray(256)
  const blue = new Uint8ClampedArray(256)
  for (let value = 0; value < 256; value += 1) {
    red[value] = (table[value] ?? 0) + warm
    blue[value] = (table[value] ?? 0) - warm
  }
  const vivid = 1 + saturation / 100
  const gray = grayscale / 100
  const old = sepia / 100
  for (let index = 0; index < data.length; index += 4) {
    let r = red[data[index] ?? 0] ?? 0
    let g = table[data[index + 1] ?? 0] ?? 0
    let b = blue[data[index + 2] ?? 0] ?? 0
    if (vivid !== 1 || gray > 0) {
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
      const amount = vivid * (1 - gray)
      r = luma + (r - luma) * amount
      g = luma + (g - luma) * amount
      b = luma + (b - luma) * amount
    }
    if (old > 0) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * b
      const sg = 0.349 * r + 0.686 * g + 0.168 * b
      const sb = 0.272 * r + 0.534 * g + 0.131 * b
      r += (sr - r) * old
      g += (sg - g) * old
      b += (sb - b) * old
    }
    data[index] = r
    data[index + 1] = g
    data[index + 2] = b
  }
}

/** Média por caixas, em duas passadas (horizontal e vertical): borra sem pesar com o raio. */
function boxBlur(source: Float32Array, width: number, height: number, radius: number): Float32Array {
  const side = Math.max(1, Math.round(radius))
  const pass = (input: Float32Array, lines: number, length: number, step: number, jump: number): Float32Array => {
    const out = new Float32Array(input.length)
    for (let line = 0; line < lines; line += 1) {
      const start = line * jump
      let sum = 0
      for (let at = -side; at <= side; at += 1) sum += input[start + Math.min(length - 1, Math.max(0, at)) * step] ?? 0
      for (let at = 0; at < length; at += 1) {
        out[start + at * step] = sum / (2 * side + 1)
        sum += (input[start + Math.min(length - 1, at + side + 1) * step] ?? 0) - (input[start + Math.max(0, at - side) * step] ?? 0)
      }
    }
    return out
  }
  return pass(pass(source, height, width, 1, width), width, height, width, 1)
}

/** Máscara de nitidez na luminosidade: realça contornos sem mudar as cores. */
export function sharpen({ width, height, data }: Pixels, amount: number, radius: number): void {
  const luma = new Float32Array(width * height)
  for (let pixel = 0; pixel < luma.length; pixel += 1) luma[pixel] = 0.2126 * (data[pixel * 4] ?? 0) + 0.7152 * (data[pixel * 4 + 1] ?? 0) + 0.0722 * (data[pixel * 4 + 2] ?? 0)
  const soft = boxBlur(boxBlur(luma, width, height, radius), width, height, radius)
  for (let pixel = 0; pixel < luma.length; pixel += 1) {
    const detail = (luma[pixel] ?? 0) - (soft[pixel] ?? 0)
    // Diferenças minúsculas são ruído: realçá-las só granularia o céu e a pele.
    const weight = Math.min(1, Math.max(0, (Math.abs(detail) - 1.5) / 4))
    const change = detail * amount * weight
    data[pixel * 4] = (data[pixel * 4] ?? 0) + change
    data[pixel * 4 + 1] = (data[pixel * 4 + 1] ?? 0) + change
    data[pixel * 4 + 2] = (data[pixel * 4 + 2] ?? 0) + change
  }
}

export interface Region {
  x: number
  y: number
  width: number
  height: number
}

export type HideMode = 'pixelate' | 'blur' | 'solid'

/** Mosaico: cada bloco vira a média dele, e o que havia não volta. */
export function pixelate({ width, height, data }: Pixels, block: number): void {
  for (let top = 0; top < height; top += block) {
    for (let left = 0; left < width; left += block) {
      const sums = [0, 0, 0, 0]
      let count = 0
      for (let y = top; y < Math.min(height, top + block); y += 1) {
        for (let x = left; x < Math.min(width, left + block); x += 1) {
          const at = (y * width + x) * 4
          for (let channel = 0; channel < 4; channel += 1) sums[channel] = (sums[channel] ?? 0) + (data[at + channel] ?? 0)
          count += 1
        }
      }
      for (let y = top; y < Math.min(height, top + block); y += 1) {
        for (let x = left; x < Math.min(width, left + block); x += 1) {
          const at = (y * width + x) * 4
          for (let channel = 0; channel < 4; channel += 1) data[at + channel] = (sums[channel] ?? 0) / count
        }
      }
    }
  }
}

export function blurPixels({ width, height, data }: Pixels, radius: number): void {
  for (let channel = 0; channel < 4; channel += 1) {
    let plane = new Float32Array(width * height)
    for (let pixel = 0; pixel < plane.length; pixel += 1) plane[pixel] = data[pixel * 4 + channel] ?? 0
    for (let pass = 0; pass < 3; pass += 1) plane = boxBlur(plane, width, height, radius) as Float32Array<ArrayBuffer>
    for (let pixel = 0; pixel < plane.length; pixel += 1) data[pixel * 4 + channel] = plane[pixel] ?? 0
  }
}

/** Distância entre cores, pesando o que o olho mais nota (de 0 a cerca de 765). */
function distance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const mean = (r1 + r2) / 2
  const [dr, dg, db] = [r1 - r2, g1 - g2, b1 - b2]
  return Math.sqrt((2 + mean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - mean) / 256) * db * db)
}

export interface BackgroundSettings {
  /** Cor do fundo ("#rrggbb"); sem ela, a que mais aparece nas bordas. */
  color?: string
  /** De 0 a 100. */
  tolerance: number
  /** Só o que se liga às bordas; desligado, tira a cor em qualquer lugar. */
  connected: boolean
  /** Transição suave no contorno, em pixels. */
  feather: number
}

/** Cor que mais aparece na moldura da imagem. */
export function borderColor({ width, height, data }: Pixels): [number, number, number] {
  const counts = new Map<number, { count: number; sum: [number, number, number] }>()
  const visit = (x: number, y: number) => {
    const at = (y * width + x) * 4
    const [r = 0, g = 0, b = 0, a = 0] = data.subarray(at, at + 4)
    if (a < 128) return
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const entry = counts.get(key) ?? { count: 0, sum: [0, 0, 0] }
    entry.count += 1
    entry.sum = [entry.sum[0] + r, entry.sum[1] + g, entry.sum[2] + b]
    counts.set(key, entry)
  }
  for (let x = 0; x < width; x += 1) {
    visit(x, 0)
    visit(x, height - 1)
  }
  for (let y = 0; y < height; y += 1) {
    visit(0, y)
    visit(width - 1, y)
  }
  const best = [...counts.values()].toSorted((a, b) => b.count - a.count)[0]
  return best ? [best.sum[0] / best.count, best.sum[1] / best.count, best.sum[2] / best.count] : [255, 255, 255]
}

const parseHex = (hex: string): [number, number, number] => [1, 3, 5].map((from) => Number.parseInt(hex.slice(from, from + 2), 16)) as [number, number, number]

/**
 * Apaga um fundo de cor lisa. Os pixels parecidos com a cor do fundo (e ligados às bordas) ficam transparentes;
 * os do contorno, em parte, e perdem a cor do fundo que tinham misturada. Devolve a parte apagada (0 a 1).
 */
export function removeBackground(pixels: Pixels, settings: BackgroundSettings): number {
  const { width, height, data } = pixels
  const [br, bg, bb] = settings.color ? parseHex(settings.color) : borderColor(pixels)
  const limit = 8 + (settings.tolerance / 100) * 260
  const total = width * height
  const near = new Uint8Array(total)
  for (let pixel = 0; pixel < total; pixel += 1) {
    const at = pixel * 4
    if ((data[at + 3] ?? 0) < 8 || distance(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0, br, bg, bb) <= limit) near[pixel] = 1
  }
  const mask = settings.connected ? new Uint8Array(total) : near
  if (settings.connected) {
    const stack: number[] = []
    const push = (pixel: number) => {
      if (near[pixel] === 1 && mask[pixel] === 0) {
        mask[pixel] = 1
        stack.push(pixel)
      }
    }
    for (let x = 0; x < width; x += 1) {
      push(x)
      push((height - 1) * width + x)
    }
    for (let y = 0; y < height; y += 1) {
      push(y * width)
      push(y * width + width - 1)
    }
    for (let pixel = stack.pop(); pixel !== undefined; pixel = stack.pop()) {
      const x = pixel % width
      if (x > 0) push(pixel - 1)
      if (x < width - 1) push(pixel + 1)
      if (pixel >= width) push(pixel - width)
      if (pixel < total - width) push(pixel + width)
    }
  }
  let removed = 0
  const alpha = new Float32Array(total)
  for (let pixel = 0; pixel < total; pixel += 1) {
    alpha[pixel] = mask[pixel] === 1 ? 0 : 1
    if (mask[pixel] === 1) removed += 1
  }
  const soft = settings.feather > 0 ? boxBlur(alpha, width, height, settings.feather) : alpha
  for (let pixel = 0; pixel < total; pixel += 1) {
    const at = pixel * 4
    // O contorno só fica mais transparente para dentro do objeto: o fundo não volta.
    const keep = Math.min(alpha[pixel] ?? 0, Math.max(0, ((soft[pixel] ?? 0) - 0.5) * 2 + (soft[pixel] === alpha[pixel] ? 1 : 0)))
    if (keep > 0 && keep < 1) {
      data[at] = ((data[at] ?? 0) - br * (1 - keep)) / keep
      data[at + 1] = ((data[at + 1] ?? 0) - bg * (1 - keep)) / keep
      data[at + 2] = ((data[at + 2] ?? 0) - bb * (1 - keep)) / keep
    }
    data[at + 3] = (data[at + 3] ?? 0) * keep
  }
  return removed / total
}

/** Diferença entre duas imagens de mesmas medidas: os pixels que mudaram, em destaque, e quantos são (0 a 1). */
export function difference(a: Pixels, b: Pixels, threshold: number): { pixels: Uint8ClampedArray; share: number } {
  const out = new Uint8ClampedArray(a.data.length)
  let changed = 0
  for (let index = 0; index < a.data.length; index += 4) {
    const far = distance(a.data[index] ?? 0, a.data[index + 1] ?? 0, a.data[index + 2] ?? 0, b.data[index] ?? 0, b.data[index + 1] ?? 0, b.data[index + 2] ?? 0) + Math.abs((a.data[index + 3] ?? 0) - (b.data[index + 3] ?? 0))
    const gray = 0.2126 * (a.data[index] ?? 0) + 0.7152 * (a.data[index + 1] ?? 0) + 0.0722 * (a.data[index + 2] ?? 0)
    const isChanged = far > threshold
    if (isChanged) changed += 1
    const faded = 40 + gray * 0.35
    out[index] = isChanged ? 255 : faded
    out[index + 1] = isChanged ? 60 : faded
    out[index + 2] = isChanged ? 120 : faded
    out[index + 3] = 255
  }
  return { pixels: out, share: changed / (a.data.length / 4) }
}

export interface PaletteColor {
  hex: string
  /** Parte da imagem com esta cor (0 a 1). */
  share: number
}

/** As cores principais, por corte mediano num histograma reduzido, da mais presente à menos. */
export function palette({ data }: Pixels, count: number): PaletteColor[] {
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>()
  let total = 0
  for (let index = 0; index < data.length; index += 4) {
    if ((data[index + 3] ?? 0) < 128) continue
    const [r = 0, g = 0, b = 0] = data.subarray(index, index + 3)
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
    bin.n += 1
    bin.r += r
    bin.g += g
    bin.b += b
    bins.set(key, bin)
    total += 1
  }
  interface Color {
    n: number
    v: [number, number, number]
  }
  let boxes: Color[][] = [[...bins.values()].map((bin) => ({ n: bin.n, v: [bin.r / bin.n, bin.g / bin.n, bin.b / bin.n] }))]
  while (boxes.length < count) {
    // Divide a caixa com mais variação, pesada pela quantidade.
    const scored = boxes.map((box) => {
      if (box.length < 2) return { box, channel: 0, score: -1 }
      const ranges = [0, 1, 2].map((channel) => Math.max(...box.map((color) => color.v[channel] ?? 0)) - Math.min(...box.map((color) => color.v[channel] ?? 0)))
      const channel = ranges.indexOf(Math.max(...ranges))
      return { box, channel, score: (ranges[channel] ?? 0) * Math.sqrt(box.reduce((sum, color) => sum + color.n, 0)) }
    })
    const target = scored.toSorted((a, b) => b.score - a.score)[0]
    if (!target || target.score <= 0) break
    const sorted = target.box.toSorted((a, b) => (a.v[target.channel] ?? 0) - (b.v[target.channel] ?? 0))
    const half = sorted.reduce((sum, color) => sum + color.n, 0) / 2
    let seen = 0
    let cut = 1
    for (const [index, color] of sorted.entries()) {
      seen += color.n
      if (seen >= half) {
        cut = Math.min(sorted.length - 1, Math.max(1, index))
        break
      }
    }
    boxes = [...boxes.filter((box) => box !== target.box), sorted.slice(0, cut), sorted.slice(cut)]
  }
  return boxes
    .filter((box) => box.length > 0)
    .map((box) => {
      const n = box.reduce((sum, color) => sum + color.n, 0)
      const channel = (index: number) => Math.round(box.reduce((sum, color) => sum + (color.v[index] ?? 0) * color.n, 0) / n)
      return { hex: `#${[0, 1, 2].map((index) => channel(index).toString(16).padStart(2, '0')).join('')}`, share: total === 0 ? 0 : n / total }
    })
    .toSorted((a, b) => b.share - a.share)
}
