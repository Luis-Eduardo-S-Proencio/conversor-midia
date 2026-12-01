/** Contas sobre som em fluxo: blocos de amostras (um `Float32Array` por canal), sem guardar o arquivo inteiro. */

export type Planes = Float32Array[]

export interface SilenceRange {
  start: number
  end: number
}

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

/** Nível do som: pico e média (RMS) só das partes audíveis. */
export class LevelMeter {
  peak = 0
  private energy = 0
  private count = 0

  add(planes: Planes): void {
    const block = 2048
    const length = planes[0]?.length ?? 0
    for (let start = 0; start < length; start += block) {
      let sum = 0
      let samples = 0
      for (const plane of planes) {
        for (let index = start; index < Math.min(length, start + block); index += 1) {
          const value = plane[index] ?? 0
          this.peak = Math.max(this.peak, Math.abs(value))
          sum += value * value
          samples += 1
        }
      }
      // Pausas não entram na média: um podcast com silêncios não pode parecer mais baixo.
      if (samples > 0 && sum / samples > 1e-5) {
        this.energy += sum
        this.count += samples
      }
    }
  }

  get rms(): number {
    return this.count === 0 ? 0 : Math.sqrt(this.energy / this.count)
  }
}

/** Ganho para nivelar a média em `target` (dB), sem passar de 12 dB de aumento. */
export function normalizeGain(meter: LevelMeter, target: number): number {
  if (meter.rms === 0) return 1
  return Math.min(fromDb(20), Math.max(fromDb(-20), fromDb(target) / meter.rms))
}

/** Acha silêncios: trechos em que o som fica abaixo do limite por tempo suficiente. */
export class SilenceDetector {
  private readonly rate: number
  private readonly threshold: number
  private readonly minimum: number
  private readonly window: number
  private position = 0
  private quietFrom: number | null = null
  private level = 0
  private filled = 0
  readonly ranges: SilenceRange[] = []

  constructor(rate: number, thresholdDb: number, minimumSeconds: number) {
    this.rate = rate
    this.threshold = fromDb(thresholdDb)
    this.minimum = minimumSeconds
    this.window = Math.max(1, Math.round(rate * 0.02))
  }

  push(planes: Planes): void {
    const length = planes[0]?.length ?? 0
    for (let index = 0; index < length; index += 1) {
      for (const plane of planes) this.level = Math.max(this.level, Math.abs(plane[index] ?? 0))
      this.filled += 1
      if (this.filled === this.window) this.closeWindow()
    }
  }

  private closeWindow(): void {
    const start = this.position
    this.position += this.filled
    if (this.level < this.threshold) this.quietFrom ??= start
    else this.endQuiet(start)
    this.level = 0
    this.filled = 0
  }

  private endQuiet(at: number): void {
    if (this.quietFrom !== null && (at - this.quietFrom) / this.rate >= this.minimum) this.ranges.push({ start: this.quietFrom / this.rate, end: at / this.rate })
    this.quietFrom = null
  }

  finish(): SilenceRange[] {
    if (this.filled > 0) this.closeWindow()
    this.endQuiet(this.position)
    return this.ranges
  }
}

/** O que fica depois de tirar os silêncios, deixando uma pequena pausa em cada um. */
export function keptRanges(silences: readonly SilenceRange[], duration: number, pause: number): SilenceRange[] {
  const kept: SilenceRange[] = []
  let from = 0
  for (const silence of silences) {
    const first = silence.start <= 0.05
    const last = silence.end >= duration - 0.05
    const cutFrom = first ? silence.start : silence.start + pause / 2
    const cutTo = last ? silence.end : silence.end - pause / 2
    if (cutTo - cutFrom < 0.02) continue
    if (cutFrom > from) kept.push({ start: from, end: cutFrom })
    from = cutTo
  }
  if (duration - from > 0.02) kept.push({ start: from, end: duration })
  return kept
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

/** Muda a taxa de amostragem em fluxo (interpolação cúbica, com filtro ao reduzir). */
export class Resampler {
  private readonly step: number
  private readonly taps: number
  private history: Planes = []
  private position = 0
  private readonly channels: number

  constructor(channels: number, from: number, to: number) {
    this.channels = channels
    this.step = from / to
    this.taps = Math.max(1, Math.round(this.step))
  }

  /** Média móvel do tamanho do passo: tira o que viraria chiado ao reduzir. */
  private smooth(plane: Float32Array): Float32Array {
    if (this.taps < 2) return plane
    const out = new Float32Array(plane.length)
    let sum = 0
    for (let index = 0; index < plane.length; index += 1) {
      sum += plane[index] ?? 0
      if (index >= this.taps) sum -= plane[index - this.taps] ?? 0
      out[index] = sum / Math.min(index + 1, this.taps)
    }
    return out
  }

  push(input: Planes, last = false): Planes {
    if (this.step === 1) return input
    const joined = Array.from({ length: this.channels }, (_, channel) => {
      const previous = this.history[channel] ?? new Float32Array(0)
      const next = this.smooth(input[channel] ?? input[0] ?? new Float32Array(0))
      const out = new Float32Array(previous.length + next.length + (last ? 3 : 0))
      out.set(previous)
      out.set(next, previous.length)
      return out
    })
    const length = joined[0]?.length ?? 0
    const count = Math.max(0, Math.floor((length - 3 - this.position) / this.step) + 1)
    const output = joined.map((plane) => {
      const out = new Float32Array(count)
      for (let index = 0; index < count; index += 1) {
        const at = this.position + index * this.step
        const base = Math.floor(at)
        const t = at - base
        const p0 = plane[Math.max(0, base - 1)] ?? 0
        const p1 = plane[base] ?? 0
        const p2 = plane[base + 1] ?? 0
        const p3 = plane[base + 2] ?? 0
        out[index] = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))
      }
      return out
    })
    const consumed = Math.max(0, Math.floor(this.position + count * this.step) - 1)
    this.position = this.position + count * this.step - consumed
    this.history = joined.map((plane) => plane.slice(consumed))
    return output
  }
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
  return Array.from({ length: channels }, (_, channel) => planes[channel] ?? first)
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
