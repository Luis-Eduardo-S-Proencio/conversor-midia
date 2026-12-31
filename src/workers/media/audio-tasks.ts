/** Ferramentas de áudio: abrir e converter. O Editar áudio está em render-audio.ts. */
import type { Planes } from '../../core/audio/dsp'
import type { TaskContext } from '../rpc-host'
import { audioLength } from './declared'
import { encodePcm, openAudio, rateFor, readPcm, tagsOf, type AudioTarget, type OpenedAudio } from './pcm'

export interface AudioInfo {
  /** O que dá para usar, em segundos. */
  duration: number
  /** O que o arquivo anuncia, só quando falta uma parte dele. */
  declaredDuration?: number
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

export async function withAudio<T>(file: Blob, work: (opened: OpenedAudio) => Promise<T>): Promise<T> {
  const opened = await openAudio(file)
  try {
    return await work(opened)
  } finally {
    opened.input.dispose()
  }
}

/** Taxa e canais do arquivo que sai. */
export const settings = (opened: Pick<OpenedAudio, 'rate' | 'channels'>, output: AudioOutputOptions) => ({ rate: rateFor(output.target, output.rate ?? opened.rate), channels: output.mono ? 1 : opened.channels })

/** Avisa o progresso pela quantidade de som já lida. */
export async function* counted(blocks: AsyncIterable<Planes>, rate: number, total: number, context: TaskContext, from = 0, share = 1): AsyncGenerator<Planes> {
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
  withAudio(file, async (opened) => {
    const { track, rate, channels } = opened
    const length = await audioLength(file, opened)
    return { ...length, rate, channels, codec: (await track.getCodec()) ?? '', bitrate: length.duration > 0 ? (file.size * 8) / length.duration : 0 }
  })

export const convertAudio = ({ file, output }: FileInput, context: TaskContext): Promise<AudioResult> =>
  withAudio(file, async (opened) => {
    const { rate, channels } = settings(opened, output)
    return encodePcm(counted(readPcm(opened.track, { rate, channels }), rate, opened.duration, context), { ...output, rate, channels, tags: await tagsOf(opened.input) })
  })
