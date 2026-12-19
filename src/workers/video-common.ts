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
import type { VideoErrorCode } from '../core/video/messages'
import { cappedVideoBitrate } from '../core/video/sizing'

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
  /** Tamanho do arquivo, em bytes: com a duração, dá a taxa do original. */
  bytes: number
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
    return { input, format, video, audio, extraTracks: videoTracks.length > 1 || audioTracks.length > 1, bytes: file.size }
  } catch (error) {
    input.dispose()
    throw toJobError(error, 'read-failed')
  }
}

export const selectedTracks = ({ video, audio }: OpenedVideo) => (audio ? [video, audio] : [video])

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
}

/** Gera o arquivo (por padrão, o vídeo no mesmo formato do original), sem metadados (localização, data, aparelho). */
export async function convert(opened: OpenedVideo, options: ConvertOptions, onProgress: ProgressReporter): Promise<Blob> {
  const { input, format, video, audio } = opened
  const container = options.container ?? { format: outputFormatFor(format), mimeType: VIDEO_FORMATS[format].mimeType }
  const output = new Output({ format: container.format, target: new BufferTarget() })
  let conversion: Conversion
  try {
    conversion = await Conversion.init({
      input,
      output,
      trim: options.trim,
      ...(options.copyOnly && { copy: { mode: 'forced' as const } }),
      video: (track) => (track.id === video.id ? options.video : { discard: true }),
      audio: (track) => (audio && track.id === audio.id ? (options.audio ?? {}) : { discard: true }),
      tags: {},
      showWarnings: false,
    })
  } catch (error) {
    throw toJobError(error, 'read-failed')
  }
  const discarded = discardError(conversion.discardedTracks)
  if (discarded) throw discarded
  if (!conversion.isValid) throw new JobError('unexpected')

  conversion.onProgress = throttled(onProgress)
  try {
    await conversion.execute()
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
  const { input, video, audio, bytes } = opened
  const source = {
    original: await displaySize(video),
    originalBytes: bytes,
    duration: await input.computeDuration(selectedTracks(opened)),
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
