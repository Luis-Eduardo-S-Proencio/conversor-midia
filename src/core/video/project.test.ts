import { describe, expect, it } from 'vitest'
import type { VideoClip } from './clips'
import { NO_COLOR } from './effects'
import { PLAIN_FRAME, turnFrame } from './frame'
import { MARK_DEFAULTS, SUBTITLE_DEFAULTS } from './overlays'
import { MUSIC_DEFAULTS, type RenderMusic, type VideoMusic } from './music'
import {
  addClips,
  addSilence,
  hearsOriginal,
  isUntouched,
  lookOf,
  outputSuffix,
  projectChanges,
  removeClip,
  removeSilence,
  renderPlans,
  sanitizePlan,
  sanitizePieces,
  sanitizeSound,
  saveMode,
  slicePieces,
  startProject,
  videoSplitProblem,
  type RenderPlan,
  type RenderSound,
  type VideoProject,
} from './project'
import { newText } from './text'
import { freezeAt, movePiece, removeSelection, selectPiece, splitAt, updatePiece, type Edit, type Piece, type Selection } from './timeline'

const clip = (duration = 10, extra: Partial<VideoClip> = {}): VideoClip => ({ id: 'a', name: 'a.mp4', duration, width: 320, height: 240, hasAudio: true, ...extra })

/** O que se desenha, sem imagens, legendas nem marca. */
const drawn = (texts: ReturnType<typeof newText>[], color = NO_COLOR) => ({ texts, color, images: [], subtitles: null, mark: null, zooms: [] })

const piece = (start: number, end: number, extra: Partial<Piece> = {}): Piece => ({ id: 1, start, end, speed: 1, reverse: false, ...extra })

/** Um áudio de 30 s no vídeo de 10 s inteiro. */
const music = (extra: Partial<VideoMusic> = {}): VideoMusic => ({ id: 1, file: new Blob(['x']), name: 'musica.mp3', duration: 30, ...MUSIC_DEFAULTS, replace: true, start: 0, end: 10, ...extra })

const rendered = (extra: Partial<RenderMusic> = {}): RenderMusic => ({ file: new Blob(['x']), start: 0, end: 10, skip: 0, loop: true, volume: 1, replace: true, originalVolume: 0.6, fadeIn: false, fadeOut: true, ...extra })

/** Vídeo de 10 s com o pedaço único mudado. */
const changed = (change: (piece: Piece) => Piece): VideoProject => {
  const project = startProject([clip()])
  return { ...project, cut: updatePiece(project.cut, 1, change) }
}

const span = (pieces: readonly Piece[]) => pieces.map(({ start, end, hold, reverse }) => (hold ? ['parado', start, hold] : [start, end, reverse ? 'invertido' : 'normal']))

describe('o que mudou e o nome do arquivo', () => {
  it('o projeto novo não muda nada; dividir em arquivos já é algo a exportar', () => {
    const project = startProject([clip()])
    expect(projectChanges(project)).toEqual([])
    expect(isUntouched(project)).toBe(true)
    expect(isUntouched({ ...project, split: { ...project.split, mode: 'half' } })).toBe(false)
  })

  it('só dividir os pedaços não muda o vídeo', () => {
    const project = startProject([clip()])
    expect(isUntouched({ ...project, cut: splitAt(project.cut, 4) as Edit })).toBe(true)
  })

  it('uma mudança só dá o nome da ferramenta que o editor reuniu', () => {
    expect(outputSuffix(projectChanges(changed((item) => ({ ...item, speed: 2 }))))).toBe('-velocidade')
    expect(outputSuffix(projectChanges(changed((item) => ({ ...item, reverse: true }))))).toBe('-invertido')
    const frozen = startProject([clip()])
    expect(outputSuffix(projectChanges({ ...frozen, cut: freezeAt(frozen.cut, 4)?.edit as Edit }))).toBe('-congelado')
    const sound = startProject([clip()]).sound
    expect(outputSuffix(projectChanges({ ...startProject([clip()]), sound: { ...sound, keep: false } }))).toBe('-sem-audio')
    expect(outputSuffix(projectChanges({ ...startProject([clip()]), sound: { ...sound, music: [music()] } }))).toBe('-com-audio')
    expect(outputSuffix(projectChanges({ ...startProject([clip()]), sound: addSilence(sound, { start: 1, end: 2 }, 10) }))).toBe('-silenciado')
  })

  it('cortes, textos, cor ou várias mudanças: "-editado"', () => {
    const project = startProject([clip()])
    const cut = removeSelection(project.cut, { ...(selectPiece(project.cut, 1) as Selection), end: 3 }) as Edit
    expect(projectChanges({ ...project, cut })).toEqual(['cut'])
    expect(outputSuffix(['cut'])).toBe('-editado')
    expect(outputSuffix(['speed', 'reverse'])).toBe('-editado')
    expect(projectChanges({ ...project, texts: [newText(1, 2, 10, 'Oi')] })).toEqual(['text'])
    expect(projectChanges({ ...project, color: { ...NO_COLOR, filter: 'pb' } })).toEqual(['color'])
  })

  it('o som de um vídeo sem som não conta como mudança', () => {
    const project = startProject([clip(10, { hasAudio: false })])
    expect(projectChanges({ ...project, sound: { ...project.sound, keep: false } })).toEqual([])
    expect(projectChanges({ ...project, sound: addSilence(project.sound, { start: 1, end: 2 }, 10) })).toEqual([])
  })

  it('o áudio que substitui o do vídeo inteiro deixa de fora os trechos mudos', () => {
    const project = startProject([clip()])
    const sound = { ...addSilence(project.sound, { start: 1, end: 2 }, 10), music: [music()] }
    expect(projectChanges({ ...project, sound })).toEqual(['music'])
    expect(projectChanges({ ...project, sound: { ...sound, music: [music({ replace: false })] } })).toEqual(['music', 'silence'])
    // Substituindo só uma parte, o áudio do vídeo ainda toca no resto.
    expect(projectChanges({ ...project, sound: { ...sound, music: [music({ end: 5 })] } })).toEqual(['music', 'silence'])
    expect(hearsOriginal({ keep: true, music: [rendered()] }, true, 10)).toBe(false)
    expect(hearsOriginal({ keep: true, music: [rendered({ replace: false })] }, true, 10)).toBe(true)
    expect(hearsOriginal({ keep: true, music: [rendered({ end: 4 }), rendered({ start: 4 })] }, true, 10)).toBe(false)
    expect(hearsOriginal({ keep: true, music: [rendered({ end: 4 }), rendered({ start: 5 })] }, true, 10)).toBe(true)
  })

  it('um áudio que ficou depois do fim do vídeo não conta', () => {
    const project = startProject([clip()])
    expect(projectChanges({ ...project, sound: { ...project.sound, music: [music({ start: 12, end: 20 })] } })).toEqual([])
  })
})

describe('trechos mudos', () => {
  it('os encostados viram um; devolver o som parte o trecho', () => {
    let sound = startProject([clip()]).sound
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
    const project = startProject([clip()])
    const plans = renderPlans({ ...project, cut: splitAt(project.cut, 4) as Edit })
    expect(plans).toHaveLength(1)
    expect(span(plans[0]?.pieces ?? [])).toEqual([[0, 10, 'normal']])
    expect(plans[0]?.duration).toBe(10)
    expect(plans[0]?.look).toBeUndefined()
  })

  it('dividir a cada 4 s: três arquivos, cada um com a sua parte e os áudios no lugar certo', () => {
    const project = startProject([clip()])
    const added = [music({ start: 1 }), music({ id: 2, start: 5, end: 7, replace: false, volume: 50 })]
    const plans = renderPlans({ ...project, split: { mode: 'every', every: 4, points: '' }, sound: { ...project.sound, music: added } })
    expect(plans.map((plan) => [plan.duration, span(plan.pieces)])).toEqual([
      [4, [[0, 4, 'normal']]],
      [4, [[4, 8, 'normal']]],
      [2, [[8, 10, 'normal']]],
    ])
    expect(plans.map((plan) => plan.sound.music.map(({ start, end }) => [start, end]))).toEqual([[[1, 10]], [[-3, 6], [1, 3]], [[-7, 2]]])
    expect(plans[0]?.sound.music[0]).toMatchObject({ volume: 1, originalVolume: 0.6, replace: true, loop: true, fadeOut: true })
    expect(plans[1]?.sound.music[1]).toMatchObject({ volume: 0.5, replace: false })
  })

  it('sem repetir, o trecho termina com o arquivo; e não passa do fim do vídeo', () => {
    const project = startProject([clip()])
    const [plan] = renderPlans({ ...project, sound: { ...project.sound, music: [music({ duration: 4, skip: 1, loop: false }), music({ id: 2, start: 2, end: 30 })] } })
    expect(plan?.sound.music.map(({ start, end }) => [start, end])).toEqual([[0, 3], [2, 10]])
  })

  it('o limite de partes e o aviso do vídeo curto', () => {
    expect(videoSplitProblem({ mode: 'every', every: 1, points: '' }, 120)).toBe('São mais de 60 partes: aumente a duração de cada uma.')
    expect(videoSplitProblem({ mode: 'every', every: 30, points: '' }, 20)).toBe('Com essa duração, o vídeo não se divide.')
    expect(videoSplitProblem({ mode: 'half', every: 30, points: '' }, 20)).toBeNull()
  })

  it('com a divisão errada, sai um arquivo só', () => {
    expect(renderPlans({ ...startProject([clip()]), split: { mode: 'every', every: 30, points: '' } })).toHaveLength(1)
  })
})

describe('textos e cor', () => {
  it('só os textos dos trechos que ficam; o quadro parado leva o texto do momento dele', () => {
    const texts = [newText(1, 1, 10, 'Começo'), { ...newText(2, 6, 10, 'Fim'), end: 7 }]
    expect(lookOf(drawn(texts), [piece(5, 10)])?.texts.map((text) => text.text)).toEqual(['Fim'])
    expect(lookOf(drawn(texts), [piece(8, 10), piece(2, 2, { hold: 2 })])?.texts.map((text) => text.text)).toEqual(['Começo'])
    expect(lookOf(drawn(texts), [piece(8, 10)])).toBeUndefined()
    expect(lookOf(drawn([], { ...NO_COLOR, filter: 'pb' }), [piece(0, 10)])).toEqual({ texts: [], color: { ...NO_COLOR, filter: 'pb' } })
  })
})

describe('como gravar', () => {
  const sound: RenderSound = { keep: true, silences: [], beep: false, music: [] }
  const plan = (pieces: Piece[], extra: Partial<RenderPlan> = {}): RenderPlan => ({ pieces, frame: PLAIN_FRAME, sound, duration: 10, ...extra })

  it('um trecho na velocidade normal, sem nada desenhado: copia', () => {
    expect(saveMode(plan([piece(2, 8)]), true)).toBe('copy')
    expect(saveMode(plan([piece(0, 10)], { sound: { ...sound, keep: false } }), true)).toBe('copy')
  })

  it('só o som refeito: a imagem ainda é copiada', () => {
    expect(saveMode(plan([piece(0, 10)], { sound: { ...sound, silences: [{ start: 1, end: 2 }] } }), true)).toBe('copy-video')
    expect(saveMode(plan([piece(0, 10)], { sound: { ...sound, music: [rendered()] } }), true)).toBe('copy-video')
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

  it('recusa velocidade estranha, trecho fora do vídeo e só quadros parados; inversão longa passa', () => {
    expect(sanitizePieces([piece(0, 4, { speed: 7 })], 10)).toBeNull()
    expect(sanitizePieces([piece(0, 12)], 10)).toBeNull()
    expect(sanitizePieces([piece(0, 200, { reverse: true })], 300)).toHaveLength(1)
    expect(sanitizePieces([piece(4, 4, { hold: 2 })], 10)).toHaveLength(1)
    expect(sanitizePieces([piece(4, 4, { hold: 30 }), piece(0, 1)], 10)).toBeNull()
    expect(sanitizePieces([], 10)).toBeNull()
  })

  it('arruma os trechos mudos e confere os áudios', () => {
    const sound = { keep: true, silences: [{ start: 3, end: 4 }, { start: 1, end: 3 }, { start: 9, end: 20 }], beep: false, music: [] }
    expect(sanitizeSound(sound, 10)?.silences).toEqual([
      { start: 1, end: 4 },
      { start: 9, end: 10 },
    ])
    const good = rendered({ start: -3 })
    expect(sanitizeSound({ ...sound, music: [good] }, 10)?.music).toEqual([good])
    expect(sanitizeSound({ ...sound, music: [good, { ...good, volume: Number.NaN }] }, 10)).toBeNull()
    expect(sanitizeSound({ ...sound, music: [{ ...good, file: 'x' as never }] }, 10)).toBeNull()
    expect(sanitizeSound({ ...sound, music: [{ ...good, end: -4 }] }, 10)).toBeNull()
    expect(sanitizeSound({ ...sound, music: Array.from({ length: 51 }, () => good) }, 10)).toBeNull()
  })
})

describe('vários vídeos (Unir)', () => {
  const two = () => addClips(startProject([clip(10)]), [clip(6, { id: 'b', name: 'b.webm', hasAudio: false })])

  it('o vídeo novo entra inteiro no fim; os dois juntos são "-unido"', () => {
    const project = two()
    expect(span(project.cut.pieces)).toEqual([
      [0, 10, 'normal'],
      [10, 16, 'normal'],
    ])
    expect(projectChanges(project)).toEqual(['join'])
    expect(outputSuffix(projectChanges(project))).toBe('-unido')
    const [plan] = renderPlans(project)
    expect(plan?.duration).toBe(16)
    // Pedaços de vídeos diferentes, mesmo encostados, não viram um.
    expect(plan?.pieces).toHaveLength(2)
  })

  it('a ordem dos vídeos muda pelos pedaços; tirar um vídeo tira os pedaços dele', () => {
    const project = two()
    const moved = movePiece(project.cut, 2, -1) as Edit
    expect(span(moved.pieces)).toEqual([
      [10, 16, 'normal'],
      [0, 10, 'normal'],
    ])
    expect(projectChanges({ ...project, cut: moved })).toEqual(['join'])
    const without = removeClip(project, 0) as VideoProject
    expect(span(without.cut.pieces)).toEqual([[10, 16, 'normal']])
    expect(projectChanges(without)).toEqual(['cut'])
    expect(removeClip(without, 1)).toBeNull()
  })

  it('pedaços do mesmo vídeo fora de ordem contam como corte', () => {
    const project = startProject([clip()])
    const cut = movePiece(splitAt(project.cut, 4) as Edit, 2, -1) as Edit
    expect(projectChanges({ ...project, cut })).toEqual(['cut'])
  })

  it('o Worker recusa pedaço que passa da emenda entre dois vídeos', () => {
    const plan = { pieces: [piece(8, 12)], sound: { keep: true, silences: [], beep: false, music: [] } }
    expect(sanitizePlan(plan, [0, 10, 16])).toBeNull()
    expect(sanitizePlan({ ...plan, pieces: [piece(10, 16), piece(0, 10)] }, [0, 10, 16])?.pieces).toHaveLength(2)
  })
})

describe('enquadramento, imagens, legendas e marca d’água', () => {
  it('cada mudança dá o nome da ferramenta antiga', () => {
    const project = startProject([clip()])
    expect(outputSuffix(projectChanges({ ...project, frame: turnFrame(project.frame, 'rotate-right') }))).toBe('-girado')
    expect(outputSuffix(projectChanges({ ...project, frame: { ...project.frame, crop: { x: 0, y: 0, width: 0.5, height: 1 } } }))).toBe('-recortado')
    expect(outputSuffix(projectChanges({ ...project, frame: { ...project.frame, ratio: '9:16' } }))).toBe('-proporcao')
    expect(outputSuffix(projectChanges({ ...project, mark: MARK_DEFAULTS }))).toBe('-marca')
    const subtitles = { ...SUBTITLE_DEFAULTS, name: 'fala.srt', cues: [{ start: 1, end: 2, text: 'Oi' }] }
    expect(outputSuffix(projectChanges({ ...project, subtitles }))).toBe('-legendado')
  })

  it('zoom: só o que cai num trecho que fica vai ao Worker, e o nome do arquivo diz', () => {
    const zoom = { id: 1, start: 7, end: 9, scale: 2, x: 0.5, y: 0.5 }
    expect(lookOf({ ...drawn([]), zooms: [zoom] }, [piece(0, 5)])).toBeUndefined()
    expect(lookOf({ ...drawn([]), zooms: [zoom] }, [piece(6, 10)])).toEqual({ texts: [], zooms: [zoom] })
    expect(outputSuffix(projectChanges({ ...startProject([clip()]), zooms: [zoom] }))).toBe('-zoom')
  })

  it('legendas e imagens só entram nos trechos que ficam; a marca vale para o vídeo todo', () => {
    const subtitles = { ...SUBTITLE_DEFAULTS, name: 'fala.srt', cues: [{ start: 1, end: 2, text: 'Oi' }] }
    const image = { id: 1, file: new Blob(['x']), name: 'logo.png', width: 10, height: 10, scale: 25, opacity: 100, place: 'top-left' as const, range: { start: 7, end: 9 } }
    const base = { ...drawn([]), subtitles, images: [image] }
    expect(lookOf(base, [piece(0, 5)])).toMatchObject({ subtitles })
    expect(lookOf(base, [piece(0, 5)])?.images).toBeUndefined()
    expect(lookOf(base, [piece(6, 10)])).toMatchObject({ images: [image] })
    expect(lookOf(base, [piece(6, 10)])?.subtitles).toBeUndefined()
    // O atraso das legendas conta.
    expect(lookOf({ ...base, subtitles: { ...subtitles, shift: 5 } }, [piece(6, 10)])?.subtitles).toBeDefined()
    expect(lookOf({ ...drawn([]), mark: MARK_DEFAULTS }, [piece(3, 4)])).toEqual({ texts: [], mark: MARK_DEFAULTS })
  })

  it('enquadrar um trecho só refaz a imagem e copia o som', () => {
    const sound: RenderSound = { keep: true, silences: [], beep: false, music: [] }
    const frame = turnFrame(PLAIN_FRAME, 'flip-horizontal')
    expect(saveMode({ pieces: [piece(0, 10)], frame, sound }, true)).toBe('draw')
    expect(saveMode({ pieces: [piece(0, 10)], frame: { ...PLAIN_FRAME, fill: 'color' }, sound }, true)).toBe('copy')
  })
})
