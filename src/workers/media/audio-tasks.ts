/** Ferramentas de áudio: converter, cortar, juntar, dividir, volume, velocidade, silêncio e ruído. */
import { Denoiser, LevelMeter, NoiseProfile, SilenceDetector, applyGain, fade, fromDb, keptRanges, normalizeGain, toDb, type Planes, type SilenceRange } from '../../core/audio/dsp'
import { UserError } from '../../core/user-error'
import { createTimeStretcher } from '../../core/video/time-stretch'
import type { TaskContext } from '../rpc-host'
import { encodePcm, openAudio, rateFor, readPcm, type AudioTarget, type OpenedAudio } from './pcm'

export interface AudioInfo {
  duration: number
  rate: number
  channels: number
  codec: string
  /** Taxa média, em bits por segundo. */
  bitrate: number
}

export interface AudioOutputOptions {
  target: AudioTarget
  bitrate: number
  mono?: boolean
  rate?: number
}

interface FileInput {
  file: Blob
  output: AudioOutputOptions
}

async function withAudio<T>(file: Blob, work: (opened: OpenedAudio) => Promise<T>): Promise<T> {
  const opened = await openAudio(file)
  try {
    return await work(opened)
  } finally {
    opened.input.dispose()
  }
}

const settings = (opened: OpenedAudio, output: AudioOutputOptions) => ({ rate: rateFor(output.target, output.rate ?? opened.rate), channels: output.mono ? 1 : opened.channels })

/** Avisa o progresso pela quantidade de som já lida. */
async function* counted(blocks: AsyncIterable<Planes>, rate: number, total: number, context: TaskContext, from = 0, share = 1): AsyncGenerator<Planes> {
  let done = 0
  for await (const planes of blocks) {
    done += (planes[0]?.length ?? 0) / rate
    if (total > 0) context.progress(from + share * Math.min(1, done / total))
    yield planes
  }
}

export interface AudioResult {
  blob: Blob
  duration: number
}

export const inspectAudio = ({ file }: { file: Blob }): Promise<AudioInfo> =>
  withAudio(file, async ({ track, duration, rate, channels }) => ({ duration, rate, channels, codec: (await track.getCodec()) ?? '', bitrate: duration > 0 ? (file.size * 8) / duration : 0 }))

/** Desenho da onda: o pico de cada uma das `count` partes (0 a 1). */
export const peaks = ({ file, count }: { file: Blob; count: number }, context: TaskContext): Promise<Float32Array> =>
  withAudio(file, async ({ track, duration }) => {
    const rate = 8000
    const out = new Float32Array(count)
    const perPart = Math.max(1, (duration * rate) / count)
    let position = 0
    for await (const planes of counted(readPcm(track, { rate, channels: 1 }), rate, duration, context)) {
      const [plane = new Float32Array(0)] = planes
      for (const value of plane) {
        const part = Math.min(count - 1, Math.floor(position / perPart))
        out[part] = Math.max(out[part] ?? 0, Math.abs(value))
        position += 1
      }
    }
    return out
  })

export const convertAudio = ({ file, output }: FileInput, context: TaskContext): Promise<AudioResult> =>
  withAudio(file, async (opened) => {
    const { rate, channels } = settings(opened, output)
    return encodePcm(counted(readPcm(opened.track, { rate, channels }), rate, opened.duration, context), { ...output, rate, channels })
  })

export interface TrimInput extends FileInput {
  start: number
  end: number
  /** Tira o trecho e deixa o resto, em vez de ficar com ele. */
  remove: boolean
  fadeIn: number
  fadeOut: number
}

async function* ranges(opened: OpenedAudio, list: readonly SilenceRange[], rate: number, channels: number): AsyncGenerator<Planes> {
  for (const { start, end } of list) yield* readPcm(opened.track, { start, end, rate, channels })
}

async function* faded(blocks: AsyncIterable<Planes>, rate: number, total: number, fadeIn: number, fadeOut: number): AsyncGenerator<Planes> {
  let position = 0
  for await (const planes of blocks) {
    fade(planes, position, Math.round(total * rate), Math.round(fadeIn * rate), Math.round(fadeOut * rate))
    position += planes[0]?.length ?? 0
    yield planes
  }
}

export const trimAudio = ({ file, output, start, end, remove, fadeIn, fadeOut }: TrimInput, context: TaskContext): Promise<AudioResult> =>
  withAudio(file, async (opened) => {
    const { rate, channels } = settings(opened, output)
    const last = Math.min(end, opened.duration)
    if (!(last > start)) throw new UserError('O fim precisa vir depois do começo.')
    const list = remove ? [{ start: 0, end: start }, { start: last, end: opened.duration }].filter((range) => range.end - range.start > 0.005) : [{ start, end: last }]
    if (list.length === 0) throw new UserError('Não sobraria nada: o trecho é o áudio inteiro.')
    const total = list.reduce((sum, range) => sum + range.end - range.start, 0)
    const blocks = faded(ranges(opened, list, rate, channels), rate, total, Math.min(fadeIn, total / 2), Math.min(fadeOut, total / 2))
    return encodePcm(counted(blocks, rate, total, context), { ...output, rate, channels })
  })

export async function joinAudio({ files, output, gap }: { files: Blob[]; output: AudioOutputOptions; gap: number }, context: TaskContext): Promise<AudioResult> {
  const opened: OpenedAudio[] = []
  try {
    for (const file of files) opened.push(await openAudio(file))
    const [first] = opened
    if (!first) throw new UserError('Escolha pelo menos dois arquivos.')
    const rate = rateFor(output.target, output.rate ?? Math.max(...opened.map((item) => item.rate)))
    const channels = output.mono ? 1 : Math.max(...opened.map((item) => item.channels))
    const total = opened.reduce((sum, item) => sum + item.duration, 0)
    const all = async function* (): AsyncGenerator<Planes> {
      for (const [index, item] of opened.entries()) {
        if (index > 0 && gap > 0) yield Array.from({ length: channels }, () => new Float32Array(Math.round(gap * rate)))
        yield* readPcm(item.track, { rate, channels })
      }
    }
    return await encodePcm(counted(all(), rate, total, context), { ...output, rate, channels })
  } finally {
    for (const item of opened) item.input.dispose()
  }
}

export const splitAudio = ({ file, output, points }: FileInput & { points: number[] }, context: TaskContext): Promise<AudioResult[]> =>
  withAudio(file, async (opened) => {
    const { rate, channels } = settings(opened, output)
    const edges = [0, ...points.filter((point) => point > 0.05 && point < opened.duration - 0.05), opened.duration]
    const results: AudioResult[] = []
    for (let index = 0; index + 1 < edges.length; index += 1) {
      const start = edges[index] ?? 0
      const end = edges[index + 1] ?? opened.duration
      results.push(await encodePcm(counted(readPcm(opened.track, { start, end, rate, channels }), rate, end - start, context, start / opened.duration, (end - start) / opened.duration), { ...output, rate, channels }))
    }
    return results
  })

export const changeVolume = ({ file, output, gainDb, normalize }: FileInput & { gainDb: number; normalize: boolean }, context: TaskContext): Promise<AudioResult & { gain: number }> =>
  withAudio(file, async (opened) => {
    const { rate, channels } = settings(opened, output)
    let gain = fromDb(gainDb)
    if (normalize) {
      const meter = new LevelMeter()
      for await (const planes of counted(readPcm(opened.track, { rate, channels }), rate, opened.duration, context, 0, 0.4)) meter.add(planes)
      gain = normalizeGain(meter, -16)
    }
    const blocks = async function* (): AsyncGenerator<Planes> {
      for await (const planes of readPcm(opened.track, { rate, channels })) {
        applyGain(planes, gain)
        yield planes
      }
    }
    const result = await encodePcm(counted(blocks(), rate, opened.duration, context, normalize ? 0.4 : 0, normalize ? 0.6 : 1), { ...output, rate, channels })
    return { ...result, gain: toDb(gain) }
  })

export const changeSpeed = ({ file, output, speed, keepPitch }: FileInput & { speed: number; keepPitch: boolean }, context: TaskContext): Promise<AudioResult> =>
  withAudio(file, async (opened) => {
    const { rate, channels } = settings(opened, output)
    const blocks = async function* (): AsyncGenerator<Planes> {
      if (!keepPitch) {
        // O tom acompanha: as mesmas amostras, lidas como se a taxa fosse outra.
        yield* readPcm(opened.track, { rate: Math.max(1000, Math.round(rate / speed)), channels })
        return
      }
      const stretcher = createTimeStretcher(channels, rate, speed)
      for await (const planes of readPcm(opened.track, { rate, channels })) yield stretcher.push(planes)
      yield stretcher.flush()
    }
    return encodePcm(counted(blocks(), rate, opened.duration / speed, context), { ...output, rate, channels })
  })

export const removeSilence = ({ file, output, thresholdDb, minimum, pause }: FileInput & { thresholdDb: number; minimum: number; pause: number }, context: TaskContext): Promise<AudioResult & { removed: number; cuts: number }> =>
  withAudio(file, async (opened) => {
    const { rate, channels } = settings(opened, output)
    const detector = new SilenceDetector(rate, thresholdDb, minimum)
    for await (const planes of counted(readPcm(opened.track, { rate, channels }), rate, opened.duration, context, 0, 0.45)) detector.push(planes)
    const silences = detector.finish()
    const kept = keptRanges(silences, opened.duration, pause)
    if (kept.length === 0) throw new UserError('O áudio inteiro ficou abaixo do limite: não sobraria nada. Diminua o limite de volume.')
    const total = kept.reduce((sum, range) => sum + range.end - range.start, 0)
    const blocks = async function* (): AsyncGenerator<Planes> {
      for (const range of kept) yield* faded(readPcm(opened.track, { ...range, rate, channels }), rate, range.end - range.start, 0.005, 0.005)
    }
    const result = await encodePcm(counted(blocks(), rate, total, context, 0.45, 0.55), { ...output, rate, channels })
    return { ...result, removed: Math.max(0, opened.duration - total), cuts: silences.length }
  })

export const denoise = ({ file, output, strength }: FileInput & { strength: number }, context: TaskContext): Promise<AudioResult> =>
  withAudio(file, async (opened) => {
    const { rate, channels } = settings(opened, output)
    const profile = new NoiseProfile()
    for await (const planes of counted(readPcm(opened.track, { rate, channels }), rate, opened.duration, context, 0, 0.35)) profile.push(planes)
    const noise = profile.finish()
    const blocks = async function* (): AsyncGenerator<Planes> {
      const denoiser = new Denoiser(channels, noise, strength)
      for await (const planes of readPcm(opened.track, { rate, channels })) yield denoiser.push(planes)
      yield denoiser.push(Array.from({ length: channels }, () => new Float32Array(0)), true)
    }
    return encodePcm(counted(blocks(), rate, opened.duration, context, 0.35, 0.65), { ...output, rate, channels })
  })
