/** Contas sobre os pixels (RGBA): nitidez, ruído, pixelar, desfocar e fundo. Sem canvas nem DOM. */

export interface Pixels {
  width: number
  height: number
  data: Uint8ClampedArray
}

/** Média por caixas, em duas passadas (horizontal e vertical): borra sem pesar com o raio. Na borda, o último pixel se repete. */
export function boxBlur(source: Float32Array, width: number, height: number, radius: number): Float32Array {
  const side = Math.max(1, Math.round(radius))
  const total = 2 * side + 1
  const rows = new Float32Array(source.length)
  for (let y = 0; y < height; y += 1) {
    const start = y * width
    const last = start + width - 1
    let sum = (source[start] ?? 0) * side
    for (let x = 0; x <= side; x += 1) sum += source[Math.min(last, start + x)] ?? 0
    for (let at = start; at <= last; at += 1) {
      rows[at] = sum / total
      sum += (source[Math.min(last, at + side + 1)] ?? 0) - (source[Math.max(start, at - side)] ?? 0)
    }
  }
  // Na vertical, todas as colunas andam juntas, linha a linha: uma coluna por vez pularia de um lado ao outro da memória.
  const out = new Float32Array(source.length)
  const sums = new Float64Array(width)
  const row = (y: number) => Math.min(height - 1, Math.max(0, y)) * width
  for (let y = -side; y <= side; y += 1) {
    const from = row(y)
    for (let x = 0; x < width; x += 1) sums[x] = (sums[x] ?? 0) + (rows[from + x] ?? 0)
  }
  for (let y = 0; y < height; y += 1) {
    const to = y * width
    const entering = row(y + side + 1)
    const leaving = row(y - side)
    for (let x = 0; x < width; x += 1) {
      const sum = sums[x] ?? 0
      out[to + x] = sum / total
      sums[x] = sum + (rows[entering + x] ?? 0) - (rows[leaving + x] ?? 0)
    }
  }
  return out
}

/** O menor e o maior valor em volta de cada ponto (um quadrado de `radius` para cada lado). */
function extremes(source: Float32Array, width: number, height: number, radius: number): { low: Float32Array; high: Float32Array } {
  const pass = (values: Float32Array, pick: (a: number, b: number) => number) => {
    const rows = new Float32Array(values.length)
    const out = new Float32Array(values.length)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let best = values[y * width + x] ?? 0
        for (let at = Math.max(0, x - radius); at <= Math.min(width - 1, x + radius); at += 1) best = pick(best, values[y * width + at] ?? 0)
        rows[y * width + x] = best
      }
    }
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let best = rows[y * width + x] ?? 0
        for (let at = Math.max(0, y - radius); at <= Math.min(height - 1, y + radius); at += 1) best = pick(best, rows[at * width + x] ?? 0)
        out[y * width + x] = best
      }
    }
    return out
  }
  return { low: pass(source, Math.min), high: pass(source, Math.max) }
}

/** Com teto, o quanto a nitidez ainda pode passar dos tons em volta. */
const OVERSHOOT = 1

/**
 * Máscara de nitidez na luminosidade: realça contornos sem mudar as cores. Com `limited`, o contorno fica mais curto,
 * mas nunca mais claro nem mais escuro que os tons em volta dele: sem o halo da nitidez comum.
 */
export function sharpen({ width, height, data }: Pixels, amount: number, radius: number, limited = false): void {
  const luma = new Float32Array(width * height)
  for (let pixel = 0; pixel < luma.length; pixel += 1) luma[pixel] = 0.2126 * (data[pixel * 4] ?? 0) + 0.7152 * (data[pixel * 4 + 1] ?? 0) + 0.0722 * (data[pixel * 4 + 2] ?? 0)
  const soft = boxBlur(boxBlur(luma, width, height, radius), width, height, radius)
  const around = limited ? extremes(luma, width, height, Math.max(1, Math.round(radius))) : null
  for (let pixel = 0; pixel < luma.length; pixel += 1) {
    const light = luma[pixel] ?? 0
    const detail = light - (soft[pixel] ?? 0)
    // Diferenças minúsculas são ruído: realçá-las só granularia o céu e a pele.
    const weight = Math.min(1, Math.max(0, (Math.abs(detail) - 1.5) / 4))
    const wanted = detail * amount * weight
    const change = around ? Math.min((around.high[pixel] ?? 0) + OVERSHOOT - light, Math.max((around.low[pixel] ?? 0) - OVERSHOOT - light, wanted)) : wanted
    data[pixel * 4] = (data[pixel * 4] ?? 0) + change
    data[pixel * 4 + 1] = (data[pixel * 4 + 1] ?? 0) + change
    data[pixel * 4 + 2] = (data[pixel * 4 + 2] ?? 0) + change
  }
}

/** Quantos pixels em volta a nitidez olha. */
export const sharpenReach = (radius: number): number => 2 * Math.max(1, Math.round(radius))

/**
 * Tira de um plano o que varia pouco em volta (ruído) e mantém o que varia muito (contornos): onde a variação é a do
 * ruído, vale a média; acima dela, o pixel é mantido na proporção do que passa. A média dos pesos evita manchas.
 */
function smoothPlane(plane: Float32Array, width: number, height: number, radius: number, sigma: number): Float32Array {
  const mean = boxBlur(plane, width, height, radius)
  const powers = new Float32Array(plane.length)
  for (let at = 0; at < plane.length; at += 1) powers[at] = (plane[at] ?? 0) ** 2
  const squares = boxBlur(powers, width, height, radius)
  const noise = NOISE_MARGIN * sigma * sigma
  // `squares` e `mean` viram o peso e o resto, no lugar: menos memória por faixa.
  for (let at = 0; at < plane.length; at += 1) {
    const average = mean[at] ?? 0
    const variance = (squares[at] ?? 0) - average * average
    const keep = variance <= noise ? 0 : (variance - noise) / variance
    squares[at] = keep
    mean[at] = average * (1 - keep)
  }
  const keep = boxBlur(squares, width, height, radius)
  const rest = boxBlur(mean, width, height, radius)
  for (let at = 0; at < plane.length; at += 1) keep[at] = (keep[at] ?? 0) * (plane[at] ?? 0) + (rest[at] ?? 0)
  return keep
}

/** A variação medida em poucos pixels oscila: com esta folga, o ruído todo fica abaixo do limite. */
const NOISE_MARGIN = 1.5
/** Desvio do ruído (de 0 a 255) que a força máxima tira. */
const MAX_SIGMA = 24
const LUMA_RADIUS = 2
/** O ruído de cor são manchas, maiores que o grão da luminosidade, e o olho quase não vê detalhe só de cor. */
const CHROMA_RADIUS = 5
const CHROMA_SIGMA = 1.5

/** Quantos pixels em volta a redução de ruído olha. */
export const DENOISE_REACH = 2 * CHROMA_RADIUS

/** Reduz o ruído (grão e manchas de cor) sem apagar os contornos. `strength` de 0 a 1. */
export function denoise({ width, height, data }: Pixels, strength: number): void {
  const total = width * height
  const sigma = MAX_SIGMA * Math.min(1, Math.max(0, strength)) ** 1.5
  if (sigma === 0) return
  const luma = new Float32Array(total)
  const blue = new Float32Array(total)
  const red = new Float32Array(total)
  for (let pixel = 0; pixel < total; pixel += 1) {
    const r = data[pixel * 4] ?? 0
    const g = data[pixel * 4 + 1] ?? 0
    const b = data[pixel * 4 + 2] ?? 0
    const y = 0.299 * r + 0.587 * g + 0.114 * b
    luma[pixel] = y
    blue[pixel] = 0.564 * (b - y)
    red[pixel] = 0.713 * (r - y)
  }
  const y = smoothPlane(luma, width, height, LUMA_RADIUS, sigma)
  const cb = smoothPlane(blue, width, height, CHROMA_RADIUS, sigma * CHROMA_SIGMA)
  const cr = smoothPlane(red, width, height, CHROMA_RADIUS, sigma * CHROMA_SIGMA)
  for (let pixel = 0; pixel < total; pixel += 1) {
    const light = y[pixel] ?? 0
    const r = light + (cr[pixel] ?? 0) / 0.713
    const b = light + (cb[pixel] ?? 0) / 0.564
    data[pixel * 4] = r
    data[pixel * 4 + 1] = (light - 0.299 * r - 0.114 * b) / 0.587
    data[pixel * 4 + 2] = b
  }
}

const FLATTEN_RADIUS = 2
const FLATTEN_PASSES = 2

/** Quantos pixels em volta a limpeza dos desenhos olha. */
export const FLATTEN_REACH = FLATTEN_RADIUS * FLATTEN_PASSES

/**
 * Limpa as áreas chapadas de um desenho: cada pixel vira a média dos vizinhos de cor quase igual (até `reach` de
 * diferença em cada canal). A sujeira que o JPG deixa em volta dos traços some, e nada passa de um lado ao outro do
 * contorno, que a nitidez depois firma sem reforçar essa sujeira.
 */
export function flattenColors({ width, height, data }: Pixels, reach: number): void {
  for (let pass = 0; pass < FLATTEN_PASSES; pass += 1) {
    const from = data.slice()
    for (let y = 0; y < height; y += 1) {
      const [top, bottom] = [Math.max(0, y - FLATTEN_RADIUS), Math.min(height - 1, y + FLATTEN_RADIUS)]
      for (let x = 0; x < width; x += 1) {
        const [left, right] = [Math.max(0, x - FLATTEN_RADIUS), Math.min(width - 1, x + FLATTEN_RADIUS)]
        const at = (y * width + x) * 4
        const red = from[at] ?? 0
        const green = from[at + 1] ?? 0
        const blue = from[at + 2] ?? 0
        let [r, g, b, count] = [0, 0, 0, 0]
        for (let row = top; row <= bottom; row += 1) {
          for (let other = (row * width + left) * 4, end = (row * width + right) * 4; other <= end; other += 4) {
            const [nr, ng, nb] = [from[other] ?? 0, from[other + 1] ?? 0, from[other + 2] ?? 0]
            // O azul pesa pouco no que se vê, e é onde o JPG mais erra.
            if (Math.abs(nr - red) > reach || Math.abs(ng - green) > reach || Math.abs(nb - blue) > reach * 2) continue
            r += nr
            g += ng
            b += nb
            count += 1
          }
        }
        data[at] = r / count
        data[at + 1] = g / count
        data[at + 2] = b / count
      }
    }
  }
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

/** Desfoque suave. Com transparência, cada cor pesa pelo quanto aparece: o contorno não escurece. */
export function blurPixels({ width, height, data }: Pixels, radius: number): void {
  const total = width * height
  const soften = (plane: Float32Array): Float32Array => {
    let current = plane
    for (let pass = 0; pass < 3; pass += 1) current = boxBlur(current, width, height, radius)
    return current
  }
  const alpha = new Float32Array(total)
  let opaque = true
  for (let pixel = 0; pixel < total; pixel += 1) {
    const value = data[pixel * 4 + 3] ?? 0
    alpha[pixel] = value / 255
    if (value < 255) opaque = false
  }
  const softAlpha = opaque ? null : soften(alpha)
  for (let channel = 0; channel < 3; channel += 1) {
    const plane = new Float32Array(total)
    for (let pixel = 0; pixel < total; pixel += 1) plane[pixel] = (data[pixel * 4 + channel] ?? 0) * (alpha[pixel] ?? 0)
    const soft = soften(plane)
    for (let pixel = 0; pixel < total; pixel += 1) data[pixel * 4 + channel] = (soft[pixel] ?? 0) / (softAlpha ? Math.max(softAlpha[pixel] ?? 0, 1 / 255) : 1)
  }
  if (softAlpha) for (let pixel = 0; pixel < total; pixel += 1) data[pixel * 4 + 3] = (softAlpha[pixel] ?? 0) * 255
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

/** Quantos pixels depois do fundo certo ainda podem ser mistura de fundo e objeto (suavização, borrão do JPG). */
const EDGE_DEPTH = 3
/** Até onde procurar a cor de verdade do objeto e a do fundo em volta de um pixel do contorno. */
const LOOK_AROUND = 5

/**
 * Apaga um fundo de cor lisa, em três passos:
 * 1. fundo certo: os pixels parecidos com a cor do fundo (e ligados às bordas, se pedido) somem;
 * 2. contorno: os pixels até `EDGE_DEPTH` dali são misturas. Para cada um, a cor do objeto é a do pixel de dentro mais
 *    próximo e a do fundo, a média do fundo em volta (vale para fundo com leve degradê); a transparência é quanto do
 *    caminho entre as duas o pixel andou, e a cor do fundo sai dele (sem halo). Sem objeto por perto (ruído do JPG,
 *    sombra fraca), o pixel vale pela distância à cor do fundo;
 * 3. suavizar, se pedido: o contorno fica mais transparente só para dentro, e o fundo não volta.
 * Devolve a parte apagada (0 a 1).
 */
export function removeBackground(pixels: Pixels, settings: BackgroundSettings): number {
  const { width, height, data } = pixels
  const back = settings.color ? parseHex(settings.color) : borderColor(pixels)
  const [br, bg, bb] = back
  const low = 8 + (settings.tolerance / 100) * 260
  const total = width * height
  // Memória: cerca de 10 bytes por pixel (12 MP, 120 MB), como antes; a distância é refeita onde precisa.
  const farOf = (pixel: number) => {
    const at = pixel * 4
    return (data[at + 3] ?? 0) < 8 ? 0 : distance(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0, br, bg, bb)
  }
  const near = new Uint8Array(total)
  for (let pixel = 0; pixel < total; pixel += 1) if (farOf(pixel) <= low) near[pixel] = 1

  // 1. O fundo certo. 2 = fundo; 1 = contorno; 0 = objeto.
  const zone = new Uint8Array(total)
  const queue = new Int32Array(total)
  let head = 0
  let tail = 0
  const reach = (pixel: number) => {
    if (near[pixel] === 1 && zone[pixel] === 0) {
      zone[pixel] = 2
      queue[tail++] = pixel
    }
  }
  if (settings.connected) {
    for (let x = 0; x < width; x += 1) {
      reach(x)
      reach((height - 1) * width + x)
    }
    for (let y = 0; y < height; y += 1) {
      reach(y * width)
      reach(y * width + width - 1)
    }
    while (head < tail) {
      const pixel = queue[head++] ?? 0
      const x = pixel % width
      if (x > 0) reach(pixel - 1)
      if (x < width - 1) reach(pixel + 1)
      if (pixel >= width) reach(pixel - width)
      if (pixel < total - width) reach(pixel + width)
    }
  } else {
    for (let pixel = 0; pixel < total; pixel += 1) reach(pixel)
  }
  const removed = tail

  // 2. O contorno: em camadas a partir do fundo, até `EDGE_DEPTH` pixels (vizinhança de 8).
  let layer = queue.subarray(0, tail)
  for (let step = 1; step <= EDGE_DEPTH && layer.length > 0; step += 1) {
    const next: number[] = []
    for (const pixel of layer) {
      const x = pixel % width
      const y = (pixel - x) / width
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const [nx, ny] = [x + dx, y + dy]
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          const other = ny * width + nx
          if (zone[other] !== 0) continue
          zone[other] = 1
          next.push(other)
        }
      }
    }
    layer = Int32Array.from(next)
  }

  const alpha = new Float32Array(total).fill(1)
  // Sem objeto por perto, até aqui a cor ainda é do fundo (ruído, sombra fraca); daqui para cima, é objeto.
  const solid = low * 2.5 + 30
  for (let pixel = 0; pixel < total; pixel += 1) {
    if (zone[pixel] === 2) {
      alpha[pixel] = 0
      continue
    }
    if (zone[pixel] !== 1) continue
    const x = pixel % width
    const y = (pixel - x) / width
    let inside = -1
    let insideGap = Infinity
    let [sr, sg, sb] = [0, 0, 0]
    let backs = 0
    for (let dy = -LOOK_AROUND; dy <= LOOK_AROUND; dy += 1) {
      const ny = y + dy
      if (ny < 0 || ny >= height) continue
      for (let dx = -LOOK_AROUND; dx <= LOOK_AROUND; dx += 1) {
        const nx = x + dx
        if (nx < 0 || nx >= width) continue
        const other = ny * width + nx
        if (zone[other] === 2) {
          const at = other * 4
          sr += data[at] ?? 0
          sg += data[at + 1] ?? 0
          sb += data[at + 2] ?? 0
          backs += 1
        } else if (zone[other] === 0 && dx * dx + dy * dy < insideGap) {
          inside = other
          insideGap = dx * dx + dy * dy
        }
      }
    }
    const [lr, lg, lb] = backs > 0 ? [sr / backs, sg / backs, sb / backs] : back
    const at = pixel * 4
    const [r = 0, g = 0, b = 0] = [data[at], data[at + 1], data[at + 2]]
    let share: number
    if (inside >= 0) {
      const from = inside * 4
      const [fr, fg, fb] = [(data[from] ?? 0) - lr, (data[from + 1] ?? 0) - lg, (data[from + 2] ?? 0) - lb]
      const span = fr * fr + fg * fg + fb * fb
      share = span < 1 ? 1 : ((r - lr) * fr + (g - lg) * fg + (b - lb) * fb) / span
    } else {
      share = (farOf(pixel) - low) / (solid - low)
    }
    share = Math.min(1, Math.max(0, share))
    alpha[pixel] = share
    // O que o pixel tem de fundo sai da cor: sobra só a do objeto.
    if (share > 0 && share < 1) {
      data[at] = lr + (r - lr) / share
      data[at + 1] = lg + (g - lg) / share
      data[at + 2] = lb + (b - lb) / share
    }
  }

  // 3. Suavizar: só tira, nunca devolve o fundo.
  const soft = settings.feather > 0 ? boxBlur(alpha, width, height, settings.feather) : null
  for (let pixel = 0; pixel < total; pixel += 1) {
    const own = alpha[pixel] ?? 0
    const keep = soft ? Math.min(own, Math.max(0, Math.min(1, (soft[pixel] ?? 0) * 2 - 0.5))) : own
    data[pixel * 4 + 3] = (data[pixel * 4 + 3] ?? 0) * keep
  }
  return removed / total
}

/**
 * Diferença entre duas imagens de mesmas medidas: os pixels que mudaram, em destaque, e quantos são (0 a 1).
 * `identical`: nenhum pixel é diferente, nem abaixo de `threshold`.
 */
export function difference(a: Pixels, b: Pixels, threshold: number): { pixels: Uint8ClampedArray; share: number; identical: boolean } {
  const out = new Uint8ClampedArray(a.data.length)
  let changed = 0
  let identical = true
  for (let index = 0; index < a.data.length; index += 4) {
    const far = distance(a.data[index] ?? 0, a.data[index + 1] ?? 0, a.data[index + 2] ?? 0, b.data[index] ?? 0, b.data[index + 1] ?? 0, b.data[index + 2] ?? 0) + Math.abs((a.data[index + 3] ?? 0) - (b.data[index + 3] ?? 0))
    const gray = 0.2126 * (a.data[index] ?? 0) + 0.7152 * (a.data[index + 1] ?? 0) + 0.0722 * (a.data[index + 2] ?? 0)
    const isChanged = far > threshold
    if (isChanged) changed += 1
    if (far > 0) identical = false
    const faded = 40 + gray * 0.35
    out[index] = isChanged ? 255 : faded
    out[index + 1] = isChanged ? 60 : faded
    out[index + 2] = isChanged ? 120 : faded
    out[index + 3] = 255
  }
  return { pixels: out, share: changed / (a.data.length / 4), identical }
}

export interface PaletteColor {
  hex: string
  /** Parte da imagem com esta cor (0 a 1). */
  share: number
}

/**
 * As partes em porcentagens inteiras que somam 100: arredondadas para baixo, e o que falta vai para as que perderam mais.
 * A cor com menos de 1% fica com 0, para quem mostra dizer isso.
 */
export function wholePercents(shares: readonly number[]): number[] {
  const total = shares.reduce((sum, share) => sum + share, 0)
  if (total === 0) return shares.map(() => 0)
  const exact = shares.map((share) => (share / total) * 100)
  const percents = exact.map(Math.floor)
  const missing = 100 - percents.reduce((sum, percent) => sum + percent, 0)
  const lost = (index: number) => (exact[index] ?? 0) - (percents[index] ?? 0)
  for (const index of exact.map((_, position) => position).toSorted((a, b) => lost(b) - lost(a)).slice(0, missing)) percents[index] = (percents[index] ?? 0) + 1
  return percents
}

/** Até aqui, em cada canal, o olho não separa dois tons: na paleta, são uma cor só. */
const SAME_TONE = 8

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
      if ((ranges[channel] ?? 0) <= SAME_TONE) return { box, channel, score: -1 }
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
  const mean = (colors: readonly Color[]): Color => {
    const n = colors.reduce((sum, color) => sum + color.n, 0)
    const channel = (index: number) => colors.reduce((sum, color) => sum + (color.v[index] ?? 0) * color.n, 0) / n
    return { n, v: [channel(0), channel(1), channel(2)] }
  }
  // O corte pela metade pode separar tons iguais aos olhos: aqui eles se juntam à cor mais presente.
  const found: Color[] = []
  for (const color of boxes.filter((box) => box.length > 0).map(mean).toSorted((a, b) => b.n - a.n)) {
    const near = found.findIndex((other) => other.v.every((value, index) => Math.abs(value - (color.v[index] ?? 0)) <= SAME_TONE))
    const other = found[near]
    if (other) found[near] = mean([other, color])
    else found.push(color)
  }
  return found
    .toSorted((a, b) => b.n - a.n)
    .map(({ n, v }) => ({ hex: `#${v.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`, share: n / total }))
}
