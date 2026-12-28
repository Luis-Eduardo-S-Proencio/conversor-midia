import { describe, expect, it } from 'vitest'
import { SIZE_DESTINATIONS } from '../../../app/destinations'
import { DEFAULT_ADVANCED, compressedVideoBitrate } from '../../../core/video/compress'
import { resizedVideoBitrate } from '../../../core/video/resize'
import { compressionPlan, type CompressChoices, type CompressSource } from './plan'

const MB = 1024 * 1024

/** Um minuto em 1080p, 60 MB, som AAC a 128 kbit/s, num navegador que respeita a taxa. */
const video: CompressSource = { width: 1920, height: 1080, duration: 60, originalBytes: 60 * MB, audioBitrate: 128_000, codec: 'avc', format: 'mp4', controlsSize: true }

const choices: CompressChoices = { mode: 'level', level: 'balanced', size: 'whatsapp', megabytes: '', advanced: DEFAULT_ADVANCED }

describe('Comprimir vídeo, modo Nível', () => {
  it('a taxa do nível, com tamanho estimado; se não ficar menor, fica o original', () => {
    const plan = compressionPlan(video, { ...choices, level: 'strong' })
    expect(plan.size).toEqual({ width: 1280, height: 720 })
    expect(plan.bitrate).toBe(compressedVideoBitrate({ width: 1280, height: 720 }, 'strong', 'mp4'))
    expect(plan.estimate?.bytes).toBeLessThan(video.originalBytes)
    expect(plan).toMatchObject({ suffix: '-comprimido', keepSmaller: true })
    expect(plan.frameRate).toBeUndefined()
    expect(plan.blocked).toBeUndefined()
  })
})

describe('Comprimir vídeo, modo Até X MB', () => {
  it('cabe no limite do destino', () => {
    const plan = compressionPlan(video, { ...choices, mode: 'size', size: 'email' })
    expect(plan.target).toBe(SIZE_DESTINATIONS.email)
    expect(plan.estimate?.bytes).toBeLessThanOrEqual(SIZE_DESTINATIONS.email.maxBytes)
    expect(plan).toMatchObject({ suffix: '-comprimido', keepSmaller: true })
    expect(plan.blocked).toBeUndefined()
  })

  it('um tamanho escrito vale como limite; um que não faz sentido desliga o botão', () => {
    expect(compressionPlan(video, { ...choices, mode: 'size', size: 'custom', megabytes: '10' }).target).toEqual({ maxBytes: 10 * MB, maxShortSide: null })
    expect(compressionPlan(video, { ...choices, mode: 'size', size: 'custom', megabytes: '0' }).blocked).toBe('invalid-size')
    expect(compressionPlan(video, { ...choices, mode: 'size', size: 'custom', megabytes: '' }).blocked).toBe('invalid-size')
  })

  it('vídeo longo demais para o limite', () => {
    expect(compressionPlan({ ...video, duration: 3 * 3600, originalBytes: 900 * MB }, { ...choices, mode: 'size', size: 'email' }).blocked).toBe('too-long')
  })
})

describe('Comprimir vídeo com muito granulado', () => {
  // Medido num vídeo de ruído puro: em 720p, o codificador não passa de 70 Mbit/s, por menor que seja a taxa pedida.
  const noise: CompressSource = { width: 1280, height: 720, duration: 8, originalBytes: 13.5 * MB, audioBitrate: null, codec: 'avc', format: 'mp4', controlsSize: true, minVideoBitrate: 13_000_000 }

  it('a estimativa conta com o que o codificador alcança, e não promete 90% a menos', () => {
    const plan = compressionPlan(noise, { ...choices, level: 'strong' })
    expect(plan.detailed).toBe(true)
    expect(plan.estimate?.bytes).toBeGreaterThan(noise.originalBytes * 0.9)
    expect(plan.estimate?.worthIt).toBe(false)
  })

  it('até X MB: diminui a resolução até caber', () => {
    const plan = compressionPlan(noise, { ...choices, mode: 'size', size: 'custom', megabytes: '5' })
    expect(plan.size.height).toBe(480)
    expect(plan.estimate?.bytes).toBeLessThanOrEqual(5 * MB)
    expect(plan.blocked).toBeUndefined()
  })

  it('até X MB: se nem em 360p cabe, diz antes de começar', () => {
    expect(compressionPlan(noise, { ...choices, mode: 'size', size: 'custom', megabytes: '0,5' }).blocked).toBe('too-detailed')
  })
})

describe('Comprimir vídeo, modo Resolução (era Mudar resolução)', () => {
  it('diminui para a escolhida, com a taxa limitada à do original e o nome de antes', () => {
    const plan = compressionPlan(video, { ...choices, mode: 'resolution', resolution: 480 })
    expect(plan.size).toEqual({ width: 854, height: 480 })
    expect(plan.bitrate).toBe(resizedVideoBitrate({ original: { width: 1920, height: 1080 }, duration: 60, originalBytes: 60 * MB, audioBitrate: 128_000, codec: 'avc' }, plan.size, 'mp4'))
    expect(plan).toMatchObject({ resolution: 480, suffix: '-480p', keepSmaller: false })
  })

  it('igual ou maior que a do vídeo não vale: fica a maior possível', () => {
    expect(compressionPlan(video, { ...choices, mode: 'resolution', resolution: 1080 }).resolution).toBe(720)
    expect(compressionPlan(video, { ...choices, mode: 'resolution' }).resolution).toBe(720)
  })

  it('só promete tamanho quando o navegador respeita a taxa', () => {
    expect(compressionPlan(video, { ...choices, mode: 'resolution', resolution: 720 }).estimate).toBeDefined()
    expect(compressionPlan({ ...video, controlsSize: false }, { ...choices, mode: 'resolution', resolution: 720 }).estimate).toBeUndefined()
  })

  it('vídeo abaixo de 360p: nada a diminuir', () => {
    expect(compressionPlan({ ...video, width: 320, height: 240 }, { ...choices, mode: 'resolution' }).blocked).toBe('low-resolution')
  })
})

describe('Comprimir vídeo, modo Avançado (era FPS e bitrate)', () => {
  it('quadros por segundo escolhidos, nas medidas do original e com a taxa que acompanha a qualidade', () => {
    const plan = compressionPlan(video, { ...choices, mode: 'advanced', advanced: { frameRate: 15, customBitrate: false, bitrateKbps: 2500 } })
    expect(plan).toMatchObject({ size: { width: 1920, height: 1080 }, frameRate: 15, suffix: '-fps', keepSmaller: false })
    expect(plan.bitrate).toBe(resizedVideoBitrate({ original: { width: 1920, height: 1080 }, duration: 60, originalBytes: 60 * MB, audioBitrate: 128_000, codec: 'avc' }, plan.size, 'mp4'))
    expect(plan.estimate).toBeUndefined()
  })

  it('taxa escolhida: vai como pedida, com tamanho estimado só onde o navegador a respeita', () => {
    const advanced = { frameRate: null, customBitrate: true, bitrateKbps: 800 }
    const plan = compressionPlan(video, { ...choices, mode: 'advanced', advanced })
    expect(plan.bitrate).toBe(800_000)
    expect(plan.frameRate).toBeUndefined()
    expect(plan.estimate).toBeDefined()
    expect(compressionPlan({ ...video, controlsSize: false }, { ...choices, mode: 'advanced', advanced }).estimate).toBeUndefined()
  })

  it('"Manter" sem taxa escolhida não muda nada: o botão fica desligado', () => {
    expect(compressionPlan(video, { ...choices, mode: 'advanced', advanced: { frameRate: null, customBitrate: false, bitrateKbps: 2500 } }).blocked).toBe('no-change')
  })
})
