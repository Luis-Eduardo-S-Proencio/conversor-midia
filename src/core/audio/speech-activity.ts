/**
 * Onde há fala, pelo detector Silero VAD: ele dá, a cada 32 ms de som (512 amostras a 16 kHz), a chance de ser voz.
 * Esta linha do tempo junta essas chances em trechos de fala, com as regras do próprio Silero: entra na fala acima de
 * 0,5, só sai dela abaixo de 0,35 por um tempo, ignora estalos curtos e deixa uma folga nas pontas para não cortar
 * palavras. Música, barulho e silêncio ficam fora dos trechos: a transcrição nem os ouve, e o que o modelo escrever
 * longe da fala é descartado. Função pura, sem DOM; cresce conforme o som chega.
 */

/** O detector a 16 kHz: 512 amostras novas por vez, com as 64 anteriores de contexto. */
export const VAD_FRAME = 512
export const VAD_CONTEXT = 64
export const VAD_RATE = 16_000
export const VAD_FRAME_SECONDS = VAD_FRAME / VAD_RATE

/** Chance a partir da qual começa a fala. */
const START_LEVEL = 0.5
/** Chance abaixo da qual a fala pode acabar (entre as duas, continua como estava). */
const STOP_LEVEL = 0.35
/** Abaixo de `STOP_LEVEL` por este tempo, a fala acabou. */
const MIN_SILENCE = 0.1
/** Fala mais curta que isto é estalo, tosse ou ruído. */
const MIN_SPEECH = 0.25
/** Pausa mais curta que isto entre duas falas as junta numa só. */
const MERGE_GAP = 0.3
/** Folga em cada ponta do trecho, para não cortar o começo nem o fim das palavras. */
export const SPEECH_PAD = 0.2

export interface SpeechRegion {
  /** Segundos, já com a folga. */
  start: number
  end: number
}

const framesToSeconds = (frames: number) => frames * VAD_FRAME_SECONDS

export class SpeechTimeline {
  /** Trechos fechados, em quadros, sem folga. */
  private closed: Array<{ start: number; end: number }> = []
  private frames = 0
  private open: { start: number; lastLoud: number } | null = null

  /** Quantos segundos de som já foram analisados. */
  get seconds(): number {
    return framesToSeconds(this.frames)
  }

  /** A chance de fala do quadro seguinte (de 0 a 1). */
  push(chance: number): void {
    const frame = this.frames
    this.frames += 1
    if (!this.open) {
      if (chance >= START_LEVEL) this.open = { start: frame, lastLoud: frame }
      return
    }
    if (chance >= STOP_LEVEL) {
      this.open.lastLoud = frame
      return
    }
    if (framesToSeconds(frame - this.open.lastLoud) >= MIN_SILENCE) {
      this.close(this.open.start, this.open.lastLoud + 1)
      this.open = null
    }
  }

  private close(start: number, end: number): void {
    if (framesToSeconds(end - start) < MIN_SPEECH) return
    const previous = this.closed.at(-1)
    if (previous && framesToSeconds(start - previous.end) < MERGE_GAP) previous.end = end
    else this.closed.push({ start, end })
  }

  /** Os trechos de fala até agora, com a folga (o último pode ainda estar aberto). */
  regions(): SpeechRegion[] {
    const all = [...this.closed]
    if (this.open && framesToSeconds(this.frames - this.open.start) >= MIN_SPEECH) {
      const previous = all.at(-1)
      const end = this.open.lastLoud + 1
      if (previous && framesToSeconds(this.open.start - previous.end) < MERGE_GAP) all[all.length - 1] = { start: previous.start, end }
      else all.push({ start: this.open.start, end })
    }
    const limit = this.seconds
    return all.map((region) => ({ start: Math.max(0, framesToSeconds(region.start) - SPEECH_PAD), end: Math.min(limit, framesToSeconds(region.end) + SPEECH_PAD) }))
  }

  /** Onde começa a fala a partir de `from`, antes de `to` (segundos): `from` se já é fala; `null` se não há fala. */
  nextSpeech(from: number, to: number): number | null {
    for (const region of this.regions()) {
      if (region.end <= from) continue
      if (region.start >= to) return null
      return Math.max(from, region.start)
    }
    return null
  }

  /** Quantos segundos de [start, end] são fala. */
  speechIn(start: number, end: number): number {
    let total = 0
    for (const region of this.regions()) {
      if (region.start >= end) break
      total += Math.max(0, Math.min(end, region.end) - Math.max(start, region.start))
    }
    return total
  }
}
