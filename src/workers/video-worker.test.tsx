import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, WebMOutputFormat, canEncodeAudio } from 'mediabunny'
import { afterAll, describe, expect, it } from 'vitest'
import comSomUrl from '../../tests/fixtures/videos/com-som.mov?url'
import cortadoUrl from '../../tests/fixtures/videos/cortado.mp4?url'
import detalhadoUrl from '../../tests/fixtures/videos/detalhado.mp4?url'
import giradoUrl from '../../tests/fixtures/videos/girado.mp4?url'
import jaComprimidoUrl from '../../tests/fixtures/videos/ja-comprimido.mp4?url'
import longoUrl from '../../tests/fixtures/videos/longo.mp4?url'
import quadrantesMkvUrl from '../../tests/fixtures/videos/quadrantes.mkv?url'
import quadrantesUrl from '../../tests/fixtures/videos/quadrantes.mov?url'
import quadrantesWebmUrl from '../../tests/fixtures/videos/quadrantes.webm?url'
import segundosMp4Url from '../../tests/fixtures/videos/segundos.mp4?url'
import segundosWebmUrl from '../../tests/fixtures/videos/segundos.webm?url'
import soAudioUrl from '../../tests/fixtures/videos/so-audio.mp4?url'
import somPcmUrl from '../../tests/fixtures/videos/som-pcm.mov?url'
import textoUrl from '../../tests/fixtures/videos/texto.mp4?url'
import { NO_COLOR } from '../core/video/effects'
import { PLAIN_FRAME, turnFrame, type VideoFrame } from '../core/video/frame'
import { MARK_DEFAULTS, SUBTITLE_DEFAULTS } from '../core/video/overlays'
import type { RenderMusic } from '../core/video/music'
import type { RenderSound } from '../core/video/project'
import type { VideoText } from '../core/video/text'
import type { Piece } from '../core/video/timeline'
import { audioPackets, measureTone, readAudio } from '../test/audio-reader'
import { decodeGif } from '../test/format-readers'
import { classify, fixtureBlob, readVideo, videoPackets, videoTimes } from '../test/video-reader'
import { VideoJobError, createVideoWorkerClient, isAbortError } from './video-client'
import type { ConvertJob, ExtractAudioJob, FramesJob, GifJob, RenderJob } from './video-protocol'

// Worker real, no Chromium: confere formato, codec, duração, medidas, cores dos quadros e faixas do resultado.
// Vídeos de teste (tests/fixtures/videos): "segundos" troca de cor a cada segundo (vermelho, verde, azul,
// amarelo), com quadros-chave em 0, 1, 2 e 3 s no MP4 e em 0 e 2 s no WEBM; "quadrantes" tem uma cor por quadrante.
const client = createVideoWorkerClient()
afterAll(() => client.dispose())

const SLOW = { timeout: 30_000 }

/** Dois segundos de ruído colorido em 640 × 360: nenhum codificador o deixa pequeno. */
async function noiseVideo(): Promise<Blob> {
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const canvas = new OffscreenCanvas(640, 360)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Sem canvas')
  const source = new CanvasSource(canvas, { codec: 'avc', quality: new Quality({ bitrate: 20_000_000 }) })
  output.addVideoTrack(source, { frameRate: 30 })
  await output.start()
  const image = context.createImageData(640, 360)
  const pixels = new Uint32Array(image.data.buffer)
  let seed = 7
  for (let frame = 0; frame < 60; frame += 1) {
    for (let index = 0; index < pixels.length; index += 1) {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) | 0
      pixels[index] = seed | 0xff000000
    }
    context.putImageData(image, 0, 0)
    await source.add(frame / 30, 1 / 30)
  }
  await output.finalize()
  return new Blob([output.target.buffer ?? new ArrayBuffer(0)], { type: 'video/mp4' })
}

/**
 * Um vídeo de `seconds` a `fps`, com uma textura que anda (o codificador precisa da taxa inteira) e os tempos passados
 * por `timeOf` (ex.: irregulares, como os de um celular).
 */
async function movingVideo(format: 'mp4' | 'webm', fps: number, seconds: number, timeOf = (frame: number) => frame / fps): Promise<Blob> {
  const output = new Output({ format: format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target: new BufferTarget() })
  const canvas = new OffscreenCanvas(640, 360)
  const context = canvas.getContext('2d')
  const texture = new OffscreenCanvas(900, 600)
  const pen = texture.getContext('2d')
  if (!context || !pen) throw new Error('Sem canvas')
  let seed = 7
  const next = (limit: number) => {
    seed = (seed * 16_807) % 2_147_483_647
    return seed % limit
  }
  for (let spot = 0; spot < 6000; spot += 1) {
    pen.fillStyle = `hsl(${next(360)} 60% ${30 + next(40)}%)`
    pen.fillRect(next(900), next(600), 4 + next(24), 4 + next(24))
  }
  const source = new CanvasSource(canvas, { codec: format === 'mp4' ? 'avc' : 'vp9', quality: new Quality({ bitrate: 12_000_000 }) })
  output.addVideoTrack(source)
  await output.start()
  const frames = Math.round(fps * seconds)
  for (let frame = 0; frame < frames; frame += 1) {
    const at = timeOf(frame)
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.translate(-(at * 77) % 200, -(at * 41) % 200)
    context.rotate(Math.sin(at) * 0.05)
    context.drawImage(texture, 0, 0)
    await source.add(at, timeOf(frame + 1) - at)
  }
  await output.finalize()
  return new Blob([output.target.buffer ?? new ArrayBuffer(0)], { type: `video/${format}` })
}

/** O começo do arquivo, como o de um envio que parou no meio. */
const cutShort = (blob: Blob, share: number) => blob.slice(0, Math.floor(blob.size * share), blob.type)

const canEncodeAac = () => canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48_000 })

describe('Worker de vídeo: abrir', () => {
  it('MP4 com som: formato, duração, medidas, codec e o que o navegador consegue fazer', async () => {
    const { info } = await client.run({ kind: 'inspect', file: await fixtureBlob(segundosMp4Url) })
    expect(info).toMatchObject({
      format: 'mp4',
      width: 320,
      height: 240,
      codec: 'avc',
      hasAudio: true,
      canTranscodeVideo: true,
      // Som do MP4 recodificado sai em AAC: o Firefox não codifica AAC.
      canTranscodeAudio: await canEncodeAac(),
      extraTracks: false,
    })
    expect(info.duration).toBeCloseTo(4, 1)
    // Som de 96 kbit/s nos vídeos de teste: a taxa medida entra na estimativa de tamanho ao comprimir.
    expect(info.audioBitrate).toBeGreaterThan(80_000)
    expect(info.audioBitrate).toBeLessThan(115_000)
  })

  it('mede o piso da taxa só em vídeo que não comprime (granulado)', SLOW, async () => {
    const common = await client.run({ kind: 'inspect', file: await fixtureBlob(detalhadoUrl), checkSizeControl: true })
    expect(common.info.controlsSize).toBe(true)
    expect(common.info.minVideoBitrate).toBeUndefined()

    const noise = await client.run({ kind: 'inspect', file: await noiseVideo(), checkSizeControl: true })
    expect(noise.info.minVideoBitrate).toBeGreaterThan(5_000_000)
  })

  it('WEBM e MOV são reconhecidos pelo conteúdo', async () => {
    const webm = await client.run({ kind: 'inspect', file: await fixtureBlob(segundosWebmUrl) })
    expect(webm.info).toMatchObject({ format: 'webm', codec: 'vp9', hasAudio: true })
    const mov = await client.run({ kind: 'inspect', file: await fixtureBlob(quadrantesUrl) })
    expect(mov.info).toMatchObject({ format: 'mov', codec: 'avc', hasAudio: false, width: 320, height: 240 })
  })

  it('MKV também é reconhecido pelo conteúdo', async () => {
    const { info } = await client.run({ kind: 'inspect', file: await fixtureBlob(quadrantesMkvUrl) })
    expect(info).toMatchObject({ format: 'mkv', codec: 'avc', hasAudio: true, audioCodec: 'aac', width: 320, height: 240 })
    expect(info.duration).toBeCloseTo(1, 1)
  })

  it('quadros por segundo do original (o modo Avançado do Comprimir os mostra)', async () => {
    const mp4 = await client.run({ kind: 'inspect', file: await fixtureBlob(segundosMp4Url) })
    expect(mp4.info.frameRate).toBeCloseTo(30, 0)
    const slow = await client.run({ kind: 'inspect', file: await fixtureBlob(detalhadoUrl) })
    expect(slow.info.frameRate).toBeCloseTo(6, 0)
  })

  it('vídeo girado: medidas do quadro como ele aparece', async () => {
    const { info } = await client.run({ kind: 'inspect', file: await fixtureBlob(giradoUrl) })
    expect(info).toMatchObject({ width: 240, height: 320 })
  })

  it('arquivo só de áudio, incompleto ou que não é vídeo: erro com código, sem travar', async () => {
    await expect(client.run({ kind: 'inspect', file: await fixtureBlob(soAudioUrl) })).rejects.toEqual(new VideoJobError('no-video'))
    await expect(client.run({ kind: 'inspect', file: await fixtureBlob(cortadoUrl) })).rejects.toEqual(new VideoJobError('read-failed'))
    await expect(client.run({ kind: 'inspect', file: await fixtureBlob(textoUrl) })).rejects.toEqual(new VideoJobError('read-failed'))
  })
})

/** Um trecho do original, para a frente e na velocidade normal (mude com `extra`). */
const clip = (start: number, end: number, extra: Partial<Piece> = {}): Piece => ({ id: 1, start, end, speed: 1, reverse: false, ...extra })
/** O som do vídeo como está. */
const SOUND: RenderSound = { keep: true, silences: [], beep: false, music: [] }
/** Um áudio adicionado (mude com `extra`): substitui o do vídeo nos 4 s, repetindo, sem subir nem baixar. */
const added = (file: Blob, extra: Partial<RenderMusic> = {}): RenderMusic => ({ file, start: 0, end: 4, skip: 0, loop: true, volume: 1, replace: true, originalVolume: 0, fadeIn: false, fadeOut: false, ...extra })
/** O pedido de gravar: um vídeo ou vários (a fila do original). */
const renderJob = (file: Blob | Blob[], pieces: Piece[], extra: Partial<RenderJob> = {}): RenderJob => ({ kind: 'render', files: Array.isArray(file) ? file : [file], pieces, sound: SOUND, ...extra })

describe('Worker de vídeo: gravar um trecho (Editar vídeo)', () => {
  it('começando no meio de um grupo de quadros: refaz a imagem e começa no quadro pedido, com som', SLOW, async () => {
    const progress: number[] = []
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(1.5, 3)]), { onProgress: (value) => progress.push(value) })
    expect(result.copied).toBe(false)
    expect(result.blob.type).toBe('video/mp4')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'MP4', videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
      expect(video.duration).toBeCloseTo(1.5, 1)
      expect(video.firstTimestamp).toBeGreaterThanOrEqual(0) // nada escondido antes do início
      expect(await video.colorAt(0, 160, 120)).toBe('green') // 1,5 s do original
      expect(await video.colorAt(0.45, 160, 120)).toBe('green')
      expect(await video.colorAt(0.55, 160, 120)).toBe('blue') // 2,05 s do original
      expect(await video.colorAt(1.45, 160, 120)).toBe('blue')
    } finally {
      video.dispose()
    }
    expect(progress.length).toBeGreaterThan(0)
    expect(progress.every((value, index) => value >= 0 && value <= 1 && value >= (progress[index - 1] ?? 0))).toBe(true)
  })

  it('começando num quadro-chave: copia sem refazer', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(2, 3)]))
    expect(result.copied).toBe(true)
    const video = await readVideo(result.blob)
    try {
      expect(video.duration).toBeCloseTo(1, 1)
      expect(video.firstTimestamp).toBeCloseTo(0, 3)
      expect(await video.colorAt(0, 160, 120)).toBe('blue')
      expect(video.audioCodec).toBe('aac')
    } finally {
      video.dispose()
    }
  })

  it('só o fim cortado: o vídeo é copiado do começo, sem refazer', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 2.5)]))
    expect(result.copied).toBe(true)
    const video = await readVideo(result.blob)
    try {
      expect(video.duration).toBeCloseTo(2.5, 1)
      expect(await video.colorAt(0, 160, 120)).toBe('red')
      expect(await video.colorAt(2.4, 160, 120)).toBe('blue')
    } finally {
      video.dispose()
    }
  })

  it('WEBM: começa no quadro pedido (o formato não guarda quadros antes do zero), com som em Opus', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(1.5, 3)]))
    expect(result.blob.type).toBe('video/webm')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'WebM', videoCodec: 'vp9', audioCodec: 'opus' })
      expect(video.firstTimestamp).toBeGreaterThanOrEqual(0)
      expect(video.duration).toBeCloseTo(1.5, 1)
      expect(await video.colorAt(0, 160, 120)).toBe('green')
      expect(await video.colorAt(1.45, 160, 120)).toBe('blue')
    } finally {
      video.dispose()
    }
  })

  it('trecho fora do vídeo é recusado', async () => {
    const file = await fixtureBlob(segundosMp4Url)
    await expect(client.run(renderJob(file, [clip(5, 6)]))).rejects.toEqual(new VideoJobError('unexpected'))
    await expect(client.run(renderJob(file, [clip(2, 1)]))).rejects.toEqual(new VideoJobError('unexpected'))
  })
})

describe('Worker de vídeo: vários pedaços (Editar vídeo)', () => {
  it('MP4 sem 1,5–2,5 s: o resto se junta, sem quadros da parte removida, com som do mesmo tamanho', SLOW, async () => {
    const file = await fixtureBlob(segundosMp4Url)
    const pieces = [clip(0, 1.5), clip(2.5, 4)]
    if (!(await canEncodeAac())) {
      // Sem codificador de AAC (Firefox), o som do MP4 não pode ser refeito: erro claro, nada pela metade.
      await expect(client.run(renderJob(file, pieces))).rejects.toEqual(new VideoJobError('audio-encode-unsupported'))
      return
    }
    const progress: number[] = []
    const result = await client.run(renderJob(file, pieces), { onProgress: (value) => progress.push(value) })
    expect(result.blob.type).toBe('video/mp4')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'MP4', videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
      expect(video.duration).toBeCloseTo(3, 1)
      expect(video.audioDuration).toBeCloseTo(3, 1)
      expect(video.firstTimestamp).toBeGreaterThanOrEqual(0)
      expect(await video.colorAt(0.5, 160, 120)).toBe('red')
      expect(await video.colorAt(1.4, 160, 120)).toBe('green') // 1,4 s do original, logo antes da emenda
      expect(await video.colorAt(1.55, 160, 120)).toBe('blue') // 2,55 s do original, logo depois
      expect(await video.colorAt(2.6, 160, 120)).toBe('yellow') // 3,6 s do original
    } finally {
      video.dispose()
    }
    expect(progress.length).toBeGreaterThan(0)
  })

  it('WEBM com várias partes removidas: cada emenda no lugar certo, som em Opus', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(0, 0.5), clip(1, 2), clip(3, 4)]))
    expect(result.blob.type).toBe('video/webm')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'WebM', videoCodec: 'vp9', audioCodec: 'opus' })
      expect(video.duration).toBeCloseTo(2.5, 1)
      expect(video.audioDuration).toBeCloseTo(2.5, 1)
      expect(await video.colorAt(0.25, 160, 120)).toBe('red')
      expect(await video.colorAt(0.75, 160, 120)).toBe('green') // 1,25 s do original
      expect(await video.colorAt(1.4, 160, 120)).toBe('green') // 1,9 s do original
      expect(await video.colorAt(1.6, 160, 120)).toBe('yellow') // 3,1 s do original: o azul (2–3 s) saiu
    } finally {
      video.dispose()
    }
  })

  it('pedaços em outra ordem tocam na ordem pedida', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(3, 4), clip(0, 1)]))
    const video = await readVideo(result.blob)
    try {
      expect(video.duration).toBeCloseTo(2, 1)
      expect(await video.colorAt(0.5, 160, 120)).toBe('yellow')
      expect(await video.colorAt(1.5, 160, 120)).toBe('red')
    } finally {
      video.dispose()
    }
  })

  it('pedaço fora do vídeo, velocidade estranha ou nenhum pedaço: recusados', async () => {
    const file = await fixtureBlob(segundosWebmUrl)
    const bad: Piece[][] = [[clip(1, 9)], [clip(0, 2, { speed: 7 })], [clip(0, 1), clip(1, 1, { hold: 99 })], []]
    for (const pieces of bad) {
      await expect(client.run(renderJob(file, pieces))).rejects.toEqual(new VideoJobError('unexpected'))
    }
  })
})

describe('Worker de vídeo: velocidade, ao contrário e quadro parado (Editar vídeo)', () => {
  it('cada pedaço na sua velocidade: 2× no começo e normal no fim', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(0, 2, { speed: 2 }), clip(2, 4)]))
    const video = await readVideo(result.blob)
    try {
      expect(video.duration).toBeCloseTo(3, 1)
      expect(video.audioDuration).toBeCloseTo(3, 1)
      expect(await video.colorAt(0.25, 160, 120)).toBe('red') // 0,5 s do original
      expect(await video.colorAt(0.75, 160, 120)).toBe('green') // 1,5 s
      expect(await video.colorAt(1.5, 160, 120)).toBe('blue') // 2,5 s
      expect(await video.colorAt(2.5, 160, 120)).toBe('yellow') // 3,5 s
    } finally {
      video.dispose()
    }
    const tone = await measureTone(result.blob, 0.2, 0.8)
    expect(tone.frequency).toBeGreaterThan(440 * 0.95) // acelerado, no mesmo tom
    expect(tone.frequency).toBeLessThan(440 * 1.05)
  })

  it('ao contrário: as cores voltam do amarelo ao vermelho, e o som vem junto', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(0, 4, { reverse: true })]))
    expect(result.copied).toBe(false)
    const video = await readVideo(result.blob)
    try {
      expect(video.duration).toBeCloseTo(4, 1)
      expect(video.audioDuration).toBeCloseTo(4, 1)
      expect(await video.colorAt(0.5, 160, 120)).toBe('yellow')
      expect(await video.colorAt(1.5, 160, 120)).toBe('blue')
      expect(await video.colorAt(2.5, 160, 120)).toBe('green')
      expect(await video.colorAt(3.5, 160, 120)).toBe('red')
    } finally {
      video.dispose()
    }
    const tone = await measureTone(result.blob, 0.5, 3.5)
    expect(tone.rms).toBeGreaterThan(0.1)
  })

  it('ao contrário só num pedaço, acelerado: o resto continua para a frente', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(0, 1), clip(2, 4, { reverse: true, speed: 2 })]))
    const video = await readVideo(result.blob)
    try {
      expect(video.duration).toBeCloseTo(2, 1)
      expect(await video.colorAt(0.5, 160, 120)).toBe('red')
      expect(await video.colorAt(1.25, 160, 120)).toBe('yellow') // 3,5 s do original
      expect(await video.colorAt(1.75, 160, 120)).toBe('blue') // 2,5 s do original
    } finally {
      video.dispose()
    }
  })

  it('quadro parado: a imagem para por 2 s, em silêncio, e o vídeo continua depois', SLOW, async () => {
    const pieces = [clip(0, 1), clip(0.5, 0.5, { id: 2, hold: 2 }), clip(1, 2, { id: 3 })]
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), pieces))
    const video = await readVideo(result.blob)
    try {
      expect(video.duration).toBeCloseTo(4, 1)
      expect(video.audioDuration).toBeCloseTo(4, 1)
      expect(await video.colorAt(0.5, 160, 120)).toBe('red')
      expect(await video.colorAt(2, 160, 120)).toBe('red') // o quadro de 0,5 s, parado
      expect(await video.colorAt(3.5, 160, 120)).toBe('green') // 1,5 s do original
    } finally {
      video.dispose()
    }
    expect((await measureTone(result.blob, 1.2, 2.8)).rms).toBeLessThan(0.01)
    expect((await measureTone(result.blob, 3.2, 3.8)).rms).toBeGreaterThan(0.1)
  })

  it('prévia invertida: uma cópia pequena do trecho, já de trás para a frente, com som', SLOW, async () => {
    const result = await client.run({ kind: 'reverse-preview', file: await fixtureBlob(detalhadoUrl), start: 0, end: 1 })
    const video = await readVideo(result.blob)
    try {
      expect(Math.max(video.width, video.height)).toBeLessThanOrEqual(640)
      expect(video.duration).toBeCloseTo(1, 1)
      expect(video.audioCodec).not.toBeNull()
    } finally {
      video.dispose()
    }
    const colors = await client.run({ kind: 'reverse-preview', file: await fixtureBlob(segundosWebmUrl), start: 0, end: 2 })
    const reversed = await readVideo(colors.blob)
    try {
      expect(await reversed.colorAt(0.5, 160, 120)).toBe('green')
      expect(await reversed.colorAt(1.5, 160, 120)).toBe('red')
    } finally {
      reversed.dispose()
    }
  })

  it('a prévia invertida recusa um trecho sem sentido (sem limite de duração)', async () => {
    const file = await fixtureBlob(segundosWebmUrl)
    await expect(client.run({ kind: 'reverse-preview', file, start: -1, end: 2 })).rejects.toEqual(new VideoJobError('unexpected'))
  })
})

describe('Worker de vídeo: som (Editar vídeo)', () => {
  it('tirar o som: a imagem é copiada como estava, sem faixa de som', SLOW, async () => {
    const file = await fixtureBlob(segundosMp4Url)
    const result = await client.run(renderJob(file, [clip(0, 4)], { sound: { ...SOUND, keep: false } }))
    expect(result.copied).toBe(true)
    const video = await readVideo(result.blob)
    try {
      expect(video.audioCodec).toBeNull()
      expect(video.duration).toBeCloseTo(4, 1)
    } finally {
      video.dispose()
    }
    expect(await videoPackets(result.blob)).toEqual(await videoPackets(file))
  })

  it('trechos mudos: a imagem é copiada, e o som some só no trecho (ou vira bip)', SLOW, async (context) => {
    if (!(await canEncodeAac())) context.skip()
    const file = await fixtureBlob(segundosMp4Url)
    const result = await client.run(renderJob(file, [clip(0, 4)], { sound: { ...SOUND, silences: [{ start: 1, end: 2 }] } }))
    expect(result.copied).toBe(true)
    expect(await videoPackets(result.blob)).toEqual(await videoPackets(file))
    expect((await measureTone(result.blob, 1.1, 1.9)).rms).toBeLessThan(0.01)
    expect((await measureTone(result.blob, 2.2, 3.8)).rms).toBeGreaterThan(0.1)
    const beep = await client.run(renderJob(file, [clip(0, 4)], { sound: { ...SOUND, silences: [{ start: 1, end: 2 }], beep: true } }))
    const tone = await measureTone(beep.blob, 1.1, 1.9)
    expect(tone.frequency).toBeGreaterThan(950)
    expect(tone.frequency).toBeLessThan(1050)
  })

  it('trecho mudo num pedaço cortado: o silêncio vai junto com a imagem', SLOW, async () => {
    // Fica 2–4 s; o trecho mudo é 2,5–3 s do original: 0,5–1 s do resultado.
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(2, 4)], { sound: { ...SOUND, silences: [{ start: 2.5, end: 3 }] } }))
    expect((await measureTone(result.blob, 0.6, 0.9)).rms).toBeLessThan(0.01)
    expect((await measureTone(result.blob, 1.2, 1.8)).rms).toBeGreaterThan(0.1)
  })

  it('áudio no lugar do som do vídeo: a imagem é copiada, e o áudio escolhido se repete até o fim', SLOW, async (context) => {
    if (!(await canEncodeAac())) context.skip()
    // "so-audio.mp4": 1 s de tom de 440 Hz; o vídeo tem 4 s.
    const music = added(await fixtureBlob(soAudioUrl))
    const file = await fixtureBlob(segundosMp4Url)
    const looped = await client.run(renderJob(file, [clip(0, 4)], { sound: { ...SOUND, music: [music] } }))
    expect(looped.copied).toBe(true)
    expect(await videoPackets(looped.blob)).toEqual(await videoPackets(file))
    expect((await measureTone(looped.blob, 2.2, 2.8)).rms).toBeGreaterThan(0.1)
    const once = await client.run(renderJob(file, [clip(0, 4)], { sound: { ...SOUND, music: [{ ...music, loop: false, start: 1 }] } }))
    expect((await measureTone(once.blob, 0.2, 0.8)).rms).toBeGreaterThan(0.1) // antes do trecho (de 1 s ao fim), o som do vídeo
    expect((await measureTone(once.blob, 1.2, 1.8)).rms).toBeGreaterThan(0.1)
    expect((await measureTone(once.blob, 2.5, 3.5)).rms).toBeLessThan(0.01) // tocou uma vez só, e o trecho continua substituindo o som do vídeo
  })

  it('áudio terminando baixo: os últimos 2 s do trecho descem até o silêncio', SLOW, async () => {
    const music = added(await fixtureBlob(soAudioUrl), { fadeOut: true })
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(0, 4)], { sound: { ...SOUND, music: [music] } }))
    const middle = await measureTone(result.blob, 0.5, 1.5)
    const end = await measureTone(result.blob, 3.6, 3.95)
    expect(end.rms).toBeLessThan(middle.rms * 0.4)
  })

  it('áudio subindo no começo: o primeiro instante do trecho sai baixo', SLOW, async () => {
    const music = added(await fixtureBlob(soAudioUrl), { fadeIn: true })
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(0, 4)], { sound: { ...SOUND, keep: false, music: [music] } }))
    const first = await measureTone(result.blob, 0.05, 0.3)
    const later = await measureTone(result.blob, 2.2, 2.8)
    expect(first.rms).toBeLessThan(later.rms * 0.4)
  })

  it('dois áudios em trechos diferentes: cada um toca no seu, e há silêncio entre eles', SLOW, async () => {
    const tone = await fixtureBlob(soAudioUrl)
    const music = [added(tone, { start: 0.5, end: 1.5 }), added(tone, { start: 2.5, end: 3.5 })]
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(0, 4)], { sound: { ...SOUND, keep: false, music } }))
    expect((await measureTone(result.blob, 0.05, 0.4)).rms).toBeLessThan(0.01)
    expect((await measureTone(result.blob, 0.7, 1.3)).rms).toBeGreaterThan(0.1)
    expect((await measureTone(result.blob, 1.8, 2.3)).rms).toBeLessThan(0.01)
    expect((await measureTone(result.blob, 2.7, 3.3)).rms).toBeGreaterThan(0.1)
    expect((await measureTone(result.blob, 3.7, 3.95)).rms).toBeLessThan(0.01)
  })

  it('substituir vale só no trecho: fora dele, o som do vídeo continua', SLOW, async () => {
    // Volume 0: no trecho, nem o áudio adicionado nem o do vídeo.
    const music = added(await fixtureBlob(soAudioUrl), { start: 1, end: 2.5, volume: 0 })
    const result = await client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(0, 4)], { sound: { ...SOUND, music: [music] } }))
    expect((await measureTone(result.blob, 0.2, 0.8)).rms).toBeGreaterThan(0.1)
    expect((await measureTone(result.blob, 1.2, 2.2)).rms).toBeLessThan(0.01)
    expect((await measureTone(result.blob, 3, 3.8)).rms).toBeGreaterThan(0.1)
  })

  it('áudio que não abre: erro próprio, para a pessoa escolher outro', SLOW, async () => {
    const music = added(await fixtureBlob(textoUrl), { start: 3 })
    await expect(client.run(renderJob(await fixtureBlob(segundosWebmUrl), [clip(0, 4)], { sound: { ...SOUND, music: [music] } }))).rejects.toEqual(new VideoJobError('music-unreadable'))
  })
})

describe('Worker de vídeo: comprimir', () => {
  it('confere se o codificador respeita a taxa pedida: só quando pedido, e o Chromium respeita', SLOW, async () => {
    const file = await fixtureBlob(detalhadoUrl)
    const plain = await client.run({ kind: 'inspect', file })
    expect(plain.info).not.toHaveProperty('controlsSize')
    const checked = await client.run({ kind: 'inspect', file, checkSizeControl: true })
    // No Firefox do Playwright o H.264 sai do mesmo tamanho em qualquer taxa: lá a resposta é "não".
    expect(checked.info.controlsSize).toBe(!navigator.userAgent.includes('Firefox'))
  })

  it('menos resolução e menos taxa: arquivo bem menor, cores no lugar, som copiado', SLOW, async () => {
    const file = await fixtureBlob(detalhadoUrl) // 976 × 736, com textura e som
    const { info } = await client.run({ kind: 'inspect', file, checkSizeControl: true })
    if (!info.controlsSize) return // a tela não oferece comprimir onde o codificador ignora a taxa
    const progress: number[] = []
    const result = await client.run(
      { kind: 'compress', file, width: 954, height: 720, bitrate: 420_000 },
      { onProgress: (value) => progress.push(value) },
    )
    expect(result.blob.type).toBe('video/mp4')
    expect(result.blob.size).toBeLessThan(file.size / 2)
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'MP4', videoCodec: 'avc', audioCodec: 'aac', width: 954, height: 720 })
      expect(video.duration).toBeCloseTo(1, 1)
      expect(await video.colorAt(0.5, 240, 180)).toBe('red')
      expect(await video.colorAt(0.5, 715, 180)).toBe('green')
      expect(await video.colorAt(0.5, 240, 540)).toBe('blue')
      expect(await video.colorAt(0.5, 715, 540)).toBe('yellow')
    } finally {
      video.dispose()
    }
    expect(progress.length).toBeGreaterThan(0)
  })

  it('quadros por segundo escolhidos (modo Avançado): 30 viram 15, com a mesma duração e as cores no tempo certo', SLOW, async () => {
    const file = await fixtureBlob(segundosMp4Url) // 4 s a 30 quadros por segundo, uma cor por segundo
    const result = await client.run({ kind: 'compress', file, width: 320, height: 240, bitrate: 300_000, frameRate: 15 })
    const packets = await videoPackets(result.blob)
    expect(packets.length).toBeGreaterThanOrEqual(58)
    expect(packets.length).toBeLessThanOrEqual(62)
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'MP4', videoCodec: 'avc', audioCodec: 'aac' })
      expect(video.duration).toBeCloseTo(4, 1)
      expect(await video.colorAt(0.5, 160, 120)).toBe('red')
      expect(await video.colorAt(2.5, 160, 120)).toBe('blue')
    } finally {
      video.dispose()
    }
    expect(await audioPackets(result.blob)).toEqual(await audioPackets(file)) // som copiado
  })

  it('MKV continua MKV, com o som copiado e sem metadados (título, localização)', SLOW, async () => {
    const file = await fixtureBlob(quadrantesMkvUrl)
    const result = await client.run({ kind: 'compress', file, width: 320, height: 240, bitrate: 200_000 })
    expect(result.blob.type).toBe('video/x-matroska')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'Matroska', videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
      expect(video.tags).not.toHaveProperty('title')
      expect(await video.colorAt(0.5, 80, 60)).toBe('red')
      expect(await video.colorAt(0.5, 240, 180)).toBe('yellow')
    } finally {
      video.dispose()
    }
    expect(new TextDecoder('latin1').decode(new Uint8Array(await result.blob.arrayBuffer()))).not.toContain('Viagem de teste')
    expect(await audioPackets(result.blob)).toEqual(await audioPackets(file))
  })

  it('medidas ímpares, maiores que o vídeo, taxa inválida ou quadros por segundo fora dos oferecidos são recusados', async () => {
    const file = await fixtureBlob(detalhadoUrl)
    for (const job of [
      { width: 955, height: 720, bitrate: 420_000 },
      { width: 1200, height: 900, bitrate: 420_000 },
      { width: 954, height: 720, bitrate: 0 },
      { width: 954, height: 720, bitrate: 420_000, frameRate: 12 },
      { width: 954, height: 720, bitrate: 420_000, frameRate: 0 },
    ]) {
      await expect(client.run({ kind: 'compress', file, ...job })).rejects.toEqual(new VideoJobError('unexpected'))
    }
  })
})

describe('Worker de vídeo: enquadrar (Recortar, Girar e espelhar, Mudar proporção)', () => {
  /** A área em pixels de um quadro de `width` × `height`, como fração (é como o editor a guarda). */
  const area = (x: number, y: number, width: number, height: number, frame = { width: 320, height: 240 }) => ({ x: x / frame.width, y: y / frame.height, width: width / frame.width, height: height / frame.height })
  const framed = (extra: Partial<VideoFrame>): VideoFrame => ({ ...PLAIN_FRAME, ...extra })

  it('recortar MOV: mantém só o quadrante pedido, no mesmo formato e sem metadados (título, localização)', SLOW, async () => {
    const file = await fixtureBlob(quadrantesUrl)
    const original = await readVideo(file)
    expect(original.tags).toMatchObject({ title: 'Viagem de teste', raw: { '©xyz': '+12.3456-045.6789/' } })
    original.dispose()

    const result = await client.run(renderJob(file, [clip(0, 1)], { frame: framed({ crop: area(160, 0, 160, 120) }) }))
    expect(result.blob.type).toBe('video/quicktime')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'QuickTime File Format', videoCodec: 'avc', width: 160, height: 120 })
      for (const [x, y] of [
        [4, 4],
        [155, 4],
        [80, 60],
        [4, 115],
        [155, 115],
      ] as const) {
        expect(await video.colorAt(0.5, x, y), `${x},${y}`).toBe('green')
      }
      expect(video.tags).not.toHaveProperty('title')
      expect(video.tags).not.toHaveProperty('comment')
      expect(JSON.stringify(video.tags)).not.toContain('12.3456')
    } finally {
      video.dispose()
    }
  })

  it('recortar com largura e altura ímpares: perdem 1 px, porque o H.264 exige medidas pares', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(quadrantesUrl), [clip(0, 1)], { frame: framed({ crop: area(161, 0, 159, 121) }) }))
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ videoCodec: 'avc', width: 158, height: 120 })
      expect(await video.colorAt(0.5, 79, 60)).toBe('green')
    } finally {
      video.dispose()
    }
  })

  it('recortar vídeo girado: a área vale para o quadro como ele aparece', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(giradoUrl), [clip(0, 1)], { frame: framed({ crop: area(0, 0, 240, 160, { width: 240, height: 320 }) }) }))
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ width: 240, height: 160 })
      expect(await video.colorAt(0.5, 120, 20)).toBe('red')
      expect(await video.colorAt(0.5, 120, 140)).toBe('red')
    } finally {
      video.dispose()
    }
  })

  it('recortar WEBM com som: o som é copiado e a duração não muda', SLOW, async () => {
    const file = await fixtureBlob(segundosWebmUrl)
    const result = await client.run(renderJob(file, [clip(0, 4)], { frame: framed({ crop: area(80, 60, 160, 120) }) }))
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'WebM', videoCodec: 'vp9', audioCodec: 'opus', width: 160, height: 120 })
      expect(video.duration).toBeCloseTo(4, 1)
      expect(await video.colorAt(2.5, 80, 60)).toBe('blue')
    } finally {
      video.dispose()
    }
  })

  it('girar 90° para a direita: medidas trocadas e o canto de baixo à esquerda vai para cima à esquerda', SLOW, async () => {
    const file = await fixtureBlob(quadrantesUrl)
    const original = await readVideo(file)
    const corner = await original.colorAt(0.5, 40, 200)
    original.dispose()
    const result = await client.run(renderJob(file, [clip(0, 1)], { frame: turnFrame(PLAIN_FRAME, 'rotate-right') }))
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ width: 240, height: 320 })
      expect(await video.colorAt(0.5, 40, 40)).toBe(corner)
    } finally {
      video.dispose()
    }
  })

  it('espelhar na horizontal: esquerda e direita trocam de lugar', SLOW, async () => {
    const file = await fixtureBlob(quadrantesUrl)
    const original = await readVideo(file)
    const right = await original.colorAt(0.5, 280, 40)
    original.dispose()
    const result = await client.run(renderJob(file, [clip(0, 1)], { frame: turnFrame(PLAIN_FRAME, 'flip-horizontal') }))
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ width: 320, height: 240 })
      expect(await video.colorAt(0.5, 40, 40)).toBe(right)
    } finally {
      video.dispose()
    }
  })

  it('proporção 9:16 com fundo borrado: quadro em pé e par, o vídeo inteiro no meio, o som copiado', SLOW, async () => {
    const file = await fixtureBlob(segundosMp4Url)
    const result = await client.run(renderJob(file, [clip(0, 4)], { frame: framed({ ratio: '9:16' }) }))
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ width: 320, height: 568, audioCodec: 'aac' })
      expect(await video.colorAt(0.5, 160, 284)).toBe('red')
      // Nas sobras, o borrão do próprio vídeo (vermelho, um pouco escurecido), não uma faixa preta.
      expect(await video.colorAt(0.5, 160, 30)).toBe('red')
      expect(await video.colorAt(1.5, 160, 30)).toBe('green')
    } finally {
      video.dispose()
    }
    const [original, copied] = await Promise.all([audioPackets(file), audioPackets(result.blob)])
    expect(copied).toEqual(original.slice(0, copied.length))
  })

  it('proporção 1:1 com cor ou cortando as sobras', SLOW, async () => {
    const file = await fixtureBlob(segundosMp4Url)
    const colored = await readVideo((await client.run(renderJob(file, [clip(0, 1)], { frame: framed({ ratio: '1:1', fill: 'color', color: '#0000ff' }) }))).blob)
    try {
      expect(colored).toMatchObject({ width: 320, height: 320 })
      expect(await colored.colorAt(0.5, 160, 10)).toBe('blue')
      expect(await colored.colorAt(0.5, 160, 160)).toBe('red')
    } finally {
      colored.dispose()
    }
    const cover = await readVideo((await client.run(renderJob(file, [clip(0, 1)], { frame: framed({ ratio: '1:1', fill: 'cover' }) }))).blob)
    try {
      expect(cover).toMatchObject({ width: 240, height: 240 })
      expect(await cover.colorAt(0.5, 120, 5)).toBe('red')
    } finally {
      cover.dispose()
    }
  })

  it('quadro fora do lugar é recusado', async () => {
    const file = await fixtureBlob(quadrantesUrl)
    await expect(client.run(renderJob(file, [clip(0, 1)], { frame: framed({ crop: { x: 0.7, y: 0, width: 0.5, height: 0.5 } }) }))).rejects.toEqual(new VideoJobError('unexpected'))
    await expect(client.run(renderJob(file, [clip(0, 1)], { frame: framed({ ratio: '2:1' as never }) }))).rejects.toEqual(new VideoJobError('unexpected'))
  })

  it('cancelar no meio encerra a gravação, e a próxima tarefa funciona', SLOW, async () => {
    const controller = new AbortController()
    let reported = false
    const job = client.run(renderJob(await fixtureBlob(longoUrl), [clip(0, 30)], { frame: framed({ crop: area(0, 0, 320, 180) }) }), {
      signal: controller.signal,
      onProgress: (value) => {
        // Cancela no primeiro progresso real, com a gravação já em andamento.
        if (value > 0 && !reported) {
          reported = true
          controller.abort()
        }
      },
    })
    await expect(job).rejects.toSatisfy(isAbortError)
    expect(reported).toBe(true)
    const { info } = await client.run({ kind: 'inspect', file: await fixtureBlob(segundosMp4Url) })
    expect(info.format).toBe('mp4')
  })
})

describe('Worker de vídeo: unir vídeos', () => {
  /** Duração de cada vídeo, como o editor a recebe ao abri-lo. */
  const durationOf = async (file: Blob) => (await client.run({ kind: 'inspect', file })).info.duration

  it('MP4 e WEBM: um depois do outro, no formato e nas medidas do primeiro, com o som dos dois', SLOW, async () => {
    const mp4 = await fixtureBlob(segundosMp4Url)
    const webm = await fixtureBlob(segundosWebmUrl)
    const [first, second] = [await durationOf(mp4), await durationOf(webm)]
    const job = renderJob([mp4, webm], [clip(0, first), clip(first, first + second, { id: 2 })])
    if (!(await canEncodeAac())) {
      await expect(client.run(job)).rejects.toEqual(new VideoJobError('audio-encode-unsupported'))
      return
    }
    const result = await client.run(job)
    expect(result.blob.type).toBe('video/mp4')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'MP4', videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
      expect(video.duration).toBeCloseTo(first + second, 1)
      expect(await video.colorAt(first - 0.5, 160, 120)).toBe('yellow') // fim do primeiro
      expect(await video.colorAt(first + 0.5, 160, 120)).toBe('red') // começo do segundo
      expect(await video.colorAt(first + 2.5, 160, 120)).toBe('blue')
    } finally {
      video.dispose()
    }
  })

  it('a ordem é a dos pedaços; o vídeo de outra proporção fica inteiro, com as sobras borradas', SLOW, async () => {
    // O girado abriu primeiro, mas o WEBM toca antes: o arquivo sai como ele (WEBM, 320 × 240).
    const girado = await fixtureBlob(giradoUrl)
    const first = await durationOf(girado)
    const result = await client.run(renderJob([girado, await fixtureBlob(segundosWebmUrl)], [clip(first + 1, first + 2, { id: 2 }), clip(0, 1)]))
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'WebM', width: 320, height: 240 })
      expect(video.duration).toBeCloseTo(2, 0)
      // O girado (240 × 320, vermelho em cima e azul embaixo) cabe em 180 × 240 no meio.
      expect(await video.colorAt(0.5, 160, 120)).toBe('green') // o segundo segundo do WEBM
      expect(await video.colorAt(1.5, 160, 40)).toBe('red')
      expect(await video.colorAt(1.5, 160, 200)).toBe('blue')
    } finally {
      video.dispose()
    }
  })

  it('pedaço que passa da emenda é recusado', async () => {
    const webm = await fixtureBlob(segundosWebmUrl)
    const first = await durationOf(webm)
    const job = renderJob([webm, webm], [clip(first - 1, first + 1)])
    await expect(client.run(job)).rejects.toEqual(new VideoJobError('unexpected'))
  })
})

describe('Worker de vídeo: imagens, legendas e marca d’água', () => {
  /** Uma imagem de uma cor só, em PNG. */
  async function solidPng(color: string, width = 40, height = 20): Promise<Blob> {
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('sem canvas')
    context.fillStyle = color
    context.fillRect(0, 0, width, height)
    return canvas.convertToBlob({ type: 'image/png' })
  }

  /** Quantos pontos de uma área da imagem são da cor pedida. */
  async function countColor(blob: Blob, color: string, [left, top, right, bottom]: [number, number, number, number]) {
    const bitmap = await createImageBitmap(blob)
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('sem canvas')
    context.drawImage(bitmap, 0, 0)
    const data = context.getImageData(left, top, right - left, bottom - top).data
    let count = 0
    for (let index = 0; index < data.length; index += 4) if (classify([data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0]) === color) count += 1
    bitmap.close()
    return count
  }

  const framesJob = (files: Blob[], pieces: Piece[], extra: Partial<FramesJob> = {}): FramesJob => ({ kind: 'frames', files, pieces, times: [0.5], format: 'png', side: 0, ...extra })

  it('o logo (imagem) no canto pedido, no vídeo todo; o som é copiado', SLOW, async () => {
    const image = { id: 1, file: await solidPng('#0000ff'), name: 'logo.png', width: 40, height: 20, scale: 25, opacity: 100, place: 'top-left' as const, range: null }
    const file = await fixtureBlob(segundosMp4Url)
    const result = await client.run(renderJob(file, [clip(0, 4)], { look: { texts: [], images: [image] } }))
    const video = await readVideo(result.blob)
    try {
      // 25% de 320 = 80 × 40, com margem de 3% do lado menor (7 px).
      expect(await video.colorAt(0.5, 47, 27)).toBe('blue')
      expect(await video.colorAt(3.5, 47, 27)).toBe('blue')
      expect(await video.colorAt(0.5, 160, 120)).toBe('red')
      expect(video.audioCodec).toBe('aac')
    } finally {
      video.dispose()
    }
  })

  it('imagem só num trecho do original', SLOW, async () => {
    const image = { id: 1, file: await solidPng('#0000ff'), name: 'logo.png', width: 40, height: 20, scale: 25, opacity: 100, place: 'top-left' as const, range: { start: 2, end: 3 } }
    const { images } = await client.run(framesJob([await fixtureBlob(segundosMp4Url)], [clip(0, 4)], { times: [0.5, 2.5], look: { texts: [], images: [image] } }))
    expect(await countColor(images[0]?.blob as Blob, 'blue', [10, 10, 80, 40])).toBe(0)
    expect(await countColor(images[1]?.blob as Blob, 'gray', [10, 10, 80, 40])).toBe(0)
    expect(await countColor(images[1]?.blob as Blob, 'blue', [10, 10, 80, 40])).toBeGreaterThan(1000)
  })

  it('legendas: a do momento, embaixo, com tarja; nada fora do tempo dela', SLOW, async () => {
    const subtitles = { ...SUBTITLE_DEFAULTS, name: 'fala.srt', color: '#32d74b', background: 'box' as const, size: 10, cues: [{ start: 0, end: 1, text: 'Olá, tudo bem?' }] }
    const { images } = await client.run(framesJob([await fixtureBlob(segundosMp4Url)], [clip(0, 4)], { times: [0.5, 1.5], look: { texts: [], subtitles } }))
    expect(await countColor(images[0]?.blob as Blob, 'green', [0, 160, 320, 240])).toBeGreaterThan(50)
    expect(await countColor(images[0]?.blob as Blob, 'green', [0, 0, 320, 120])).toBe(0)
    expect(await countColor(images[1]?.blob as Blob, 'gray', [0, 160, 320, 240])).toBe(0) // sem tarja depois
  })

  it('marca d’água de texto, no canto de baixo à direita', SLOW, async () => {
    const mark = { ...MARK_DEFAULTS, color: '#32d74b', opacity: 100, scale: 40 }
    const { images } = await client.run(framesJob([await fixtureBlob(segundosMp4Url)], [clip(0, 4)], { times: [2.5], look: { texts: [], mark } }))
    expect(await countColor(images[0]?.blob as Blob, 'green', [160, 180, 320, 240])).toBeGreaterThan(50)
    expect(await countColor(images[0]?.blob as Blob, 'green', [0, 0, 160, 120])).toBe(0)
  })
})

describe('Worker de vídeo: quadros e capa do vídeo editado', () => {
  it('quadros nos momentos do vídeo editado, nas medidas dele, em JPG', SLOW, async () => {
    const result = await client.run({ kind: 'frames', files: [await fixtureBlob(segundosMp4Url)], pieces: [clip(2, 4), clip(0, 1)], times: [0.5, 1.5, 2.5], format: 'jpeg', side: 0 })
    expect(result).toMatchObject({ width: 320, height: 240 })
    expect(result.images.map((image) => image.time)).toEqual([0.5, 1.5, 2.5])
    const bytes = new Uint8Array(await (result.images[0] as { blob: Blob }).blob.arrayBuffer())
    expect([bytes[0], bytes[1]]).toEqual([0xff, 0xd8])
    const colors = []
    for (const image of result.images) {
      const bitmap = await createImageBitmap(image.blob)
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
      context.drawImage(bitmap, 0, 0)
      colors.push(classify(Array.from(context.getImageData(160, 120, 1, 1).data)))
      bitmap.close()
    }
    expect(colors).toEqual(['blue', 'yellow', 'red'])
  })

  it('a capa em PNG, com o tamanho limitado e o enquadramento', SLOW, async () => {
    const files = [await fixtureBlob(segundosMp4Url)]
    const small = await client.run({ kind: 'frames', files, pieces: [clip(0, 4)], times: [1], format: 'png', side: 160 })
    expect(small).toMatchObject({ width: 160, height: 120 })
    const bytes = new Uint8Array(await (small.images[0] as { blob: Blob }).blob.arrayBuffer())
    expect([bytes[1], bytes[2], bytes[3]]).toEqual([0x50, 0x4e, 0x47])
    const turned = await client.run({ kind: 'frames', files, pieces: [clip(0, 4)], times: [1], format: 'png', side: 0, frame: turnFrame(PLAIN_FRAME, 'rotate-left') })
    expect(turned).toMatchObject({ width: 240, height: 320 })
  })

  it('momento depois do fim ou quadros demais são recusados', async () => {
    const files = [await fixtureBlob(segundosMp4Url)]
    await expect(client.run({ kind: 'frames', files, pieces: [clip(0, 2)], times: [3], format: 'png', side: 0 })).rejects.toEqual(new VideoJobError('unexpected'))
    await expect(client.run({ kind: 'frames', files, pieces: [clip(0, 2)], times: Array.from({ length: 301 }, () => 1), format: 'png', side: 0 })).rejects.toEqual(new VideoJobError('unexpected'))
  })
})

// Refeito sem taxa pedida (corte exato, remover partes, enquadrar): qualidade alta, mas nunca acima da do
// original. "ja-comprimido.mp4" (640 × 360, 1 s, com textura) já está numa taxa baixa, como um vídeo do WhatsApp:
// sem o limite, o navegador o refazia em qualidade constante alta e um pedaço saía maior que o vídeo inteiro.
describe('Worker de vídeo: vídeo refeito não fica mais pesado que o original', () => {
  it('cortar no meio de um grupo de quadros (refeito): o trecho sai menor que o vídeo inteiro', SLOW, async () => {
    const file = await fixtureBlob(jaComprimidoUrl)
    const result = await client.run(renderJob(file, [clip(0.3, 1)]))
    expect(result.copied).toBe(false)
    expect(result.blob.size).toBeLessThan(file.size)
  })

  it('pedaços cortados: o que sobra sai menor que o vídeo inteiro', SLOW, async () => {
    const file = await fixtureBlob(jaComprimidoUrl)
    const result = await client.run(renderJob(file, [clip(0, 0.4), clip(0.6, 1)]))
    expect(result.blob.size).toBeLessThan(file.size)
  })

  it('recortar metade do quadro: sai bem menor que o original', SLOW, async () => {
    const file = await fixtureBlob(jaComprimidoUrl)
    const result = await client.run(renderJob(file, [clip(0, 1)], { frame: { ...PLAIN_FRAME, crop: { x: 0, y: 0, width: 0.5, height: 1 } } }))
    expect(result.blob.size).toBeLessThan(file.size * 0.8)
  })

  it('pedaços cortados: o som é refeito perto da taxa do original, não a 192 kbit/s', SLOW, async () => {
    if (!(await canEncodeAac())) return
    // Som de 96 kbit/s; ficam 3 s: cerca de 36 KB (a 192 kbit/s seriam 72 KB).
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 1.5), clip(2.5, 4)]))
    const bytes = (await audioPackets(result.blob)).reduce((total, packet) => total + packet.byteLength, 0)
    expect(bytes).toBeLessThan(50_000)
  })
})

// A mesma tarefa ("compress": medidas e taxa novas, som copiado) serve ao Comprimir e ao Mudar resolução.
describe('Worker de vídeo: novas medidas', () => {
  it('vídeo girado (gravado em pé): as medidas valem para o quadro como ele aparece, sem distorcer', SLOW, async () => {
    // "girado.mp4": gravado deitado (320 × 240) com rotação de 90°; aparece em pé, vermelho em cima e azul embaixo.
    const result = await client.run({ kind: 'compress', file: await fixtureBlob(giradoUrl), width: 120, height: 160, bitrate: 300_000 })
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ width: 120, height: 160 })
      expect(await video.colorAt(0.5, 60, 20)).toBe('red')
      expect(await video.colorAt(0.5, 60, 140)).toBe('blue')
    } finally {
      video.dispose()
    }
  })

  it('WEBM: as medidas novas saem em VP9, com as cores no lugar e o som Opus mantido', SLOW, async () => {
    const result = await client.run({ kind: 'compress', file: await fixtureBlob(quadrantesWebmUrl), width: 480, height: 360, bitrate: 500_000 })
    expect(result.blob.type).toBe('video/webm')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'WebM', videoCodec: 'vp9', audioCodec: 'opus', width: 480, height: 360 })
      expect(video.duration).toBeCloseTo(1, 1)
      expect(await video.colorAt(0.5, 120, 90)).toBe('red')
      expect(await video.colorAt(0.5, 360, 90)).toBe('green')
      expect(await video.colorAt(0.5, 120, 270)).toBe('blue')
      expect(await video.colorAt(0.5, 360, 270)).toBe('yellow')
    } finally {
      video.dispose()
    }
  })
})

describe('Worker de vídeo: extrair áudio', () => {
  it('ao abrir: o som do vídeo e o que o navegador consegue gerar a partir dele', async () => {
    const mp4 = await client.run({ kind: 'inspect', file: await fixtureBlob(segundosMp4Url) })
    expect(mp4.info).toMatchObject({ audioCodec: 'aac', canDecodeAudio: true, canEncodeAac: await canEncodeAac(), canEncodeMp3: true })
    const webm = await client.run({ kind: 'inspect', file: await fixtureBlob(segundosWebmUrl) })
    expect(webm.info).toMatchObject({ audioCodec: 'opus', canDecodeAudio: true })
    const silent = await client.run({ kind: 'inspect', file: await fixtureBlob(giradoUrl) })
    expect(silent.info).toMatchObject({ audioCodec: null, canDecodeAudio: false, canEncodeAac: false, canEncodeMp3: false })
  })

  it('MP4 para M4A: o som é copiado byte a byte, sem a imagem', SLOW, async () => {
    const file = await fixtureBlob(segundosMp4Url)
    const result = await client.run({ kind: 'extract-audio', file, format: 'm4a' })
    expect(result.copied).toBe(true)
    expect(result.blob.type).toBe('audio/mp4')
    const audio = await readAudio(result.blob)
    expect(audio).toMatchObject({ format: 'MP4', videoTracks: 0, audioTracks: 1, codec: 'aac', numberOfChannels: 2, sampleRate: 48_000 })
    expect(audio.duration).toBeCloseTo(4, 1)
    expect(await audioPackets(result.blob)).toEqual(await audioPackets(file))
  })

  it('MKV para M4A: o som AAC é copiado byte a byte', SLOW, async () => {
    const file = await fixtureBlob(quadrantesMkvUrl)
    const result = await client.run({ kind: 'extract-audio', file, format: 'm4a' })
    expect(result.copied).toBe(true)
    expect(result.blob.type).toBe('audio/mp4')
    expect(await audioPackets(result.blob)).toEqual(await audioPackets(file))
  })

  it('WEBM para WEBM: o som Opus é copiado byte a byte', SLOW, async () => {
    const file = await fixtureBlob(segundosWebmUrl)
    const result = await client.run({ kind: 'extract-audio', file, format: 'webm' })
    expect(result.copied).toBe(true)
    expect(result.blob.type).toBe('audio/webm')
    const audio = await readAudio(result.blob)
    expect(audio).toMatchObject({ format: 'WebM', videoTracks: 0, audioTracks: 1, codec: 'opus' })
    expect(audio.duration).toBeCloseTo(4, 1)
    expect(await audioPackets(result.blob)).toEqual(await audioPackets(file))
  })

  it('WEBM para M4A: o som é refeito em AAC, com o mesmo tom e a mesma duração', SLOW, async () => {
    const result = await client.run({ kind: 'extract-audio', file: await fixtureBlob(segundosWebmUrl), format: 'm4a' })
    expect(result.copied).toBe(false)
    expect(result.blob.type).toBe('audio/mp4')
    const audio = await readAudio(result.blob)
    expect(audio).toMatchObject({ format: 'MP4', videoTracks: 0, codec: 'aac' })
    expect(audio.duration).toBeCloseTo(4, 1)
    const tone = await measureTone(result.blob, 1, 3)
    expect(tone.frequency).toBeCloseTo(440, -1)
    expect(tone.rms).toBeGreaterThan(0.1)
  })

  it('MP4 para MP3: refeito pelo codificador próprio, a 192 kbit/s, com o mesmo tom', SLOW, async () => {
    const result = await client.run({ kind: 'extract-audio', file: await fixtureBlob(segundosMp4Url), format: 'mp3' })
    expect(result.copied).toBe(false)
    expect(result.blob.type).toBe('audio/mpeg')
    const audio = await readAudio(result.blob)
    expect(audio).toMatchObject({ format: 'MP3', videoTracks: 0, codec: 'mp3', numberOfChannels: 2 })
    expect(audio.duration).toBeCloseTo(4, 1)
    // 192 kbit/s durante 4 s: cerca de 96 KB.
    expect(result.blob.size).toBeGreaterThan(85_000)
    expect(result.blob.size).toBeLessThan(110_000)
    const tone = await measureTone(result.blob, 1, 3)
    expect(tone.frequency).toBeCloseTo(440, -1)
    expect(tone.rms).toBeGreaterThan(0.1)
  })

  it('WEBM para MP3: o som Opus também vira MP3', SLOW, async () => {
    const result = await client.run({ kind: 'extract-audio', file: await fixtureBlob(segundosWebmUrl), format: 'mp3' })
    const audio = await readAudio(result.blob)
    expect(audio).toMatchObject({ format: 'MP3', codec: 'mp3' })
    expect(audio.duration).toBeCloseTo(4, 1)
  })

  it('som PCM (MOV de câmera): não há cópia; M4A e MP3 saem refeitos', SLOW, async () => {
    const file = await fixtureBlob(somPcmUrl)
    const { info } = await client.run({ kind: 'inspect', file })
    expect(info).toMatchObject({ audioCodec: 'pcm-s16', canDecodeAudio: true })
    for (const format of ['m4a', 'mp3'] as const) {
      const result = await client.run({ kind: 'extract-audio', file, format })
      expect(result.copied).toBe(false)
      const audio = await readAudio(result.blob)
      expect(audio.codec).toBe(format === 'm4a' ? 'aac' : 'mp3')
      expect(audio.duration).toBeCloseTo(1, 1)
      expect((await measureTone(result.blob, 0.2, 0.8)).frequency).toBeCloseTo(440, -1)
    }
    await expect(client.run({ kind: 'extract-audio', file, format: 'webm' })).rejects.toEqual(new VideoJobError('unexpected'))
  })

  it('o arquivo de som sai sem metadados (título, localização)', SLOW, async () => {
    const file = await fixtureBlob(comSomUrl)
    const original = await readAudio(file)
    expect(original.tags).toMatchObject({ title: 'Viagem de teste', raw: { '©xyz': '+12.3456-045.6789/' } })
    for (const format of ['m4a', 'mp3'] as const) {
      const result = await client.run({ kind: 'extract-audio', file, format })
      const audio = await readAudio(result.blob)
      expect(audio.tags).not.toHaveProperty('title')
      expect(audio.tags).not.toHaveProperty('comment')
      expect(JSON.stringify(audio.tags)).not.toContain('12.3456')
      expect(new TextDecoder('latin1').decode(new Uint8Array(await result.blob.arrayBuffer()))).not.toContain('Viagem de teste')
    }
  })

  it('vídeo sem som, formato desconhecido ou WEBM sem som Opus são recusados', async () => {
    await expect(client.run({ kind: 'extract-audio', file: await fixtureBlob(giradoUrl), format: 'm4a' })).rejects.toEqual(new VideoJobError('no-audio'))
    const file = await fixtureBlob(segundosMp4Url)
    await expect(client.run({ kind: 'extract-audio', file, format: 'webm' })).rejects.toEqual(new VideoJobError('unexpected'))
    // Pedido malformado: o protocolo é tipado, mas o Worker não confia no que recebe.
    const malformed = { kind: 'extract-audio', file, format: 'wav' } as unknown as ExtractAudioJob
    await expect(client.run(malformed)).rejects.toEqual(new VideoJobError('unexpected'))
  })
})

describe('Worker de vídeo: miniaturas da barra do editor', () => {
  it('quadros espalhados por igual, lado a lado, com a proporção do vídeo e a cor de cada momento', SLOW, async () => {
    // "segundos.mp4": 320 × 240, vermelho, verde, azul e amarelo, um por segundo. 8 miniaturas: uma a cada 0,5 s.
    const result = await client.run({ kind: 'thumbnails', file: await fixtureBlob(segundosMp4Url), count: 8, height: 60 })
    expect(result).toMatchObject({ count: 8, width: 80, height: 60 })
    expect(result.blob.type).toBe('image/jpeg')
    const bitmap = await createImageBitmap(result.blob)
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
    context.drawImage(bitmap, 0, 0)
    expect([bitmap.width, bitmap.height]).toEqual([640, 60])
    bitmap.close()
    const colorOf = (index: number) => classify(Array.from(context.getImageData(index * 80 + 40, 30, 1, 1).data))
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(colorOf)).toEqual(['red', 'red', 'green', 'green', 'blue', 'blue', 'yellow', 'yellow'])
  })

  it('vídeo gravado em pé: miniaturas em pé', SLOW, async () => {
    const result = await client.run({ kind: 'thumbnails', file: await fixtureBlob(giradoUrl), count: 2, height: 64 })
    expect(result).toMatchObject({ width: 48, height: 64 })
  })

  it('quantidade ou altura fora dos limites são recusadas', async () => {
    const file = await fixtureBlob(segundosMp4Url)
    await expect(client.run({ kind: 'thumbnails', file, count: 0, height: 60 })).rejects.toEqual(new VideoJobError('unexpected'))
    await expect(client.run({ kind: 'thumbnails', file, count: 500, height: 60 })).rejects.toEqual(new VideoJobError('unexpected'))
    await expect(client.run({ kind: 'thumbnails', file, count: 8, height: 4000 })).rejects.toEqual(new VideoJobError('unexpected'))
  })
})

describe('Worker de vídeo: criar GIF', () => {
  const gifJob = (file: Blob, overrides: Partial<GifJob> = {}): GifJob => ({ kind: 'gif', file, start: 0.5, end: 2.5, width: 320, height: 240, fps: 10, ...overrides })
  /** Cor do pixel (x, y) na tela depois do quadro `index`. */
  const colorAt = (gif: ReturnType<typeof decodeGif>, index: number, x: number, y: number) => {
    const at = (y * gif.width + x) * 4
    return classify(Array.from(gif.frames[index]?.rgba.subarray(at, at + 4) ?? []))
  }

  it('trecho de 2 s a 10 quadros por segundo: 20 quadros, cada um com a cor do momento certo, repetindo sem fim', SLOW, async () => {
    const progress: number[] = []
    const result = await client.run(gifJob(await fixtureBlob(segundosMp4Url)), { onProgress: (value) => progress.push(value) })
    expect(result.blob.type).toBe('image/gif')
    expect(result.frames).toBe(20)
    const gif = decodeGif(new Uint8Array(await result.blob.arrayBuffer()))
    expect(gif).toMatchObject({ width: 320, height: 240, loops: 0 })
    expect(gif.frames).toHaveLength(20)
    expect(gif.frames.every((frame) => frame.delay === 10)).toBe(true)
    // "segundos.mp4": vermelho de 0 a 1 s, verde de 1 a 2 s, azul de 2 a 3 s; o quadro n é tirado em 0,5 + n/10 s.
    expect(colorAt(gif, 0, 160, 120)).toBe('red') // 0,5 s
    expect(colorAt(gif, 4, 160, 120)).toBe('red') // 0,9 s
    expect(colorAt(gif, 6, 160, 120)).toBe('green') // 1,1 s
    expect(colorAt(gif, 14, 160, 120)).toBe('green') // 1,9 s
    expect(colorAt(gif, 16, 160, 120)).toBe('blue') // 2,1 s
    expect(colorAt(gif, 19, 160, 120)).toBe('blue') // 2,4 s
    // Dentro de cada segundo nada muda: esses quadros quase não ocupam espaço.
    expect(gif.frames.filter((frame) => frame.width === 1 && frame.height === 1).length).toBeGreaterThanOrEqual(15)
    expect(progress.length).toBeGreaterThan(0)
    expect(progress.every((value, index) => value >= 0 && value <= 1 && value >= (progress[index - 1] ?? 0))).toBe(true)
  })

  it('o próprio navegador abre o GIF, com todos os quadros', SLOW, async () => {
    const result = await client.run(gifJob(await fixtureBlob(segundosMp4Url), { start: 0, end: 1, fps: 15 }))
    const decoder = new ImageDecoder({ data: await result.blob.arrayBuffer(), type: 'image/gif' })
    try {
      await decoder.tracks.ready
      expect(decoder.tracks.selectedTrack?.frameCount).toBe(15)
      expect(decoder.tracks.selectedTrack?.repetitionCount).toBe(Infinity)
      const { image } = await decoder.decode({ frameIndex: 7 })
      expect([image.displayWidth, image.displayHeight]).toEqual([320, 240])
      image.close()
    } finally {
      decoder.close()
    }
  })

  it('menor que o vídeo, com os quadrantes no lugar', SLOW, async () => {
    // "detalhado.mp4": 976 × 736; 320 pelo lado maior dá 320 × 241.
    const result = await client.run(gifJob(await fixtureBlob(detalhadoUrl), { start: 0, end: 1, width: 320, height: 241 }))
    const gif = decodeGif(new Uint8Array(await result.blob.arrayBuffer()))
    expect([gif.width, gif.height]).toEqual([320, 241])
    expect(colorAt(gif, 5, 80, 60)).toBe('red')
    expect(colorAt(gif, 5, 240, 60)).toBe('green')
    expect(colorAt(gif, 5, 80, 180)).toBe('blue')
    expect(colorAt(gif, 5, 240, 180)).toBe('yellow')
  })

  it('a partir de um MKV, com os quadrantes no lugar', SLOW, async () => {
    const result = await client.run(gifJob(await fixtureBlob(quadrantesMkvUrl), { start: 0, end: 0.5 }))
    const gif = decodeGif(new Uint8Array(await result.blob.arrayBuffer()))
    expect([gif.width, gif.height]).toEqual([320, 240])
    expect(colorAt(gif, 2, 80, 60)).toBe('red')
    expect(colorAt(gif, 2, 240, 180)).toBe('yellow')
  })

  it('vídeo gravado em pé: o GIF sai em pé', SLOW, async () => {
    const result = await client.run(gifJob(await fixtureBlob(giradoUrl), { start: 0, end: 0.5, width: 240, height: 320 }))
    const gif = decodeGif(new Uint8Array(await result.blob.arrayBuffer()))
    expect([gif.width, gif.height]).toEqual([240, 320])
    expect(colorAt(gif, 0, 120, 20)).toBe('red')
    expect(colorAt(gif, 0, 120, 300)).toBe('blue')
  })

  it('trecho acima de 15 s, fluidez desconhecida ou medidas maiores que o vídeo são recusados', async () => {
    const file = await fixtureBlob(longoUrl) // 30 s
    for (const overrides of [{ start: 0, end: 20 }, { fps: 12 }, { width: 800, height: 450 }, { start: 3, end: 2 }]) {
      const malformed = gifJob(file, overrides as Partial<GifJob>)
      await expect(client.run(malformed)).rejects.toEqual(new VideoJobError('unexpected'))
    }
  })
})

describe('Worker de vídeo: converter', () => {
  const convertJob = (file: Blob, format: ConvertJob['format'], bitrate = 1_000_000, audioBitrate = 192_000): ConvertJob => ({
    kind: 'convert',
    file,
    format,
    mode: 'compatible',
    bitrate,
    audioBitrate,
  })
  const audioBytes = async (blob: Blob) => (await audioPackets(blob)).reduce((total, packet) => total + packet.byteLength, 0)

  it('ao abrir: rotação e o que o navegador consegue refazer em cada formato', async () => {
    const aac = await canEncodeAac()
    const { info } = await client.run({ kind: 'inspect', file: await fixtureBlob(segundosMp4Url) })
    expect(info.rotated).toBe(false)
    // MP4 e MOV pedem H.264 e AAC (o Firefox não gera AAC); WEBM, VP9 e Opus.
    // MKV refeito sai em H.264 e AAC, como o MP4.
    expect(info.reencodable).toEqual({ mp4: { video: true, audio: aac }, mov: { video: true, audio: aac }, webm: { video: true, audio: true }, mkv: { video: true, audio: aac } })
    const silent = await client.run({ kind: 'inspect', file: await fixtureBlob(giradoUrl) })
    expect(silent.info).toMatchObject({ rotated: true, reencodable: { webm: { video: true, audio: false } } })
  })

  it('MP4 para MOV: vídeo e som copiados byte a byte, sem refazer', SLOW, async () => {
    const file = await fixtureBlob(segundosMp4Url)
    const result = await client.run(convertJob(file, 'mov'))
    expect(result).toMatchObject({ video: 'copy', audio: 'copy' })
    expect(result.blob.type).toBe('video/quicktime')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'QuickTime File Format', videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
      expect(video.duration).toBeCloseTo(4, 1)
      expect(await video.colorAt(2.5, 160, 120)).toBe('blue')
    } finally {
      video.dispose()
    }
    expect(await videoPackets(result.blob)).toEqual(await videoPackets(file))
    expect(await audioPackets(result.blob)).toEqual(await audioPackets(file))
  })

  it('MOV para MP4: copiado e sem metadados (título, localização)', SLOW, async () => {
    const file = await fixtureBlob(comSomUrl)
    const result = await client.run(convertJob(file, 'mp4'))
    expect(result).toMatchObject({ video: 'copy', audio: 'copy' })
    expect(result.blob.type).toBe('video/mp4')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'MP4', videoCodec: 'avc', audioCodec: 'aac' })
      expect(video.tags).not.toHaveProperty('title')
      expect(JSON.stringify(video.tags)).not.toContain('12.3456')
    } finally {
      video.dispose()
    }
    expect(new TextDecoder('latin1').decode(new Uint8Array(await result.blob.arrayBuffer()))).not.toContain('Viagem de teste')
    expect(await videoPackets(result.blob)).toEqual(await videoPackets(file))
  })

  it('MP4 para MKV: vídeo e som copiados byte a byte, sem refazer', SLOW, async () => {
    const file = await fixtureBlob(segundosMp4Url)
    const result = await client.run(convertJob(file, 'mkv'))
    expect(result).toMatchObject({ video: 'copy', audio: 'copy' })
    expect(result.blob.type).toBe('video/x-matroska')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'Matroska', videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
      expect(video.duration).toBeCloseTo(4, 1)
      expect(await video.colorAt(2.5, 160, 120)).toBe('blue')
    } finally {
      video.dispose()
    }
    expect(await videoPackets(result.blob)).toEqual(await videoPackets(file))
    expect(await audioPackets(result.blob)).toEqual(await audioPackets(file))
  })

  it('MKV para MP4: copiado e sem metadados (título, localização)', SLOW, async () => {
    const file = await fixtureBlob(quadrantesMkvUrl)
    const result = await client.run(convertJob(file, 'mp4'))
    expect(result).toMatchObject({ video: 'copy', audio: 'copy' })
    expect(result.blob.type).toBe('video/mp4')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'MP4', videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
      expect(video.tags).not.toHaveProperty('title')
      expect(await video.colorAt(0.5, 80, 60)).toBe('red')
      expect(await video.colorAt(0.5, 240, 180)).toBe('yellow')
    } finally {
      video.dispose()
    }
    expect(new TextDecoder('latin1').decode(new Uint8Array(await result.blob.arrayBuffer()))).not.toContain('Viagem de teste')
    expect(await videoPackets(result.blob)).toEqual(await videoPackets(file))
    expect(await audioPackets(result.blob)).toEqual(await audioPackets(file))
  })

  it('WEBM para MKV: VP9 e Opus copiados, que o MKV comporta', SLOW, async () => {
    const file = await fixtureBlob(quadrantesWebmUrl)
    const result = await client.run(convertJob(file, 'mkv'))
    expect(result).toMatchObject({ video: 'copy', audio: 'copy' })
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'Matroska', videoCodec: 'vp9', audioCodec: 'opus', width: 640, height: 480 })
    } finally {
      video.dispose()
    }
    expect(await videoPackets(result.blob)).toEqual(await videoPackets(file))
    expect(await audioPackets(result.blob)).toEqual(await audioPackets(file))
  })

  it('MP4 para WEBM: refeito em VP9 e Opus, na taxa de som pedida, com as cores, o tom e a duração', SLOW, async () => {
    const progress: number[] = []
    const result = await client.run(convertJob(await fixtureBlob(segundosMp4Url), 'webm', 500_000, 96_000), {
      onProgress: (value) => progress.push(value),
    })
    // Som a 96 kbit/s durante 4 s: cerca de 48 KB (a 192 kbit/s seriam 96 KB).
    expect(await audioBytes(result.blob)).toBeLessThan(60_000)
    expect(result).toMatchObject({ video: 'encode', audio: 'encode' })
    expect(result.blob.type).toBe('video/webm')
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'WebM', videoCodec: 'vp9', audioCodec: 'opus', width: 320, height: 240 })
      expect(video.duration).toBeCloseTo(4, 1)
      expect(await video.colorAt(0.5, 160, 120)).toBe('red')
      expect(await video.colorAt(3.5, 160, 120)).toBe('yellow')
    } finally {
      video.dispose()
    }
    const tone = await measureTone(result.blob, 1, 3)
    expect(tone.frequency).toBeCloseTo(440, -1)
    expect(tone.rms).toBeGreaterThan(0.1)
    expect(progress.length).toBeGreaterThan(0)
  })

  it('WEBM para MP4 e para MOV: refeito em H.264 e AAC, que tocam em todo lugar', SLOW, async () => {
    if (!(await canEncodeAac())) return // a tela não oferece onde o navegador não gera AAC
    const file = await fixtureBlob(quadrantesWebmUrl) // 640 × 480, com som
    for (const [format, name, type] of [
      ['mp4', 'MP4', 'video/mp4'],
      ['mov', 'QuickTime File Format', 'video/quicktime'],
    ] as const) {
      // 96 kbit/s, a menor taxa oferecida: o AAC do Windows só aceita 96, 128, 160 e 192.
      const result = await client.run(convertJob(file, format, 800_000, 96_000))
      expect(result).toMatchObject({ video: 'encode', audio: 'encode' })
      expect(result.blob.type).toBe(type)
      const video = await readVideo(result.blob)
      try {
        expect(video).toMatchObject({ format: name, videoCodec: 'avc', audioCodec: 'aac', width: 640, height: 480 })
        expect(video.duration).toBeCloseTo(1, 1)
        expect(await video.colorAt(0.5, 160, 120)).toBe('red')
        expect(await video.colorAt(0.5, 480, 120)).toBe('green')
        expect(await video.colorAt(0.5, 160, 360)).toBe('blue')
        expect(await video.colorAt(0.5, 480, 360)).toBe('yellow')
      } finally {
        video.dispose()
      }
      expect((await measureTone(result.blob, 0.2, 0.8)).frequency).toBeCloseTo(440, -1)
    }
  })

  it('som PCM (MOV de câmera) para MP4: a imagem é copiada e o som refeito em AAC', SLOW, async () => {
    if (!(await canEncodeAac())) return
    const file = await fixtureBlob(somPcmUrl)
    const result = await client.run(convertJob(file, 'mp4'))
    expect(result).toMatchObject({ video: 'copy', audio: 'encode' })
    expect(await videoPackets(result.blob)).toEqual(await videoPackets(file))
    const audio = await readAudio(result.blob)
    expect(audio).toMatchObject({ codec: 'aac', numberOfChannels: 2 })
    expect(audio.duration).toBeCloseTo(1, 1)
    expect((await measureTone(result.blob, 0.2, 0.8)).frequency).toBeCloseTo(440, -1)
  })

  it('vídeo gravado em pé para WEBM: refeito já em pé (o WEBM não guarda rotação); para MOV: copiado com a rotação', SLOW, async () => {
    // "girado.mp4": gravado deitado (320 × 240) com rotação de 90°; aparece em pé, vermelho em cima e azul embaixo.
    const file = await fixtureBlob(giradoUrl)
    const webm = await client.run(convertJob(file, 'webm', 300_000))
    expect(webm).toMatchObject({ video: 'encode', audio: null })
    const upright = await readVideo(webm.blob)
    try {
      expect(upright).toMatchObject({ videoCodec: 'vp9', audioCodec: null, rotation: 0, width: 240, height: 320 })
      expect(await upright.colorAt(0.5, 120, 20)).toBe('red')
      expect(await upright.colorAt(0.5, 120, 300)).toBe('blue')
    } finally {
      upright.dispose()
    }
    const mov = await client.run(convertJob(file, 'mov'))
    expect(mov).toMatchObject({ video: 'copy', audio: null })
    const rotated = await readVideo(mov.blob)
    try {
      expect(rotated).toMatchObject({ rotation: 90, width: 240, height: 320 })
      expect(await rotated.colorAt(0.5, 120, 20)).toBe('red')
    } finally {
      rotated.dispose()
    }
  })

  it('vídeo gravado em pé para MKV: refeito em H.264 já em pé (a rotação do MKV não é confiável nos players)', SLOW, async () => {
    const result = await client.run(convertJob(await fixtureBlob(giradoUrl), 'mkv', 300_000))
    expect(result).toMatchObject({ video: 'encode', audio: null })
    const upright = await readVideo(result.blob)
    try {
      expect(upright).toMatchObject({ format: 'Matroska', videoCodec: 'avc', rotation: 0, width: 240, height: 320 })
      expect(await upright.colorAt(0.5, 120, 20)).toBe('red')
      expect(await upright.colorAt(0.5, 120, 300)).toBe('blue')
    } finally {
      upright.dispose()
    }
  })

  it('o mesmo formato do original, formato ou modo desconhecido e taxa inválida são recusados', async () => {
    const file = await fixtureBlob(segundosMp4Url)
    await expect(client.run(convertJob(file, 'mp4'))).rejects.toEqual(new VideoJobError('unexpected'))
    for (const job of [
      { format: 'avi', mode: 'compatible', bitrate: 1_000_000, audioBitrate: 192_000 },
      { format: 'webm', mode: 'turbo', bitrate: 1_000_000, audioBitrate: 192_000 },
      { format: 'webm', mode: 'compatible', bitrate: 0, audioBitrate: 192_000 },
      { format: 'webm', mode: 'compatible', bitrate: 1.5, audioBitrate: 192_000 },
      { format: 'webm', mode: 'compatible', bitrate: 1_000_000 },
    ]) {
      // Pedido malformado: o protocolo é tipado, mas o Worker não confia no que recebe.
      const malformed = { kind: 'convert', file, ...job } as unknown as ConvertJob
      await expect(client.run(malformed)).rejects.toEqual(new VideoJobError('unexpected'))
    }
  })
})

describe('Worker de vídeo: textos (Editar vídeo)', () => {
  // Bolha grande: o fundo dela passa bem acima das letras, onde a cor é lida (0,85 da altura da letra acima do centro).
  const bubble = (overrides: Partial<VideoText> = {}): VideoText => ({
    id: 1,
    text: 'aaa',
    style: 'bolha',
    color: '#ffd60a',
    size: 0.16,
    align: 'center',
    x: 0.5,
    y: 0.5,
    start: 0,
    end: 1.5,
    ...overrides,
  })
  /** Ponto dentro da bolha, acima das letras: a letra tem 16% do lado menor do quadro. */
  const aboveLetters = (centerY: number, shortSide: number) => Math.round(centerY - 0.85 * 0.16 * shortSide)

  const sameBytes = (a: Uint8Array | undefined, b: Uint8Array) => a !== undefined && a.length === b.length && a.every((byte, index) => byte === b[index])
  /** Os pacotes de `part` aparecem em seguida, iguais, em `whole`: o som foi copiado, não refeito. */
  const copiedFrom = (whole: Uint8Array[], part: Uint8Array[]) => part.length > 0 && whole.some((_, start) => part.every((packet, index) => sameBytes(whole[start + index], packet)))

  it('o vídeo é refeito com o texto nos quadros, só no tempo dele, e o som é copiado sem refazer', SLOW, async () => {
    const file = await fixtureBlob(segundosMp4Url)
    const result = await client.run(renderJob(file, [clip(0, 4)], { look: { texts: [bubble()] } }))
    expect(result.copied).toBe(false)
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ format: 'MP4', videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
      expect(video.duration).toBeCloseTo(4, 1)
      const y = aboveLetters(120, 240)
      expect(await video.colorAt(0.5, 160, y)).toBe('yellow') // a bolha, sobre o vermelho
      expect(await video.colorAt(0.5, 10, 10)).toBe('red') // longe do texto, o vídeo como era
      expect(await video.colorAt(1.7, 160, y)).toBe('green') // depois de 1,5 s, o texto sumiu
    } finally {
      video.dispose()
    }
    // Assim funciona também onde o navegador não gera AAC (Firefox), como o corte com texto de antes.
    const [original, copied] = await Promise.all([audioPackets(file), audioPackets(result.blob)])
    expect(copied.length).toBeGreaterThan(original.length - 4)
    expect(copied).toEqual(original.slice(0, copied.length))
  })

  it('texto num trecho do meio: o som copiado é o do trecho, no tempo dele', SLOW, async () => {
    const file = await fixtureBlob(segundosMp4Url)
    const result = await client.run(renderJob(file, [clip(1, 3)], { look: { texts: [bubble({ start: 1, end: 2 })] } }))
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ audioCodec: 'aac' })
      expect(video.duration).toBeCloseTo(2, 1)
      expect(await video.colorAt(1.5, 10, 10)).toBe('blue') // 2,5 s do original
    } finally {
      video.dispose()
    }
    const [original, copied] = await Promise.all([audioPackets(file), audioPackets(result.blob)])
    expect(copiedFrom(original, copied)).toBe(true)
    expect(copied.length).toBeLessThan(original.length * 0.6)
    const tone = await measureTone(result.blob, 0.2, 1.8)
    expect(tone.frequency).toBeGreaterThan(440 * 0.95)
    expect(tone.frequency).toBeLessThan(440 * 1.05)
  })

  it('com pedaços cortados, o texto aparece no tempo do vídeo original', SLOW, async (context) => {
    if (!(await canEncodeAac())) context.skip()
    // Fica 0–1 s (vermelho) e 2–4 s (azul, amarelo); o texto está em 2–2,9 s do original: 1–1,9 s do resultado.
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 1), clip(2, 4)], { look: { texts: [bubble({ color: '#32d74b', start: 2, end: 2.9 })] } }))
    const video = await readVideo(result.blob)
    try {
      expect(video.duration).toBeCloseTo(3, 1)
      const y = aboveLetters(120, 240)
      expect(await video.colorAt(0.5, 160, y)).toBe('red') // 0,5 s do original: sem texto
      expect(await video.colorAt(1.5, 160, y)).toBe('green') // 2,5 s do original: a bolha verde sobre o azul
      expect(await video.colorAt(1.5, 10, 10)).toBe('blue')
    } finally {
      video.dispose()
    }
  })

  it('vídeo gravado em pé: o texto sai em pé, no mesmo lugar da prévia, e o arquivo fica sem rotação', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(giradoUrl), [clip(0, 0.5)], { look: { texts: [bubble({ y: 0.25, color: '#32d74b', end: 1 })] } }))
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ width: 240, height: 320, rotation: 0 })
      expect(await video.colorAt(0.2, 120, aboveLetters(80, 240))).toBe('green')
    } finally {
      video.dispose()
    }
  })

  it('com outra fonte (carregada do próprio site pelo Worker), o texto sai do mesmo jeito', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 1)], { look: { texts: [bubble({ font: 'condensada' })] } }))
    const video = await readVideo(result.blob)
    try {
      expect(await video.colorAt(0.5, 160, aboveLetters(120, 240))).toBe('yellow')
    } finally {
      video.dispose()
    }
  })

  it('texto inválido é ignorado: sem nada válido, o trecho é copiado', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 2)], { look: { texts: [bubble({ color: 'vermelho' })] } }))
    expect(result.copied).toBe(true)
  })
})

describe('Worker de vídeo: efeitos (Editar vídeo)', () => {
  const pb = { filter: 'pb' as const, intensity: 100, adjust: { brightness: 0, contrast: 0, saturation: 0, warmth: 0 } }

  it('filtro P&B: o vídeo é refeito em cinza, e o texto por cima continua na cor dele', SLOW, async () => {
    const text: VideoText = { id: 1, text: 'aaa', style: 'bolha', color: '#32d74b', size: 0.16, align: 'center', x: 0.5, y: 0.5, start: 0, end: 4 }
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 4)], { look: { texts: [text], color: pb } }))
    expect(result.copied).toBe(false)
    const video = await readVideo(result.blob)
    try {
      expect(video).toMatchObject({ videoCodec: 'avc', audioCodec: 'aac', width: 320, height: 240 })
      expect(await video.colorAt(0.5, 10, 10)).toBe('gray') // era vermelho
      expect(await video.colorAt(1.5, 10, 10)).toBe('gray') // era verde
      expect(await video.colorAt(3.5, 10, 10)).toBe('gray') // era amarelo
      expect(await video.colorAt(0.5, 160, Math.round(120 - 0.85 * 0.16 * 240))).toBe('green') // a bolha, sem filtro
    } finally {
      video.dispose()
    }
  })

  it('só com cor (sem texto), o vídeo também é refeito', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 2)], { look: { texts: [], color: pb } }))
    expect(result.copied).toBe(false)
    const video = await readVideo(result.blob)
    try {
      expect(await video.colorAt(0.5, 160, 120)).toBe('gray')
    } finally {
      video.dispose()
    }
  })

  it('cor que não muda nada é ignorada: o trecho é copiado', SLOW, async () => {
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 2)], { look: { texts: [], color: { ...pb, intensity: 0 } } }))
    expect(result.copied).toBe(true)
  })

  it('2×: o vídeo dura a metade, as cores chegam na metade do tempo e o som fica no mesmo tom', SLOW, async (context) => {
    if (!(await canEncodeAac())) context.skip()
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 4, { speed: 2 })]))
    const video = await readVideo(result.blob)
    try {
      expect(video.duration).toBeCloseTo(2, 1)
      expect(video.audioDuration).toBeCloseTo(2, 1)
      expect(await video.colorAt(0.25, 160, 120)).toBe('red') // 0,5 s do original
      expect(await video.colorAt(0.75, 160, 120)).toBe('green') // 1,5 s
      expect(await video.colorAt(1.25, 160, 120)).toBe('blue') // 2,5 s
      expect(await video.colorAt(1.75, 160, 120)).toBe('yellow') // 3,5 s
    } finally {
      video.dispose()
    }
    const tone = await measureTone(result.blob, 0.2, 1.8)
    expect(tone.frequency).toBeGreaterThan(440 * 0.95)
    expect(tone.frequency).toBeLessThan(440 * 1.05)
    expect(tone.rms).toBeGreaterThan(0.1)
  })

  it('0,5× em pedaços cortados: dura o dobro do que ficou, e o som acompanha a imagem até o fim', SLOW, async (context) => {
    if (!(await canEncodeAac())) context.skip()
    // Ficam 0–1 s (vermelho) e 2–3 s (azul): 2 s, que a 0,5× viram 4 s.
    const result = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 1, { speed: 0.5 }), clip(2, 3, { speed: 0.5 })], { look: { texts: [], color: pb } }))
    const video = await readVideo(result.blob)
    try {
      expect(video.duration).toBeCloseTo(4, 1)
      expect(video.audioDuration).toBeCloseTo(4, 1)
      expect(await video.colorAt(1, 160, 120)).toBe('gray') // vermelho, em P&B
    } finally {
      video.dispose()
    }
    const tone = await measureTone(result.blob, 0.3, 3.7)
    expect(tone.frequency).toBeGreaterThan(440 * 0.95)
    expect(tone.frequency).toBeLessThan(440 * 1.05)
  })

  it('velocidade fora das oferecidas é recusada', async () => {
    await expect(client.run(renderJob(await fixtureBlob(segundosMp4Url), [clip(0, 2, { speed: 7 })]))).rejects.toEqual(new VideoJobError('unexpected'))
  })
})

describe('Worker de vídeo: 60 quadros por segundo', () => {
  /** A folga do codificador num clipe curto: o dobro (a falha) nunca passa. */
  const CLOSE = 1.3
  const SECONDS = 4

  it('comprimir respeita a taxa pedida, sem mexer nos tempos dos quadros', { timeout: 60_000 }, async () => {
    const rate = 1_200_000
    for (const format of ['mp4', 'webm'] as const) {
      const file = await movingVideo(format, 60, SECONDS)
      const { blob } = await client.run({ kind: 'compress', file, width: 640, height: 360, bitrate: rate })
      expect((blob.size * 8) / SECONDS / rate).toBeLessThan(CLOSE)
      expect(await videoTimes(blob)).toEqual(await videoTimes(file))
    }
  })

  it('tempos irregulares continuam os do original depois de comprimir', { timeout: 60_000 }, async () => {
    const file = await movingVideo('mp4', 60, 2, (frame) => (frame + (frame % 3 === 1 ? 0.35 : 0)) / 60)
    const { blob } = await client.run({ kind: 'compress', file, width: 640, height: 360, bitrate: 1_200_000 })
    const [before, after] = [await videoTimes(file), await videoTimes(blob)]
    expect(after).toHaveLength(before.length)
    for (const [index, time] of after.entries()) expect(time).toBeCloseTo(before[index] ?? 0, 3)
  })

  it('Editar vídeo mantém todos os quadros, também com tempos arredondados ou irregulares', { timeout: 60_000 }, async () => {
    const steady = await movingVideo('webm', 60, 2)
    const shaky = await movingVideo('mp4', 60, 2, (frame) => (frame + (frame % 3 === 1 ? 0.35 : 0)) / 60)
    for (const file of [steady, shaky]) {
      const color = { ...NO_COLOR, adjust: { ...NO_COLOR.adjust, contrast: 10 } }
      const { blob } = await client.run(renderJob(file, [clip(0, 2)], { look: { texts: [], color } }))
      expect(await videoTimes(blob)).toHaveLength(120)
    }
  })

  it('acelerado, continua com no máximo 60 por segundo em média', { timeout: 60_000 }, async () => {
    const { blob } = await client.run(renderJob(await movingVideo('mp4', 60, 2), [clip(0, 2, { speed: 2 })]))
    const times = await videoTimes(blob)
    expect(times.length).toBeGreaterThanOrEqual(59)
    expect(times.length).toBeLessThanOrEqual(61)
  })
})

describe('Worker de vídeo: arquivo incompleto ou danificado', () => {
  it('MP4 cortado: a duração é a que dá para ler, e a do cabeçalho vai junto', SLOW, async () => {
    const file = cutShort(await fixtureBlob(segundosMp4Url), 0.6)
    const { info } = await client.run({ kind: 'inspect', file })
    expect(info.duration).toBeCloseTo(2.5, 1)
    expect(info.declaredDuration).toBeCloseTo(4, 1)
  })

  it('WEBM cortado: idem', SLOW, async () => {
    const { info } = await client.run({ kind: 'inspect', file: cutShort(await fixtureBlob(segundosWebmUrl), 0.6) })
    expect(info.duration).toBeCloseTo(2, 1)
    expect(info.declaredDuration).toBeCloseTo(4, 1)
  })

  it('arquivos inteiros não ganham o aviso', SLOW, async () => {
    for (const url of [segundosMp4Url, segundosWebmUrl, quadrantesMkvUrl, comSomUrl, giradoUrl, longoUrl]) {
      const { info } = await client.run({ kind: 'inspect', file: await fixtureBlob(url) })
      expect(info.declaredDuration).toBeUndefined()
    }
  })

  it('GIF e edição do arquivo cortado vão até onde há imagem', SLOW, async () => {
    const file = cutShort(await fixtureBlob(segundosMp4Url), 0.6)
    const gif = await client.run({ kind: 'gif', file, start: 0, end: 4, width: 320, height: 240, fps: 10 })
    expect(gif.frames).toBe(25)
    await expect(client.run(renderJob(file, [clip(0, 4)]))).rejects.toEqual(new VideoJobError('unexpected'))
  })

  it('imagem danificada no meio: diz que o arquivo está danificado', SLOW, async () => {
    const bytes = new Uint8Array(await (await movingVideo('mp4', 30, 2)).arrayBuffer())
    bytes.fill(0x55, Math.floor(bytes.length * 0.4), Math.floor(bytes.length * 0.6))
    const file = new Blob([bytes], { type: 'video/mp4' })
    await expect(client.run({ kind: 'compress', file, width: 640, height: 360, bitrate: 1_000_000 })).rejects.toEqual(new VideoJobError('damaged'))
    await expect(client.run({ kind: 'gif', file, start: 0, end: 2, width: 320, height: 180, fps: 10 })).rejects.toEqual(new VideoJobError('damaged'))
  })
})

describe('Worker de vídeo: o áudio copiado ao refazer a imagem', () => {
  it('comprimir um WEBM leva os mesmos pacotes de Opus, e não um áudio refeito', SLOW, async () => {
    const file = await fixtureBlob(segundosWebmUrl)
    const { blob } = await client.run({ kind: 'compress', file, width: 320, height: 240, bitrate: 300_000 })
    // Em texto, um pacote por linha: a falha mostra qual mudou, sem listar milhares de bytes.
    const lines = async (source: Blob) => (await audioPackets(source)).map((bytes) => `${bytes.length}:${bytes.slice(0, 8).join('.')}:${bytes.reduce((sum, byte) => (sum * 31 + byte) | 0, 0)}`)
    expect(await lines(blob)).toEqual(await lines(file))
    const video = await readVideo(blob)
    try {
      expect(video.firstTimestamp).toBe(0)
      // Só a data em que o arquivo foi feito, como em todos os que saem.
      expect(Object.keys(video.tags)).toEqual(['creationTime'])
    } finally {
      video.dispose()
    }
  })
})

describe('Worker de vídeo: uma parte só com o quadro parado', () => {
  it('sai com o quadro e em silêncio', SLOW, async () => {
    if (!(await canEncodeAac())) return
    const { blob } = await client.run(renderJob(await fixtureBlob(segundosMp4Url), [{ id: 1, start: 2.5, end: 2.5, speed: 1, reverse: false, hold: 1.5 }]))
    const video = await readVideo(blob)
    try {
      expect(video.duration).toBeCloseTo(1.5, 1)
      expect(await video.colorAt(1, 160, 120)).toBe('blue')
    } finally {
      video.dispose()
    }
  })
})
