/** Ferramentas de vídeo do kit, sobre o Mediabunny (WebCodecs). Cada uma copia o que dá e só refaz o necessário. */
import {
  AudioSampleSource,
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Conversion,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  MP4,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  QTFF,
  Quality,
  VideoSampleSink,
  WEBM,
  WebMOutputFormat,
  canEncodeAudio,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type ConversionAudioOptions,
  type ConversionVideoOptions,
  type InputAudioTrack,
  type InputVideoTrack,
  type OutputFormat,
  type VideoCodec,
  type VideoSample,
} from 'mediabunny'
import { softLimit, type Planes } from '../../core/audio/dsp'
import type { TimeRange } from '../../core/audio/ranges'
import { UserError } from '../../core/user-error'
import { VIDEO_FORMATS, type VideoFormat } from '../../core/video/formats'
import { cappedVideoBitrate } from '../../core/video/sizing'
import type { Cue } from '../../core/video/subtitles'
import { fontOf, type TextFontId } from '../../core/video/text'
import { decodeImage } from '../decode-image'
import type { TaskContext } from '../rpc-host'
import { textFontLoader } from '../text-font-files'
import { PcmWriter, openAudio, readAllPcm, readPcm } from './pcm'

interface OpenedVideo {
  input: Input
  format: VideoFormat
  video: InputVideoTrack
  audio: InputAudioTrack | null
  duration: number
  width: number
  height: number
  bytes: number
}

export interface VideoToolInfo {
  duration: number
  width: number
  height: number
  hasAudio: boolean
  frameRate: number
  bitrate: number
  format: VideoFormat
}

const even = (value: number) => Math.max(2, 2 * Math.round(value / 2))
const fonts = textFontLoader((globalThis as { fonts?: FontFaceSet }).fonts)

const CODECS: Record<VideoFormat, VideoCodec[]> = { mp4: ['avc'], mov: ['avc'], webm: ['vp9', 'vp8', 'av1'] }
const AUDIO_CODECS: Record<VideoFormat, AudioCodec> = { mp4: 'aac', mov: 'aac', webm: 'opus' }
const AUDIO_BITRATE = 160_000

const NO_DECODE = 'Este navegador não consegue ler este vídeo (por exemplo, HEVC do iPhone em alguns navegadores). Tente em outro, como o Chrome, o Edge ou o Safari.'
const NO_ENCODE = 'Este navegador não consegue gerar o vídeo. Tente em outro, como o Chrome, o Edge ou o Firefox.'
const NO_AUDIO_ENCODE = 'Este navegador não gera o som deste formato (AAC). Tente no Chrome, no Edge ou no Safari.'

function outputFormat(format: VideoFormat): OutputFormat {
  if (format === 'mov') return new MovOutputFormat()
  return format === 'webm' ? new WebMOutputFormat() : new Mp4OutputFormat()
}

async function openVideo(file: Blob): Promise<OpenedVideo> {
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] })
  try {
    const container = await input.getFormat()
    // Sem faixa nenhuma, o índice do arquivo falta ou está danificado.
    if ((await input.getTracks()).length === 0) throw new Error('Sem faixas')
    const video = await input.getPrimaryVideoTrack()
    if (!video) throw new UserError('Não há vídeo neste arquivo.')
    const audio = await input.getPrimaryAudioTrack()
    const width = await video.getSquarePixelWidth()
    const height = await video.getSquarePixelHeight()
    const upright = (await video.getRotation()) % 180 === 0
    return {
      input,
      format: container === QTFF ? 'mov' : container === WEBM ? 'webm' : 'mp4',
      video,
      audio,
      duration: await input.computeDuration(),
      width: upright ? width : height,
      height: upright ? height : width,
      bytes: file.size,
    }
  } catch (error) {
    input.dispose()
    if (error instanceof UserError) throw error
    if (import.meta.env.DEV) console.warn(error)
    throw new UserError('Não foi possível ler o vídeo. O arquivo pode estar corrompido ou incompleto.')
  }
}

async function withVideo<T>(file: Blob, work: (opened: OpenedVideo) => Promise<T>): Promise<T> {
  const opened = await openVideo(file)
  try {
    return await work(opened)
  } finally {
    opened.input.dispose()
  }
}

async function encoderFor(format: VideoFormat, width: number, height: number): Promise<VideoCodec> {
  const codec = await getFirstEncodableVideoCodec(CODECS[format], { width, height })
  if (!codec) throw new UserError(NO_ENCODE)
  return codec
}

async function bitrateOf(opened: OpenedVideo, width: number, height: number, format: VideoFormat = opened.format): Promise<number> {
  return cappedVideoBitrate({ original: { width: opened.width, height: opened.height }, originalBytes: opened.bytes, duration: Math.max(0.1, opened.duration), audioBitrate: opened.audio ? 128_000 : null, codec: (await opened.video.getCodec()) ?? undefined }, { width, height }, format)
}

interface ConvertOptions {
  video: ConversionVideoOptions
  audio?: ConversionAudioOptions | 'discard'
  format?: VideoFormat
  trim?: { start: number; end: number }
}

async function convert(opened: OpenedVideo, options: ConvertOptions, context: TaskContext): Promise<Blob> {
  const format = options.format ?? opened.format
  const output = new Output({ format: outputFormat(format), target: new BufferTarget() })
  const conversion = await Conversion.init({
    input: opened.input,
    output,
    trim: options.trim,
    video: (track) => (track.id === opened.video.id ? options.video : { discard: true }),
    audio: (track) => (opened.audio && track.id === opened.audio.id && options.audio !== 'discard' ? (options.audio ?? {}) : { discard: true }),
    tags: {},
    showWarnings: false,
  })
  const problem = conversion.discardedTracks.find((item) => item.reason !== 'discarded_by_user')
  if (problem) throw new UserError(problem.reason === 'undecodable_source_codec' ? NO_DECODE : problem.reason === 'no_encodable_target_codec' ? (problem.track.type === 'audio' ? NO_AUDIO_ENCODE : NO_ENCODE) : 'Este vídeo usa um formato que a ferramenta não lê.')
  conversion.onProgress = (value) => context.progress(value)
  await conversion.execute()
  const { buffer } = output.target
  if (!buffer) throw new Error('Sem resultado')
  return new Blob([buffer], { type: VIDEO_FORMATS[format].mimeType })
}

/** Refaz o vídeo desenhando cada quadro num canvas das medidas pedidas. O som é copiado. */
async function redraw(opened: OpenedVideo, width: number, height: number, paint: (context: OffscreenCanvasRenderingContext2D, frame: VideoSample, time: number) => void, task: TaskContext): Promise<Blob> {
  if (!(await opened.video.canDecode())) throw new UserError(NO_DECODE)
  const codec = await encoderFor(opened.format, width, height)
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('Sem canvas')
  context.imageSmoothingQuality = 'high'
  return convert(
    opened,
    {
      video: {
        forceTranscode: true,
        allowTransformationMetadata: false,
        codec,
        quality: new Quality({ bitrate: await bitrateOf(opened, width, height) }),
        processedWidth: width,
        processedHeight: height,
        process: (sample) => {
          paint(context, sample, sample.timestamp)
          return canvas
        },
      },
    },
    task,
  )
}

interface FileInput {
  file: Blob
}

export const inspectVideo = ({ file }: FileInput): Promise<VideoToolInfo> =>
  withVideo(file, async ({ duration, width, height, audio, video, bytes, format }) => {
    const stats = await video.computePacketStats(120)
    return { duration, width, height, hasAudio: audio !== null, frameRate: Math.round(stats.averagePacketRate * 100) / 100, bitrate: duration > 0 ? (bytes * 8) / duration : 0, format }
  })

/* Proporção */

export interface AspectInput extends FileInput {
  /** Largura dividida pela altura. */
  ratio: number
  mode: 'cover' | 'color' | 'blur'
  color: string
}

const MAX_LONG_SIDE = 1920

export const aspect = ({ file, ratio, mode, color }: AspectInput, context: TaskContext): Promise<Blob> =>
  withVideo(file, (opened) => {
    const source = opened.width / opened.height
    // Preencher corta as sobras; com fundo, o quadro cresce até caber o vídeo inteiro.
    let width = mode === 'cover' ? (source > ratio ? opened.height * ratio : opened.width) : source > ratio ? opened.width : opened.height * ratio
    let height = width / ratio
    const limit = Math.min(1, MAX_LONG_SIDE / Math.max(width, height))
    width = even(width * limit)
    height = even(height * limit)
    const contain = Math.min(width / opened.width, height / opened.height)
    const cover = Math.max(width / opened.width, height / opened.height)
    const small = new OffscreenCanvas(48, Math.max(2, Math.round((48 * height) / width)))
    const smallContext = small.getContext('2d', { alpha: false })
    return redraw(
      opened,
      width,
      height,
      (target, frame) => {
        const place = (on: OffscreenCanvasRenderingContext2D, scale: number, areaWidth: number, areaHeight: number) => frame.draw(on, (areaWidth - opened.width * scale) / 2, (areaHeight - opened.height * scale) / 2, opened.width * scale, opened.height * scale)
        if (mode === 'cover') {
          place(target, cover, width, height)
          return
        }
        if (mode === 'blur' && smallContext) {
          // O vídeo minúsculo esticado é um borrão barato, quadro a quadro.
          place(smallContext, Math.max(small.width / opened.width, small.height / opened.height), small.width, small.height)
          target.drawImage(small, 0, 0, width, height)
          target.fillStyle = 'rgb(0 0 0 / 0.35)'
          target.fillRect(0, 0, width, height)
        } else {
          target.fillStyle = color
          target.fillRect(0, 0, width, height)
        }
        place(target, contain, width, height)
      },
      context,
    )
  })

/* Girar e espelhar */

export interface RotateInput extends FileInput {
  turns: 0 | 1 | 2 | 3
  flipX: boolean
  flipY: boolean
}

export const rotate = ({ file, turns, flipX, flipY }: RotateInput, context: TaskContext): Promise<Blob> =>
  withVideo(file, (opened) => {
    const sideways = turns % 2 === 1
    const width = even(sideways ? opened.height : opened.width)
    const height = even(sideways ? opened.width : opened.height)
    return redraw(
      opened,
      width,
      height,
      (target, frame) => {
        target.save()
        target.translate(width / 2, height / 2)
        target.scale(flipX ? -1 : 1, flipY ? -1 : 1)
        target.rotate((turns * Math.PI) / 2)
        frame.draw(target, sideways ? -height / 2 : -width / 2, sideways ? -width / 2 : -height / 2, sideways ? height : width, sideways ? width : height)
        target.restore()
      },
      context,
    )
  })

/* Marca d'água */

export interface VideoMarkInput extends FileInput {
  text: string
  image: Blob | null
  font: TextFontId
  color: string
  opacity: number
  /** Fração da largura. */
  scale: number
  place: string
  /** Só entre estes segundos; sem isso, o vídeo todo. */
  range: TimeRange | null
}

export const watermark = ({ file, text, image, font, color, opacity, scale, place, range }: VideoMarkInput, context: TaskContext): Promise<Blob> =>
  withVideo(file, async (opened) => {
    const width = even(opened.width)
    const height = even(opened.height)
    const markWidth = Math.round(width * scale)
    const bitmap = image ? await decodeImage(image) : null
    await fonts(font)
    // A marca é desenhada uma vez só e carimbada em cada quadro.
    const face = fontOf(font)
    const mark = new OffscreenCanvas(1, 1)
    const drawing = mark.getContext('2d')
    if (!drawing) throw new Error('Sem canvas')
    const css = (size: number) => `${face.weight ?? 700} ${size}px ${face.family}`
    if (bitmap) {
      mark.width = Math.max(1, markWidth)
      mark.height = Math.max(1, Math.round((markWidth * bitmap.height) / bitmap.width))
      drawing.drawImage(bitmap, 0, 0, mark.width, mark.height)
      bitmap.close()
    } else {
      drawing.font = css(100)
      const size = Math.max(8, (100 * markWidth) / Math.max(1, drawing.measureText(text).width))
      mark.width = Math.ceil(markWidth + size * 0.4)
      mark.height = Math.ceil(size * 1.5)
      drawing.font = css(size)
      drawing.textAlign = 'center'
      drawing.textBaseline = 'middle'
      drawing.shadowColor = 'rgb(0 0 0 / 0.5)'
      drawing.shadowBlur = size * 0.12
      drawing.fillStyle = color
      drawing.fillText(text, mark.width / 2, mark.height / 2)
    }
    const margin = Math.round(Math.min(width, height) * 0.03)
    const [vertical, horizontal] = place.split('-')
    const x = horizontal === 'left' ? margin : horizontal === 'right' ? width - margin - mark.width : (width - mark.width) / 2
    const y = vertical === 'top' ? margin : vertical === 'bottom' ? height - margin - mark.height : (height - mark.height) / 2
    return redraw(
      opened,
      width,
      height,
      (target, frame, time) => {
        frame.draw(target, 0, 0, width, height)
        if (range && (time < range.start || time > range.end)) return
        target.globalAlpha = opacity
        target.drawImage(mark, x, y)
        target.globalAlpha = 1
      },
      context,
    )
  })

/* Legendas */

export interface SubtitlesInput extends FileInput {
  cues: Cue[]
  /** Segundos a mais (ou a menos) em todas. */
  shift: number
  /** Fração do lado menor. */
  size: number
  color: string
  background: 'none' | 'box'
  position: 'top' | 'bottom'
  font: TextFontId
}

function wrapLines(context: OffscreenCanvasRenderingContext2D, text: string, limit: number): string[] {
  return text.split('\n').flatMap((line) => {
    const out: string[] = []
    let current = ''
    for (const word of line.split(' ')) {
      const next = current === '' ? word : `${current} ${word}`
      if (current !== '' && context.measureText(next).width > limit) {
        out.push(current)
        current = word
      } else current = next
    }
    return [...out, current]
  })
}

export const subtitles = ({ file, cues, shift, size, color, background, position, font }: SubtitlesInput, context: TaskContext): Promise<Blob> =>
  withVideo(file, async (opened) => {
    const width = even(opened.width)
    const height = even(opened.height)
    await fonts(font)
    const face = fontOf(font)
    const letter = Math.max(10, Math.min(width, height) * size)
    return redraw(
      opened,
      width,
      height,
      (target, frame, time) => {
        frame.draw(target, 0, 0, width, height)
        const at = time - shift
        const active = cues.filter((cue) => at >= cue.start && at < cue.end)
        if (active.length === 0) return
        target.font = `${face.weight ?? 600} ${letter}px ${face.family}`
        target.textAlign = 'center'
        target.textBaseline = 'middle'
        const lines = active.flatMap((cue) => wrapLines(target, cue.text, width * 0.9))
        const step = letter * 1.3
        const margin = height * 0.06
        const top = position === 'top' ? margin + step / 2 : height - margin - step * (lines.length - 0.5)
        for (const [index, line] of lines.entries()) {
          const y = top + index * step
          if (background === 'box') {
            const box = target.measureText(line).width + letter * 0.7
            target.fillStyle = 'rgb(0 0 0 / 0.65)'
            target.fillRect((width - box) / 2, y - step / 2, box, step)
          } else {
            target.strokeStyle = '#000000'
            target.lineWidth = letter * 0.16
            target.lineJoin = 'round'
            target.strokeText(line, width / 2, y)
          }
          target.fillStyle = color
          target.fillText(line, width / 2, y)
        }
      },
      context,
    )
  })

/* Som */

export const mute = ({ file }: FileInput, context: TaskContext): Promise<Blob> => withVideo(file, (opened) => convert(opened, { video: {}, audio: 'discard' }, context))

/** Copia os quadros do vídeo, sem refazer, e grava um som novo ao lado. */
async function copyVideoWithAudio(opened: OpenedVideo, sound: (writer: PcmWriter) => Promise<void>, rate: number, context: TaskContext): Promise<Blob> {
  const { video, format, duration } = opened
  const codec = await video.getCodec()
  if (!codec) throw new UserError('Este vídeo usa um formato que a ferramenta não lê.')
  const audioCodec = AUDIO_CODECS[format]
  if (!(await canEncodeAudio(audioCodec, { numberOfChannels: 2, sampleRate: rate }))) throw new UserError(NO_AUDIO_ENCODE)
  const output = new Output({ format: outputFormat(format), target: new BufferTarget() })
  const videoSource = new EncodedVideoPacketSource(codec)
  const audioSource = new AudioSampleSource({ codec: audioCodec, quality: new Quality({ bitrate: AUDIO_BITRATE }) })
  output.addVideoTrack(videoSource, { rotation: await video.getRotation() })
  output.addAudioTrack(audioSource)
  await output.start()
  const copy = async () => {
    const config = await video.getDecoderConfig()
    const sink = new EncodedPacketSink(video)
    let first = true
    for await (const packet of sink.packets()) {
      await videoSource.add(packet, first && config ? { decoderConfig: config } : undefined)
      first = false
      context.progress(packet.timestamp / Math.max(0.1, duration))
    }
    videoSource.close()
  }
  const write = async () => {
    await sound(new PcmWriter(audioSource, rate))
    audioSource.close()
  }
  await Promise.all([copy(), write()])
  await output.finalize()
  const { buffer } = output.target
  if (!buffer) throw new Error('Sem resultado')
  return new Blob([buffer], { type: VIDEO_FORMATS[format].mimeType })
}

export interface AddAudioInput extends FileInput {
  audio: Blob
  mode: 'replace' | 'mix'
  /** Volumes, de 0 a 2. */
  volume: number
  originalVolume: number
  /** Repete a música até o fim do vídeo. */
  loop: boolean
  /** Segundo do vídeo em que o som novo começa. */
  start: number
  fadeOut: boolean
}

const RATE = 48_000
const BLOCK = 4096

/** Junta blocos de tamanhos variados em blocos iguais. */
async function* rechunk(blocks: AsyncIterable<Planes>, size: number): AsyncGenerator<Planes> {
  let held: Planes = [new Float32Array(0), new Float32Array(0)]
  for await (const planes of blocks) {
    held = held.map((plane, channel) => {
      const next = planes[channel] ?? planes[0] ?? new Float32Array(0)
      const joined = new Float32Array(plane.length + next.length)
      joined.set(plane)
      joined.set(next, plane.length)
      return joined
    })
    const length = held[0]?.length ?? 0
    let at = 0
    for (; at + size <= length; at += size) yield held.map((plane) => plane.slice(at, at + size))
    held = held.map((plane) => plane.slice(at))
  }
  if ((held[0]?.length ?? 0) > 0) yield held
}

export const addAudio = ({ file, audio, mode, volume, originalVolume, loop, start, fadeOut }: AddAudioInput, context: TaskContext): Promise<Blob> =>
  withVideo(file, async (opened) => {
    const music = await openAudio(audio)
    try {
      const total = Math.round(opened.duration * RATE)
      const added = async function* (): AsyncGenerator<Planes> {
        if (start > 0) yield [new Float32Array(Math.round(start * RATE)), new Float32Array(Math.round(start * RATE))]
        // Som vazio não pode se repetir para sempre.
        do yield* readPcm(music.track, { rate: RATE, channels: 2 })
        while (loop && music.duration > 0.05)
      }
      const original = mode === 'mix' && opened.audio && (await opened.audio.canDecode()) ? rechunk(readPcm(opened.audio, { rate: RATE, channels: 2 }), BLOCK) : null
      return await copyVideoWithAudio(
        opened,
        async (writer) => {
          const extra = rechunk(added(), BLOCK)
          let done = 0
          while (done < total) {
            const size = Math.min(BLOCK, total - done)
            const [fromMusic, fromVideo] = await Promise.all([extra.next(), original?.next()])
            const out: Planes = [new Float32Array(size), new Float32Array(size)]
            for (const [channel, plane] of out.entries()) {
              const a = fromMusic.done ? undefined : fromMusic.value[channel]
              const b = fromVideo === undefined || fromVideo.done ? undefined : fromVideo.value[channel]
              for (let index = 0; index < size; index += 1) {
                let gain = volume
                if (fadeOut && done + index > total - 2 * RATE) gain *= Math.max(0, (total - done - index) / (2 * RATE))
                plane[index] = softLimit((a?.[index] ?? 0) * gain + (b?.[index] ?? 0) * originalVolume)
              }
            }
            await writer.write(out)
            done += size
          }
        },
        RATE,
        context,
      )
    } finally {
      music.input.dispose()
    }
  })

export const silenceParts = ({ file, ranges, mode }: FileInput & { ranges: TimeRange[]; mode: 'silence' | 'beep' }, context: TaskContext): Promise<Blob> =>
  withVideo(file, async (opened) => {
    const { audio } = opened
    if (!audio) throw new UserError('Este vídeo não tem som.')
    if (!(await audio.canDecode())) throw new UserError(NO_DECODE)
    const edge = 0.01 * RATE
    return copyVideoWithAudio(
      opened,
      async (writer) => {
        let position = 0
        for await (const planes of readPcm(audio, { rate: RATE, channels: 2 })) {
          const length = planes[0]?.length ?? 0
          for (const range of ranges) {
            const from = Math.round(range.start * RATE)
            const to = Math.round(range.end * RATE)
            for (let index = Math.max(0, from - position); index < Math.min(length, to - position); index += 1) {
              const at = position + index
              // Entrada e saída de 10 ms: sem estalo.
              const gain = Math.max(0, 1 - Math.min((at - from) / edge, (to - at) / edge, 1))
              const beep = mode === 'beep' ? 0.25 * Math.sin((2 * Math.PI * 1000 * at) / RATE) * (1 - gain) : 0
              for (const plane of planes) plane[index] = (plane[index] ?? 0) * gain + beep
            }
          }
          position += length
          await writer.write(planes)
        }
      },
      RATE,
      context,
    )
  })

/* FPS e taxa */

export interface BitrateInput extends FileInput {
  frameRate: number | null
  /** Bits por segundo. */
  bitrate: number | null
}

export const changeBitrate = ({ file, frameRate, bitrate }: BitrateInput, context: TaskContext): Promise<Blob> =>
  withVideo(file, async (opened) => {
    if (!(await opened.video.canDecode())) throw new UserError(NO_DECODE)
    const width = even(opened.width)
    const height = even(opened.height)
    const codec = await encoderFor(opened.format, width, height)
    return convert(opened, { video: { forceTranscode: true, codec, width, height, fit: 'fill', quality: new Quality({ bitrate: bitrate ?? (await bitrateOf(opened, width, height)) }), ...(frameRate !== null && { frameRate }) } }, context)
  })

/* Unir */

export interface JoinVideosInput {
  files: Blob[]
  size: 'first' | 'landscape' | 'portrait' | 'square'
  background: string
}

const JOIN_SIZES = { landscape: [1920, 1080], portrait: [1080, 1920], square: [1080, 1080] } as const
const JOIN_FPS = 30

export async function joinVideos({ files, size, background }: JoinVideosInput, context: TaskContext): Promise<Blob> {
  const opened: OpenedVideo[] = []
  try {
    for (const file of files) opened.push(await openVideo(file))
    const [first] = opened
    if (!first) throw new UserError('Escolha pelo menos dois vídeos.')
    for (const item of opened) if (!(await item.video.canDecode())) throw new UserError(NO_DECODE)
    const limit = Math.min(1, MAX_LONG_SIDE / Math.max(first.width, first.height))
    const [width, height] = size === 'first' ? [even(first.width * limit), even(first.height * limit)] : JOIN_SIZES[size]
    const hasSound = opened.some((item) => item.audio)
    // O formato do primeiro; sem AAC (Firefox), o som só cabe em WEBM.
    const aac = await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: RATE })
    const format: VideoFormat = first.format === 'webm' || (hasSound && !aac) ? 'webm' : first.format
    const codec = await encoderFor(format, width, height)
    const bitrate = Math.max(...(await Promise.all(opened.map((item) => bitrateOf(item, width, height, format)))))
    const canvas = new OffscreenCanvas(width, height)
    const target = canvas.getContext('2d', { alpha: false })
    if (!target) throw new Error('Sem canvas')
    const output = new Output({ format: outputFormat(format), target: new BufferTarget() })
    const videoSource = new CanvasSource(canvas, { codec, quality: new Quality({ bitrate }) })
    output.addVideoTrack(videoSource)
    const audioSource = hasSound ? new AudioSampleSource({ codec: AUDIO_CODECS[format], quality: new Quality({ bitrate: AUDIO_BITRATE }) }) : null
    if (audioSource) output.addAudioTrack(audioSource)
    await output.start()
    const writer = audioSource && new PcmWriter(audioSource, RATE)
    const total = opened.reduce((sum, item) => sum + item.duration, 0)
    let offset = 0
    let last = -1
    for (const item of opened) {
      const frames = async () => {
        const scale = Math.min(width / item.width, height / item.height)
        for await (const sample of new VideoSampleSink(item.video).samples()) {
          const time = offset + Math.max(0, sample.timestamp)
          // Passo mínimo entre quadros: emendas e vídeos acelerados não passam de 60 por segundo.
          if (time > last + 1 / (JOIN_FPS * 2 + 1)) {
            target.fillStyle = background
            target.fillRect(0, 0, width, height)
            sample.draw(target, (width - item.width * scale) / 2, (height - item.height * scale) / 2, item.width * scale, item.height * scale)
            await videoSource.add(time, sample.duration || 1 / JOIN_FPS)
            last = time
            context.progress(time / total)
          }
          sample.close()
        }
      }
      const sound = async () => {
        if (!writer) return
        if (item.audio && (await item.audio.canDecode())) {
          for await (const planes of readPcm(item.audio, { end: item.duration, rate: RATE, channels: 2 })) await writer.write(planes)
        }
        // Som mais curto que o vídeo (ou vídeo mudo): silêncio até o próximo.
        await writer.silence(Math.max(0, offset + item.duration - writer.seconds), 2)
      }
      await Promise.all([frames(), sound()])
      offset += item.duration
    }
    videoSource.close()
    audioSource?.close()
    await output.finalize()
    const { buffer } = output.target
    if (!buffer) throw new Error('Sem resultado')
    return new Blob([buffer], { type: VIDEO_FORMATS[format].mimeType })
  } finally {
    for (const item of opened) item.input.dispose()
  }
}

/* Ao contrário */

/** Lido em janelas do fim para o começo: só os quadros de uma janela ficam na memória. */
const REVERSE_WINDOW = 0.4
const MAX_REVERSE_SECONDS = 180

export const reverse = ({ file, sound }: FileInput & { sound: boolean }, context: TaskContext): Promise<Blob> =>
  withVideo(file, async (opened) => {
    const { duration } = opened
    if (duration > MAX_REVERSE_SECONDS) throw new UserError('Para inverter, o vídeo pode ter até 3 minutos. Corte um trecho antes.')
    if (!(await opened.video.canDecode())) throw new UserError(NO_DECODE)
    const limit = Math.min(1, MAX_LONG_SIDE / Math.max(opened.width, opened.height))
    const width = even(opened.width * limit)
    const height = even(opened.height * limit)
    const codec = await encoderFor(opened.format, width, height)
    const canvas = new OffscreenCanvas(width, height)
    const target = canvas.getContext('2d', { alpha: false })
    if (!target) throw new Error('Sem canvas')
    const withSound = sound && opened.audio !== null && (await opened.audio.canDecode()) && (await canEncodeAudio(AUDIO_CODECS[opened.format], { numberOfChannels: 2, sampleRate: RATE }))
    const output = new Output({ format: outputFormat(opened.format), target: new BufferTarget() })
    const videoSource = new CanvasSource(canvas, { codec, quality: new Quality({ bitrate: await bitrateOf(opened, width, height) }) })
    output.addVideoTrack(videoSource)
    const audioSource = withSound ? new AudioSampleSource({ codec: AUDIO_CODECS[opened.format], quality: new Quality({ bitrate: AUDIO_BITRATE }) }) : null
    if (audioSource) output.addAudioTrack(audioSource)
    await output.start()
    const frames = async () => {
      const sink = new VideoSampleSink(opened.video)
      for (let end = duration; end > 0; end -= REVERSE_WINDOW) {
        const start = Math.max(0, end - REVERSE_WINDOW)
        const held: Array<{ bitmap: ImageBitmap; timestamp: number; duration: number }> = []
        for await (const sample of sink.samples(start, end)) {
          if (sample.timestamp >= start - 1e-6 && sample.timestamp < end - 1e-6) {
            sample.draw(target, 0, 0, width, height)
            held.push({ bitmap: await createImageBitmap(canvas), timestamp: sample.timestamp, duration: sample.duration })
          }
          sample.close()
        }
        for (const frame of held.toReversed()) {
          target.drawImage(frame.bitmap, 0, 0)
          frame.bitmap.close()
          await videoSource.add(Math.max(0, duration - frame.timestamp - frame.duration), frame.duration)
        }
        context.progress((duration - start) / duration)
      }
      videoSource.close()
    }
    const audio = async () => {
      if (!audioSource || !opened.audio) return
      const planes = await readAllPcm(opened.audio, { end: duration, rate: RATE, channels: 2 })
      for (const plane of planes) plane.reverse()
      const writer = new PcmWriter(audioSource, RATE, Math.max(0, duration - (planes[0]?.length ?? 0) / RATE))
      for (let at = 0; at < (planes[0]?.length ?? 0); at += RATE) await writer.write(planes.map((plane) => plane.subarray(at, at + RATE).slice()))
      audioSource.close()
    }
    await Promise.all([frames(), audio()])
    await output.finalize()
    const { buffer } = output.target
    if (!buffer) throw new Error('Sem resultado')
    return new Blob([buffer], { type: VIDEO_FORMATS[opened.format].mimeType })
  })

/* Congelar */

export const freeze = ({ file, at, hold }: FileInput & { at: number; hold: number }, context: TaskContext): Promise<Blob> =>
  withVideo(file, async (opened) => {
    if (!(await opened.video.canDecode())) throw new UserError(NO_DECODE)
    const width = even(opened.width)
    const height = even(opened.height)
    const codec = await encoderFor(opened.format, width, height)
    const canvas = new OffscreenCanvas(width, height)
    const target = canvas.getContext('2d', { alpha: false })
    if (!target) throw new Error('Sem canvas')
    const withSound = opened.audio !== null && (await opened.audio.canDecode())
    if (withSound && !(await canEncodeAudio(AUDIO_CODECS[opened.format], { numberOfChannels: 2, sampleRate: RATE }))) throw new UserError(NO_AUDIO_ENCODE)
    const output = new Output({ format: outputFormat(opened.format), target: new BufferTarget() })
    const videoSource = new CanvasSource(canvas, { codec, quality: new Quality({ bitrate: await bitrateOf(opened, width, height) }) })
    output.addVideoTrack(videoSource)
    const audioSource = withSound ? new AudioSampleSource({ codec: AUDIO_CODECS[opened.format], quality: new Quality({ bitrate: AUDIO_BITRATE }) }) : null
    if (audioSource) output.addAudioTrack(audioSource)
    await output.start()
    const step = 1 / 15
    const frames = async () => {
      let frozen = false
      for await (const sample of new VideoSampleSink(opened.video).samples()) {
        const time = Math.max(0, sample.timestamp)
        sample.draw(target, 0, 0, width, height)
        const length = sample.duration || 1 / JOIN_FPS
        sample.close()
        await videoSource.add(time + (frozen ? hold : 0), length)
        if (!frozen && time + length >= at - 1e-6) {
          frozen = true
          for (let extra = 0; extra < hold - 1e-6; extra += step) await videoSource.add(time + length + extra, Math.min(step, hold - extra))
        }
        context.progress(time / Math.max(0.1, opened.duration))
      }
      videoSource.close()
    }
    const sound = async () => {
      if (!audioSource || !opened.audio) return
      const writer = new PcmWriter(audioSource, RATE)
      for await (const planes of readPcm(opened.audio, { end: at, rate: RATE, channels: 2 })) await writer.write(planes)
      await writer.silence(Math.max(0, at + hold - writer.seconds), 2)
      for await (const planes of readPcm(opened.audio, { start: at, rate: RATE, channels: 2 })) await writer.write(planes)
      audioSource.close()
    }
    await Promise.all([frames(), sound()])
    await output.finalize()
    const { buffer } = output.target
    if (!buffer) throw new Error('Sem resultado')
    return new Blob([buffer], { type: VIDEO_FORMATS[opened.format].mimeType })
  })

/* Quadros */

export interface FramesInput extends FileInput {
  times: number[]
  format: 'jpeg' | 'png'
  /** Maior lado; 0 mantém o tamanho. */
  side: number
}

export const frames = ({ file, times, format, side }: FramesInput, context: TaskContext): Promise<Array<{ blob: Blob; time: number }>> =>
  withVideo(file, async (opened) => {
    if (!(await opened.video.canDecode())) throw new UserError(NO_DECODE)
    const scale = side > 0 ? Math.min(1, side / Math.max(opened.width, opened.height)) : 1
    const sink = new CanvasSink(opened.video, { width: Math.max(1, Math.round(opened.width * scale)), height: Math.max(1, Math.round(opened.height * scale)), fit: 'fill' })
    const sorted = times.toSorted((a, b) => a - b)
    const results: Array<{ blob: Blob; time: number }> = []
    let index = 0
    for await (const frame of sink.canvasesAtTimestamps(sorted)) {
      const time = sorted[index] ?? 0
      index += 1
      if (frame && 'convertToBlob' in frame.canvas) results.push({ blob: await frame.canvas.convertToBlob({ type: `image/${format}`, quality: 0.92 }), time })
      context.progress(index / sorted.length)
    }
    if (results.length === 0) throw new UserError('Nenhum quadro pôde ser lido deste vídeo.')
    return results
  })
