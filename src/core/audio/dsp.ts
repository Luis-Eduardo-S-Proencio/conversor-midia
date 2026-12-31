/** Contas sobre som em fluxo: blocos de amostras (um `Float32Array` por canal), sem guardar o arquivo inteiro. */

export type Planes = Float32Array[]

export const toDb = (value: number) => (value <= 0 ? -120 : 20 * Math.log10(value))
export const fromDb = (db: number) => 10 ** (db / 20)

/** Limitador suave: acima do limite, o som é dobrado em vez de cortado (sem o estalo do corte seco). */
export function softLimit(value: number): number {
  const knee = 0.89
  const size = Math.abs(value)
  if (size <= knee) return value
  const over = (size - knee) / (1 - knee)
  return Math.sign(value) * (knee + (1 - knee) * Math.tanh(over))
}

export function applyGain(planes: Planes, gain: number): void {
  for (const plane of planes) for (let index = 0; index < plane.length; index += 1) plane[index] = gain > 1 ? softLimit((plane[index] ?? 0) * gain) : (plane[index] ?? 0) * gain
}

/** Entrada e saída graduais de um trecho (evita o estalo das emendas). */
export function fade(planes: Planes, from: number, total: number, fadeIn: number, fadeOut: number): void {
  for (const plane of planes) {
    for (let index = 0; index < plane.length; index += 1) {
      const at = from + index
      let gain = 1
      if (fadeIn > 0 && at < fadeIn) gain *= at / fadeIn
      if (fadeOut > 0 && at > total - fadeOut) gain *= Math.max(0, (total - at) / fadeOut)
      if (gain !== 1) plane[index] = (plane[index] ?? 0) * gain
    }
  }
}

/** Metade do tamanho do filtro, em amostras da taxa mais baixa: com 16, tudo até uns 18 kHz passa intacto a 44,1 kHz (a 24, levava metade a mais do tempo). */
const HALF_TAPS = 16
/** Formato da janela de Kaiser: o que o filtro deixa escapar fica perto de −80 dB. */
const KAISER = 7
/** Meio da descida do filtro, em relação à metade da taxa mais baixa. */
const CUTOFF = 0.95
/** Posições entre duas amostras que a tabela guarda quando as taxas não têm uma razão simples (mudar a velocidade). */
const PHASES = 512
/** Até aqui, a tabela guarda cada posição exata (44,1 para 48 kHz usa 160). */
const MAX_EXACT_PHASES = 1024

const commonDivisor = (a: number, b: number): number => (b === 0 ? a : commonDivisor(b, a % b))

/** Função de Bessel que dá a forma da janela de Kaiser. */
function bessel(x: number): number {
  let sum = 1
  let term = 1
  for (let k = 1; term > sum * 1e-9; k += 1) {
    term *= (x / (2 * k)) ** 2
    sum += term
  }
  return sum
}

/** O filtro em cada posição entre duas amostras: uma linha de `taps` pesos por posição, cada linha somando 1. */
function filterTable(phases: number, half: number, cutoff: number): Float32Array {
  const taps = half * 2
  const table = new Float32Array((phases + 1) * taps)
  const edge = bessel(KAISER)
  for (let phase = 0; phase <= phases; phase += 1) {
    const row = table.subarray(phase * taps, (phase + 1) * taps)
    let sum = 0
    for (let tap = 0; tap < taps; tap += 1) {
      const distance = tap - half + 1 - phase / phases
      const angle = Math.PI * distance * cutoff
      const window = bessel(KAISER * Math.sqrt(Math.max(0, 1 - (distance / half) ** 2))) / edge
      const weight = (angle === 0 ? 1 : Math.sin(angle) / angle) * window
      row[tap] = weight
      sum += weight
    }
    for (let tap = 0; tap < taps; tap += 1) row[tap] = (row[tap] ?? 0) / sum
  }
  return table
}

/**
 * Muda a taxa de amostragem em fluxo. Cada amostra nova é a soma das vizinhas com os pesos de um filtro passa-baixas
 * (sinc com janela de Kaiser), que não suja os agudos e tira o que não cabe na taxa menor.
 */
export class Resampler {
  private readonly step: number
  private readonly phases: number
  private readonly half: number
  private readonly table: Float32Array
  /** O fim do que já veio, com o que o filtro ainda precisa. */
  private history: Planes
  /** Quantas amostras de entrada já saíram do histórico, e quantas de saída já foram feitas. */
  private dropped: number
  private made = 0
  private received = 0

  constructor(channels: number, from: number, to: number) {
    this.step = from / to
    const exact = Number.isInteger(from) && Number.isInteger(to) ? to / commonDivisor(from, to) : Number.POSITIVE_INFINITY
    this.phases = exact <= MAX_EXACT_PHASES ? exact : PHASES
    const scale = Math.max(1, this.step)
    this.half = Math.ceil(HALF_TAPS * scale)
    this.table = this.step === 1 ? new Float32Array(0) : filterTable(this.phases, this.half, CUTOFF / scale)
    // Silêncio antes da primeira amostra, para o filtro ter vizinhas desde o começo.
    this.history = Array.from({ length: channels }, () => new Float32Array(this.half))
    this.dropped = -this.half
  }

  push(input: Planes, last = false): Planes {
    if (this.step === 1) return input
    const added = input[0]?.length ?? 0
    this.received += added
    const joined = this.history.map((previous, channel) => {
      const next = input[channel] ?? input[0] ?? new Float32Array(0)
      const out = new Float32Array(previous.length + added + (last ? this.half + 1 : 0))
      out.set(previous)
      out.set(next, previous.length)
      return out
    })
    // Só o que tem todas as vizinhas; no fim, tudo o que cabe na duração.
    const reach = this.received + (last ? 0 : -this.half)
    const until = Math.max(this.made, Math.ceil(reach / this.step - 1e-9))
    const output = joined.map((plane) => this.filter(plane, until - this.made))
    this.made = until
    const keepFrom = Math.max(0, Math.min((joined[0]?.length ?? 0) - 1, Math.floor(this.made * this.step) - this.half - this.dropped))
    this.history = joined.map((plane) => plane.slice(keepFrom))
    this.dropped += keepFrom
    return output
  }

  private filter(plane: Float32Array, count: number): Float32Array {
    const { step, phases, half, table, made, dropped } = this
    const taps = half * 2
    const out = new Float32Array(count)
    for (let index = 0; index < count; index += 1) {
      const at = (made + index) * step
      let base = Math.floor(at)
      let phase = (at - base) * phases
      let row = Math.floor(phase + 1e-6)
      phase = Math.max(0, phase - row)
      if (row === phases) {
        base += 1
        row = 0
      }
      const start = base - dropped - half + 1
      let weights = row * taps
      let sum = 0
      if (phase < 1e-4) {
        // De dois em dois (`taps` é sempre par): é a conta mais repetida de toda a conversão.
        for (let tap = 0; tap < taps; tap += 2) sum += (plane[start + tap] as number) * (table[weights + tap] as number) + (plane[start + tap + 1] as number) * (table[weights + tap + 1] as number)
      } else {
        for (let tap = 0; tap < taps; tap += 1) {
          const weight = table[weights] as number
          sum += (plane[start + tap] as number) * (weight + phase * ((table[weights + taps] as number) - weight))
          weights += 1
        }
      }
      out[index] = sum
    }
    return out
  }
}

/** Onde fica cada canal além dos dois da frente, pela quantidade de canais (a ordem comum a WAV, FLAC, AAC e Opus): C, centro; L e R, cada lado; B, os dois; -, graves. */
const SURROUND: Readonly<Record<number, string>> = { 3: 'C', 4: 'LR', 5: 'CLR', 6: 'C-LR', 7: 'C-BLR', 8: 'C-LRLR' }

/**
 * Som de filme (de 3 a 8 canais) em dois: o centro, onde costuma estar a voz, vai para os dois lados, e cada traseiro
 * para o seu, a −3 dB; o canal só de graves fica de fora, como é de costume. A soma passa pelo limitador.
 */
export function toStereo(planes: Planes): Planes {
  const layout = SURROUND[planes.length]
  if (planes.length <= 2) return planes
  const [left = new Float32Array(0), right = left] = planes
  const mixed = [left.slice(), right.slice()]
  for (const [index, place] of [...(layout ?? '')].entries()) {
    const plane = planes[index + 2]
    if (!plane || place === '-') continue
    for (const [side, out] of mixed.entries()) {
      if (place === (side === 0 ? 'R' : 'L')) continue
      for (let at = 0; at < out.length; at += 1) out[at] = (out[at] as number) + (plane[at] as number) * Math.SQRT1_2
    }
  }
  for (const out of mixed) for (let at = 0; at < out.length; at += 1) out[at] = softLimit(out[at] as number)
  return mixed
}

/** Mono vira estéreo (e o contrário, pela média). */
export function matchChannels(planes: Planes, channels: number): Planes {
  if (planes.length === channels) return planes
  const [first = new Float32Array(0)] = planes
  if (channels === 1) {
    const mono = new Float32Array(first.length)
    for (const plane of planes) for (let index = 0; index < mono.length; index += 1) mono[index] = (mono[index] ?? 0) + (plane[index] ?? 0) / planes.length
    return [mono]
  }
  // Cada canal com as próprias amostras: quem muda o som no lugar (volume, entrada gradual) mudaria duas vezes o mesmo.
  return Array.from({ length: channels }, (_, channel) => planes[channel] ?? first.slice())
}

/** Transformada rápida de Fourier no próprio lugar (tamanho potência de 2). */
export function fft(re: Float32Array, im: Float32Array, inverse = false): void {
  const size = re.length
  for (let index = 1, other = 0; index < size; index += 1) {
    let bit = size >> 1
    for (; (other & bit) !== 0; bit >>= 1) other ^= bit
    other ^= bit
    if (index < other) {
      const r = re[index] ?? 0
      const i = im[index] ?? 0
      re[index] = re[other] ?? 0
      im[index] = im[other] ?? 0
      re[other] = r
      im[other] = i
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / length
    const half = length >> 1
    for (let step = 0; step < half; step += 1) {
      const wr = Math.cos(angle * step)
      const wi = Math.sin(angle * step)
      for (let start = step; start < size; start += length) {
        const pair = start + half
        const ar = re[pair] ?? 0
        const ai = im[pair] ?? 0
        const r = ar * wr - ai * wi
        const i = ar * wi + ai * wr
        re[pair] = (re[start] ?? 0) - r
        im[pair] = (im[start] ?? 0) - i
        re[start] = (re[start] ?? 0) + r
        im[start] = (im[start] ?? 0) + i
      }
    }
  }
  if (inverse) {
    for (let index = 0; index < size; index += 1) {
      re[index] = (re[index] ?? 0) / size
      im[index] = (im[index] ?? 0) / size
    }
  }
}

const FRAME = 2048
const HOP = FRAME / 4

const WINDOW = Float32Array.from({ length: FRAME }, (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / FRAME))
/** Soma dos quadrados da janela com 75% de sobreposição. */
const OVERLAP_GAIN = 1.5

/** Retrato do ruído de fundo: em cada faixa de frequência, o nível dos momentos mais quietos. */
export class NoiseProfile {
  private buffer = new Float32Array(0)
  /** Os menores níveis vistos em cada faixa, por blocos de tempo. */
  private readonly frames: Float32Array[] = []

  push(planes: Planes): void {
    const [mono = new Float32Array(0)] = matchChannels(planes, 1)
    const joined = new Float32Array(this.buffer.length + mono.length)
    joined.set(this.buffer)
    joined.set(mono, this.buffer.length)
    let start = 0
    for (; start + FRAME <= joined.length; start += FRAME) {
      const re = new Float32Array(FRAME)
      const im = new Float32Array(FRAME)
      for (let index = 0; index < FRAME; index += 1) re[index] = (joined[start + index] ?? 0) * (WINDOW[index] ?? 0)
      fft(re, im)
      const magnitudes = new Float32Array(FRAME / 2 + 1)
      for (let bin = 0; bin < magnitudes.length; bin += 1) magnitudes[bin] = Math.hypot(re[bin] ?? 0, im[bin] ?? 0)
      this.frames.push(magnitudes)
      // Até uns 3 minutos de quadros: o bastante para conhecer o fundo.
      if (this.frames.length > 4096) this.frames.splice(Math.floor(Math.random() * this.frames.length), 1)
    }
    this.buffer = joined.slice(start)
  }

  /** Nível do ruído por faixa: a média dos quadros mais quietos (10% do total). */
  finish(): Float32Array {
    const noise = new Float32Array(FRAME / 2 + 1)
    if (this.frames.length === 0) return noise
    const energy = this.frames.map((frame) => frame.reduce((sum, value) => sum + value * value, 0))
    // Silêncio digital (tudo zero) não é ruído de fundo.
    const order = energy.map((value, index) => ({ value, index })).filter((item) => item.value > 1e-7).toSorted((a, b) => a.value - b.value)
    const quiet = order.slice(0, Math.max(3, Math.floor(order.length * 0.1)))
    for (const { index } of quiet) {
      const frame = this.frames[index]
      for (let bin = 0; bin < noise.length; bin += 1) noise[bin] = (noise[bin] ?? 0) + (frame?.[bin] ?? 0) / quiet.length
    }
    return noise
  }
}

/** Tira o ruído de fundo: em cada faixa, o que fica perto do nível do ruído é abaixado. */
export class Denoiser {
  private readonly noise: Float32Array
  private readonly strength: number
  private readonly floor: number
  private readonly inputs: Float32Array[]
  private readonly outputs: Float32Array[]
  private readonly gains: Float32Array[]
  private started = false
  private pending = 0

  /** `strength` de 0 a 1. */
  constructor(channels: number, noise: Float32Array, strength: number) {
    this.noise = noise
    this.strength = 1 + strength * 3
    this.floor = fromDb(-6 - strength * 24)
    this.inputs = Array.from({ length: channels }, () => new Float32Array(0))
    this.outputs = Array.from({ length: channels }, () => new Float32Array(FRAME))
    this.gains = Array.from({ length: channels }, () => new Float32Array(FRAME / 2 + 1).fill(1))
  }

  push(planes: Planes, last = false): Planes {
    // O começo e o fim ganham silêncio em volta: todo ponto passa por quatro janelas.
    const lead = this.started ? 0 : FRAME - HOP
    this.started = true
    const total = planes[0]?.length ?? 0
    this.pending += total
    const result = planes.map((plane, channel) => {
      const previous = this.inputs[channel] ?? new Float32Array(0)
      const joined = new Float32Array(previous.length + lead + plane.length + (last ? FRAME : 0))
      joined.set(previous)
      joined.set(plane, previous.length + lead)
      const frames = Math.max(0, Math.floor((joined.length - FRAME) / HOP) + 1)
      const out = new Float32Array(frames * HOP)
      const tail = this.outputs[channel] ?? new Float32Array(FRAME)
      for (let frame = 0; frame < frames; frame += 1) {
        this.process(joined, frame * HOP, channel, tail)
        out.set(tail.subarray(0, HOP), frame * HOP)
        tail.copyWithin(0, HOP)
        tail.fill(0, FRAME - HOP)
      }
      this.inputs[channel] = joined.slice(frames * HOP)
      return out
    })
    return this.trim(result, last)
  }

  private skip = FRAME - HOP

  /** Tira o silêncio posto no começo e o que sobra no fim: entra e sai a mesma quantidade de amostras. */
  private trim(planes: Planes, last: boolean): Planes {
    const length = planes[0]?.length ?? 0
    const from = Math.min(this.skip, length)
    this.skip -= from
    const available = Math.max(0, length - from)
    const take = last ? Math.min(available, this.pending) : Math.min(available, this.pending)
    this.pending -= take
    return planes.map((plane) => plane.slice(from, from + take))
  }

  private process(input: Float32Array, start: number, channel: number, output: Float32Array): void {
    const re = new Float32Array(FRAME)
    const im = new Float32Array(FRAME)
    for (let index = 0; index < FRAME; index += 1) re[index] = (input[start + index] ?? 0) * (WINDOW[index] ?? 0)
    fft(re, im)
    const gains = this.gains[channel] ?? new Float32Array(FRAME / 2 + 1)
    const raw = new Float32Array(gains.length)
    for (let bin = 0; bin < gains.length; bin += 1) {
      const power = (re[bin] ?? 0) ** 2 + (im[bin] ?? 0) ** 2
      const noise = ((this.noise[bin] ?? 0) * this.strength) ** 2
      raw[bin] = power <= 0 ? this.floor : Math.max(this.floor, Math.sqrt(Math.max(0, 1 - noise / power)))
    }
    for (let bin = 0; bin < gains.length; bin += 1) {
      // Média com as faixas vizinhas e com o quadro anterior: sem isso, o resto do ruído "borbulha".
      const near = ((raw[Math.max(0, bin - 1)] ?? 0) + (raw[bin] ?? 0) * 2 + (raw[Math.min(gains.length - 1, bin + 1)] ?? 0)) / 4
      const previous = gains[bin] ?? 1
      const gain = near > previous ? previous * 0.3 + near * 0.7 : previous * 0.75 + near * 0.25
      gains[bin] = gain
      re[bin] = (re[bin] ?? 0) * gain
      im[bin] = (im[bin] ?? 0) * gain
      if (bin > 0 && bin < FRAME / 2) {
        re[FRAME - bin] = (re[FRAME - bin] ?? 0) * gain
        im[FRAME - bin] = (im[FRAME - bin] ?? 0) * gain
      }
    }
    fft(re, im, true)
    for (let index = 0; index < FRAME; index += 1) output[index] = (output[index] ?? 0) + ((re[index] ?? 0) * (WINDOW[index] ?? 0)) / OVERLAP_GAIN
  }
}
