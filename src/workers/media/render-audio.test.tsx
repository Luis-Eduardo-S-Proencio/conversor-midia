import { afterAll, describe, expect, it } from 'vitest'
import { NEUTRAL_PROJECT, cutRange, planAudio, type AudioProject, type SoundInput, type TrackPlan } from '../../core/audio/edit'
import { openMediaSession, runMedia } from '../media-tools-client'
import type { RenderSource } from './render-audio'

// O motor do Editar áudio no Worker real, no Chromium: o que se ouve antes de exportar é o mesmo som que sai no
// arquivo, e dividir não muda o som.

const RATE = 48_000
const SLOW = { timeout: 60_000 }
const session = openMediaSession()
afterAll(() => session.dispose())

/** WAV mono de 16 bits com trechos de tom (Hz) ou silêncio (0). */
function makeWav(parts: ReadonlyArray<readonly [frequency: number, seconds: number, level?: number]>): Blob {
  const samples = parts.flatMap(([frequency, seconds, level = 0.5]) => Array.from({ length: Math.round(seconds * RATE) }, (_, index) => (frequency === 0 ? 0 : level * Math.sin((2 * Math.PI * frequency * index) / RATE))))
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at: number, value: string) => [...value].forEach((char, index) => view.setUint8(at + index, char.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, RATE, true)
  view.setUint32(28, RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((value, index) => view.setInt16(44 + index * 2, Math.round(value * 32767), true))
  return new Blob([view.buffer], { type: 'audio/wav' })
}

/** As amostras de um WAV mono de 16 bits gravado pelo app. */
async function readWav(blob: Blob): Promise<Float32Array> {
  const view = new DataView(await blob.arrayBuffer())
  let at = 12
  while (at < view.byteLength) {
    const id = String.fromCharCode(...new Uint8Array(view.buffer, at, 4))
    const size = view.getUint32(at + 4, true)
    if (id === 'data') return Float32Array.from({ length: Math.floor(Math.min(size, view.byteLength - at - 8) / 2) }, (_, index) => view.getInt16(at + 8 + index * 2, true) / 32768)
    at += 8 + size + (size % 2)
  }
  throw new Error('WAV sem dados')
}

/** Tudo o que a prévia entrega, de um ponto até o fim, em blocos de meio segundo. */
async function previewOf(track: TrackPlan, sources: Record<string, RenderSource>, id: number, from = 0): Promise<Float32Array> {
  await session.call('openPreview', { id, from, rate: RATE, channels: 1, track, sources })
  const parts: Float32Array[] = []
  for (;;) {
    const { planes, done } = await session.call('readPreview', { id, seconds: 0.5 })
    if (planes[0]) parts.push(planes[0])
    if (done) break
  }
  const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

const WAV = { target: 'wav', bitrate: 0 } as const
const NO_SPLIT = NEUTRAL_PROJECT.split

async function planFor(file: Blob, project: AudioProject): Promise<{ track: TrackPlan; sources: Record<string, RenderSource> }> {
  const [levels, info] = await Promise.all([runMedia('audioLevels', { file }), runMedia('inspectAudio', { file })])
  const input: SoundInput = { id: 'som', duration: info.duration, levels }
  const [track] = planAudio(project, [input]).tracks
  if (!track) throw new Error('sem plano')
  return { track, sources: { som: { file } } }
}

/** Maior diferença entre duas sequências, depois de `skip` amostras. */
function maxDifference(a: Float32Array, b: Float32Array, skip = 0): number {
  let worst = 0
  for (let index = skip; index < Math.min(a.length, b.length); index += 1) worst = Math.max(worst, Math.abs((a[index] ?? 0) - (b[index] ?? 0)))
  return worst
}

/** O WAV guarda 16 bits: diferença até dois degraus é arredondamento. */
const QUANTUM = 2 / 32768

describe('Editar áudio no Worker', SLOW, () => {
  it('ouvir antes dá o mesmo som do arquivo, com cortes, pausas tiradas, volume, velocidade e entrada gradual', async () => {
    const file = makeWav([[440, 1, 0.1], [0, 2], [440, 1, 0.1], [660, 1, 0.1]])
    const sound = { id: 'som', duration: 5 }
    const project = { ...cutRange(NEUTRAL_PROJECT, sound, { start: 4, end: 5 }), silence: { ...NEUTRAL_PROJECT.silence, on: true }, volume: { mode: 'manual' as const, gain: 6 }, speed: { value: 1.5, keepPitch: true }, fadeIn: 0.2 }
    const { track, sources } = await planFor(file, project)
    const [result] = await runMedia('renderAudio', { track, sources, split: NO_SPLIT, output: WAV })
    if (!result) throw new Error('sem resultado')
    const saved = await readWav(result.blob)
    const heard = await previewOf(track, sources, 1)
    expect(Math.abs(saved.length - heard.length)).toBeLessThanOrEqual(1)
    expect(Math.abs(saved.length / RATE - track.duration)).toBeLessThan(0.01)
    expect(maxDifference(saved, heard)).toBeLessThanOrEqual(QUANTUM)
  })

  it('tocar do meio continua o mesmo som (só a emenda do começo é suavizada)', async () => {
    const file = makeWav([[300, 1], [600, 1], [900, 1]])
    const { track, sources } = await planFor(file, cutRange(NEUTRAL_PROJECT, { id: 'som', duration: 3 }, { start: 1, end: 2 }))
    const whole = await previewOf(track, sources, 2)
    const later = await previewOf(track, sources, 3, 0.5)
    const skip = Math.round(0.01 * RATE)
    expect(Math.abs(later.length - (whole.length - 0.5 * RATE))).toBeLessThanOrEqual(1)
    expect(maxDifference(whole.subarray(0.5 * RATE), later, skip)).toBeLessThan(1e-4)
  })

  it('dividir não muda o som: as partes, juntas, são o arquivo inteiro', async () => {
    const file = makeWav([[440, 3, 0.3]])
    const { track, sources } = await planFor(file, { ...NEUTRAL_PROJECT, volume: { mode: 'manual', gain: -3 } })
    const [whole] = await runMedia('renderAudio', { track, sources, split: NO_SPLIT, output: WAV })
    const parts = await runMedia('renderAudio', { track, sources, split: { mode: 'points', every: 60, points: '0:01 0:02,5' }, output: WAV })
    if (!whole) throw new Error('sem resultado')
    const samples = await Promise.all(parts.map((part) => readWav(part.blob)))
    expect(samples.map((part) => Math.round((part.length / RATE) * 10) / 10)).toEqual([1, 1.5, 0.5])
    const joined = new Float32Array(samples.reduce((sum, part) => sum + part.length, 0))
    samples.reduce((at, part) => (joined.set(part, at), at + part.length), 0)
    expect(maxDifference(await readWav(whole.blob), joined)).toBe(0)
  })

  it('um pedido atrasado de uma reprodução anterior não leva som da nova', async () => {
    const file = makeWav([[440, 1]])
    const { track, sources } = await planFor(file, NEUTRAL_PROJECT)
    await session.call('openPreview', { id: 10, from: 0, rate: RATE, channels: 1, track, sources })
    await session.call('openPreview', { id: 11, from: 0, rate: RATE, channels: 1, track, sources })
    expect(await session.call('readPreview', { id: 10, seconds: 0.5 })).toEqual({ planes: [], done: true })
    expect((await session.call('readPreview', { id: 11, seconds: 0.5 })).planes[0]?.length).toBe(RATE / 2)
  })
})
