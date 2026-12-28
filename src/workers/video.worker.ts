/**
 * Worker de vídeo: abre (MP4, MOV, WEBM e MKV), grava o Editar vídeo e tira quadros dele (video-render.ts), comprime e
 * converte vídeos, extrai o som, cria GIFs e miniaturas, com o Mediabunny (WebCodecs), fora da thread principal. O arquivo é lido aos pedaços e o resultado é montado na memória do Worker;
 * nada sai do aparelho. Cada pedido recebe exatamente uma resposta, de sucesso ou com um código de erro estável.
 */
import {
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Mp3OutputFormat,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  canEncodeAudio,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type ConversionAudioOptions,
  type InputAudioTrack,
  type InputVideoTrack,
  type OutputFormat,
  type VideoCodec,
} from 'mediabunny'
import { GIF_END, GIF_MAX_COLORS, GifFrameEncoder, gifHeader } from '../core/image/encode/gif'
import { ColorHistogram, buildPalette } from '../core/image/encode/quantize'
import { AUDIO_FORMATS, REENCODED_AUDIO_BITRATE, copyableAudioFormat, type AudioFormat } from '../core/video/audio'
import { COMPRESS_FRAME_RATES, compressedVideoBitrate } from '../core/video/compress'
import { VIDEO_MODES, convertActions } from '../core/video/convert'
import { encodableSize } from '../core/video/crop'
import { VIDEO_FORMATS, type VideoFormat } from '../core/video/formats'
import type { Dimensions } from '../core/image/resize'
import { GIF_FRAME_RATES, MAX_GIF_SECONDS, gifDelays, gifFrameTimes, gifPaletteTimes } from '../core/video/gif'
import { TIME_TOLERANCE } from '../core/video/trim'
import {
  AUDIO_CODECS,
  JobError,
  QUALITY,
  STEREO_48K,
  TRANSCODE_CODECS,
  audioBitrate,
  convert,
  displaySize,
  openVideo,
  outputFormatFor,
  reading,
  selectedTracks,
  throttled,
  toJobError,
  transcodeOptions,
  type OpenedVideo,
  type ProgressReporter,
} from './video-common'
import { frames, render, reversePreview } from './video-render'
import type {
  CompressJob,
  CompressOutput,
  ConvertJob,
  ConvertOutput,
  ExtractAudioJob,
  ExtractAudioOutput,
  GifJob,
  GifOutput,
  InspectJob,
  InspectOutput,
  ThumbnailsJob,
  ThumbnailsOutput,
  VideoJob,
  VideoJobOutput,
  VideoWorkerRequest,
  VideoWorkerResponse,
} from './video-protocol'

/* Clipes de teste para saber se o codificador respeita a taxa: meio segundo, pequeno, com textura. */
const PROBE_SIZE = { width: 320, height: 240 }
const PROBE_FPS = 30
const PROBE_FRAMES = 15
const PROBE_BLOCK = 16
const PROBE_LOW_BITRATE = 150_000
const PROBE_HIGH_BITRATE = 1_500_000
/** O clipe na taxa baixa precisa sair com menos de 60% do tamanho do outro. */
const PROBE_MAX_RATIO = 0.6

/** Bytes de um clipe de teste curto, com textura, codificado na taxa pedida. */
async function probeClipBytes(codec: VideoCodec, bitrate: number): Promise<number> {
  const canvas = new OffscreenCanvas(PROBE_SIZE.width, PROBE_SIZE.height)
  const context = canvas.getContext('2d')
  if (!context) return 0
  const output = new Output({ format: codec === 'avc' ? new Mp4OutputFormat() : new WebMOutputFormat(), target: new BufferTarget() })
  const source = new CanvasSource(canvas, { codec, quality: new Quality({ bitrate }) })
  output.addVideoTrack(source, { frameRate: PROBE_FPS })
  await output.start()
  // A mesma textura nas duas taxas: só a taxa muda o tamanho.
  let seed = 1
  const shade = () => {
    seed = (seed * 16807) % 2147483647
    return seed % 256
  }
  for (let frame = 0; frame < PROBE_FRAMES; frame += 1) {
    for (let y = 0; y < PROBE_SIZE.height; y += PROBE_BLOCK) {
      for (let x = 0; x < PROBE_SIZE.width; x += PROBE_BLOCK) {
        const value = shade()
        context.fillStyle = `rgb(${value}, ${255 - value}, ${(value * 7) % 256})`
        context.fillRect(x, y, PROBE_BLOCK, PROBE_BLOCK)
      }
    }
    await source.add(frame / PROBE_FPS, 1 / PROBE_FPS)
  }
  source.close()
  await output.finalize()
  return output.target.buffer?.byteLength ?? 0
}

const sizeControl = new Map<VideoCodec, Promise<boolean>>()

/**
 * O codificador respeita a taxa pedida? Dois clipes de teste minúsculos, numa taxa baixa e numa alta:
 * se o baixo não sair bem menor, o navegador ignora a taxa (como o H.264 do Firefox do Playwright).
 * O resultado fica guardado por codec enquanto o Worker existir.
 */
function controlsSize(codec: VideoCodec): Promise<boolean> {
  let check = sizeControl.get(codec)
  if (!check) {
    check = (async () => {
      try {
        const low = await probeClipBytes(codec, PROBE_LOW_BITRATE)
        const high = await probeClipBytes(codec, PROBE_HIGH_BITRATE)
        return low > 0 && low < high * PROBE_MAX_RATIO
      } catch (error) {
        if (import.meta.env.DEV) console.error(error)
        return false // sem conseguir conferir, melhor não prometer compressão
      }
    })()
    sizeControl.set(codec, check)
  }
  return check
}

/** Trecho gravado para medir o piso da taxa, em segundos. */
const SAMPLE_SECONDS = 1
/** Só vale medir quando o original gasta muito mais que o normal por ponto (bits por segundo e por pixel). */
const DENSE_BITS_PER_PIXEL = 6
/** O trecho começa com um quadro inteiro, que pesa: só passar do dobro da taxa pedida conta como piso. */
const FLOOR_RATIO = 2

/**
 * O codificador chega à taxa pedida neste vídeo? Granulado e ruído não comprimem: sem medir, a tela prometia 90% a
 * menos e entregava o original. Grava um segundo do meio na taxa do nível Forte; `undefined` quando ele chega perto.
 */
async function leastVideoBitrate(opened: OpenedVideo, size: Dimensions, duration: number, sourceBitrate: number): Promise<number | undefined> {
  if (sourceBitrate < DENSE_BITS_PER_PIXEL * size.width * size.height) return undefined
  try {
    const bitrate = compressedVideoBitrate(size, 'strong', opened.format)
    const seconds = Math.min(SAMPLE_SECONDS, duration)
    const start = (duration - seconds) / 2
    const sample = await convert(opened, { trim: { start, end: start + seconds }, video: await transcodeOptions(opened, { size, bitrate }), audio: { discard: true } }, () => {})
    const reached = Math.round((sample.size * 8) / seconds)
    return reached > bitrate * FLOOR_RATIO ? reached : undefined
  } catch (error) {
    if (import.meta.env.DEV) console.error(error)
    return undefined // sem a medida, vale a estimativa comum
  }
}

/** Quadros lidos para medir os quadros por segundo (4 s a 30 qps): basta para a média, sem ler o vídeo inteiro. */
const FRAME_RATE_PACKETS = 120

/** Quadros por segundo do original, com duas casas: mostrado no Comprimir › Avançado. */
async function frameRateOf(video: InputVideoTrack): Promise<number> {
  const { averagePacketRate } = await video.computePacketStats(FRAME_RATE_PACKETS)
  return Math.round(averagePacketRate * 100) / 100
}

async function inspect(job: InspectJob): Promise<InspectOutput> {
  const opened = await openVideo(job.file)
  try {
    const { input, format, video, audio, extraTracks } = opened
    const duration = await input.computeDuration(selectedTracks(opened))
    if (!(duration > 0)) throw new JobError('read-failed')
    const { width, height } = await displaySize(video)
    const even = encodableSize({ width, height })
    const canDecodeVideo = await video.canDecode()
    const canDecodeAudio = audio !== null && (await audio.canDecode())
    const encodable = async (target: VideoFormat) => ({
      video: canDecodeVideo && (await getFirstEncodableVideoCodec(TRANSCODE_CODECS[target], { ...even, quality: QUALITY })) !== null,
      audio: canDecodeAudio && (await getFirstEncodableAudioCodec(AUDIO_CODECS[target], STEREO_48K)) !== null,
    })
    // MP4, MOV e MKV refazem nos mesmos codecs (H.264 e AAC).
    const isobmff = await encodable('mp4')
    const reencodable = { mp4: isobmff, mov: isobmff, webm: await encodable('webm'), mkv: isobmff }
    const canTranscodeVideo = reencodable[format].video
    // Recodificam o som: remover partes (emendas) e o corte exato de WEBM (o formato não começa antes do zero).
    const canTranscodeAudio = !audio || reencodable[format].audio
    const probeCodec = job.checkSizeControl && canTranscodeVideo ? await getFirstEncodableVideoCodec(TRANSCODE_CODECS[format], PROBE_SIZE) : null
    const sized = probeCodec !== null && (await controlsSize(probeCodec))
    return {
      kind: 'inspect',
      info: {
        format,
        duration,
        width,
        height,
        frameRate: await frameRateOf(video),
        codec: (await video.getCodec()) ?? '',
        hasAudio: audio !== null,
        audioBitrate: audio ? await audioBitrate(audio) : null,
        canTranscodeVideo,
        canDecodeVideo,
        canTranscodeAudio,
        audioCodec: audio ? await audio.getCodec() : null,
        canDecodeAudio,
        canEncodeAac: isobmff.audio,
        canEncodeSound: (await getFirstEncodableAudioCodec(AUDIO_CODECS[format], STEREO_48K)) !== null,
        // O MP3 vem do codificador próprio, em WebAssembly (desligado, por exemplo, no Modo de Isolamento do iPhone).
        canEncodeMp3: canDecodeAudio && typeof WebAssembly === 'object',
        rotated: (await video.getRotation()) !== 0,
        reencodable,
        extraTracks,
        ...(job.checkSizeControl && { controlsSize: sized, ...(sized && { minVideoBitrate: await leastVideoBitrate(opened, even, duration, (job.file.size * 8) / duration) }) }),
      },
    }
  } catch (error) {
    throw toJobError(error, 'read-failed')
  } finally {
    opened.input.dispose()
  }
}

async function compress(job: CompressJob, onProgress: ProgressReporter): Promise<CompressOutput> {
  const opened = await openVideo(job.file)
  try {
    const full = await reading(displaySize(opened.video))
    const { width, height, bitrate, frameRate } = job
    // Lados pares podem passar 1 px do original (ex.: 1081 vira 1082); nunca mais que isso.
    const valid =
      [width, height, bitrate].every(Number.isInteger) &&
      (frameRate === undefined || COMPRESS_FRAME_RATES.includes(frameRate)) &&
      width >= 2 &&
      height >= 2 &&
      width % 2 === 0 &&
      height % 2 === 0 &&
      width <= full.width + 1 &&
      height <= full.height + 1 &&
      bitrate > 0
    if (!valid) throw new JobError('unexpected')
    const video = await reading(transcodeOptions(opened, { size: { width, height }, bitrate, frameRate }))
    const blob = await convert(opened, { video }, onProgress)
    return { kind: 'compress', blob }
  } finally {
    opened.input.dispose()
  }
}

let mp3Encoder: Promise<void> | null = null

/**
 * O codificador de MP3 (LAME em WebAssembly, cerca de 120 KB) só carrega quando alguém pede MP3: os
 * navegadores não geram MP3 pelo WebCodecs. Ele roda num Worker próprio, criado a partir de `blob:`
 * (a CSP permite `worker-src blob:` e `'wasm-unsafe-eval'` por causa dele).
 */
function loadMp3Encoder(): Promise<void> {
  mp3Encoder ??= (async () => {
    if (await canEncodeAudio('mp3')) return // um navegador que passe a gerar MP3 usa o próprio
    const { registerMp3Encoder } = await import('@mediabunny/mp3-encoder')
    registerMp3Encoder()
  })().catch((error: unknown) => {
    mp3Encoder = null // falha ao carregar (ex.: sem conexão) não impede tentar de novo
    throw toJobError(error, 'unexpected')
  })
  return mp3Encoder
}

/** Taxas de amostragem que todo tocador aceita; outras (ex.: 96 kHz de gravador) saem em 48 kHz. */
const REENCODED_SAMPLE_RATES = [44_100, 48_000]

/** Som refeito, em estéreo no máximo e numa taxa de amostragem que o codec e todo tocador aceitam. */
async function reencodedAudio(audio: InputAudioTrack, codec: AudioCodec, bitrate = REENCODED_AUDIO_BITRATE): Promise<ConversionAudioOptions> {
  const sampleRate = await audio.getSampleRate()
  // O Opus só trabalha em 48 kHz.
  const keepRate = codec !== 'opus' && REENCODED_SAMPLE_RATES.includes(sampleRate)
  return {
    codec,
    forceTranscode: true,
    quality: new Quality({ bitrate }),
    numberOfChannels: Math.min(await audio.getNumberOfChannels(), 2),
    ...(!keepRate && { sampleRate: 48_000 }),
  }
}

/** Som refeito para um arquivo de som: AAC (M4A) ou MP3. */
async function reencodedAudioOptions(audio: InputAudioTrack, format: Exclude<AudioFormat, 'webm'>): Promise<ConversionAudioOptions> {
  if (!(await audio.canDecode())) throw new JobError('decode-unsupported')
  if (format === 'mp3') await loadMp3Encoder()
  return reencodedAudio(audio, format === 'mp3' ? 'mp3' : 'aac')
}

/** Opções do som: copiar, quando o formato pedido comporta o som original, ou refazer. */
async function extractedAudioOptions(audio: InputAudioTrack, format: AudioFormat): Promise<{ options: ConversionAudioOptions; copied: boolean }> {
  if (copyableAudioFormat(await audio.getCodec()) === format) return { options: {}, copied: true }
  // WEBM só serve para copiar Opus ou Vorbis: refazer o som sai em M4A ou MP3.
  if (format === 'webm') throw new JobError('unexpected')
  return { options: await reencodedAudioOptions(audio, format), copied: false }
}

function audioContainerFor(format: AudioFormat): OutputFormat {
  if (format === 'mp3') return new Mp3OutputFormat()
  if (format === 'webm') return new WebMOutputFormat()
  return new Mp4OutputFormat()
}

async function extractAudio(job: ExtractAudioJob, onProgress: ProgressReporter): Promise<ExtractAudioOutput> {
  // O protocolo é tipado, mas o pedido vem de outra thread: formato desconhecido é recusado.
  if (!Object.hasOwn(AUDIO_FORMATS, job.format)) throw new JobError('unexpected')
  const opened = await openVideo(job.file)
  try {
    const { audio } = opened
    if (!audio) throw new JobError('no-audio')
    const { options, copied } = await reading(extractedAudioOptions(audio, job.format))
    const container = { format: audioContainerFor(job.format), mimeType: AUDIO_FORMATS[job.format].mimeType }
    const blob = await convert(opened, { video: { discard: true }, audio: options, container, copyOnly: copied }, onProgress)
    return { kind: 'extract-audio', blob, copied }
  } finally {
    opened.input.dispose()
  }
}

/** Som refeito no codec do formato novo: AAC no MP4 e no MOV; Opus (ou Vorbis) no WEBM. */
async function convertedAudioOptions(audio: InputAudioTrack, target: VideoFormat, bitrate: number): Promise<ConversionAudioOptions> {
  if (!(await audio.canDecode())) throw new JobError('decode-unsupported')
  const codec = await getFirstEncodableAudioCodec(AUDIO_CODECS[target], STEREO_48K)
  if (!codec) throw new JobError('encode-unsupported')
  return reencodedAudio(audio, codec, bitrate)
}

const isBitrate = (value: number) => Number.isInteger(value) && value > 0

async function convertFormat(job: ConvertJob, onProgress: ProgressReporter): Promise<ConvertOutput> {
  // O protocolo é tipado, mas o pedido vem de outra thread: formato, modo ou taxas inválidos são recusados.
  const valid = Object.hasOwn(VIDEO_FORMATS, job.format) && VIDEO_MODES.includes(job.mode) && isBitrate(job.bitrate) && isBitrate(job.audioBitrate)
  if (!valid) throw new JobError('unexpected')
  const opened = await openVideo(job.file)
  try {
    const { video, audio } = opened
    if (opened.format === job.format) throw new JobError('unexpected')
    const source = {
      codec: (await reading(video.getCodec())) ?? '',
      audioCodec: audio ? await reading(audio.getCodec()) : null,
      rotated: (await reading(video.getRotation())) !== 0,
    }
    const actions = convertActions(source, job.format, job.mode)
    const videoOptions = actions.video === 'copy' ? {} : await reading(transcodeOptions(opened, { bitrate: job.bitrate, target: job.format }))
    const audioOptions = audio && actions.audio === 'encode' ? await reading(convertedAudioOptions(audio, job.format, job.audioBitrate)) : {}
    const container = { format: outputFormatFor(job.format), mimeType: VIDEO_FORMATS[job.format].mimeType }
    // Tudo copiado, como a tela prometeu: nada é refeito em silêncio.
    const copyOnly = actions.video === 'copy' && actions.audio !== 'encode'
    const blob = await convert(opened, { video: videoOptions, audio: audioOptions, container, copyOnly }, onProgress)
    return { kind: 'convert', blob, ...actions }
  } finally {
    opened.input.dispose()
  }
}

/** Parte do progresso que fica para olhar os quadros de amostra da paleta (o resto é gravar os quadros). */
const GIF_PALETTE_PROGRESS = 0.1

/** Pixels (RGBA) do quadro que o Mediabunny desenhou no canvas, já nas medidas do GIF e em pé. */
function framePixels(canvas: OffscreenCanvas | HTMLCanvasElement): Uint8ClampedArray {
  const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null
  if (!context) throw new JobError('unexpected')
  return context.getImageData(0, 0, canvas.width, canvas.height).data
}

async function createGif(job: GifJob, onProgress: ProgressReporter): Promise<GifOutput> {
  // O protocolo é tipado, mas o pedido vem de outra thread: valores fora do esperado são recusados.
  const valid =
    GIF_FRAME_RATES.includes(job.fps) &&
    [job.width, job.height].every((side) => Number.isInteger(side) && side >= 1) &&
    Number.isFinite(job.start) &&
    job.start >= 0 &&
    job.end > job.start &&
    job.end - job.start <= MAX_GIF_SECONDS + TIME_TOLERANCE
  if (!valid) throw new JobError('unexpected')
  const opened = await openVideo(job.file)
  try {
    const { input, video } = opened
    const full = await reading(displaySize(video))
    const duration = await reading(input.computeDuration(selectedTracks(opened)))
    // Nunca maior que o vídeo (arredondar a proporção pode dar 1 px a mais).
    if (job.width > full.width + 1 || job.height > full.height + 1 || job.start >= duration) throw new JobError('unexpected')
    if (!(await reading(video.canDecode()))) throw new JobError('decode-unsupported')
    const times = gifFrameTimes(job.start, Math.min(job.end, duration), job.fps)
    const delays = gifDelays(times.length, job.fps)
    const report = throttled(onProgress)
    // Cada quadro sai num canvas novo, nas medidas do GIF e já em pé (rotação aplicada).
    const sink = new CanvasSink(video, { width: job.width, height: job.height, fit: 'fill' })

    // 1ª passada: a paleta da animação inteira, a partir de quadros espalhados pelo trecho.
    const histogram = new ColorHistogram()
    const samples = gifPaletteTimes(times)
    let sampled = 0
    for await (const wrapped of sink.canvasesAtTimestamps(samples)) {
      if (wrapped) histogram.add(framePixels(wrapped.canvas))
      sampled += 1
      report((GIF_PALETTE_PROGRESS * sampled) / samples.length)
    }
    const palette = buildPalette(histogram, GIF_MAX_COLORS)

    // 2ª passada: cada quadro, um por vez, só com o que mudou; os bytes vão direto para o Blob.
    const encoder = new GifFrameEncoder(job.width, job.height, palette)
    const parts: Blob[] = [new Blob([gifHeader(job.width, job.height, palette.colors)])]
    let previous: Uint8ClampedArray | null = null
    let waiting = 0 // tempo dos momentos antes do primeiro quadro do vídeo, somado ao primeiro gravado
    let index = 0
    let frames = 0
    for await (const wrapped of sink.canvasesAtTimestamps(times)) {
      const delay = (delays[index] ?? 0) + waiting
      index += 1
      const rgba: Uint8ClampedArray | null = wrapped ? framePixels(wrapped.canvas) : previous
      if (!rgba) {
        waiting = delay
        continue
      }
      parts.push(new Blob([encoder.frame(rgba, delay)]))
      previous = rgba
      waiting = 0
      frames += 1
      report(GIF_PALETTE_PROGRESS + ((1 - GIF_PALETTE_PROGRESS) * index) / times.length)
    }
    if (frames === 0) throw new JobError('unexpected')
    parts.push(new Blob([GIF_END]))
    return { kind: 'gif', blob: new Blob(parts, { type: 'image/gif' }), frames }
  } catch (error) {
    throw toJobError(error, 'unexpected')
  } finally {
    opened.input.dispose()
  }
}

/** Limites das miniaturas: bastam para a barra, e a imagem com todas continua pequena. */
const MAX_THUMBNAILS = 120
const MAX_THUMBNAIL_HEIGHT = 240

async function thumbnails(job: ThumbnailsJob, onProgress: ProgressReporter): Promise<ThumbnailsOutput> {
  const valid =
    Number.isInteger(job.count) && job.count >= 1 && job.count <= MAX_THUMBNAILS && Number.isInteger(job.height) && job.height >= 8 && job.height <= MAX_THUMBNAIL_HEIGHT
  if (!valid) throw new JobError('unexpected')
  const opened = await openVideo(job.file)
  try {
    const { input, video } = opened
    const full = await reading(displaySize(video))
    const duration = await reading(input.computeDuration(selectedTracks(opened)))
    if (!(await reading(video.canDecode()))) throw new JobError('decode-unsupported')
    const { count, height } = job
    const width = Math.max(1, Math.round((height * full.width) / full.height))
    const strip = new OffscreenCanvas(width * count, height)
    const context = strip.getContext('2d')
    if (!context) throw new JobError('unexpected')
    // O quadro do meio de cada parte do vídeo: é o que `thumbnailCell` (core/video/timeline) escolhe para cada tempo.
    const times = Array.from({ length: count }, (_, index) => ((index + 0.5) * duration) / count)
    const sink = new CanvasSink(video, { width, height, fit: 'fill' })
    const report = throttled(onProgress)
    let index = 0
    for await (const wrapped of sink.canvasesAtTimestamps(times)) {
      if (wrapped) context.drawImage(wrapped.canvas, index * width, 0)
      index += 1
      report(index / count)
    }
    const blob = await strip.convertToBlob({ type: 'image/jpeg', quality: 0.7 })
    return { kind: 'thumbnails', blob, count, width, height }
  } catch (error) {
    throw toJobError(error, 'unexpected')
  } finally {
    opened.input.dispose()
  }
}

function run(job: VideoJob, onProgress: ProgressReporter): Promise<VideoJobOutput> {
  switch (job.kind) {
    case 'inspect':
      return inspect(job)
    case 'render':
      return render(job, onProgress)
    case 'frames':
      return frames(job, onProgress)
    case 'reverse-preview':
      return reversePreview(job, onProgress)
    case 'compress':
      return compress(job, onProgress)
    case 'extract-audio':
      return extractAudio(job, onProgress)
    case 'convert':
      return convertFormat(job, onProgress)
    case 'gif':
      return createGif(job, onProgress)
    case 'thumbnails':
      return thumbnails(job, onProgress)
  }
}

function respond(response: VideoWorkerResponse) {
  self.postMessage(response)
}

self.addEventListener('message', (event: MessageEvent<VideoWorkerRequest>) => {
  const request = event.data
  const { id } = request
  run(request, (value) => respond({ id, type: 'progress', value })).then(
    (output) => respond({ id, type: 'done', output }),
    (error: unknown) => respond({ id, type: 'error', code: toJobError(error, 'unexpected').code }),
  )
})
