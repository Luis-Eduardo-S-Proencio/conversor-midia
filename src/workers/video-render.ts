/**
 * Gravação do Editar vídeo, no Worker de vídeo: o plano de um arquivo (core/video/project: `RenderPlan`) vira o
 * vídeo, de uma vez. Quatro caminhos (`saveMode`):
 *
 * - copiar: um trecho só, na velocidade normal, sem nada desenhado e com o som como está (ou sem ele): imagem e
 *   som copiados sem refazer, como o corte exato (a imagem só é refeita quando o começo não cai num quadro-chave);
 * - copiar a imagem: o mesmo, com o som refeito (mudo em trechos ou com um som novo);
 * - desenhar: o mesmo trecho com textos ou cor e o som como está: a imagem é refeita como abaixo, e o som, copiado;
 * - refazer: todo o resto. Cada quadro é desenhado num canvas (com a cor e os textos) e gravado no tempo do vídeo
 *   editado: os pedaços acelerados perdem quadros (até 60 por segundo), os lentos ficam mais tempo na tela, os
 *   invertidos são lidos em janelas, do fim para o começo, e o quadro parado se repete. O som de cada pedaço é lido,
 *   mudo nos trechos pedidos, invertido e esticado (sem mudar o tom) junto com a imagem, e o som novo entra por cima.
 *
 * Tudo no aparelho: o arquivo é lido aos pedaços e o resultado é montado na memória do Worker.
 */
import {
  AudioSampleSource,
  BufferTarget,
  CanvasSource,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
  Quality,
  VideoSampleSink,
  WebMOutputFormat,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type InputAudioTrack,
  type OutputFormat,
  type VideoCodec,
  type VideoSample,
} from 'mediabunny'
import { softLimit, type Planes } from '../core/audio/dsp'
import type { TimeRange } from '../core/audio/ranges'
import type { Dimensions } from '../core/image/resize'
import { reencodedAudioBitrate } from '../core/video/audio'
import { encodableSize } from '../core/video/crop'
import { applyColorMatrix, colorMatrix } from '../core/video/effects'
import { VIDEO_FORMATS } from '../core/video/formats'
import type { VideoLook } from '../core/video/look'
import { MUSIC_FADE_SECONDS, hasSoundTrack, hearsOriginal, sanitizePlan, saveMode, type RenderMusic, type RenderPlan, type RenderSound } from '../core/video/project'
import { canvasMeasure, drawText, layoutText, textsAt, type TextCanvas } from '../core/video/text'
import { createTimeStretcher } from '../core/video/time-stretch'
import { MAX_REVERSE_SECONDS, editedDuration, isFreeze, pieceLength, pieceOffsets, type Piece } from '../core/video/timeline'
import { TIME_TOLERANCE } from '../core/video/trim'
import { PcmWriter, openAudio, readAllPcm, readPcm, type OpenedAudio } from './media/pcm'
import { textFontLoader } from './text-font-files'
import {
  AUDIO_CODECS,
  JobError,
  STEREO_48K,
  TRANSCODE_CODECS,
  audioBitrate,
  convert,
  copyableStart,
  displaySize,
  openVideo,
  outputFormatFor,
  qualityBitrate,
  reading,
  selectedTracks,
  throttled,
  toJobError,
  transcodeOptions,
  type OpenedVideo,
  type ProgressReporter,
} from './video-common'
import type { RenderJob, RenderOutput, ReversePreviewJob, ReversePreviewOutput } from './video-protocol'

/** O som é refeito em 48 kHz, estéreo (o Opus só trabalha nessa taxa). */
const RATE = 48_000
const CHANNELS = 2
/** Blocos do som misturado com o som novo. */
const BLOCK = 4096

/** Acelerado, o vídeo não passa de 60 quadros por segundo: os quadros a mais saem, como em qualquer vídeo acelerado. */
const MAX_FRAME_RATE = 60
/** O quadro parado se repete 15 vezes por segundo: o vídeo continua andando (e a barra do tocador também). */
const FREEZE_STEP = 1 / 15
/** Duração de um quadro sem duração no arquivo (o último, em alguns vídeos). */
const FALLBACK_FRAME = 1 / 30

/** Memória para os quadros de uma janela do pedaço invertido; a janela encolhe em vídeos grandes. */
const REVERSE_MEMORY = 256 * 1024 * 1024
const REVERSE_WINDOW = { min: 0.1, max: 0.4 }

/** Entrada e saída de 10 ms nos trechos mudos: sem estalo. */
const SILENCE_EDGE = 0.01 * RATE
/** O bip dos trechos mudos: 1 kHz, baixo. */
const BEEP = { frequency: 1000, level: 0.25 }

/** A prévia invertida: pequena e leve, só para tocar no editor. */
const PREVIEW_LONG_SIDE = 640
const PREVIEW_BITRATE = 1_000_000
const PREVIEW_AUDIO_BITRATE = 96_000

/* Desenho dos quadros */

const loadTextFont = textFontLoader((self as unknown as { fonts?: { add(face: FontFace): unknown } }).fonts)

/**
 * Desenha o quadro no canvas do vídeo (em pé e nas medidas dele) e, por cima, a cor (filtro e ajustes) e os
 * textos que aparecem nele, pelo tempo dele no vídeo original.
 */
function framePainter(context: OffscreenCanvasRenderingContext2D, size: Dimensions, look: VideoLook | undefined) {
  const matrix = look?.color ? colorMatrix(look.color) : null
  const texts = look?.texts ?? []
  const target = context as unknown as TextCanvas
  const measure = canvasMeasure(target)
  return (sample: VideoSample, sourceTime: number) => {
    sample.drawWithFit(context, { fit: 'fill' })
    if (matrix) {
      const image = context.getImageData(0, 0, size.width, size.height)
      applyColorMatrix(image.data, matrix)
      context.putImageData(image, 0, 0)
    }
    for (const text of textsAt(texts, sourceTime)) drawText(target, text, layoutText(text, size, measure))
  }
}

/** Quanto do pedaço invertido é lido por vez: o que cabe na memória, de 0,1 a 0,4 s. */
async function reverseWindow(opened: OpenedVideo, size: Dimensions): Promise<number> {
  const { averagePacketRate } = await opened.video.computePacketStats(120)
  const rate = Number.isFinite(averagePacketRate) && averagePacketRate > 0 ? averagePacketRate : 30
  const seconds = REVERSE_MEMORY / (size.width * size.height * 4 * rate)
  return Math.min(REVERSE_WINDOW.max, Math.max(REVERSE_WINDOW.min, seconds))
}

interface FrameWriter {
  /** Grava o que está no canvas no tempo pedido do vídeo editado; `false` quando o quadro sai (acelerado demais). */
  add(time: number, duration: number): Promise<boolean>
  /** Se o quadro deste tempo entra (sem gravar). */
  fits(time: number): boolean
}

function frameWriter(source: CanvasSource): FrameWriter {
  let last = Number.NEGATIVE_INFINITY
  const fits = (time: number) => time >= last + 1 / MAX_FRAME_RATE - 1e-6
  return {
    fits,
    async add(time, duration) {
      if (!fits(time)) return false
      last = time
      await source.add(time, Math.max(duration, 1e-3))
      return true
    },
  }
}

interface FrameContext {
  sink: VideoSampleSink
  canvas: OffscreenCanvas
  context: OffscreenCanvasRenderingContext2D
  paint: (sample: VideoSample, sourceTime: number) => void
  writer: FrameWriter
  window: number
  firstTimestamp: number
}

/** Um pedaço para a frente: cada quadro no tempo do vídeo editado; o primeiro encosta no começo do pedaço. */
async function forwardFrames({ sink, paint, writer }: FrameContext, piece: Piece, offset: number, report: (time: number) => void) {
  let first = true
  for await (const sample of sink.samples(piece.start, piece.end)) {
    const from = Math.max(sample.timestamp, piece.start)
    const to = Math.min(sample.timestamp + (sample.duration || FALLBACK_FRAME), piece.end)
    // Sem quadro no começo exato do pedaço, o primeiro é puxado para lá: o vídeo não fica sem imagem.
    const time = first ? offset : offset + (from - piece.start) / piece.speed
    first = false
    if (to - from > 1e-6 && writer.fits(time)) {
      paint(sample, from)
      await writer.add(time, (to - from) / piece.speed)
      report(time)
    }
    sample.close()
  }
}

/**
 * Um pedaço de trás para a frente: lido em janelas, da última para a primeira; os quadros de cada janela ficam
 * guardados (já desenhados) e saem na ordem inversa.
 */
async function reversedFrames({ sink, canvas, context, paint, writer, window }: FrameContext, piece: Piece, offset: number, report: (time: number) => void) {
  for (let end = piece.end; end > piece.start + 1e-6; end -= window) {
    const start = Math.max(piece.start, end - window)
    const last = start <= piece.start + 1e-6
    const held: { bitmap: ImageBitmap; from: number; to: number }[] = []
    try {
      for await (const sample of sink.samples(start, end)) {
        // O quadro que já estava na tela no começo da janela é da janela anterior (no original), menos na primeira.
        const mine = (sample.timestamp >= start - 1e-6 || last) && sample.timestamp < end - 1e-6
        const from = Math.max(sample.timestamp, piece.start)
        const to = Math.min(sample.timestamp + (sample.duration || FALLBACK_FRAME), piece.end)
        if (mine && to - from > 1e-6 && writer.fits(offset + (piece.end - to) / piece.speed)) {
          paint(sample, from)
          held.push({ bitmap: await createImageBitmap(canvas), from, to })
        }
        sample.close()
      }
      for (const frame of held.toReversed()) {
        const time = offset + (piece.end - frame.to) / piece.speed
        if (writer.fits(time)) {
          context.drawImage(frame.bitmap, 0, 0)
          await writer.add(time, (frame.to - frame.from) / piece.speed)
        }
        report(time)
      }
    } finally {
      for (const frame of held) frame.bitmap.close()
    }
  }
}

/** Quadro parado: o quadro do momento, repetido pelo tempo pedido. */
async function frozenFrames({ sink, paint, writer, firstTimestamp }: FrameContext, piece: Piece, offset: number, report: (time: number) => void) {
  const sample = (await sink.getSample(piece.start)) ?? (await sink.getSample(firstTimestamp))
  if (!sample) throw new JobError('unexpected')
  paint(sample, piece.start)
  sample.close()
  const length = pieceLength(piece)
  for (let step = 0; step < length - 1e-6; step += FREEZE_STEP) {
    await writer.add(offset + step, Math.min(FREEZE_STEP, length - step))
    report(offset + step)
  }
}

/* Som */

/** `length` amostras de silêncio, em estéreo. */
const silence = (length: number): Planes => Array.from({ length: CHANNELS }, () => new Float32Array(length))

/**
 * Deixa mudos (ou com o bip) os trechos pedidos de um bloco do original que começa na amostra `at` (contada em
 * 48 kHz desde o zero do original).
 */
function muteRanges(planes: Planes, at: number, ranges: readonly TimeRange[], beep: boolean) {
  const length = planes[0]?.length ?? 0
  for (const range of ranges) {
    const from = Math.round(range.start * RATE)
    const to = Math.round(range.end * RATE)
    for (let index = Math.max(0, from - at); index < Math.min(length, to - at); index += 1) {
      const position = at + index
      const gain = Math.max(0, 1 - Math.min((position - from) / SILENCE_EDGE, (to - position) / SILENCE_EDGE, 1))
      const tone = beep ? BEEP.level * Math.sin((2 * Math.PI * BEEP.frequency * position) / RATE) * (1 - gain) : 0
      for (const plane of planes) plane[index] = (plane[index] ?? 0) * gain + tone
    }
  }
}

/** Junta blocos de tamanhos variados em blocos de `size` amostras. */
async function* rechunk(blocks: AsyncIterable<Planes>, size: number): AsyncGenerator<Planes> {
  let held: Planes = silence(0)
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

/** Entrega exatamente `total` amostras: corta o que passa e completa com silêncio o que falta. */
async function* exactly(blocks: AsyncIterable<Planes> | null, total: number): AsyncGenerator<Planes> {
  let written = 0
  for await (const planes of blocks ?? []) {
    const length = Math.min(planes[0]?.length ?? 0, total - written)
    if (length <= 0) continue
    yield length === planes[0]?.length ? planes : planes.map((plane) => plane.subarray(0, length).slice())
    written += length
  }
  for (; written < total; written += Math.min(RATE, total - written)) yield silence(Math.min(RATE, total - written))
}

/** O som do original num pedaço: mudo nos trechos pedidos, invertido e esticado, como a imagem. */
async function* pieceSound(track: InputAudioTrack, piece: Piece, sound: RenderSound): AsyncGenerator<Planes> {
  const stretcher = piece.speed === 1 ? null : createTimeStretcher(CHANNELS, RATE, piece.speed)
  const ranges = sound.silences.filter((range) => range.end > piece.start && range.start < piece.end)
  const prepare = (planes: Planes, at: number): Planes => {
    if (ranges.length > 0) muteRanges(planes, at, ranges, sound.beep)
    return planes
  }
  const start = Math.round(piece.start * RATE)
  if (piece.reverse) {
    const planes = prepare(await readAllPcm(track, { start: piece.start, end: piece.end, rate: RATE, channels: CHANNELS }), start)
    for (const plane of planes) plane.reverse()
    yield stretcher ? stretcher.push(planes) : planes
  } else {
    let at = start
    for await (const block of readPcm(track, { start: piece.start, end: piece.end, rate: RATE, channels: CHANNELS })) {
      const planes = prepare(block, at)
      at += planes[0]?.length ?? 0
      yield stretcher ? stretcher.push(planes) : planes
    }
  }
  if (stretcher) yield stretcher.flush()
}

/** O som do vídeo editado (sem o som novo): pedaço por pedaço, cada um com a duração exata dele na imagem. */
async function* originalSound(track: InputAudioTrack | null, pieces: readonly Piece[], sound: RenderSound): AsyncGenerator<Planes> {
  const offsets = pieceOffsets(pieces)
  for (const [index, piece] of pieces.entries()) {
    const offset = offsets[index] ?? 0
    const length = Math.round((offset + pieceLength(piece)) * RATE) - Math.round(offset * RATE)
    yield* exactly(track && !isFreeze(piece) ? pieceSound(track, piece, sound) : null, length)
  }
}

/** O som novo, do segundo `start` do arquivo em diante (negativo: já vinha tocando), repetido se pedido. */
async function* musicSound(music: OpenedAudio, { start, loop }: Pick<RenderMusic, 'start' | 'loop'>): AsyncGenerator<Planes> {
  const length = music.duration
  if (start > 0) yield silence(Math.round(start * RATE))
  let from = Math.max(0, -start)
  if (loop && length > 0.05) from %= length
  if (from >= length) return
  yield* readPcm(music.track, { start: from, rate: RATE, channels: CHANNELS })
  // Som vazio não pode se repetir para sempre.
  while (loop && length > 0.05) yield* readPcm(music.track, { rate: RATE, channels: CHANNELS })
}

/** Grava o som do arquivo: o do vídeo (como ficou) e, por cima, o som novo, com o volume e o fim baixando. */
async function writeSound(writer: PcmWriter, opened: OpenedVideo, plan: Pick<RenderPlan, 'pieces' | 'sound'>, music: OpenedAudio | null) {
  const total = Math.round(editedDuration(plan.pieces) * RATE)
  const { sound } = plan
  const track = hearsOriginal(sound, opened.audio !== null) ? opened.audio : null
  const base = exactly(originalSound(track, plan.pieces, sound), total)
  const added = sound.music
  if (!music || !added) {
    for await (const planes of base) await writer.write(planes)
    return
  }
  const original = rechunk(base, BLOCK)
  const extra = rechunk(musicSound(music, added), BLOCK)
  const fadeEnd = added.fadeOutAt === null ? null : Math.round(added.fadeOutAt * RATE)
  const fadeLength = MUSIC_FADE_SECONDS * RATE
  const originalGain = added.replace ? 0 : added.originalVolume
  for (let done = 0; done < total; ) {
    const [fromVideo, fromMusic] = await Promise.all([original.next(), extra.next()])
    const size = Math.min(BLOCK, total - done)
    const out = silence(size)
    for (const [channel, plane] of out.entries()) {
      const a = fromVideo.done ? undefined : fromVideo.value[channel]
      const b = fromMusic.done ? undefined : fromMusic.value[channel]
      for (let index = 0; index < size; index += 1) {
        let gain = added.volume
        if (fadeEnd !== null && done + index > fadeEnd - fadeLength) gain *= Math.max(0, (fadeEnd - done - index) / fadeLength)
        plane[index] = softLimit((a?.[index] ?? 0) * originalGain + (b?.[index] ?? 0) * gain)
      }
    }
    await writer.write(out)
    done += size
  }
}

/** O som novo, aberto para ler; arquivo que não abre vira um erro próprio (a pessoa troca o som). */
async function openMusic(sound: RenderSound): Promise<OpenedAudio | null> {
  if (!sound.music) return null
  try {
    return await openAudio(sound.music.file)
  } catch (error) {
    if (import.meta.env.DEV) console.error(error)
    throw new JobError('music-unreadable')
  }
}

/** O codec do som do arquivo (AAC no MP4, no MOV e no MKV; Opus no WEBM). */
async function soundCodec(opened: OpenedVideo): Promise<AudioCodec> {
  const codec = await getFirstEncodableAudioCodec(AUDIO_CODECS[opened.format], STEREO_48K)
  if (!codec) throw new JobError('audio-encode-unsupported')
  return codec
}

/** O som do vídeo precisa ser lido (ele toca no resultado e é refeito). */
async function checkSoundDecode(opened: OpenedVideo, sound: RenderSound) {
  if (opened.audio && hearsOriginal(sound, true) && !(await opened.audio.canDecode())) throw new JobError('decode-unsupported')
}

const soundQuality = async (opened: OpenedVideo) => new Quality({ bitrate: reencodedAudioBitrate(opened.audio ? await reading(audioBitrate(opened.audio)) : null) })

/* Caminhos */

/** Um trecho, imagem e som copiados (a imagem só é refeita quando o começo não cai num quadro-chave). */
async function copyClip(opened: OpenedVideo, piece: Piece, sound: RenderSound, onProgress: ProgressReporter): Promise<RenderOutput> {
  const keyStart = await reading(copyableStart(opened.video, piece.start))
  const copied = keyStart !== null
  const video = copied ? {} : await reading(transcodeOptions(opened))
  const blob = await convert(opened, { trim: { start: keyStart ?? piece.start, end: piece.end }, video, ...(!sound.keep && { audio: { discard: true } }) }, onProgress)
  return { kind: 'render', blob, copied }
}

/** Copia os pacotes da imagem, sem refazer, e grava o som ao lado. */
async function muxWithSound(source: OpenedVideo, writeAudio: (writer: PcmWriter) => Promise<void>, codec: AudioCodec, quality: Quality, onProgress: ProgressReporter): Promise<Blob> {
  const { video, format } = source
  const videoCodec = await video.getCodec()
  if (!videoCodec) throw new JobError('codec-unsupported')
  const duration = await source.input.computeDuration([video])
  const output = new Output({ format: outputFormatFor(format), target: new BufferTarget() })
  const videoSource = new EncodedVideoPacketSource(videoCodec)
  const audioSource = new AudioSampleSource({ codec, quality })
  output.addVideoTrack(videoSource, { rotation: await video.getRotation() })
  output.addAudioTrack(audioSource)
  await output.start()
  const copy = async () => {
    const config = await video.getDecoderConfig()
    let first = true
    for await (const packet of new EncodedPacketSink(video).packets()) {
      await videoSource.add(packet, first && config ? { decoderConfig: config } : undefined)
      first = false
      onProgress(packet.timestamp / Math.max(0.1, duration))
    }
    videoSource.close()
  }
  const write = async () => {
    await writeAudio(new PcmWriter(audioSource, RATE))
    audioSource.close()
  }
  await Promise.all([copy(), write()])
  await output.finalize()
  const { buffer } = output.target
  if (!buffer) throw new JobError('unexpected')
  return new Blob([buffer], { type: VIDEO_FORMATS[format].mimeType })
}

/**
 * Um trecho com a imagem copiada e o som refeito. `null` quando o começo não cai num quadro-chave: aí a imagem
 * também é refeita, pelo caminho comum.
 */
async function copyVideoWithSound(opened: OpenedVideo, plan: Pick<RenderPlan, 'pieces' | 'sound'>, duration: number, onProgress: ProgressReporter): Promise<RenderOutput | null> {
  const [piece] = plan.pieces
  if (!piece) throw new JobError('unexpected')
  const keyStart = await reading(copyableStart(opened.video, piece.start))
  if (keyStart === null) return null
  await checkSoundDecode(opened, plan.sound)
  const codec = await soundCodec(opened)
  const quality = await soundQuality(opened)
  const music = await openMusic(plan.sound)
  const report = throttled(onProgress)
  const whole = piece.start <= TIME_TOLERANCE && piece.end >= duration - TIME_TOLERANCE
  let trimmed: OpenedVideo | null = null
  try {
    // Fora do vídeo inteiro, primeiro o trecho da imagem é copiado sozinho; depois ele ganha o som novo.
    if (!whole) {
      const blob = await convert(opened, { trim: { start: keyStart, end: piece.end }, video: {}, audio: { discard: true } }, (value) => report(value / 2))
      trimmed = await openVideo(blob)
    }
    const writeAudio = (writer: PcmWriter) => writeSound(writer, opened, plan, music)
    const blob = await muxWithSound(trimmed ?? opened, writeAudio, codec, quality, (value) => report(whole ? value : 0.5 + value / 2))
    return { kind: 'render', blob, copied: true }
  } finally {
    trimmed?.input.dispose()
    music?.input.dispose()
  }
}

interface EncodeSettings {
  size: Dimensions
  videoCodec: VideoCodec
  videoQuality: Quality
  /** Sem ele, o arquivo sai sem som; `copy`: o som do vídeo, copiado sem refazer (um trecho só, para a frente). */
  audio: { codec: AudioCodec; quality: Quality } | 'copy' | null
  container: { format: OutputFormat; mimeType: string }
}

/** Refaz o vídeo: cada quadro desenhado no tempo do vídeo editado, e o som ao lado. */
async function encode(opened: OpenedVideo, plan: Pick<RenderPlan, 'pieces' | 'look' | 'sound'>, settings: EncodeSettings, onProgress: ProgressReporter): Promise<Blob> {
  const { size } = settings
  const total = editedDuration(plan.pieces)
  if (plan.look) await Promise.all([...new Set(plan.look.texts.map((text) => text.font ?? 'inter'))].map((id) => loadTextFont(id)))
  const canvas = new OffscreenCanvas(size.width, size.height)
  // Com cor, todo quadro é lido de volta: o navegador guarda o canvas na memória comum, não na da placa de vídeo.
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: Boolean(plan.look?.color && colorMatrix(plan.look.color)) })
  if (!context) throw new JobError('memory')
  const music = await openMusic(plan.sound)
  try {
    const output = new Output({ format: settings.container.format, target: new BufferTarget() })
    const videoSource = new CanvasSource(canvas, { codec: settings.videoCodec, quality: settings.videoQuality })
    output.addVideoTrack(videoSource)
    const audioSource = settings.audio && settings.audio !== 'copy' ? new AudioSampleSource({ codec: settings.audio.codec, quality: settings.audio.quality }) : null
    if (audioSource) output.addAudioTrack(audioSource)
    const [only] = plan.pieces
    const copied = settings.audio === 'copy' && opened.audio && only ? await soundCopier(opened.audio, only) : null
    if (copied) output.addAudioTrack(copied.source)
    await output.start()
    const report = throttled(onProgress)
    const frameContext: FrameContext = {
      sink: new VideoSampleSink(opened.video),
      canvas,
      context,
      paint: framePainter(context, size, plan.look),
      writer: frameWriter(videoSource),
      window: plan.pieces.some((piece) => piece.reverse) ? await reverseWindow(opened, size) : REVERSE_WINDOW.max,
      firstTimestamp: await opened.video.getFirstTimestamp(),
    }
    const frames = async () => {
      const offsets = pieceOffsets(plan.pieces)
      const progress = (time: number) => report(time / Math.max(0.1, total))
      for (const [index, piece] of plan.pieces.entries()) {
        const offset = offsets[index] ?? 0
        if (isFreeze(piece)) await frozenFrames(frameContext, piece, offset, progress)
        else if (piece.reverse) await reversedFrames(frameContext, piece, offset, progress)
        else await forwardFrames(frameContext, piece, offset, progress)
      }
      videoSource.close()
    }
    const sound = async () => {
      if (copied) await copied.copy()
      if (!audioSource) return
      await writeSound(new PcmWriter(audioSource, RATE), opened, plan, music)
      audioSource.close()
    }
    await Promise.all([frames(), sound()])
    await output.finalize()
    const { buffer } = output.target
    if (!buffer) throw new JobError('unexpected')
    return new Blob([buffer], { type: settings.container.mimeType })
  } finally {
    music?.input.dispose()
  }
}

/**
 * O som do trecho, copiado sem refazer: os pacotes que começam dentro dele, no tempo do vídeo editado. O pacote que
 * começa antes do trecho fica de fora (no máximo uns 20 ms de silêncio no começo), como no corte.
 */
async function soundCopier(audio: InputAudioTrack, piece: Piece): Promise<{ source: EncodedAudioPacketSource; copy: () => Promise<void> }> {
  const codec = await reading(audio.getCodec())
  if (!codec) throw new JobError('codec-unsupported')
  const source = new EncodedAudioPacketSource(codec)
  const copy = async () => {
    const config = await reading(audio.getDecoderConfig())
    const sink = new EncodedPacketSink(audio)
    let packet = await reading(sink.getPacket(piece.start))
    if (packet && packet.timestamp < piece.start - TIME_TOLERANCE) packet = await reading(sink.getNextPacket(packet))
    let first = true
    for (; packet && packet.timestamp < piece.end - TIME_TOLERANCE; packet = await reading(sink.getNextPacket(packet))) {
      await source.add(packet.clone({ timestamp: Math.max(0, packet.timestamp - piece.start) }), first && config ? { decoderConfig: config } : undefined)
      first = false
    }
    source.close()
  }
  return { source, copy }
}

/** Medidas, codecs e taxas do vídeo refeito: as medidas do original (pares) e a qualidade dele. */
async function encodeSettings(opened: OpenedVideo, sound: RenderSound, copySound = false): Promise<EncodeSettings> {
  if (!(await reading(opened.video.canDecode()))) throw new JobError('decode-unsupported')
  const size = encodableSize(await reading(displaySize(opened.video)))
  const videoQuality = new Quality({ bitrate: await reading(qualityBitrate(opened, size, opened.format)) })
  const videoCodec = await getFirstEncodableVideoCodec(TRANSCODE_CODECS[opened.format], { ...size, quality: videoQuality })
  if (!videoCodec) throw new JobError('encode-unsupported')
  let audio: EncodeSettings['audio'] = null
  if (copySound) audio = opened.audio && sound.keep ? 'copy' : null
  else if (hasSoundTrack(sound, opened.audio !== null)) {
    await checkSoundDecode(opened, sound)
    audio = { codec: await soundCodec(opened), quality: await soundQuality(opened) }
  }
  const container = { format: outputFormatFor(opened.format), mimeType: VIDEO_FORMATS[opened.format].mimeType }
  return { size, videoCodec, videoQuality, audio, container }
}

export async function render(job: RenderJob, onProgress: ProgressReporter): Promise<RenderOutput> {
  const opened = await openVideo(job.file)
  try {
    const duration = await reading(opened.input.computeDuration(selectedTracks(opened)))
    // O pedido vem de outra thread: pedaço, som ou texto fora do lugar é recusado.
    const plan = sanitizePlan(job, duration)
    if (!plan) throw new JobError('unexpected')
    const mode = saveMode(plan, opened.audio !== null)
    const [only] = plan.pieces
    if (mode === 'copy' && only) return await copyClip(opened, only, plan.sound, onProgress)
    if (mode === 'copy-video') {
      const copied = await copyVideoWithSound(opened, plan, duration, onProgress)
      if (copied) return copied
    }
    const blob = await encode(opened, plan, await encodeSettings(opened, plan.sound, mode === 'draw'), onProgress)
    return { kind: 'render', blob, copied: false }
  } catch (error) {
    throw toJobError(error, 'unexpected')
  } finally {
    opened.input.dispose()
  }
}

/* Prévia invertida */

/** Codecs da prévia: MP4 (H.264 e AAC) quando dá; senão WEBM (VP9 ou VP8 e Opus). Sem codec de som, sai muda. */
async function previewSettings(size: Dimensions, withSound: boolean): Promise<EncodeSettings> {
  const videoQuality = new Quality({ bitrate: PREVIEW_BITRATE })
  const audioQuality = new Quality({ bitrate: PREVIEW_AUDIO_BITRATE })
  const options = [
    { video: ['avc'] as VideoCodec[], audio: ['aac'] as AudioCodec[], format: () => new Mp4OutputFormat(), mimeType: 'video/mp4' },
    { video: ['vp9', 'vp8'] as VideoCodec[], audio: ['opus'] as AudioCodec[], format: () => new WebMOutputFormat(), mimeType: 'video/webm' },
  ]
  let silent: EncodeSettings | null = null
  for (const option of options) {
    const videoCodec = await getFirstEncodableVideoCodec(option.video, { ...size, quality: videoQuality })
    if (!videoCodec) continue
    const audioCodec = withSound ? await getFirstEncodableAudioCodec(option.audio, STEREO_48K) : null
    const settings = { size, videoCodec, videoQuality, container: { format: option.format(), mimeType: option.mimeType } }
    if (audioCodec || !withSound) return { ...settings, audio: audioCodec ? { codec: audioCodec, quality: audioQuality } : null }
    silent ??= { ...settings, audio: null }
  }
  if (!silent) throw new JobError('encode-unsupported')
  return silent
}

export async function reversePreview(job: ReversePreviewJob, onProgress: ProgressReporter): Promise<ReversePreviewOutput> {
  const opened = await openVideo(job.file)
  try {
    const duration = await reading(opened.input.computeDuration(selectedTracks(opened)))
    const end = Math.min(job.end, duration)
    // O limite vale para o trecho pedido, mesmo que ele passe do fim do vídeo.
    const valid = Number.isFinite(job.start) && job.start >= 0 && end - job.start >= 0.01 && job.end - job.start <= MAX_REVERSE_SECONDS + TIME_TOLERANCE
    if (!valid) throw new JobError('unexpected')
    if (!(await reading(opened.video.canDecode()))) throw new JobError('decode-unsupported')
    const full = await reading(displaySize(opened.video))
    const scale = Math.min(1, PREVIEW_LONG_SIDE / Math.max(full.width, full.height))
    const size = encodableSize({ width: Math.max(2, Math.round(full.width * scale)), height: Math.max(2, Math.round(full.height * scale)) })
    const withSound = opened.audio !== null && (await reading(opened.audio.canDecode()))
    const sound: RenderSound = { keep: withSound, silences: [], beep: false }
    const pieces: Piece[] = [{ id: 1, start: job.start, end, speed: 1, reverse: true }]
    const blob = await encode(opened, { pieces, sound }, await previewSettings(size, withSound), onProgress)
    return { kind: 'reverse-preview', blob }
  } catch (error) {
    throw toJobError(error, 'unexpected')
  } finally {
    opened.input.dispose()
  }
}
