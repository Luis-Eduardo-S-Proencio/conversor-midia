import { describe, expect, it } from 'vitest'
import { fromDb, toDb } from './dsp'
import { NEUTRAL_PROJECT, cutRange, cutsOf, excerpt, inOrder, isUntouched, keepRange, moveSound, planAudio, restoreRange, silentParts, splitPoints, splitProblem, toResult, toSource, trackFrom, type AudioProject, type SoundInput, type TrackPlan } from './edit'
import type { Levels } from './levels'

const range = (start: number, end: number) => ({ start, end })
const project = (changes: Partial<AudioProject> = {}): AudioProject => ({ ...NEUTRAL_PROJECT, ...changes })

/** Medida de um som por segundos: o nível (pico) de cada um. */
function levelsOf(perSecond: readonly number[]): Levels {
  const peaks = Float32Array.from({ length: perSecond.length * 50 }, (_, index) => perSecond[Math.floor(index / 50)] ?? 0)
  return { window: 0.02, peaks, energy: peaks.map((peak) => (peak * peak) / 2) }
}
const sound = (id: string, perSecond: readonly number[]): SoundInput => ({ id, duration: perSecond.length, levels: levelsOf(perSecond) })
const loud = (id: string, seconds: number) => sound(id, Array.from({ length: seconds }, () => 0.5))

const trackOf = (edit: AudioProject, sounds: readonly SoundInput[]): TrackPlan => {
  const [track] = planAudio(edit, sounds).tracks
  if (!track) throw new Error('sem plano')
  return track
}

describe('cortes', () => {
  const voice = loud('voz', 10)

  it('vários no mesmo som: cada um tira mais um pedaço', () => {
    const edit = [range(1, 2), range(4, 6), range(5, 7)].reduce((current, part) => cutRange(current, voice, part), project())
    expect(cutsOf(edit, 'voz')).toEqual([range(1, 2), range(4, 7)])
    expect(trackOf(edit, [voice]).sounds[0]?.pieces).toEqual([range(0, 1), range(2, 4), range(7, 10)])
    expect(trackOf(edit, [voice]).duration).toBe(6)
  })

  it('ficar só com um trecho mantém o que já tinha saído de dentro dele', () => {
    const edit = keepRange(cutRange(project(), voice, range(4, 5)), voice, range(2, 8))
    expect(cutsOf(edit, 'voz')).toEqual([range(0, 2), range(4, 5), range(8, 10)])
  })

  it('devolver um trecho traz de volta só ele', () => {
    const edit = restoreRange(cutRange(project(), voice, range(1, 8)), voice, range(3, 4))
    expect(cutsOf(edit, 'voz')).toEqual([range(1, 3), range(4, 8)])
  })

  it('o som inteiro tirado não gera arquivo', () => {
    expect(planAudio(cutRange(project(), voice, range(0, 10)), [voice]).tracks).toEqual([])
  })
})

describe('silêncio e volume', () => {
  const lesson = sound('aula', [0.5, 0, 0, 0, 0.5, 0.5])
  const silence = { on: true, threshold: -42, minimum: 0.6, pause: 0.2 }

  it('as pausas saem, deixando um pouco de cada uma', () => {
    const plan = planAudio(project({ silence }), [lesson])
    const planned = plan.sounds['aula']
    expect(planned?.silence).toEqual({ count: 1, removed: expect.closeTo(2.8) })
    expect(planned?.pieces.map(({ start, end }) => [start, end].map((value) => Math.round(value * 100) / 100))).toEqual([
      [0, 1.1],
      [3.9, 6],
    ])
    expect(silentParts(project({ silence }), lesson, planned?.pieces ?? [])).toEqual([{ start: expect.closeTo(1.1), end: expect.closeTo(3.9) }])
  })

  it('o que foi cortado não conta como silêncio', () => {
    const edit = cutRange(project({ silence }), lesson, range(0.5, 3.5))
    const plan = planAudio(edit, [lesson])
    // Sobram 0,5 s da pausa: menos que o mínimo.
    expect(plan.sounds['aula']?.silence.count).toBe(0)
    expect(silentParts(edit, lesson, plan.sounds['aula']?.pieces ?? [])).toEqual([])
  })

  it('tudo silêncio: o som fica de fora', () => {
    const quiet = sound('vazio', [0, 0, 0])
    expect(planAudio(project({ silence }), [quiet]).tracks).toEqual([])
    expect(planAudio(project({ silence }), [quiet, lesson]).tracks[0]?.sounds.map(({ id }) => id)).toEqual(['aula'])
  })

  it('volume em dB; nivelar mede cada som, sem o que foi cortado', () => {
    expect(trackOf(project({ volume: { mode: 'manual', gain: 6 } }), [lesson]).sounds[0]?.gain).toBeCloseTo(fromDb(6))
    const low = sound('baixo', [0.9, 0.05, 0.05])
    const edit = cutRange(project({ volume: { mode: 'normalize', gain: 0 } }), low, range(0, 1))
    const { sounds } = trackOf(edit, [low, loud('alto', 2)])
    expect(toDb(0.05 / Math.SQRT2) + toDb(sounds[0]?.gain ?? 0)).toBeCloseTo(-16)
    expect(toDb(0.5 / Math.SQRT2) + toDb(sounds[1]?.gain ?? 0)).toBeCloseTo(-16)
  })

  it('nivelar muda no máximo 20 dB: diz quanto falta num som baixo demais', () => {
    const { sounds } = planAudio(project({ volume: { mode: 'normalize', gain: 0 } }), [sound('sussurro', [0.01, 0.01]), loud('alto', 2)])
    // −43 dB de média, 20 a mais: chega a −23, e faltam 7 para os −16.
    expect(sounds.sussurro?.missing).toBeCloseTo(-16 - (toDb(0.01 / Math.SQRT2) + 20), 1)
    expect(sounds.alto?.missing).toBe(0)
    expect(planAudio(project({ volume: { mode: 'manual', gain: 6 } }), [sound('sussurro', [0.01])]).sounds.sussurro?.missing).toBe(0)
  })

  it('sem a medida do som, nada é tirado nem nivelado', () => {
    const edit = project({ silence, volume: { mode: 'normalize', gain: 0 } })
    expect(trackOf(edit, [{ ...lesson, levels: null }]).sounds).toEqual([{ id: 'aula', pieces: [range(0, 6)], gain: 1 }])
  })
})

describe('arquivos que saem', () => {
  const [a, b] = [loud('a', 4), loud('b', 2)]

  it('juntos, em sequência, com a pausa que a velocidade não muda', () => {
    const track = trackOf(project({ gap: 1, speed: { value: 2, keepPitch: true } }), [a, b])
    expect(track.sounds.map(({ id }) => id)).toEqual(['a', 'b'])
    expect(track.duration).toBe(2 + 1 + 1)
  })

  it('separados, um para cada som', () => {
    const { tracks } = planAudio(project({ together: false, gap: 5 }), [a, b])
    expect(tracks.map(({ sounds, duration }) => [sounds[0]?.id, duration])).toEqual([
      ['a', 4],
      ['b', 2],
    ])
  })

  it('entrada e saída graduais não passam da metade cada uma', () => {
    const track = trackOf(project({ fadeIn: 5, fadeOut: 1 }), [a])
    expect([track.fadeIn, track.fadeOut]).toEqual([2, 1])
  })

  it('sem mudança nenhuma, não há o que exportar; juntar já é mudança', () => {
    expect(isUntouched(project(), [a])).toBe(true)
    expect(isUntouched(project(), [a, b])).toBe(false)
    expect(isUntouched(project({ together: false }), [a, b])).toBe(true)
    expect(isUntouched(cutRange(project({ together: false }), b, range(0, 1)), [a, b])).toBe(false)
    for (const changes of [{ fadeIn: 1 }, { speed: { value: 1.5, keepPitch: true } }, { volume: { mode: 'normalize' as const, gain: 0 } }, { denoise: { on: true, strength: 50 } }]) expect(isUntouched(project(changes), [a])).toBe(false)
  })

  it('a ordem muda, e os sons novos vão para o fim', () => {
    const moved = moveSound(project(), ['a', 'b', 'c'], 'c', -1)
    expect(moved.order).toEqual(['a', 'c', 'b'])
    expect(inOrder(moved, ['a', 'b', 'c', 'd'])).toEqual(['a', 'c', 'b', 'd'])
    expect(inOrder(moved, ['b', 'c'])).toEqual(['c', 'b'])
    expect(moveSound(project(), ['a', 'b'], 'a', -1)).toEqual(project())
  })
})

describe('tempo do resultado e de cada som', () => {
  const [a, b] = [loud('a', 4), loud('b', 2)]
  const edit = cutRange(project({ gap: 1, speed: { value: 2, keepPitch: true } }), a, range(1, 3))
  const track = trackOf(edit, [a, b]) // a: 2 s em 1 s; pausa de 1 s; b: 2 s em 1 s

  it('ida e volta, com cortes, pausa e velocidade', () => {
    expect([0, 0.25, 0.75, 1, 1.5, 2, 2.5].map((time) => toSource(track, time))).toEqual([
      { id: 'a', time: 0 },
      { id: 'a', time: 0.5 },
      { id: 'a', time: 3.5 },
      { id: 'a', time: 4 },
      { id: 'a', time: 4 },
      { id: 'b', time: 0 },
      { id: 'b', time: 1 },
    ])
    expect(toResult(track, { id: 'a', time: 3.5 })).toBe(0.75)
    expect(toResult(track, { id: 'a', time: 2 })).toBe(0.5) // tirado: o que vem logo depois
    expect(toResult(track, { id: 'b', time: 1 })).toBe(2.5)
  })

  it('a partir de um ponto: o que falta de cada som e da pausa', () => {
    expect(trackFrom(track, 0.75)).toEqual([
      { wait: 0, sound: expect.objectContaining({ id: 'a', pieces: [range(3.5, 4)] }) },
      { wait: 1, sound: expect.objectContaining({ id: 'b', pieces: [range(0, 2)] }) },
    ])
    expect(trackFrom(track, 1.75)).toEqual([{ wait: 0.25, sound: expect.objectContaining({ id: 'b', pieces: [range(0, 2)] }) }])
    expect(trackFrom(track, 2.5)).toEqual([{ wait: 0, sound: expect.objectContaining({ id: 'b', pieces: [range(1, 2)] }) }])
    expect(trackFrom(track, 3)).toEqual([])
  })

  it('só o trecho marcado, como vai ficar', () => {
    const part = excerpt(track, 'a', range(0.5, 3.5))
    expect(part.sounds[0]?.pieces).toEqual([range(0.5, 1), range(3, 3.5)])
    expect(part.duration).toBe(0.5)
    expect(excerpt(track, 'a', range(1.5, 2.5)).sounds).toEqual([])
  })
})

describe('dividir', () => {
  const split = (changes: Partial<AudioProject['split']>) => ({ ...NEUTRAL_PROJECT.split, ...changes })

  it('ao meio, a cada tantos segundos ou nos tempos escritos', () => {
    expect(splitPoints(split({}), 10)).toEqual([])
    expect(splitPoints(split({ mode: 'half' }), 10)).toEqual([5])
    expect(splitPoints(split({ mode: 'every', every: 4 }), 10)).toEqual([4, 8])
    expect(splitPoints(split({ mode: 'points', points: '0:02 7,5' }), 10)).toEqual([2, 7.5])
  })

  it('explica o que falta', () => {
    expect(splitProblem(split({}), 10)).toBeNull()
    expect(splitProblem(split({ mode: 'points', points: '0:12' }), 10)).toContain('fora da duração')
    expect(splitProblem(split({ mode: 'every', every: 60 }), 10)).toContain('não se divide')
    expect(splitProblem(split({ mode: 'every', every: 1 }), 200)).toContain('mais de 100 partes')
    expect(splitProblem(split({ mode: 'half' }), 10)).toBeNull()
  })
})
