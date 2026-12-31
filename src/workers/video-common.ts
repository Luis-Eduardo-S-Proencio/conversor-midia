/**
 * Partes comuns do Worker de vídeo (video.worker.ts) e da gravação do Editar vídeo (video-render.ts): abrir o vídeo,
 * os erros com código estável, o progresso, a conversão do Mediabunny e as opções para refazer o vídeo.
 */
import {
  BlobSource,
  BufferTarget,
  Conversion,
  EncodedPacketSink,
  Input,
  MATROSKA,
  MP4,
  MkvOutputFormat,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  QTFF,
  Quality,
  WEBM,
  WebMOutputFormat,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type ConversionAudioOptions,
  type ConversionVideoOptions,
  type DiscardedTrack,
  type InputAudioTrack,
  type InputFormat,
  type InputVideoTrack,
  type OutputFormat,
  type VideoCodec,
} from 'mediabunny'
import type { Dimensions } from '../core/image/resize'
import { encodableSize } from '../core/video/crop'
import { VIDEO_FORMATS, type VideoFormat } from '../core/video/formats'
import { isMatroskaCutShort } from '../core/video/matroska-size'
import type { VideoErrorCode } from '../core/video/messages'
import { cappedVideoBitrate } from '../core/video/sizing'
import { isDecodeError } from './decode-errors'
import { withEncoderRate } from './encoder-rate'

export class JobError extends Error {
  readonly code: VideoErrorCode

  constructor(code: VideoErrorCode) {
    super(code)
    this.code = code
  }
}

/** O MKV só abre nas ferramentas que o aceitam: as outras o recusam antes, pela assinatura. */
const INPUT_FORMATS: InputFormat[] = [MP4, QTFF, WEBM, MATROSKA]

/** Codecs para recodificar, em ordem de preferência. MP4, MOV e MKV saem só em H.264, que toca em todo lugar. */
export const TRANSCODE_CODECS: Record<VideoFormat, VideoCodec[]> = {
  mp4: ['avc'],
  mov: ['avc'],
  webm: ['vp9', 'vp8', 'av1'],
  mkv: ['avc'],
}

/**
 * Som recodificado (remover partes, corte exato de WEBM, converter): AAC no MP4, no MOV e no MKV, para tocar em
 * todo lugar, inclusive nos aparelhos da Apple; Opus (ou Vorbis) no WEBM.
 */
export const AUDIO_CODECS: Record<VideoFormat, AudioCodec[]> = {
  mp4: ['aac'],
  mov: ['aac'],
  webm: ['opus', 'vorbis'],
  mkv: ['aac'],
}

/** Configuração de referência para saber se o navegador gera um codec de som. */
export const STEREO_48K = { numberOfChannels: 2, sampleRate: 48_000 }

export const QUALITY = new Quality('high')

/** Pacotes de som lidos para medir a taxa média (cerca de 4 s de AAC). */
const AUDIO_STATS_PACKETS = 200

/** Diferença (em segundos) até a qual o início do corte conta como o próprio quadro-chave. */
const KEY_FRAME_TOLERANCE = 0.001

export type ProgressReporter = (value: number) => void

export interface OpenedVideo {
  input: Input
  format: VideoFormat
  video: InputVideoTrack
  audio: InputAudioTrack | null
  extraTracks: boolean
  file: Blob
}

function formatOf(format: InputFormat): VideoFormat {
  if (format === QTFF) return 'mov'
  if (format === WEBM) return 'webm'
  if (format === MATROSKA) return 'mkv'
  return 'mp4'
}

/** Falta de memória aparece como RangeError no Chromium e como InternalError no Firefox. */
function isMemoryError(error: unknown): boolean {
  return error instanceof Error && (error instanceof RangeError || error.name === 'InternalError') && /alloc|memory/i.test(error.message)
}

/** Erro do Mediabunny ou do navegador vira um código estável; o detalhe técnico fica no console de desenvolvimento. */
export function toJobError(error: unknown, fallback: VideoErrorCode): JobError {
  if (error instanceof JobError) return error
  if (import.meta.env.DEV) console.error(error)
  if (fallback === 'unexpected' && isDecodeError(error)) return new JobError('damaged')
  return new JobError(isMemoryError(error) ? 'memory' : fallback)
}

/** Leitura do arquivo antes de processar: falha aqui é arquivo ilegível (corrompido ou incompleto). */
export async function reading<T>(task: Promise<T>): Promise<T> {
  try {
    return await task
  } catch (error) {
    throw toJobError(error, 'read-failed')
  }
}

/**
 * Abre o vídeo e escolhe as faixas principais (uma de vídeo e, se houver, uma de áudio). Faixas
 * extras, como uma segunda língua, ficam de fora; a interface avisa quando existem.
 */
export async function openVideo(file: Blob): Promise<OpenedVideo> {
  const input = new Input({ source: new BlobSource(file), formats: INPUT_FORMATS })
  try {
    const format = formatOf(await input.getFormat())
    // Sem faixa nenhuma, o índice do arquivo falta ou está danificado (ex.: arquivo incompleto).
    if ((await input.getTracks()).length === 0) throw new JobError('read-failed')
    const videoTracks = await input.getVideoTracks()
    const audioTracks = await input.getAudioTracks()
    const video = await input.getPrimaryVideoTrack()
    if (!video) throw new JobError('no-video')
    if ((await video.getCodec()) === null) throw new JobError('codec-unsupported')
    const audio = await input.getPrimaryAudioTrack({ filter: async (track) => (await track.getCodec()) !== null })
    // Áudio que não dá para ler nem copiar: melhor recusar do que entregar o vídeo mudo sem avisar.
    if (audioTracks.length > 0 && !audio) throw new JobError('codec-unsupported')
    return { input, format, video, audio, extraTracks: videoTracks.length > 1 || audioTracks.length > 1, file }
  } catch (error) {
    input.dispose()
    throw toJobError(error, 'read-failed')
  }
}

export const selectedTracks = ({ video, audio }: OpenedVideo) => (audio ? [video, audio] : [video])

/** Precisão da busca pelo fim do que dá para ler, em segundos: menos que um quadro. */
const END_PRECISION = 0.005
/** Diferença a partir da qual o arquivo conta como incompleto (menos que isso é só o arredondamento do fim). */
const MISSING_SECONDS = 0.25

/**
 * Até onde uma faixa pode ser lida. O índice do MP4 e do MOV fica no começo do arquivo e cita também o que não chegou:
 * num envio que parou no meio, ele promete os 10 s, e os bytes acabam nos 4. Os outros formatos não têm esse índice.
 */
async function playableEnd(track: InputVideoTrack | InputAudioTrack): Promise<number> {
  const sink = new EncodedPacketSink(track)
  const end = await track.computeDuration()
  if (await sink.getPacket(Infinity)) return end
  let low = await track.getFirstTimestamp()
  let last = await sink.getPacket(low)
  for (let high = end; last && high - low > END_PRECISION; ) {
    const middle = (low + high) / 2
    const packet = await sink.getPacket(middle)
    if (packet) [low, last] = [middle, packet]
    else high = middle
  }
  return last ? last.timestamp + last.duration : 0
}

/** Duração do que dá para ler, em segundos: a do vídeo inteiro ou, num arquivo incompleto, até onde ele vai. */
export async function playableDuration(opened: OpenedVideo): Promise<number> {
  return Math.max(...(await Promise.all(selectedTracks(opened).map(playableEnd))))
}

/** Começo do arquivo lido para saber se um WEBM ou MKV está inteiro. */
const HEAD_BYTES = 1024

/** A duração que o cabeçalho anuncia, só quando o arquivo está incompleto (`playable`: a que dá para ler). */
export async function declaredDuration(opened: OpenedVideo, playable: number): Promise<number | undefined> {
  const { input, file } = opened
  const matroska = opened.format === 'webm' || opened.format === 'mkv'
  if (matroska && !isMatroskaCutShort(new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer()), file.size)) return undefined
  const declared = matroska ? await input.getDurationFromMetadata() : await input.computeDuration(selectedTracks(opened))
  return declared !== null && declared - playable > MISSING_SECONDS ? declared : undefined
}

/** Quadros lidos para medir os quadros por segundo (4 s a 30 qps): basta para a média, sem ler o vídeo inteiro. */
const FRAME_RATE_PACKETS = 120

/** Quadros por segundo do original, com duas casas: mostrado no Comprimir › Avançado e dito ao codificador. */
export async function frameRateOf(video: InputVideoTrack): Promise<number> {
  const { averagePacketRate } = await video.computePacketStats(FRAME_RATE_PACKETS)
  return Math.round(averagePacketRate * 100) / 100
}

/**
 * Medidas do quadro como ele aparece: pixels quadrados (proporção de pixel aplicada) e rotação aplicada.
 * É o mesmo espaço em que o Mediabunny aplica o recorte.
 */
export async function displaySize(video: InputVideoTrack): Promise<Dimensions> {
  const width = await video.getSquarePixelWidth()
  const height = await video.getSquarePixelHeight()
  return (await video.getRotation()) % 180 === 0 ? { width, height } : { width: height, height: width }
}

export function outputFormatFor(format: VideoFormat) {
  if (format === 'mov') return new MovOutputFormat()
  if (format === 'webm') return new WebMOutputFormat()
  if (format === 'mkv') return new MkvOutputFormat()
  return new Mp4OutputFormat()
}

/** Faixa descartada pelo Mediabunny vira erro: o vídeo nunca sai sem som ou sem imagem em silêncio. */
export function discardError(discarded: readonly DiscardedTrack[]): JobError | null {
  const problem = discarded.find((item) => item.reason !== 'discarded_by_user')
  if (!problem) return null
  switch (problem.reason) {
    case 'unknown_source_codec':
      return new JobError('codec-unsupported')
    case 'undecodable_source_codec':
      return new JobError('decode-unsupported')
    case 'no_encodable_target_codec':
      return new JobError('encode-unsupported')
    default:
      return new JobError('unexpected')
  }
}

/** Intervalo entre avisos de progresso, como nos outros Workers: num vídeo curto, seriam cem em um segundo. */
const PROGRESS_INTERVAL_MS = 100

/** Avisa o progresso só quando muda o ponto percentual, sem inundar a thread principal de mensagens. O fim sempre passa. */
export function throttled(report: ProgressReporter): ProgressReporter {
  let last = -1
  let reported = -Infinity
  return (value) => {
    const percent = Math.floor(Math.min(1, Math.max(0, value)) * 100)
    const now = performance.now()
    if (percent === last || (percent < 100 && now - reported < PROGRESS_INTERVAL_MS)) return
    last = percent
    reported = now
    report(percent / 100)
  }
}

export interface ConvertOptions {
  trim?: { start: number; end: number }
  video: ConversionVideoOptions
  /** Sem opções, o som é copiado quando possível. */
  audio?: ConversionAudioOptions
  /** Tipo do arquivo gerado; sem ele, o mesmo formato do vídeo original. */
  container?: { format: OutputFormat; mimeType: string }
  /**
   * Só copiar, como foi prometido na tela: faixa que o Mediabunny teria de refazer vira erro, em vez de
   * ser refeita em silêncio. Mantém também o início do som como no original (o Opus começa alguns
   * milissegundos antes do zero, e sem isto o Mediabunny preferiria refazê-lo).
   */
  copyOnly?: boolean
  /** O mesmo, só para o som: a imagem é refeita, e o som, copiado como está. */
  copyAudio?: boolean
}

/** Gera o arquivo (por padrão, o vídeo no mesmo formato do original), sem metadados (localização, data, aparelho). */
export async function convert(opened: OpenedVideo, options: ConvertOptions, onProgress: ProgressReporter): Promise<Blob> {
  const { input, format, video, audio } = opened
  const container = options.container ?? { format: outputFormatFor(format), mimeType: VIDEO_FORMATS[format].mimeType }
  const output = new Output({ format: container.format, target: new BufferTarget() })
  const shared = { input, output, trim: options.trim, showWarnings: false }
  const videoOf = (track: InputVideoTrack) => (track.id === video.id ? options.video : { discard: true })
  const audioOf = (track: InputAudioTrack) => (audio && track.id === audio.id ? (options.audio ?? {}) : { discard: true })
  const forced = { mode: 'forced' as const }
  // Copiar à força vale para a conversão inteira: com a imagem refeita, o som vai numa segunda, para o mesmo arquivo.
  const apart = options.copyAudio === true && audio !== null
  let conversions: Conversion[]
  try {
    conversions = apart
      ? [
          await Conversion.init({ ...shared, composable: true, video: videoOf, audio: { discard: true } }),
          await Conversion.init({ ...shared, composable: true, copy: forced, video: { discard: true }, audio: audioOf }),
        ]
      : [await Conversion.init({ ...shared, ...(options.copyOnly && { copy: forced }), video: videoOf, audio: audioOf, tags: {} })]
  } catch (error) {
    throw toJobError(error, 'read-failed')
  }
  const discarded = discardError(conversions.flatMap((conversion) => conversion.discardedTracks))
  if (discarded) throw discarded
  if (!conversions.every((conversion) => conversion.isValid)) throw new JobError('unexpected')

  const [main] = conversions
  if (main) main.onProgress = throttled(onProgress)
  try {
    await withEncoderRate(options.video.frameRate ?? (await frameRateOf(video)), async () => {
      if (!apart) return main?.execute()
      await output.start()
      await Promise.all(conversions.map((conversion) => conversion.execute()))
      await output.finalize()
    })
  } catch (error) {
    throw toJobError(error, 'unexpected')
  }
  const { buffer } = output.target
  if (!buffer) throw new JobError('unexpected')
  return new Blob([buffer], { type: container.mimeType })
}

export interface TranscodeRequest {
  /** Novas medidas (pares) do quadro inteiro, ao comprimir. */
  size?: Dimensions
  /** Taxa do vídeo em bits por segundo; sem ela, qualidade alta, limitada à do original (`qualityBitrate`). */
  bitrate?: number
  /** Formato do arquivo gerado, ao converter; sem ele, o do original. */
  target?: VideoFormat
  /** Quadros por segundo do resultado (Comprimir › Avançado); sem ele, os do original. */
  frameRate?: number
}

/**
 * Taxa do vídeo refeito quando a ferramenta não pede uma (corte exato, Editar vídeo): qualidade
 * alta para o quadro final, mas nunca acima do que o original tem. Sem isso, o navegador refaria um vídeo
 * já comprimido (ex.: do WhatsApp) com qualidade constante alta, e um trecho sairia maior que o vídeo inteiro.
 */
export async function qualityBitrate(opened: OpenedVideo, target: Dimensions, format: VideoFormat): Promise<number> {
  const { video, audio, file } = opened
  const source = {
    original: await displaySize(video),
    originalBytes: file.size,
    duration: await playableDuration(opened),
    audioBitrate: audio ? await audioBitrate(audio) : null,
    codec: (await video.getCodec()) ?? undefined,
  }
  return cappedVideoBitrate(source, target, format)
}

/**
 * Opções para recodificar o vídeo. Sem recorte nem medidas novas, medidas ímpares perdem 1 px
 * (H.264 exige pares).
 */
export async function transcodeOptions(opened: OpenedVideo, { size, bitrate, target: format = opened.format, frameRate }: TranscodeRequest = {}): Promise<ConversionVideoOptions> {
  const { video } = opened
  const full = await displaySize(video)
  const even = encodableSize(full)
  const crop = size ? undefined : (even.width === full.width && even.height === full.height ? undefined : { x: 0, y: 0, ...even })
  const target = size ?? crop ?? full
  if (!(await video.canDecode())) throw new JobError('decode-unsupported')
  const quality = new Quality({ bitrate: bitrate ?? (await qualityBitrate(opened, target, format)) })
  const codec = await getFirstEncodableVideoCodec(TRANSCODE_CODECS[format], { width: target.width, height: target.height, quality })
  if (!codec) throw new JobError('encode-unsupported')
  return {
    forceTranscode: true,
    codec,
    quality,
    ...(crop && { crop: { left: crop.x, top: crop.y, width: crop.width, height: crop.height } }),
    ...(size && { width: size.width, height: size.height, fit: 'fill' as const }),
    ...(frameRate !== undefined && { frameRate }),
  }
}

/**
 * Início do corte em que o vídeo pode ser copiado sem recodificar: o começo do vídeo (corte só no fim)
 * ou um quadro-chave. `null` quando o início cai no meio de um grupo de quadros.
 */
export async function copyableStart(video: InputVideoTrack, start: number): Promise<number | null> {
  const first = await video.getFirstTimestamp()
  if (start <= first + KEY_FRAME_TOLERANCE) return Math.min(start, first)
  const key = await new EncodedPacketSink(video).getKeyPacket(start, { verifyKeyPackets: true })
  return key && start - key.timestamp < KEY_FRAME_TOLERANCE ? key.timestamp : null
}

/** Taxa média do som, medida nos primeiros pacotes (alguns segundos bastam: o som tem taxa quase constante). */
export async function audioBitrate(audio: InputAudioTrack): Promise<number | null> {
  const { averageBitrate } = await audio.computePacketStats(AUDIO_STATS_PACKETS)
  return Number.isFinite(averageBitrate) && averageBitrate > 0 ? Math.round(averageBitrate) : null
}
