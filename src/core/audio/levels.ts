/**
 * Medida do som em janelas de 20 ms: o bastante para desenhar a onda, achar silêncios e nivelar o volume sem ler o
 * arquivo de novo a cada ajuste. Funções puras.
 */
import { fromDb, type Planes } from './dsp'
import { totalLength, type TimeRange } from './ranges'

export interface Levels {
  /** Duração de cada janela, em segundos. */
  window: number
  /** Pico de cada janela (0 a 1, o maior entre os canais). */
  peaks: Float32Array
  /** Energia média de cada janela. */
  energy: Float32Array
}

const WINDOW_SECONDS = 0.02

const grown = (data: Float32Array) => {
  const next = new Float32Array(data.length * 2)
  next.set(data)
  return next
}

/** Mede blocos de som em sequência. */
export class LevelRecorder {
  private readonly size: number
  private readonly rate: number
  private peaks = new Float32Array(4096)
  private energy = new Float32Array(4096)
  private count = 0
  private peak = 0
  private sum = 0
  private filled = 0

  constructor(rate: number) {
    this.rate = rate
    this.size = Math.max(1, Math.round(rate * WINDOW_SECONDS))
  }

  push(planes: Planes): void {
    const length = planes[0]?.length ?? 0
    for (let index = 0; index < length; index += 1) {
      let square = 0
      for (const plane of planes) {
        const value = Math.abs(plane[index] ?? 0)
        if (value > this.peak) this.peak = value
        square += value * value
      }
      this.sum += square / planes.length
      this.filled += 1
      if (this.filled === this.size) this.close()
    }
  }

  private close(): void {
    if (this.count === this.peaks.length) {
      this.peaks = grown(this.peaks)
      this.energy = grown(this.energy)
    }
    this.peaks[this.count] = this.peak
    this.energy[this.count] = this.sum / this.filled
    this.count += 1
    this.peak = 0
    this.sum = 0
    this.filled = 0
  }

  finish(): Levels {
    if (this.filled > 0) this.close()
    return { window: this.size / this.rate, peaks: this.peaks.slice(0, this.count), energy: this.energy.slice(0, this.count) }
  }
}

/** Passa pelas janelas dos trechos em fila: qual janela, e de onde a onde ela vai na fila. */
function eachWindow({ window, peaks }: Levels, pieces: readonly TimeRange[], visit: (index: number, from: number, to: number) => void): void {
  let queued = 0
  for (const { start, end } of pieces) {
    const first = Math.max(0, Math.floor(start / window + 1e-6))
    const last = Math.min(peaks.length, Math.ceil(end / window - 1e-6))
    for (let index = first; index < last; index += 1) visit(index, queued + Math.max(start, index * window) - start, queued + Math.min(end, (index + 1) * window) - start)
    queued += end - start
  }
}

/** Silêncios dos trechos em fila: onde o som fica abaixo do limite por pelo menos `minimum` segundos. */
export function silencesIn(levels: Levels, pieces: readonly TimeRange[], thresholdDb: number, minimum: number): TimeRange[] {
  const threshold = fromDb(thresholdDb)
  const silences: TimeRange[] = []
  let quietFrom: number | null = null
  const finish = (at: number) => {
    if (quietFrom !== null && at - quietFrom >= minimum - 1e-6) silences.push({ start: quietFrom, end: at })
    quietFrom = null
  }
  eachWindow(levels, pieces, (index, from) => {
    if ((levels.peaks[index] ?? 0) < threshold) quietFrom ??= from
    else finish(from)
  })
  finish(totalLength(pieces))
  return silences
}

/** O que fica depois de tirar os silêncios, deixando uma pequena pausa em cada um. */
export function keptRanges(silences: readonly TimeRange[], duration: number, pause: number): TimeRange[] {
  const kept: TimeRange[] = []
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

/** Abaixo disto a janela é pausa, e não entra na média: um podcast com silêncios não pode parecer mais baixo. */
const AUDIBLE_ENERGY = 1e-5

/** Média (RMS) das partes audíveis dos trechos. */
export function averageLevel(levels: Levels, pieces: readonly TimeRange[]): number {
  let sum = 0
  let time = 0
  eachWindow(levels, pieces, (index, from, to) => {
    const energy = levels.energy[index] ?? 0
    if (energy <= AUDIBLE_ENERGY) return
    sum += energy * (to - from)
    time += to - from
  })
  return time === 0 ? 0 : Math.sqrt(sum / time)
}

/** Ganho para levar a média ao alvo (dB), sem mudar mais de 20 dB. */
export function normalizeGain(average: number, target: number): number {
  return average === 0 ? 1 : Math.min(fromDb(20), Math.max(fromDb(-20), fromDb(target) / average))
}

/** Pico de cada uma das `count` barras iguais entre `from` e `to` (0 a 1), para desenhar a onda. */
export function peakBars({ window, peaks }: Levels, from: number, to: number, count: number): Float32Array {
  const bars = new Float32Array(count)
  const step = (to - from) / count
  for (let bar = 0; bar < count; bar += 1) {
    const first = Math.max(0, Math.floor((from + bar * step) / window + 1e-6))
    const last = Math.min(peaks.length, Math.max(first + 1, Math.ceil((from + (bar + 1) * step) / window - 1e-6)))
    let peak = 0
    for (let index = first; index < last; index += 1) peak = Math.max(peak, peaks[index] ?? 0)
    bars[bar] = peak
  }
  return bars
}
