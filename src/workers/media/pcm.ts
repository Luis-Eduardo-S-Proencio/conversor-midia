/** Som em amostras: ler qualquer arquivo em blocos e gravar nos formatos do site. Comum ao som e ao som dos vídeos. */
import {
  ADTS,
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  BlobSource,
  BufferTarget,
  FLAC,
  Input,
  MP3,
  MP4,
  Mp3OutputFormat,
  Mp4OutputFormat,
  OGG,
  OggOutputFormat,
  Output,
  QTFF,
  Quality,
  StreamTarget,
  WAVE,
  WEBM,
  WavOutputFormat,
  canEncodeAudio,
  type AudioCodec,
  type InputAudioTrack,
  type MetadataTags,
  type OutputFormat,
  type StreamTargetChunk,
} from 'mediabunny'
import { bitrateFor, type AudioTarget } from '../../core/audio/bitrate'
import { Resampler, matchChannels, toStereo, type Planes } from '../../core/audio/dsp'
import { UserError } from '../../core/user-error'

export type { AudioTarget }

export interface AudioTargetInfo {
  codec: AudioCodec
  mimeType: string
  format: () => OutputFormat
  lossy: boolean
}

export const AUDIO_TARGETS: Record<AudioTarget, AudioTargetInfo> = {
  mp3: { codec: 'mp3', mimeType: 'audio/mpeg', format: () => new Mp3OutputFormat(), lossy: true },
  wav: { codec: 'pcm-s16', mimeType: 'audio/wav', format: () => new WavOutputFormat(), lossy: false },
  m4a: { codec: 'aac', mimeType: 'audio/mp4', format: () => new Mp4OutputFormat(), lossy: true },
  ogg: { codec: 'opus', mimeType: 'audio/ogg', format: () => new OggOutputFormat(), lossy: true },
}

const AUDIO_INPUTS = [MP3, WAVE, OGG, FLAC, ADTS, MP4, QTFF, WEBM]

const DAMAGED = 'Não foi possível ler o arquivo. Ele pode estar corrompido ou incompleto.'

export interface OpenedAudio {
  input: Input
  track: InputAudioTrack
  duration: number
  rate: number
  channels: number
}

export async function openAudio(file: Blob): Promise<OpenedAudio> {
  const input = new Input({ source: new BlobSource(file), formats: AUDIO_INPUTS })
  try {
    if ((await input.getTracks()).length === 0) throw new Error('Sem faixas')
    const track = await input.getPrimaryAudioTrack()
    if (!track) throw new UserError('Este arquivo não tem áudio.')
    if ((await track.getCodec()) === null) throw new UserError('O áudio deste arquivo usa uma compressão não suportada.')
    if (!(await track.canDecode())) throw new UserError('Este navegador não consegue ler o áudio deste arquivo. Use outro navegador, como o Chrome, o Edge ou o Safari.')
    const duration = await track.computeDuration()
    return { input, track, duration, rate: await track.getSampleRate(), channels: Math.min(2, await track.getNumberOfChannels()) }
  } catch (error) {
    input.dispose()
    if (error instanceof UserError) throw error
    if (import.meta.env.DEV) console.warn(error)
    throw new UserError(DAMAGED)
  }
}

function planesOf(sample: AudioSample, channels: number): Planes {
  // Todos os canais: num som de filme (5.1), a voz costuma estar no do centro, e não nos dois primeiros.
  const planes = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
    const plane = new Float32Array(sample.numberOfFrames)
    sample.copyTo(plane, { planeIndex, format: 'f32-planar' })
    return plane
  })
  return matchChannels(toStereo(planes), channels)
}

export interface ReadOptions {
  /** Trecho, em segundos. */
  start?: number
  end?: number
  /** Taxa e canais de saída. */
  rate: number
  channels: number
}

/** O som em blocos, já na taxa e nos canais pedidos, com buracos preenchidos por silêncio. */
export async function* readPcm(track: InputAudioTrack, { start = 0, end = Number.POSITIVE_INFINITY, rate, channels }: ReadOptions): AsyncGenerator<Planes> {
  const sink = new AudioSampleSink(track)
  const source = await track.getSampleRate()
  const resampler = new Resampler(channels, source, rate)
  let position = Math.round(start * source)
  const finish = Number.isFinite(end) ? Math.round(end * source) : Number.POSITIVE_INFINITY
  for await (const sample of sink.samples(start, Number.isFinite(end) ? end : undefined)) {
    let planes = planesOf(sample, channels)
    let from = Math.round(sample.timestamp * source)
    sample.close()
    const length = planes[0]?.length ?? 0
    // O que vem antes do começo pedido sai; um buraco vira silêncio (no máximo 10 s por vez).
    if (from < position) {
      planes = planes.map((plane) => plane.slice(Math.min(length, position - from)))
      from = position
    } else if (from > position) {
      const gap = Math.min(from - position, source * 10)
      yield resampler.push(Array.from({ length: channels }, () => new Float32Array(gap)))
      position = from
    }
    if (position + (planes[0]?.length ?? 0) > finish) planes = planes.map((plane) => plane.slice(0, Math.max(0, finish - position)))
    const count = planes[0]?.length ?? 0
    if (count === 0) continue
    position += count
    const out = resampler.push(planes)
    if ((out[0]?.length ?? 0) > 0) yield out
    if (position >= finish) break
  }
  const rest = resampler.push(Array.from({ length: channels }, () => new Float32Array(0)), true)
  if ((rest[0]?.length ?? 0) > 0) yield rest
}

export async function readAllPcm(track: InputAudioTrack, options: ReadOptions): Promise<Planes> {
  const parts: Planes[] = []
  for await (const planes of readPcm(track, options)) parts.push(planes)
  return Array.from({ length: options.channels }, (_, channel) => {
    const out = new Float32Array(parts.reduce((sum, part) => sum + (part[channel]?.length ?? 0), 0))
    let at = 0
    for (const part of parts) {
      const plane = part[channel]
      if (!plane) continue
      out.set(plane, at)
      at += plane.length
    }
    return out
  })
}

/** Taxa de amostragem que o formato aceita. */
export function rateFor(target: AudioTarget, rate: number): number {
  if (target === 'ogg') return 48_000
  if (target === 'wav') return rate
  return rate === 44_100 || rate === 48_000 ? rate : rate >= 48_000 ? 48_000 : rate > 32_000 ? 44_100 : target === 'mp3' && (rate === 32_000 || rate === 24_000 || rate === 22_050 || rate === 16_000) ? rate : 44_100
}

export async function ensureEncoder(target: AudioTarget): Promise<void> {
  if (target === 'mp3' && !(await canEncodeAudio('mp3'))) {
    const { registerMp3Encoder } = await import('@mediabunny/mp3-encoder')
    registerMp3Encoder()
  }
  const { codec } = AUDIO_TARGETS[target]
  if (target !== 'wav' && !(await canEncodeAudio(codec, { numberOfChannels: 2, sampleRate: 48_000 }))) {
    throw new UserError(target === 'm4a' ? 'Este navegador não gera M4A (AAC). Escolha MP3 ou WAV.' : 'Este navegador não gera esse formato de áudio. Escolha MP3 ou WAV.')
  }
}

/** Grava blocos de som em sequência numa faixa, contando o tempo pelas amostras. */
export class PcmWriter {
  private readonly source: AudioSampleSource
  private readonly rate: number
  private written = 0

  constructor(source: AudioSampleSource, rate: number, startAt = 0) {
    this.source = source
    this.rate = rate
    this.written = Math.round(startAt * rate)
  }

  get seconds(): number {
    return this.written / this.rate
  }

  async write(planes: Planes): Promise<void> {
    const length = planes[0]?.length ?? 0
    if (length === 0) return
    const data = new Float32Array(length * planes.length)
    for (const [channel, plane] of planes.entries()) data.set(plane, channel * length)
    const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: planes.length, sampleRate: this.rate, timestamp: this.written / this.rate })
    this.written += length
    await this.source.add(sample)
    sample.close()
  }

  async silence(seconds: number, channels: number): Promise<void> {
    let left = Math.round(seconds * this.rate)
    while (left > 0) {
      const count = Math.min(left, this.rate)
      await this.write(Array.from({ length: channels }, () => new Float32Array(count)))
      left -= count
    }
  }
}

/** Tamanho de cada pedaço do arquivo gravado aos poucos. */
const PART_BYTES = 4 * 1024 * 1024

/**
 * Destino que guarda o arquivo em pedaços de Blob, que o navegador pode tirar da memória (o WAV de uma hora tem
 * quase 700 MB). O cabeçalho, corrigido no fim, é remendado por cima.
 */
function partsTarget() {
  const parts: Blob[] = []
  const patches: Array<{ position: number; data: Uint8Array<ArrayBuffer> }> = []
  let saved = 0
  let current = new Uint8Array(PART_BYTES)
  let filled = 0
  const flush = () => {
    if (filled === 0) return
    parts.push(new Blob([current.slice(0, filled)]))
    saved += filled
    filled = 0
  }
  const append = (data: Uint8Array) => {
    for (let at = 0; at < data.byteLength; ) {
      const count = Math.min(data.byteLength - at, PART_BYTES - filled)
      current.set(data.subarray(at, at + count), filled)
      filled += count
      at += count
      if (filled === PART_BYTES) flush()
    }
  }
  const writable = new WritableStream<StreamTargetChunk>({
    write({ data, position }) {
      const end = saved + filled
      if (position > end) append(new Uint8Array(position - end))
      const overlap = Math.max(0, Math.min(data.byteLength, saved + filled - position))
      if (overlap > 0) {
        const inCurrent = position - saved
        if (inCurrent >= 0) current.set(data.subarray(0, overlap), inCurrent)
        else patches.push({ position, data: data.slice(0, overlap) })
      }
      append(data.subarray(overlap))
    },
  })
  return {
    target: new StreamTarget(writable),
    blob(type: string): Blob {
      flush()
      current = new Uint8Array(0)
      return patches.reduce((blob, { position, data }) => new Blob([blob.slice(0, position), data, blob.slice(position + data.byteLength)], { type }), new Blob(parts, { type }))
    },
  }
}

export interface EncodeOptions {
  target: AudioTarget
  bitrate: number
  rate: number
  channels: number
  tags?: MetadataTags
}

/** Título, artista, álbum, capa e o resto que identifica a música, para o arquivo novo. Os dados sem nome conhecido (`raw`) ficam de fora. */
export async function tagsOf(input: Input): Promise<MetadataTags> {
  try {
    const { raw: _raw, creationTime: _creationTime, ...tags } = await input.getMetadataTags()
    return tags
  } catch (error) {
    // Etiqueta estragada não impede de converter o som.
    if (import.meta.env.DEV) console.warn(error)
    return {}
  }
}

/** Arquivo de som a partir de blocos de amostras. */
export async function encodePcm(blocks: AsyncIterable<Planes>, { target, bitrate, rate, channels, tags = {} }: EncodeOptions): Promise<{ blob: Blob; duration: number }> {
  await ensureEncoder(target)
  const info = AUDIO_TARGETS[target]
  // Os comprimidos cabem na memória e o M4A fica com o índice no começo, para tocar antes de baixar tudo.
  const parts = info.lossy ? null : partsTarget()
  const output = new Output({ format: info.format(), target: parts?.target ?? new BufferTarget() })
  const source = new AudioSampleSource({ codec: info.codec, ...(info.lossy && { quality: new Quality({ bitrate: bitrateFor(target, bitrate) }) }) })
  output.addAudioTrack(source)
  output.setMetadataTags(tags)
  await output.start()
  const writer = new PcmWriter(source, rate)
  for await (const planes of blocks) await writer.write(matchChannels(planes, channels))
  if (writer.seconds === 0) throw new UserError('O resultado ficaria vazio. Altere as opções.')
  source.close()
  await output.finalize()
  if (parts) return { blob: parts.blob(info.mimeType), duration: writer.seconds }
  const { buffer } = output.target as BufferTarget
  if (!buffer) throw new Error('Sem resultado')
  return { blob: new Blob([buffer], { type: info.mimeType }), duration: writer.seconds }
}
