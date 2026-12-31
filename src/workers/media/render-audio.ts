/**
 * Editar áudio: um caminho só, do arquivo aberto ao som pronto, usado para ouvir e para exportar. Cada bloco lido
 * passa por tudo em sequência (cortes, ruído, volume, velocidade, emendas) e segue adiante: nada é gravado no meio
 * do caminho e só um pedaço do som fica na memória.
 */
import { Denoiser, NoiseProfile, Resampler, applyGain, fade, matchChannels, type Planes } from '../../core/audio/dsp'
import { splitPoints, trackFrom, type PlannedSound, type SplitEdit, type TrackPlan } from '../../core/audio/edit'
import { LevelRecorder, type Levels } from '../../core/audio/levels'
import { MIN_RANGE, type TimeRange } from '../../core/audio/ranges'
import { UserError } from '../../core/user-error'
import { createTimeStretcher } from '../../core/video/time-stretch'
import type { TaskContext } from '../rpc-host'
import { counted, settings, withAudio, type AudioOutputOptions, type AudioResult } from './audio-tasks'
import { encodePcm, openAudio, readPcm, tagsOf, type OpenedAudio } from './pcm'

/** Um som aberto, com o retrato do ruído dele (quando o ruído é reduzido). */
export interface RenderSource {
  file: Blob
  noise?: Float32Array
}

export interface RenderInput {
  track: TrackPlan
  sources: Record<string, RenderSource>
}

interface PcmFormat {
  rate: number
  channels: number
}

/** Emenda sem estalo: o som entra e sai em 5 ms onde foi cortado. */
const JOIN_SECONDS = 0.005

const frames = (planes: Planes) => planes[0]?.length ?? 0
const emptyPlanes = (channels: number): Planes => Array.from({ length: channels }, () => new Float32Array(0))

async function* faded(blocks: AsyncIterable<Planes>, total: number, fadeIn: number, fadeOut: number, from = 0): AsyncGenerator<Planes> {
  let position = from
  for await (const planes of blocks) {
    if (fadeIn > 0 || fadeOut > 0) fade(planes, position, total, fadeIn, fadeOut)
    position += frames(planes)
    yield planes
  }
}

/** Os trechos que ficam, em fila, na taxa do próprio arquivo. */
async function* readPieces({ track, duration }: OpenedAudio, pieces: readonly TimeRange[], { rate, channels }: PcmFormat): AsyncGenerator<Planes> {
  const join = Math.round(JOIN_SECONDS * rate)
  for (const { start, end } of pieces) {
    const toEnd = end >= duration - MIN_RANGE
    yield* faded(readPcm(track, { start, rate, channels, ...(!toEnd && { end }) }), Math.round((end - start) * rate), start <= MIN_RANGE ? 0 : join, toEnd ? 0 : join)
  }
}

async function* denoised(blocks: AsyncIterable<Planes>, channels: number, noise: Float32Array, strength: number): AsyncGenerator<Planes> {
  const denoiser = new Denoiser(channels, noise, strength)
  for await (const planes of blocks) yield denoiser.push(planes)
  yield denoiser.push(emptyPlanes(channels), true)
}

async function* louder(blocks: AsyncIterable<Planes>, gain: number): AsyncGenerator<Planes> {
  for await (const planes of blocks) {
    if (gain !== 1) applyGain(planes, gain)
    yield planes
  }
}

async function* stretched(blocks: AsyncIterable<Planes>, { rate, channels }: PcmFormat, speed: number): AsyncGenerator<Planes> {
  const stretcher = createTimeStretcher(channels, rate, speed)
  for await (const planes of blocks) yield stretcher.push(planes)
  yield stretcher.flush()
}

async function* resampled(blocks: AsyncIterable<Planes>, channels: number, from: number, to: number): AsyncGenerator<Planes> {
  const resampler = new Resampler(channels, from, to)
  for await (const planes of blocks) yield resampler.push(planes)
  yield resampler.push(emptyPlanes(channels), true)
}

/** Um som do começo ao fim, já na taxa e nos canais do resultado. */
async function* soundBlocks({ pieces, gain }: PlannedSound, source: RenderSource, { speed, keepPitch, denoise }: TrackPlan, out: PcmFormat): AsyncGenerator<Planes> {
  const opened = await openAudio(source.file)
  try {
    const { rate, channels } = opened
    let blocks: AsyncIterable<Planes> = readPieces(opened, pieces, opened)
    if (source.noise && denoise > 0) blocks = denoised(blocks, channels, source.noise, denoise)
    blocks = louder(blocks, gain)
    const stretch = speed !== 1 && keepPitch
    if (stretch) blocks = stretched(blocks, { rate, channels }, speed)
    // Sem manter o tom, as mesmas amostras são lidas como se a taxa fosse outra.
    for await (const planes of resampled(blocks, channels, stretch ? rate : rate * speed, out.rate)) yield matchChannels(planes, out.channels)
  } finally {
    opened.input.dispose()
  }
}

async function* joined({ track, sources }: RenderInput, out: PcmFormat, from: number): AsyncGenerator<Planes> {
  for (const { wait, sound } of trackFrom(track, from)) {
    for (let left = Math.round(wait * out.rate); left > 0; left -= out.rate) yield Array.from({ length: out.channels }, () => new Float32Array(Math.min(left, out.rate)))
    const source = sources[sound.id]
    if (!source) throw new Error(`Som sem arquivo: ${sound.id}`)
    yield* soundBlocks(sound, source, track, out)
  }
}

/** O resultado em blocos, a partir de um ponto dele (em segundos). */
export function renderBlocks(input: RenderInput, out: PcmFormat, from = 0): AsyncGenerator<Planes> {
  const { duration, fadeIn, fadeOut } = input.track
  const samples = (seconds: number) => Math.round(seconds * out.rate)
  return faded(joined(input, out, from), samples(duration), samples(fadeIn), samples(fadeOut), samples(from))
}

/** Lê blocos na quantidade pedida: o que sobra de um fica para o próximo pedido. */
class BlockReader {
  private readonly blocks: AsyncIterator<Planes>
  private rest: Planes | null = null
  ended = false

  constructor(blocks: AsyncIterable<Planes>) {
    this.blocks = blocks[Symbol.asyncIterator]()
  }

  /** Até `count` amostras, em blocos. */
  async *take(count: number): AsyncGenerator<Planes> {
    let left = count
    while (left > 0 && !this.ended) {
      const planes = this.rest ?? (await this.next())
      this.rest = null
      if (!planes) return
      const length = frames(planes)
      if (length > left) this.rest = planes.map((plane) => plane.slice(left))
      if (length > 0) yield length > left ? planes.map((plane) => plane.slice(0, left)) : planes
      left -= Math.min(length, left)
    }
  }

  private async next(): Promise<Planes | null> {
    const { value, done } = await this.blocks.next()
    if (done) this.ended = true
    return done ? null : value
  }

  async close(): Promise<void> {
    this.ended = true
    await this.blocks.return?.()
  }
}

/** O WAV guarda o próprio tamanho em 32 bits. */
const WAV_LIMIT = 4 * 1024 ** 3 - 1024

async function outputFormat({ track, sources }: RenderInput, output: AudioOutputOptions): Promise<PcmFormat> {
  let rate = 0
  let channels = 1
  for (const { id } of track.sounds) {
    const source = sources[id]
    if (!source) continue
    await withAudio(source.file, async (opened) => {
      rate = Math.max(rate, opened.rate)
      channels = Math.max(channels, opened.channels)
    })
  }
  const format = settings({ rate, channels }, output)
  if (output.target === 'wav' && track.duration * format.rate * format.channels * 2 > WAV_LIMIT) throw new UserError('Este áudio é longo demais para WAV, que tem limite de 4 GB. Salve em MP3, M4A ou OGG, ou divida em partes.')
  return format
}

export interface RenderAudioInput extends RenderInput {
  split: SplitEdit
  output: AudioOutputOptions
}

/** As etiquetas da música (título, artista, capa), quando o arquivo sai de um som só: juntos, os sons já são outra coisa. */
async function trackTags({ track, sources }: RenderInput) {
  const [only, ...others] = track.sounds
  const source = only && sources[only.id]
  return source && others.length === 0 ? withAudio(source.file, ({ input }) => tagsOf(input)) : {}
}

/** O arquivo pronto (ou as partes), com toda a edição numa passada só. */
export async function renderAudio({ split, output, ...input }: RenderAudioInput, context: TaskContext): Promise<AudioResult[]> {
  const { duration } = input.track
  const format = await outputFormat(input, output)
  const tags = await trackTags(input)
  const reader = new BlockReader(counted(renderBlocks(input, format), format.rate, duration, context))
  const edges = splitPoints(split, duration).map((point) => Math.round(point * format.rate))
  const results: AudioResult[] = []
  let from = 0
  for (const to of [...edges, Number.POSITIVE_INFINITY]) {
    // Arquivo um pouco menor do que dizia ser: sem som para a última parte, ela não existe.
    const [first, rest] = await peek(reader.take(to - from))
    if (first) results.push(await encodePcm(startingWith(first, rest), { ...output, ...format, tags }))
    from = to
  }
  if (results.length === 0) throw new UserError('O resultado ficaria vazio. Altere as opções.')
  return results
}

async function peek(blocks: AsyncGenerator<Planes>): Promise<[Planes | null, AsyncGenerator<Planes>]> {
  const { value, done } = await blocks.next()
  return [done ? null : value, blocks]
}

async function* startingWith(first: Planes, rest: AsyncIterable<Planes>): AsyncGenerator<Planes> {
  yield first
  yield* rest
}

/* Ouvir antes de exportar: o mesmo som, entregue aos poucos conforme toca */

export interface OpenPreviewInput extends RenderInput {
  /** Cada reprodução tem o seu número: um pedido atrasado da anterior não leva som da nova. */
  id: number
  /** De onde tocar, em segundos do resultado. */
  from: number
  rate: number
  channels: number
}

let preview: { id: number; reader: BlockReader; rate: number } | null = null

export async function openPreview({ id, from, rate, channels, ...input }: OpenPreviewInput): Promise<void> {
  const previous = preview
  preview = { id, reader: new BlockReader(renderBlocks(input, { rate, channels }, from)), rate }
  await previous?.reader.close()
}

export interface PreviewChunk {
  planes: Planes
  /** Não há mais o que tocar. */
  done: boolean
}

export async function readPreview({ id, seconds }: { id: number; seconds: number }): Promise<PreviewChunk> {
  if (preview?.id !== id) return { planes: [], done: true }
  const { reader, rate } = preview
  const parts: Planes[] = []
  for await (const planes of reader.take(Math.round(seconds * rate))) parts.push(planes)
  const length = parts.reduce((sum, part) => sum + frames(part), 0)
  const planes = (parts[0] ?? []).map((_, channel) => {
    const out = new Float32Array(length)
    let at = 0
    for (const part of parts) {
      const plane = part[channel]
      if (plane) out.set(plane, at)
      at += frames(part)
    }
    return out
  })
  return { planes, done: reader.ended }
}

/* Medidas, feitas uma vez por som: os ajustes seguintes não leem o arquivo de novo */

/** Nível do som ao longo do tempo; com `noise`, o de depois de reduzir o ruído. */
export const audioLevels = ({ file, noise, strength = 0 }: { file: Blob; noise?: Float32Array; strength?: number }, context: TaskContext): Promise<Levels> =>
  withAudio(file, async (opened) => {
    const { rate, channels } = opened
    const recorder = new LevelRecorder(rate)
    const blocks = counted(readPcm(opened.track, { rate, channels }), rate, opened.duration, context)
    for await (const planes of noise ? denoised(blocks, channels, noise, strength) : blocks) recorder.push(planes)
    return recorder.finish()
  })

/** Retrato do ruído de fundo, aprendido nos momentos mais quietos da gravação. */
export const noiseProfile = ({ file }: { file: Blob }, context: TaskContext): Promise<Float32Array> =>
  withAudio(file, async (opened) => {
    const { rate, channels } = opened
    const profile = new NoiseProfile()
    for await (const planes of counted(readPcm(opened.track, { rate, channels }), rate, opened.duration, context)) profile.push(planes)
    return profile.finish()
  })
