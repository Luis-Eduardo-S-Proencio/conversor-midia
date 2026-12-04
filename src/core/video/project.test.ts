import { describe, expect, it } from 'vitest'
import { NO_COLOR } from './effects'
import {
  MUSIC_DEFAULTS,
  addSilence,
  hearsOriginal,
  isUntouched,
  lookOf,
  outputSuffix,
  projectChanges,
  removeSilence,
  renderPlans,
  sanitizePieces,
  sanitizeSound,
  saveMode,
  slicePieces,
  startProject,
  videoSplitProblem,
  type RenderPlan,
  type RenderSound,
  type VideoMusic,
  type VideoProject,
} from './project'
import { newText } from './text'
import { freezeAt, removeSelection, selectPiece, splitAt, updatePiece, type Edit, type Piece, type Selection } from './timeline'

const piece = (start: number, end: number, extra: Partial<Piece> = {}): Piece => ({ id: 1, start, end, speed: 1, reverse: false, ...extra })

const music = (extra: Partial<VideoMusic> = {}): VideoMusic => ({ file: new Blob(['x']), name: 'musica.mp3', duration: 30, ...MUSIC_DEFAULTS, ...extra })

/** Vídeo de 10 s com o pedaço único mudado. */
const changed = (change: (piece: Piece) => Piece): VideoProject => {
  const project = startProject(10)
  return { ...project, cut: updatePiece(project.cut, 1, change) }
}

const span = (pieces: readonly Piece[]) => pieces.map(({ start, end, hold, reverse }) => (hold ? ['parado', start, hold] : [start, end, reverse ? 'invertido' : 'normal']))

describe('o que mudou e o nome do arquivo', () => {
  it('o projeto novo não muda nada; dividir em arquivos já é algo a exportar', () => {
    const project = startProject(10)
    expect(projectChanges(project, 10, true)).toEqual([])
    expect(isUntouched(project, 10, true)).toBe(true)
    expect(isUntouched({ ...project, split: { ...project.split, mode: 'half' } }, 10, true)).toBe(false)
  })

  it('só dividir os pedaços não muda o vídeo', () => {
    const project = startProject(10)
    expect(isUntouched({ ...project, cut: splitAt(project.cut, 4) as Edit }, 10, true)).toBe(true)
  })

  it('uma mudança só dá o nome da ferramenta que o editor reuniu', () => {
    expect(outputSuffix(projectChanges(changed((item) => ({ ...item, speed: 2 })), 10, true))).toBe('-velocidade')
    expect(outputSuffix(projectChanges(changed((item) => ({ ...item, reverse: true })), 10, true))).toBe('-invertido')
    const frozen = startProject(10)
    expect(outputSuffix(projectChanges({ ...frozen, cut: freezeAt(frozen.cut, 4)?.edit as Edit }, 10, true))).toBe('-congelado')
    const sound = startProject(10).sound
    expect(outputSuffix(projectChanges({ ...startProject(10), sound: { ...sound, keep: false } }, 10, true))).toBe('-sem-audio')
    expect(outputSuffix(projectChanges({ ...startProject(10), sound: { ...sound, music: music() } }, 10, true))).toBe('-com-audio')
    expect(outputSuffix(projectChanges({ ...startProject(10), sound: addSilence(sound, { start: 1, end: 2 }, 10) }, 10, true))).toBe('-silenciado')
  })

  it('cortes, textos, cor ou várias mudanças: "-editado"', () => {
    const project = startProject(10)
    const cut = removeSelection(project.cut, { ...(selectPiece(project.cut, 1) as Selection), end: 3 }) as Edit
    expect(projectChanges({ ...project, cut }, 10, true)).toEqual(['cut'])
    expect(outputSuffix(['cut'])).toBe('-editado')
    expect(outputSuffix(['speed', 'reverse'])).toBe('-editado')
    expect(projectChanges({ ...project, texts: [newText(1, 2, 10, 'Oi')] }, 10, true)).toEqual(['text'])
    expect(projectChanges({ ...project, color: { ...NO_COLOR, filter: 'pb' } }, 10, true)).toEqual(['color'])
  })

  it('o som de um vídeo sem som não conta como mudança', () => {
    const project = startProject(10)
    expect(projectChanges({ ...project, sound: { ...project.sound, keep: false } }, 10, false)).toEqual([])
    expect(projectChanges({ ...project, sound: addSilence(project.sound, { start: 1, end: 2 }, 10) }, 10, false)).toEqual([])
  })

  it('o som novo que substitui deixa de fora os trechos mudos', () => {
    const project = startProject(10)
    const sound = { ...addSilence(project.sound, { start: 1, end: 2 }, 10), music: music() }
    expect(projectChanges({ ...project, sound }, 10, true)).toEqual(['music'])
    expect(projectChanges({ ...project, sound: { ...sound, music: music({ replace: false }) } }, 10, true)).toEqual(['music', 'silence'])
    expect(hearsOriginal(sound, true)).toBe(false)
    expect(hearsOriginal({ ...sound, music: music({ replace: false }) }, true)).toBe(true)
  })
})

describe('trechos mudos', () => {
  it('os encostados viram um; devolver o som parte o trecho', () => {
    let sound = startProject(10).sound
    sound = addSilence(sound, { start: 1, end: 3 }, 10)
    sound = addSilence(sound, { start: 3, end: 4 }, 10)
    expect(sound.silences).toEqual([{ start: 1, end: 4 }])
    expect(removeSilence(sound, { start: 2, end: 3 }, 10).silences).toEqual([
      { start: 1, end: 2 },
      { start: 3, end: 4 },
    ])
  })
})

describe('partes do vídeo editado', () => {
  it('parte os pedaços nos pontos do vídeo editado, na ordem em que tocam', () => {
    const pieces = [piece(0, 4, { speed: 2 }), piece(6, 10, { reverse: true }), piece(5, 5, { hold: 2 })]
    // Editado: 0–2 (0 a 4 do original, 2×), 2–6 (10 a 6, invertido), 6–8 (parado em 5).
    expect(span(slicePieces(pieces, 1, 3))).toEqual([
      [2, 4, 'normal'],
      [9, 10, 'invertido'],
    ])
    expect(span(slicePieces(pieces, 5, 7))).toEqual([
      [6, 7, 'invertido'],
      ['parado', 5, 1],
    ])
  })

  it('um arquivo só, sem divisão, com os pedaços arrumados', () => {
    const project = startProject(10)
    const plans = renderPlans({ ...project, cut: splitAt(project.cut, 4) as Edit }, 10)
    expect(plans).toHaveLength(1)
    expect(span(plans[0]?.pieces ?? [])).toEqual([[0, 10, 'normal']])
    expect(plans[0]?.duration).toBe(10)
    expect(plans[0]?.look).toBeUndefined()
  })

  it('dividir a cada 4 s: três arquivos, cada um com a sua parte e o som novo no lugar certo', () => {
    const project = startProject(10)
    const plans = renderPlans({ ...project, split: { mode: 'every', every: 4, points: '' }, sound: { ...project.sound, music: music({ start: 1 }) } }, 10)
    expect(plans.map((plan) => [plan.duration, span(plan.pieces)])).toEqual([
      [4, [[0, 4, 'normal']]],
      [4, [[4, 8, 'normal']]],
      [2, [[8, 10, 'normal']]],
    ])
    expect(plans.map((plan) => plan.sound.music?.start)).toEqual([1, -3, -7])
    expect(plans.map((plan) => plan.sound.music?.fadeOutAt)).toEqual([10, 6, 2])
    expect(plans[0]?.sound.music).toMatchObject({ volume: 1, originalVolume: 0.6, replace: true, loop: true })
  })

  it('sem terminar baixando o volume, nenhuma parte baixa', () => {
    const project = startProject(10)
    const [plan] = renderPlans({ ...project, sound: { ...project.sound, music: music({ fadeOut: false }) } }, 10)
    expect(plan?.sound.music?.fadeOutAt).toBeNull()
  })

  it('o limite de partes e o aviso do vídeo curto', () => {
    expect(videoSplitProblem({ mode: 'every', every: 1, points: '' }, 120)).toBe('São mais de 60 partes: aumente a duração de cada uma.')
    expect(videoSplitProblem({ mode: 'every', every: 30, points: '' }, 20)).toBe('Com essa duração, o vídeo não se divide.')
    expect(videoSplitProblem({ mode: 'half', every: 30, points: '' }, 20)).toBeNull()
  })

  it('com a divisão errada, sai um arquivo só', () => {
    expect(renderPlans({ ...startProject(10), split: { mode: 'every', every: 30, points: '' } }, 10)).toHaveLength(1)
  })
})

describe('textos e cor', () => {
  it('só os textos dos trechos que ficam; o quadro parado leva o texto do momento dele', () => {
    const texts = [newText(1, 1, 10, 'Começo'), { ...newText(2, 6, 10, 'Fim'), end: 7 }]
    expect(lookOf({ texts, color: NO_COLOR }, [piece(5, 10)])?.texts.map((text) => text.text)).toEqual(['Fim'])
    expect(lookOf({ texts, color: NO_COLOR }, [piece(8, 10), piece(2, 2, { hold: 2 })])?.texts.map((text) => text.text)).toEqual(['Começo'])
    expect(lookOf({ texts, color: NO_COLOR }, [piece(8, 10)])).toBeUndefined()
    expect(lookOf({ texts: [], color: { ...NO_COLOR, filter: 'pb' } }, [piece(0, 10)])).toEqual({ texts: [], color: { ...NO_COLOR, filter: 'pb' } })
  })
})

describe('como gravar', () => {
  const sound: RenderSound = { keep: true, silences: [], beep: false }
  const plan = (pieces: Piece[], extra: Partial<RenderPlan> = {}): RenderPlan => ({ pieces, sound, duration: 10, ...extra })

  it('um trecho na velocidade normal, sem nada desenhado: copia', () => {
    expect(saveMode(plan([piece(2, 8)]), true)).toBe('copy')
    expect(saveMode(plan([piece(0, 10)], { sound: { ...sound, keep: false } }), true)).toBe('copy')
  })

  it('só o som refeito: a imagem ainda é copiada', () => {
    expect(saveMode(plan([piece(0, 10)], { sound: { ...sound, silences: [{ start: 1, end: 2 }] } }), true)).toBe('copy-video')
    expect(saveMode(plan([piece(0, 10)], { sound: { ...sound, music: { ...music(), volume: 1, originalVolume: 0.6, fadeOutAt: null } } }), true)).toBe('copy-video')
    // Sem som no vídeo, trechos mudos não mudam nada.
    expect(saveMode(plan([piece(0, 10)], { sound: { ...sound, silences: [{ start: 1, end: 2 }] } }), false)).toBe('copy')
  })

  it('velocidade, ao contrário, quadro parado ou vários trechos: refaz', () => {
    expect(saveMode(plan([piece(0, 10, { speed: 2 })]), true)).toBe('encode')
    expect(saveMode(plan([piece(0, 10, { reverse: true })]), true)).toBe('encode')
    expect(saveMode(plan([piece(0, 4), piece(4, 4, { hold: 2 }), piece(4, 10)]), true)).toBe('encode')
    expect(saveMode(plan([piece(0, 4), piece(6, 10)]), true)).toBe('encode')
  })

  it('textos ou cor num trecho só: refaz a imagem e copia o som; com o som mudado, refaz tudo', () => {
    const look = { texts: [newText(1, 1, 10, 'Oi')] }
    expect(saveMode(plan([piece(2, 8)], { look }), true)).toBe('draw')
    expect(saveMode(plan([piece(0, 10)], { look, sound: { ...sound, keep: false } }), true)).toBe('draw')
    expect(saveMode(plan([piece(0, 10)], { look, sound: { ...sound, silences: [{ start: 1, end: 2 }] } }), true)).toBe('encode')
    expect(saveMode(plan([piece(0, 4), piece(6, 10)], { look }), true)).toBe('encode')
  })
})

describe('validação no Worker', () => {
  it('aceita pedaços certos e refaz os números de identificação', () => {
    expect(sanitizePieces([piece(0, 4, { id: 9, speed: 2 }), piece(4, 4, { hold: 3 }), piece(6, 10, { reverse: true })], 10)).toEqual([
      { id: 0, start: 0, end: 4, speed: 2, reverse: false },
      { id: 1, start: 4, end: 4, speed: 1, reverse: false, hold: 3 },
      { id: 2, start: 6, end: 10, speed: 1, reverse: true },
    ])
  })

  it('recusa velocidade estranha, trecho fora do vídeo, inversão longa e só quadros parados', () => {
    expect(sanitizePieces([piece(0, 4, { speed: 7 })], 10)).toBeNull()
    expect(sanitizePieces([piece(0, 12)], 10)).toBeNull()
    expect(sanitizePieces([piece(0, 200, { reverse: true })], 300)).toBeNull()
    expect(sanitizePieces([piece(4, 4, { hold: 2 })], 10)).toBeNull()
    expect(sanitizePieces([piece(4, 4, { hold: 30 }), piece(0, 1)], 10)).toBeNull()
    expect(sanitizePieces([], 10)).toBeNull()
  })

  it('arruma os trechos mudos e confere o som novo', () => {
    const sound = { keep: true, silences: [{ start: 3, end: 4 }, { start: 1, end: 3 }, { start: 9, end: 20 }], beep: false }
    expect(sanitizeSound(sound, 10)?.silences).toEqual([
      { start: 1, end: 4 },
      { start: 9, end: 10 },
    ])
    const good = { file: new Blob(['x']), replace: true, volume: 1, originalVolume: 0.6, start: -3, loop: true, fadeOutAt: 10 }
    expect(sanitizeSound({ ...sound, music: good }, 10)?.music).toBe(good)
    expect(sanitizeSound({ ...sound, music: { ...good, volume: Number.NaN } }, 10)).toBeNull()
    expect(sanitizeSound({ ...sound, music: { ...good, file: 'x' as never } }, 10)).toBeNull()
  })
})
