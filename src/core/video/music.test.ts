import { describe, expect, it } from 'vitest'
import {
  MUSIC_DEFAULTS,
  MUSIC_LIMITS,
  fitMusic,
  moveMusic,
  musicEdgeLimits,
  musicEnd,
  musicForPart,
  musicGain,
  musicPosition,
  musicRows,
  newMusic,
  originalGain,
  originalSoundSpans,
  replacesAll,
  sanitizeMusic,
  setMusicEdge,
  type RenderMusic,
  type VideoMusic,
} from './music'

/** Um áudio de 30 s no vídeo de 10 s inteiro. */
const music = (extra: Partial<VideoMusic> = {}): VideoMusic => ({ id: 1, file: new Blob(['x']), name: 'musica.mp3', duration: 30, ...MUSIC_DEFAULTS, replace: true, start: 0, end: 10, ...extra })

const rendered = (extra: Partial<RenderMusic> = {}): RenderMusic => ({ file: new Blob(['x']), start: 0, end: 10, skip: 0, loop: true, volume: 1, replace: true, originalVolume: 0.6, fadeIn: false, fadeOut: false, ...extra })

describe('áudio novo', () => {
  it('entra no ponto da linha e, repetindo, vai até o fim do vídeo', () => {
    const added = newMusic(3, new Blob(['x']), 'a.mp3', 4, 2, 10)
    expect(added).toMatchObject({ id: 3, name: 'a.mp3', start: 2, end: 10, loop: true, volume: 100 })
    // Misturado: adicionar uma música não tira o som do vídeo.
    expect(added.replace).toBe(false)
  })

  it('no fim do vídeo, começa no início', () => {
    expect(newMusic(1, new Blob(['x']), 'a.mp3', 4, 10, 10)).toMatchObject({ start: 0, end: 10 })
  })
})

describe('o trecho', () => {
  it('sem repetir, termina com o arquivo (depois de pular o começo)', () => {
    expect(musicEnd(music({ duration: 4, loop: false }))).toBe(4)
    expect(musicEnd(music({ start: 2, duration: 4, skip: 1, loop: false }))).toBe(5)
    expect(musicEnd(music({ duration: 4 }))).toBe(10)
    // Arquivo vazio não se repete.
    expect(musicEnd(music({ duration: 0.01 }))).toBeCloseTo(0.01)
  })

  it('as pontas ficam dentro do vídeo e com o trecho mínimo', () => {
    const item = music({ start: 2, end: 6 })
    expect(musicEdgeLimits(item, 'start', 10)).toEqual({ min: 0, max: 6 - MUSIC_LIMITS.minLength })
    expect(musicEdgeLimits(item, 'end', 10)).toEqual({ min: 2 + MUSIC_LIMITS.minLength, max: 10 })
    expect(setMusicEdge(item, 'start', 9, 10).start).toBeCloseTo(5.9)
    expect(setMusicEdge(item, 'end', 30, 10).end).toBe(10)
    // Sem repetir, o fim não passa do fim do arquivo.
    expect(setMusicEdge(music({ start: 2, end: 4, duration: 3, loop: false }), 'end', 9, 10).end).toBe(5)
  })

  it('mover mantém a duração e cabe no vídeo', () => {
    expect(moveMusic(music({ start: 0, end: 3 }), 4, 10)).toMatchObject({ start: 4, end: 7 })
    expect(moveMusic(music({ start: 0, end: 3 }), 9, 10)).toMatchObject({ start: 7, end: 10 })
  })

  it('desligar a repetição encurta o trecho até o fim do arquivo', () => {
    expect(fitMusic(music({ duration: 4, loop: false })).end).toBe(4)
    expect(fitMusic(music({ duration: 4, skip: 9 })).skip).toBeCloseTo(3.9)
  })

  it('os que se sobrepõem ficam em linhas diferentes', () => {
    expect(musicRows([music({ start: 5, end: 8 }), music({ start: 0, end: 6 }), music({ start: 6, end: 9 })])).toEqual([1, 0, 0])
  })
})

describe('mistura', () => {
  it('cada parte recebe os trechos que tocam nela, nos tempos dela', () => {
    const list = [music({ start: 1, end: 5 }), music({ id: 2, start: 6, end: 9, volume: 50 }), music({ id: 3, start: 12, end: 14 })]
    expect(musicForPart(list, 0, 10, 10).map(({ start, end }) => [start, end])).toEqual([
      [1, 5],
      [6, 9],
    ])
    expect(musicForPart(list, 4, 8, 10).map(({ start, end }) => [start, end])).toEqual([
      [-3, 1],
      [2, 5],
    ])
    expect(musicForPart(list, 0, 10, 10)[1]).toMatchObject({ volume: 0.5, originalVolume: 0.6 })
  })

  it('o ponto do arquivo: pulando o começo e repetindo', () => {
    const item = rendered({ start: 2, end: 10, skip: 1 })
    expect(musicPosition(item, 4, 1)).toBeNull()
    expect(musicPosition(item, 4, 2)).toBe(1)
    expect(musicPosition(item, 4, 5.5)).toBeCloseTo(1.5) // 3,5 s depois do começo: o arquivo tem 3 s depois do pulo
    expect(musicPosition({ ...item, loop: false }, 4, 5.5)).toBeNull()
    expect(musicPosition(item, 4, 10)).toBeNull()
  })

  it('o volume sobe no começo e baixa no fim do trecho', () => {
    const item = rendered({ start: 2, end: 8, fadeIn: true, fadeOut: true, volume: 0.5 })
    expect(musicGain(item, 1)).toBe(0)
    expect(musicGain(item, 2)).toBe(0)
    expect(musicGain(item, 3)).toBeCloseTo(0.25)
    expect(musicGain(item, 5)).toBe(0.5)
    expect(musicGain(item, 7)).toBeCloseTo(0.25)
    // Trecho curto: a subida e a descida dividem o tempo.
    expect(musicGain(rendered({ start: 0, end: 2, fadeIn: true, fadeOut: true }), 1)).toBe(1)
  })

  it('o som do vídeo: inteiro fora dos trechos, o escolhido em cada um, o menor quando se sobrepõem', () => {
    const list = [rendered({ start: 2, end: 6, replace: false, originalVolume: 0.5 }), rendered({ start: 5, end: 8 })]
    expect(originalGain(list, 1)).toBe(1)
    expect(originalGain(list, 3)).toBe(0.5)
    expect(originalGain(list, 5.5)).toBe(0)
    expect(originalGain(list, 9)).toBe(1)
    // Misturando acima de 100%, o som do vídeo sobe no trecho.
    expect(originalGain([rendered({ replace: false, originalVolume: 1.5 })], 1)).toBe(1.5)
  })

  it('substitui do começo ao fim só quando os trechos cobrem o vídeo inteiro', () => {
    expect(replacesAll([rendered()], 10)).toBe(true)
    expect(replacesAll([rendered({ end: 5 }), rendered({ start: 5 })], 10)).toBe(true)
    expect(replacesAll([rendered({ end: 5 }), rendered({ start: 6 })], 10)).toBe(false)
    expect(replacesAll([rendered({ replace: false })], 10)).toBe(false)
    expect(replacesAll([], 10)).toBe(false)
  })
})

describe('a faixa "Áudio do vídeo"', () => {
  it('sem o áudio do vídeo, ele todo aparece removido', () => {
    expect(originalSoundSpans(false, [{ start: 1, end: 2 }], [music()], 10)).toEqual([{ start: 0, end: 10, state: 'removed' }])
  })

  it('cada trecho fica com o estado mais forte: silenciado, depois substituído, depois misturado', () => {
    const list = [music({ start: 2, end: 6 }), music({ id: 2, start: 4, end: 9, replace: false })]
    expect(originalSoundSpans(true, [{ start: 3, end: 5 }], list, 10)).toEqual([
      { start: 2, end: 3, state: 'replaced' },
      { start: 3, end: 5, state: 'silenced' },
      { start: 5, end: 6, state: 'replaced' },
      { start: 6, end: 9, state: 'mixed' },
    ])
  })

  it('o trecho é o que realmente toca: sem repetir, acaba com o arquivo; nada passa do fim do vídeo', () => {
    expect(originalSoundSpans(true, [], [music({ duration: 3, loop: false, start: 1, end: 10 })], 10)).toEqual([{ start: 1, end: 4, state: 'replaced' }])
    expect(originalSoundSpans(true, [], [music({ start: 8, end: 20 })], 10)).toEqual([{ start: 8, end: 10, state: 'replaced' }])
    expect(originalSoundSpans(true, [], [], 10)).toEqual([])
    expect(originalSoundSpans(true, [], [music()], 0)).toEqual([])
  })
})

describe('validação no Worker', () => {
  it('aceita os áudios certos e recusa o que está fora do lugar', () => {
    const good = rendered({ start: -2 })
    expect(sanitizeMusic([good])).toEqual([good])
    expect(sanitizeMusic([])).toEqual([])
    expect(sanitizeMusic([{ ...good, end: -3 }])).toBeNull()
    expect(sanitizeMusic([{ ...good, skip: -1 }])).toBeNull()
    expect(sanitizeMusic([{ ...good, volume: 3 }])).toBeNull()
    expect(sanitizeMusic([{ ...good, fadeIn: 'sim' as never }])).toBeNull()
    expect(sanitizeMusic('x' as never)).toBeNull()
    expect(sanitizeMusic(Array.from({ length: MUSIC_LIMITS.maxCount + 1 }, () => good))).toBeNull()
  })
})
