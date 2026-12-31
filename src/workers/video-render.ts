/**
 * Gravação do Editar vídeo, no Worker de vídeo: o plano de um arquivo (core/video/project: `RenderPlan`) vira o
 * vídeo, de uma vez, a partir de um ou mais vídeos (a fila do original, core/video/clips). Quatro caminhos (`saveMode`):
 *
 * - copiar: um trecho só, na velocidade normal, sem nada desenhado e com o som como está (ou sem ele): imagem e
 *   som copiados sem refazer, como o corte exato (a imagem só é refeita quando o começo não cai num quadro-chave);
 * - copiar a imagem: o mesmo, com o som refeito (mudo em trechos ou com um som novo);
 * - desenhar: o mesmo trecho com algo desenhado ou enquadrado e o som como está: a imagem é refeita como abaixo, e o
 *   som, copiado;
 * - refazer: todo o resto. Cada quadro é desenhado num canvas (em pé, girado, recortado e encaixado no quadro do
 *   arquivo, com a cor, as imagens, os textos, as legendas e a marca d'água por cima) e gravado no tempo do vídeo
 *   editado: os pedaços acelerados perdem quadros (até 60 por segundo), os lentos ficam mais tempo na tela, os
 *   invertidos são lidos em janelas, do fim para o começo, e o quadro parado se repete. O som de cada pedaço é lido,
 *   mudo nos trechos pedidos, invertido e esticado (sem mudar o tom) junto com a imagem, e o som novo entra por cima.
 *
 * Tudo no aparelho: os arquivos são lidos aos pedaços e o resultado é montado na memória do Worker. O arquivo sai no
 * formato e nas medidas (com o enquadramento) do primeiro vídeo que toca.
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
import { openBitmap } from '../core/image/open-bitmap'
import type { Dimensions } from '../core/image/resize'
import { reencodedAudioBitrate } from '../core/video/audio'
import { clipEdges, clipsInUse, pieceClip } from '../core/video/clips'
import { encodableSize } from '../core/video/crop'
import { applyColorMatrix, colorMatrix } from '../core/video/effects'
import { VIDEO_FORMATS } from '../core/video/formats'
import { PLAIN_FRAME, contentBox, frameMatrix, framedSize, leavesRoom, outputSize, type VideoFrame } from '../core/video/frame'
import { lookFonts, type VideoLook } from '../core/video/look'
import { cuesAt, drawImage, drawMark, drawSubtitles, imageShownAt, markLayout, type OverlayCanvas } from '../core/video/overlays'
import { musicGain, musicPosition, originalGain, type RenderMusic } from '../core/video/music'
import { hasSoundTrack, hearsOriginal, sanitizePlan, saveMode, type PlanRequest, type RenderPlan, type RenderSound } from '../core/video/project'
import { MAX_STILLS } from '../core/video/stills'
import { canvasMeasure, drawText, layoutText, textsAt, type TextCanvas } from '../core/video/text'
import { createTimeStretcher } from '../core/video/time-stretch'
import { editedDuration, isFreeze, pieceLength, pieceOffsets, sourceTimeAt, type Piece } from '../core/video/timeline'
import { TIME_TOLERANCE } from '../core/video/trim'
import { zoomAt, zoomMatrix } from '../core/video/zoom'
import { PcmWriter, openAudio, readAllPcm, readPcm, type OpenedAudio } from './media/pcm'
import { withEncoderRate } from './encoder-rate'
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
  frameRateOf,
  openVideo,
  outputFormatFor,
  playableDuration,
  qualityBitrate,
  reading,
  throttled,
  toJobError,
  transcodeOptions,
  type OpenedVideo,
  type ProgressReporter,
} from './video-common'
import type { FramesJob, FramesOutput, RenderJob, RenderOutput, ReversePreviewJob, ReversePreviewOutput } from './video-protocol'

/** O som é refeito em 48 kHz, estéreo (o Opus só trabalha nessa taxa). */
const RATE = 48_000
const CHANNELS = 2
/** Blocos do som misturado com o som novo. */
const BLOCK = 4096

/** Acelerado, o vídeo não passa de 60 quadros por segundo: os quadros a mais saem, como em qualquer vídeo acelerado. */
const MAX_FRAME_RATE = 60
/** Quanto um quadro pode adiantar em relação ao ritmo de 60 por segundo: meio quadro. */
const EARLY_FRAME = 0.5 / MAX_FRAME_RATE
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

/* Os vídeos da fila */

/** Um vídeo da fila, aberto. */
interface Source {
  opened: OpenedVideo
  /** Onde ele começa no original (a fila dos vídeos). */
  start: number
  duration: number
  /** Medidas do quadro como ele aparece. */
  size: Dimensions
}

interface Sources {
  list: Source[]
  /** Onde cada vídeo começa, e o fim da fila. */
  edges: number[]
  dispose(): void
}

/** Abre os vídeos, na ordem da fila, com a duração e as medidas de cada um (as mesmas que o `inspect` deu). */
async function openSources(files: readonly Blob[]): Promise<Sources> {
  if (!Array.isArray(files) || files.length === 0 || !files.every((file) => file instanceof Blob)) throw new JobError('unexpected')
  const list: Source[] = []
  const dispose = () => {
    for (const source of list) source.opened.input.dispose()
  }
  try {
    let start = 0
    for (const file of files) {
      const opened = await openVideo(file)
      try {
        const duration = await reading(playableDuration(opened))
        list.push({ opened, start, duration, size: await reading(displaySize(opened.video)) })
        start += duration
      } catch (error) {
        opened.input.dispose()
        throw error
      }
    }
  } catch (error) {
    dispose()
    throw error
  }
  return { list, edges: clipEdges(list), dispose }
}

/** O vídeo de um pedaço. */
const sourceOf = (sources: Sources, piece: Piece): Source => sources.list[pieceClip(sources.edges, piece)] ?? (sources.list[0] as Source)

/** O pedaço em segundos do vídeo dele. */
const localPiece = (piece: Piece, source: Source): Piece => ({ ...piece, start: Math.max(0, piece.start - source.start), end: Math.max(0, piece.end - source.start) })

/** Os vídeos que tocam nos pedaços, na ordem em que aparecem. */
const usedSources = (sources: Sources, pieces: readonly Piece[]): Source[] => clipsInUse(sources.edges, pieces).flatMap((index) => sources.list[index] ?? [])

/* Desenho dos quadros */

const loadTextFont = textFontLoader((self as unknown as { fonts?: { add(face: FontFace): unknown } }).fonts)

/** Lado do borrão das sobras: o vídeo minúsculo esticado é um borrão barato, quadro a quadro (como no Mudar proporção). */
const BLUR_SIDE = 48
/** O escuro por cima do borrão, para o vídeo se destacar. */
const BLUR_SHADE = 'rgb(0 0 0 / 0.35)'

/** O que vai por cima, preparado uma vez: as imagens lidas e as fontes carregadas. */
interface Overlays {
  bitmaps: Map<number, ImageBitmap>
  dispose(): void
}

async function prepareOverlays(look: VideoLook | undefined): Promise<Overlays> {
  const bitmaps = new Map<number, ImageBitmap>()
  const dispose = () => {
    for (const bitmap of bitmaps.values()) bitmap.close()
  }
  try {
    for (const image of look?.images ?? []) bitmaps.set(image.id, await openBitmap(image.file))
    if (look) await Promise.all(lookFonts(look).map((id) => loadTextFont(id)))
  } catch (error) {
    dispose()
    throw toJobError(error, 'unexpected')
  }
  return { bitmaps, dispose }
}

/** Desenha um quadro: a amostra e o tempo dela no original. */
type Paint = (sample: VideoSample, sourceTime: number) => void

/**
 * O desenho de cada quadro no canvas do arquivo (`size`): o vídeo em pé, girado, recortado e encaixado (com o fundo
 * borrado ou numa cor nas sobras), a cor por cima disso e, sem filtro, as imagens, os textos, as legendas e a marca
 * d'água do momento. Devolve um desenho por vídeo da fila: cada um tem as próprias medidas.
 */
function framePainter(context: OffscreenCanvasRenderingContext2D, size: Dimensions, look: VideoLook | undefined, frame: VideoFrame, overlays: Overlays) {
  const matrix = look?.color ? colorMatrix(look.color) : null
  const texts = look?.texts ?? []
  const target = context as unknown as TextCanvas
  const overlay = context as unknown as OverlayCanvas & Pick<OffscreenCanvasRenderingContext2D, 'drawImage'>
  const measure = canvasMeasure(target)
  const mark = look?.mark
    ? markLayout(look.mark, size, (text, font) => {
        context.font = font
        return context.measureText(text).width
      })
    : null
  const small = new OffscreenCanvas(BLUR_SIDE, Math.max(2, Math.round((BLUR_SIDE * size.height) / size.width)))
  const blur = small.getContext('2d', { alpha: false })

  return (source: Dimensions): Paint => {
    const content = framedSize(source, frame)
    const box = contentBox(content, size, frame.fill === 'cover' ? 'cover' : 'contain')
    const place = frameMatrix(source, frame, box)
    const room = leavesRoom(box, size)
    const smallBox = contentBox(content, small, 'cover')
    const smallPlace = frameMatrix(source, frame, smallBox)
    return (sample, sourceTime) => {
      const zoom = zoomAt(look?.zooms ?? [], sourceTime)
      context.save()
      if (zoom) context.setTransform(...zoomMatrix(zoom, size))
      if (room) {
        if (frame.fill === 'blur' && blur) {
          blur.setTransform(1, 0, 0, 1, smallBox.x, smallBox.y)
          blur.transform(...smallPlace)
          sample.draw(blur, 0, 0, source.width, source.height)
          context.drawImage(small, 0, 0, size.width, size.height)
          context.fillStyle = BLUR_SHADE
        } else context.fillStyle = frame.color
        context.fillRect(0, 0, size.width, size.height)
      }
      context.save()
      context.beginPath()
      context.rect(box.x, box.y, box.width, box.height)
      context.clip()
      context.translate(box.x, box.y)
      context.transform(...place)
      sample.draw(context, 0, 0, source.width, source.height)
      context.restore()
      context.restore()
      if (matrix) {
        const image = context.getImageData(0, 0, size.width, size.height)
        applyColorMatrix(image.data, matrix)
        context.putImageData(image, 0, 0)
      }
      for (const image of look?.images ?? []) {
        const bitmap = overlays.bitmaps.get(image.id)
        if (bitmap && imageShownAt(image, sourceTime)) drawImage(overlay, bitmap, image, size)
      }
      for (const text of textsAt(texts, sourceTime)) drawText(target, text, layoutText(text, size, measure))
      if (look?.subtitles) drawSubtitles(overlay, look.subtitles, cuesAt(look.subtitles, sourceTime), size)
      if (look?.mark && mark) drawMark(overlay, look.mark, mark)
    }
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

/**
 * No máximo 60 quadros por segundo, contados pelo ritmo e não pela distância até o quadro anterior: o WEBM arredonda os
 * tempos (17, 33 e 50 ms) e os celulares gravam com intervalos desiguais, e um vídeo de 60 perdia um terço dos quadros
 * por décimos de milésimo. Um quadro pode adiantar meio passo, mas o seguinte é cobrado a partir do ritmo.
 */
function frameWriter(source: CanvasSource): FrameWriter {
  let due = Number.NEGATIVE_INFINITY
  const fits = (time: number) => time >= due - EARLY_FRAME - 1e-6
  return {
    fits,
    async add(time, duration) {
      if (!fits(time)) return false
      due = Math.max(due, time) + 1 / MAX_FRAME_RATE
      await source.add(time, Math.max(duration, 1e-3))
      return true
    },
  }
}

/** O que os pedaços de um vídeo da fila usam para ler e desenhar os quadros; os tempos são os do vídeo. */
interface FrameContext {
  sink: VideoSampleSink
  canvas: OffscreenCanvas
  context: OffscreenCanvasRenderingContext2D
  paint: Paint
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
 * 48 kHz desde o zero do original, a fila dos vídeos).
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
    if (written >= total) break
    if (length <= 0) continue
    yield length === planes[0]?.length ? planes : planes.map((plane) => plane.subarray(0, length).slice())
    written += length
    // Completo, para de ler (um áudio que se repete não acaba sozinho).
    if (written >= total) break
  }
  for (; written < total; written += Math.min(RATE, total - written)) yield silence(Math.min(RATE, total - written))
}

/** O som do original num pedaço (no vídeo que começa em `offset`): mudo nos trechos pedidos, invertido e esticado, como a imagem. */
async function* pieceSound(track: InputAudioTrack, piece: Piece, offset: number, sound: RenderSound): AsyncGenerator<Planes> {
  const stretcher = piece.speed === 1 ? null : createTimeStretcher(CHANNELS, RATE, piece.speed)
  const ranges = sound.silences.filter((range) => range.end > piece.start && range.start < piece.end)
  const prepare = (planes: Planes, at: number): Planes => {
    if (ranges.length > 0) muteRanges(planes, at, ranges, sound.beep)
    return planes
  }
  const local = { start: Math.max(0, piece.start - offset), end: piece.end - offset }
  const start = Math.round(piece.start * RATE)
  if (piece.reverse) {
    const planes = prepare(await readAllPcm(track, { ...local, rate: RATE, channels: CHANNELS }), start)
    for (const plane of planes) plane.reverse()
    yield stretcher ? stretcher.push(planes) : planes
  } else {
    let at = start
    for await (const block of readPcm(track, { ...local, rate: RATE, channels: CHANNELS })) {
      const planes = prepare(block, at)
      at += planes[0]?.length ?? 0
      yield stretcher ? stretcher.push(planes) : planes
    }
  }
  if (stretcher) yield stretcher.flush()
}

/** O som do vídeo editado (sem o som novo): pedaço por pedaço, cada um com a duração exata dele na imagem. */
async function* originalSound(sources: Sources, pieces: readonly Piece[], sound: RenderSound): AsyncGenerator<Planes> {
  const offsets = pieceOffsets(pieces)
  const total = editedDuration(pieces)
  for (const [index, piece] of pieces.entries()) {
    const offset = offsets[index] ?? 0
    const length = Math.round((offset + pieceLength(piece)) * RATE) - Math.round(offset * RATE)
    const source = sourceOf(sources, piece)
    const track = !isFreeze(piece) && hearsOriginal(sound, source.opened.audio !== null, total) ? source.opened.audio : null
    yield* exactly(track ? pieceSound(track, piece, source.start, sound) : null, length)
  }
}

/** Um áudio adicionado, aberto; arquivo que não abre vira um erro próprio (a pessoa troca o áudio). */
async function openMusic(file: Blob): Promise<OpenedAudio> {
  try {
    return await openAudio(file)
  } catch (error) {
    if (import.meta.env.DEV) console.error(error)
    throw new JobError('music-unreadable')
  }
}

/** Antes de gravar, confere se cada áudio adicionado abre (depois, cada um só é aberto quando o trecho dele chega). */
async function checkMusic(sound: RenderSound) {
  for (const file of new Set(sound.music.map((music) => music.file))) (await openMusic(file)).input.dispose()
}

/** Um áudio adicionado do segundo `from` (dentro do trecho) em diante, repetido se pedido. */
async function* musicSamples(opened: OpenedAudio, music: RenderMusic, from: number): AsyncGenerator<Planes> {
  const position = musicPosition(music, opened.duration, from)
  if (position === null) return
  yield* readPcm(opened.track, { start: position, rate: RATE, channels: CHANNELS })
  while (music.loop && opened.duration - music.skip > 0.05) {
    let read = 0
    for await (const planes of readPcm(opened.track, { start: music.skip, rate: RATE, channels: CHANNELS })) {
      read += planes[0]?.length ?? 0
      yield planes
    }
    // Um arquivo que não entrega som não pode se repetir para sempre.
    if (read === 0) return
  }
}

/** Um áudio adicionado durante a gravação: aberto quando o trecho dele chega e fechado quando acaba. */
interface MusicReader {
  music: RenderMusic
  /** Onde o trecho começa e termina, em amostras do arquivo que sai. */
  first: number
  last: number
  opened: OpenedAudio | null
  blocks: AsyncGenerator<Planes> | null
}

function closeReader(reader: MusicReader) {
  void reader.blocks?.return(undefined)
  reader.opened?.input.dispose()
  reader.blocks = null
  reader.opened = null
}

/**
 * Grava o som do arquivo: o dos vídeos (como ficou) e, por cima, os áudios adicionados, cada um no trecho dele, com
 * o volume, a subida e a descida. No trecho de um áudio, o som do vídeo fica no volume escolhido nele (ou some).
 */
async function writeSound(writer: PcmWriter, sources: Sources, plan: Pick<RenderPlan, 'pieces' | 'sound'>) {
  const total = Math.round(editedDuration(plan.pieces) * RATE)
  const { sound } = plan
  const base = exactly(originalSound(sources, plan.pieces, sound), total)
  if (sound.music.length === 0) {
    for await (const planes of base) await writer.write(planes)
    return
  }
  const original = rechunk(base, BLOCK)
  const readers: MusicReader[] = sound.music.map((music) => ({
    music,
    first: Math.max(0, Math.round(music.start * RATE)),
    last: Math.min(total, Math.round(music.end * RATE)),
    opened: null,
    blocks: null,
  }))
  try {
    for (let done = 0; done < total; ) {
      const size = Math.min(BLOCK, total - done)
      const fromVideo = await original.next()
      const active = readers.filter((reader) => reader.first < done + size && reader.last > done)
      for (const reader of active) {
        if (reader.blocks) continue
        // Aberto no começo de um bloco: o silêncio até o trecho mantém o áudio alinhado com os blocos seguintes.
        const opened = await openMusic(reader.music.file)
        reader.opened = opened
        const lead = silence(Math.max(0, reader.first - done))
        reader.blocks = rechunk(exactly(prefixed(lead, musicSamples(opened, reader.music, reader.first / RATE)), reader.last - done), BLOCK)
      }
      const added = await Promise.all(
        active.map(async (reader) => {
          const next = await reader.blocks?.next()
          return next && !next.done ? next.value : undefined
        }),
      )
      const music = active.map((reader) => reader.music)
      const video = fromVideo.done ? undefined : fromVideo.value
      const out = silence(size)
      const gains = active.map(() => new Float32Array(size))
      const videoGains = new Float32Array(size)
      for (let index = 0; index < size; index += 1) {
        const time = (done + index) / RATE
        videoGains[index] = originalGain(music, time)
        for (const [which, item] of music.entries()) {
          const row = gains[which]
          if (row) row[index] = musicGain(item, time)
        }
      }
      for (const [channel, plane] of out.entries()) {
        const a = video?.[channel]
        for (let index = 0; index < size; index += 1) {
          let sum = (a?.[index] ?? 0) * (videoGains[index] ?? 1)
          for (const [which, planes] of added.entries()) sum += (planes?.[channel]?.[index] ?? 0) * (gains[which]?.[index] ?? 0)
          plane[index] = softLimit(sum)
        }
      }
      await writer.write(out)
      done += size
      for (const reader of active) if (reader.last <= done) closeReader(reader)
    }
  } finally {
    for (const reader of readers) closeReader(reader)
  }
}

/** Um bloco antes dos outros. */
async function* prefixed(first: Planes, rest: AsyncIterable<Planes>): AsyncGenerator<Planes> {
  if ((first[0]?.length ?? 0) > 0) yield first
  yield* rest
}

/** O codec do som do arquivo (AAC no MP4, no MOV e no MKV; Opus no WEBM). */
async function soundCodec(opened: OpenedVideo): Promise<AudioCodec> {
  const codec = await getFirstEncodableAudioCodec(AUDIO_CODECS[opened.format], STEREO_48K)
  if (!codec) throw new JobError('audio-encode-unsupported')
  return codec
}

/** O som dos vídeos precisa ser lido (ele toca no resultado e é refeito). */
async function checkSoundDecode(sources: readonly Source[], sound: RenderSound, total: number) {
  for (const { opened } of sources) {
    if (opened.audio && hearsOriginal(sound, true, total) && !(await opened.audio.canDecode())) throw new JobError('decode-unsupported')
  }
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
 * Um trecho de um vídeo com a imagem copiada e o som refeito. `null` quando o começo não cai num quadro-chave: aí a
 * imagem também é refeita, pelo caminho comum.
 */
async function copyVideoWithSound(sources: Sources, plan: Pick<RenderPlan, 'pieces' | 'sound'>, onProgress: ProgressReporter): Promise<RenderOutput | null> {
  const [only] = plan.pieces
  if (!only) throw new JobError('unexpected')
  const source = sourceOf(sources, only)
  const { opened } = source
  const piece = localPiece(only, source)
  const keyStart = await reading(copyableStart(opened.video, piece.start))
  if (keyStart === null) return null
  await checkSoundDecode([source], plan.sound, editedDuration(plan.pieces))
  const codec = await soundCodec(opened)
  const quality = await soundQuality(opened)
  await checkMusic(plan.sound)
  const report = throttled(onProgress)
  const whole = piece.start <= TIME_TOLERANCE && piece.end >= source.duration - TIME_TOLERANCE
  let trimmed: OpenedVideo | null = null
  try {
    // Fora do vídeo inteiro, primeiro o trecho da imagem é copiado sozinho; depois ele ganha o som novo.
    if (!whole) {
      const blob = await convert(opened, { trim: { start: keyStart, end: piece.end }, video: {}, audio: { discard: true } }, (value) => report(value / 2))
      trimmed = await openVideo(blob)
    }
    const writeAudio = (writer: PcmWriter) => writeSound(writer, sources, plan)
    const blob = await muxWithSound(trimmed ?? opened, writeAudio, codec, quality, (value) => report(whole ? value : 0.5 + value / 2))
    return { kind: 'render', blob, copied: true }
  } finally {
    trimmed?.input.dispose()
  }
}

/** Quadros por segundo do vídeo editado, em média: cada pedaço na velocidade dele, no máximo 60, e 15 nos parados. */
async function editedFrameRate(sources: Sources, pieces: readonly Piece[]): Promise<number> {
  let frames = 0
  for (const piece of pieces) {
    const rate = isFreeze(piece) ? 1 / FREEZE_STEP : (await frameRateOf(sourceOf(sources, piece).opened.video)) * piece.speed
    frames += pieceLength(piece) * Math.min(MAX_FRAME_RATE, rate)
  }
  return frames / editedDuration(pieces)
}

interface EncodeSettings {
  size: Dimensions
  videoCodec: VideoCodec
  videoQuality: Quality
  /** Sem ele, o arquivo sai sem som; `copy`: o som do vídeo, copiado sem refazer (um trecho só, para a frente). */
  audio: { codec: AudioCodec; quality: Quality } | 'copy' | null
  container: { format: OutputFormat; mimeType: string }
}

type EncodePlan = Pick<RenderPlan, 'pieces' | 'look' | 'frame' | 'sound'>

/** Refaz o vídeo: cada quadro desenhado no tempo do vídeo editado, e o som ao lado. */
async function encode(sources: Sources, plan: EncodePlan, settings: EncodeSettings, onProgress: ProgressReporter): Promise<Blob> {
  const { size } = settings
  const total = editedDuration(plan.pieces)
  const canvas = new OffscreenCanvas(size.width, size.height)
  // Com cor, todo quadro é lido de volta: o navegador guarda o canvas na memória comum, não na da placa de vídeo.
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: Boolean(plan.look?.color && colorMatrix(plan.look.color)) })
  if (!context) throw new JobError('memory')
  context.imageSmoothingQuality = 'high'
  const overlays = await prepareOverlays(plan.look)
  await checkMusic(plan.sound).catch((error: unknown) => {
    overlays.dispose()
    throw error
  })
  try {
    const output = new Output({ format: settings.container.format, target: new BufferTarget() })
    const videoSource = new CanvasSource(canvas, { codec: settings.videoCodec, quality: settings.videoQuality })
    output.addVideoTrack(videoSource)
    const audioSource = settings.audio && settings.audio !== 'copy' ? new AudioSampleSource({ codec: settings.audio.codec, quality: settings.audio.quality }) : null
    if (audioSource) output.addAudioTrack(audioSource)
    const [only] = plan.pieces
    const lead = only && sourceOf(sources, only)
    const copied = settings.audio === 'copy' && only && lead?.opened.audio ? await soundCopier(lead.opened.audio, localPiece(only, lead)) : null
    if (copied) output.addAudioTrack(copied.source)
    await output.start()
    const report = throttled(onProgress)
    const painter = framePainter(context, size, plan.look, plan.frame, overlays)
    const writer = frameWriter(videoSource)
    const contexts = new Map<Source, FrameContext>()
    const contextFor = async (source: Source): Promise<FrameContext> => {
      const known = contexts.get(source)
      if (known) return known
      const paint = painter(source.size)
      const reversed = plan.pieces.some((piece) => piece.reverse && sourceOf(sources, piece) === source)
      const created: FrameContext = {
        sink: new VideoSampleSink(source.opened.video),
        canvas,
        context,
        paint: (sample, local) => paint(sample, local + source.start),
        writer,
        window: reversed ? await reverseWindow(source.opened, size) : REVERSE_WINDOW.max,
        firstTimestamp: await source.opened.video.getFirstTimestamp(),
      }
      contexts.set(source, created)
      return created
    }
    const frames = async () => {
      const offsets = pieceOffsets(plan.pieces)
      const progress = (time: number) => report(time / Math.max(0.1, total))
      for (const [index, piece] of plan.pieces.entries()) {
        const offset = offsets[index] ?? 0
        const source = sourceOf(sources, piece)
        const frameContext = await contextFor(source)
        const local = localPiece(piece, source)
        if (isFreeze(piece)) await frozenFrames(frameContext, local, offset, progress)
        else if (piece.reverse) await reversedFrames(frameContext, local, offset, progress)
        else await forwardFrames(frameContext, local, offset, progress)
      }
      videoSource.close()
    }
    const sound = async () => {
      if (copied) await copied.copy()
      if (!audioSource) return
      await writeSound(new PcmWriter(audioSource, RATE), sources, plan)
      audioSource.close()
    }
    await withEncoderRate(await editedFrameRate(sources, plan.pieces), async () => {
      await Promise.all([frames(), sound()])
      await output.finalize()
    })
    const { buffer } = output.target
    if (!buffer) throw new JobError('unexpected')
    return new Blob([buffer], { type: settings.container.mimeType })
  } finally {
    overlays.dispose()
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

/** Todos os vídeos dos pedaços precisam ter os quadros lidos. */
async function checkVideoDecode(used: readonly Source[]) {
  for (const { opened } of used) if (!(await reading(opened.video.canDecode()))) throw new JobError('decode-unsupported')
}

/**
 * Medidas, codecs e taxas do vídeo refeito: no formato do primeiro vídeo que toca, nas medidas dele com o
 * enquadramento, e com a qualidade do melhor dos vídeos (nunca acima do que eles têm).
 */
async function encodeSettings(used: readonly Source[], plan: EncodePlan, copySound = false): Promise<EncodeSettings> {
  const [lead] = used
  if (!lead) throw new JobError('unexpected')
  await checkVideoDecode(used)
  const { format } = lead.opened
  const size = outputSize(lead.size, plan.frame)
  const bitrates = await Promise.all(used.map((source) => reading(qualityBitrate(source.opened, size, format))))
  const videoQuality = new Quality({ bitrate: Math.max(...bitrates) })
  const videoCodec = await getFirstEncodableVideoCodec(TRANSCODE_CODECS[format], { ...size, quality: videoQuality })
  if (!videoCodec) throw new JobError('encode-unsupported')
  const { sound } = plan
  let audio: EncodeSettings['audio'] = null
  if (copySound) audio = lead.opened.audio && sound.keep ? 'copy' : null
  else if (hasSoundTrack(sound, used.some((source) => source.opened.audio !== null))) {
    await checkSoundDecode(used, sound, editedDuration(plan.pieces))
    audio = { codec: await soundCodec(lead.opened), quality: await soundQuality(lead.opened) }
  }
  const container = { format: outputFormatFor(format), mimeType: VIDEO_FORMATS[format].mimeType }
  return { size, videoCodec, videoQuality, audio, container }
}

export async function render(job: RenderJob, onProgress: ProgressReporter): Promise<RenderOutput> {
  const sources = await openSources(job.files)
  try {
    // O pedido vem de outra thread: pedaço, som, quadro ou desenho fora do lugar é recusado.
    const plan = sanitizePlan(job, sources.edges)
    if (!plan) throw new JobError('unexpected')
    const used = usedSources(sources, plan.pieces)
    const mode = saveMode(plan, used.some((source) => source.opened.audio !== null))
    const [only] = plan.pieces
    const [lead] = used
    if (mode === 'copy' && only && lead) return await copyClip(lead.opened, localPiece(only, lead), plan.sound, onProgress)
    if (mode === 'copy-video') {
      const copied = await copyVideoWithSound(sources, plan, onProgress)
      if (copied) return copied
    }
    const blob = await encode(sources, plan, await encodeSettings(used, plan, mode === 'draw'), onProgress)
    return { kind: 'render', blob, copied: false }
  } catch (error) {
    throw toJobError(error, 'unexpected')
  } finally {
    sources.dispose()
  }
}

/* Quadros e capa */

const FRAME_FORMATS = ['jpeg', 'png']
const JPEG_QUALITY = 0.92

/**
 * Imagens do vídeo editado nos momentos pedidos (em segundos dele), com tudo o que a pessoa mudou: o enquadramento,
 * a cor, as imagens, os textos, as legendas e a marca d'água.
 */
export async function frames(job: FramesJob, onProgress: ProgressReporter): Promise<FramesOutput> {
  const valid =
    FRAME_FORMATS.includes(job.format) &&
    Number.isInteger(job.side) &&
    job.side >= 0 &&
    job.side <= 8192 &&
    Array.isArray(job.times) &&
    job.times.length >= 1 &&
    job.times.length <= MAX_STILLS &&
    job.times.every((time) => typeof time === 'number' && Number.isFinite(time) && time >= 0)
  if (!valid) throw new JobError('unexpected')
  const sources = await openSources(job.files)
  try {
    const request: PlanRequest = { pieces: job.pieces, sound: { keep: false, silences: [], beep: false, music: [] }, ...(job.look && { look: job.look }), ...(job.frame && { frame: job.frame }) }
    const plan = sanitizePlan(request, sources.edges)
    if (!plan) throw new JobError('unexpected')
    const total = editedDuration(plan.pieces)
    if (job.times.some((time) => time > total + TIME_TOLERANCE)) throw new JobError('unexpected')
    const used = usedSources(sources, plan.pieces)
    const [lead] = used
    if (!lead) throw new JobError('unexpected')
    await checkVideoDecode(used)
    const full = outputSize(lead.size, plan.frame)
    const scale = job.side > 0 ? Math.min(1, job.side / Math.max(full.width, full.height)) : 1
    const size = { width: Math.max(1, Math.round(full.width * scale)), height: Math.max(1, Math.round(full.height * scale)) }
    const canvas = new OffscreenCanvas(size.width, size.height)
    const context = canvas.getContext('2d', { alpha: false, willReadFrequently: Boolean(plan.look?.color && colorMatrix(plan.look.color)) })
    if (!context) throw new JobError('memory')
    context.imageSmoothingQuality = 'high'
    const overlays = await prepareOverlays(plan.look)
    try {
      const painter = framePainter(context, size, plan.look, plan.frame, overlays)
      const readers = new Map<Source, { sink: VideoSampleSink; paint: Paint; first: number }>()
      const report = throttled(onProgress)
      const images: FramesOutput['images'] = []
      for (const [index, time] of job.times.entries()) {
        const { index: at, time: sourceTime } = sourceTimeAt(plan.pieces, Math.min(time, total))
        const piece = plan.pieces[at]
        if (!piece) continue
        const source = sourceOf(sources, piece)
        let reader = readers.get(source)
        if (!reader) {
          reader = { sink: new VideoSampleSink(source.opened.video), paint: painter(source.size), first: await source.opened.video.getFirstTimestamp() }
          readers.set(source, reader)
        }
        const local = Math.max(0, sourceTime - source.start)
        const sample = (await reading(reader.sink.getSample(local))) ?? (await reading(reader.sink.getSample(reader.first)))
        if (sample) {
          reader.paint(sample, sourceTime)
          sample.close()
          images.push({ blob: await canvas.convertToBlob({ type: `image/${job.format}`, quality: JPEG_QUALITY }), time })
        }
        report((index + 1) / job.times.length)
      }
      if (images.length === 0) throw new JobError('unexpected')
      return { kind: 'frames', images, width: size.width, height: size.height }
    } finally {
      overlays.dispose()
    }
  } catch (error) {
    throw toJobError(error, 'unexpected')
  } finally {
    sources.dispose()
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
  const sources = await openSources([job.file])
  try {
    const [source] = sources.list
    if (!source) throw new JobError('unexpected')
    const { opened, duration } = source
    const end = Math.min(job.end, duration)
    const valid = Number.isFinite(job.start) && job.start >= 0 && end - job.start >= 0.01
    if (!valid) throw new JobError('unexpected')
    if (!(await reading(opened.video.canDecode()))) throw new JobError('decode-unsupported')
    const scale = Math.min(1, PREVIEW_LONG_SIDE / Math.max(source.size.width, source.size.height))
    const size = encodableSize({ width: Math.max(2, Math.round(source.size.width * scale)), height: Math.max(2, Math.round(source.size.height * scale)) })
    const withSound = opened.audio !== null && (await reading(opened.audio.canDecode()))
    const sound: RenderSound = { keep: withSound, silences: [], beep: false, music: [] }
    const pieces: Piece[] = [{ id: 1, start: job.start, end, speed: 1, reverse: true }]
    const blob = await encode(sources, { pieces, sound, frame: PLAIN_FRAME }, await previewSettings(size, withSound), onProgress)
    return { kind: 'reverse-preview', blob }
  } catch (error) {
    throw toJobError(error, 'unexpected')
  } finally {
    sources.dispose()
  }
}
