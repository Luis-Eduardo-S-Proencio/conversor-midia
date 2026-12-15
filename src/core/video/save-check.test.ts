import { describe, expect, it } from 'vitest'
import type { VideoClip } from './clips'
import { MUSIC_DEFAULTS, addClips, addSilence, renderPlans, startProject, type VideoMusic, type VideoProject } from './project'
import { saveBlocker, type SaveCapabilities } from './save-check'
import { newText } from './text'
import { freezeAt, removeSelection, updatePiece, type Piece } from './timeline'

/** Chrome: refaz o vídeo e o som. */
const CHROME: SaveCapabilities = { format: 'mp4', codec: 'avc', canDecodeVideo: true, canTranscodeVideo: true, canTranscodeAudio: true, canDecodeAudio: true, canEncodeSound: true }
/** Firefox com MP4: refaz a imagem, mas não gera AAC. */
const NO_AAC: SaveCapabilities = { ...CHROME, canTranscodeAudio: false, canEncodeSound: false }
/** Vídeo que o navegador não refaz (HEVC sem decodificador). */
const NO_VIDEO: SaveCapabilities = { ...CHROME, codec: 'hevc', canDecodeVideo: false, canTranscodeVideo: false }

const clip = (duration = 10, extra: Partial<VideoClip> = {}): VideoClip => ({ id: 'a', name: 'a.mp4', duration, width: 320, height: 240, hasAudio: true, ...extra })

const music = (extra: Partial<VideoMusic> = {}): VideoMusic => ({ file: new Blob(['x']), name: 'musica.mp3', duration: 30, ...MUSIC_DEFAULTS, ...extra })

const blocker = (project: VideoProject, caps: SaveCapabilities = CHROME) => saveBlocker(project, renderPlans(project), () => caps)

const withPiece = (change: (piece: Piece) => Piece): VideoProject => {
  const project = startProject([clip()])
  return { ...project, cut: updatePiece(project.cut, 1, change) }
}

/** Tira o pedaço de `start` a `end` do vídeo de 10 s. */
const cutOut = (start: number, end: number): VideoProject => {
  const project = startProject([clip()])
  return { ...project, cut: removeSelection(project.cut, { id: 1, start, end }) ?? project.cut }
}

describe('o que impede exportar', () => {
  it('nada mudou', () => {
    expect(blocker(startProject([clip()]))).toBe('Mude alguma coisa no vídeo antes de exportar.')
  })

  it('no Chrome, tudo dá', () => {
    const project = withPiece((piece) => ({ ...piece, speed: 2, reverse: true }))
    expect(blocker(project)).toBeNull()
    expect(blocker({ ...cutOut(2, 4), sound: { ...startProject([clip()]).sound, music: music() } })).toBeNull()
  })

  it('divisão que não fecha', () => {
    const project = startProject([clip()])
    expect(blocker({ ...project, split: { mode: 'every', every: 20, points: '' } })).toBe('Com essa duração, o vídeo não se divide.')
  })

  it('som novo depois do fim', () => {
    const project = startProject([clip()])
    expect(blocker({ ...project, sound: { ...project.sound, music: music({ start: 10 }) } })).toBe('O som novo começaria depois do fim do vídeo. Diminua o "Começar em" no grupo Áudio.')
  })

  it('sem refazer a imagem: o motivo de cada mudança', () => {
    const project = startProject([clip()])
    expect(blocker({ ...project, texts: [newText(1, 0, 10, 'Oi')] }, NO_VIDEO)).toBe('Para salvar com texto, o vídeo é refeito, e este navegador não consegue refazer vídeos HEVC. Tente no Chrome, no Edge ou no Safari.')
    expect(blocker(withPiece((piece) => ({ ...piece, speed: 2 })), NO_VIDEO)).toMatch(/^Para mudar a velocidade, o vídeo é refeito/)
    expect(blocker(withPiece((piece) => ({ ...piece, reverse: true })), NO_VIDEO)).toMatch(/^Para tocar ao contrário, o vídeo é refeito/)
    expect(blocker({ ...project, cut: freezeAt(project.cut, 5)?.edit ?? project.cut }, NO_VIDEO)).toMatch(/^Para congelar um quadro, o vídeo é refeito/)
    expect(blocker(cutOut(4, 6), NO_VIDEO)).toBe('Para salvar mais de um pedaço, o vídeo é refeito, e este navegador não consegue refazer vídeos HEVC. Aqui dá para tirar só o final do vídeo.')
  })

  it('sem refazer a imagem, tirar o final, tirar o som e pôr um som novo continuam copiando', () => {
    expect(blocker(cutOut(6, 10), NO_VIDEO)).toBeNull()
    expect(blocker(cutOut(0, 4), NO_VIDEO)).toBe('Começar depois do início refaz o vídeo, e este navegador não consegue refazer vídeos HEVC. Aqui dá para tirar só o final do vídeo.')
    const project = startProject([clip()])
    expect(blocker({ ...project, sound: { ...project.sound, keep: false } }, NO_VIDEO)).toBeNull()
    expect(blocker({ ...project, sound: { ...project.sound, music: music() } }, NO_VIDEO)).toBeNull()
  })

  it('dividido sem refazer a imagem: as partes depois da primeira podem precisar', () => {
    const project = startProject([clip()])
    expect(blocker({ ...project, split: { mode: 'half', every: 30, points: '' } }, NO_VIDEO)).toMatch(/^Para dividir em partes, o começo de cada uma pode precisar ser refeito/)
  })

  it('sem gerar AAC: o som refeito trava, e tirar o som do vídeo resolve', () => {
    const project = withPiece((piece) => ({ ...piece, speed: 2 }))
    expect(blocker(project, NO_AAC)).toBe(
      'Para mudar a velocidade, o som também é refeito, e este navegador não consegue gerar o som deste vídeo. Tire o som do vídeo no grupo Áudio, ou tente no Chrome, no Edge ou no Safari.',
    )
    expect(blocker({ ...project, sound: { ...project.sound, keep: false } }, NO_AAC)).toBeNull()
    expect(blocker({ ...withPiece((piece) => ({ ...piece, speed: 2 })), clips: [clip(10, { hasAudio: false })] }, NO_AAC)).toBeNull()
  })

  it('sem gerar AAC: texto ou filtro num trecho só dá (o som é copiado); com vários trechos, não', () => {
    const texts = [newText(1, 1, 10, 'Oi')]
    expect(blocker({ ...cutOut(0, 2), texts }, NO_AAC)).toBeNull()
    expect(blocker({ ...startProject([clip()]), color: { ...startProject([clip()]).color, filter: 'pb' } }, NO_AAC)).toBeNull()
    expect(blocker({ ...cutOut(4, 6), texts }, NO_AAC)).toMatch(/^Para salvar com texto, o som também é refeito/)
  })

  it('sem gerar AAC: som novo e trechos mudos não dão; tirar o som continua copiando', () => {
    const project = startProject([clip()])
    expect(blocker({ ...project, sound: { ...project.sound, music: music() } }, NO_AAC)).toBe('Para colocar um som novo, o som é refeito, e este navegador não consegue gerar o som deste vídeo. Tente no Chrome, no Edge ou no Safari.')
    expect(blocker({ ...project, sound: addSilence(project.sound, { start: 1, end: 2 }, 10) }, NO_AAC)).toMatch(/^Para silenciar trechos, o som é refeito/)
    expect(blocker({ ...project, sound: { ...project.sound, keep: false } }, NO_AAC)).toBeNull()
  })

  it('som do vídeo que o navegador não lê', () => {
    const project = withPiece((piece) => ({ ...piece, speed: 2 }))
    expect(blocker(project, { ...CHROME, canDecodeAudio: false, canTranscodeAudio: false })).toMatch(/não consegue ler o som deste vídeo\. Tire o som do vídeo no grupo Áudio/)
  })
})

describe('vários vídeos', () => {
  const webm: SaveCapabilities = { ...CHROME, format: 'webm', codec: 'vp9' }
  const join = (first: VideoClip, second: VideoClip) => addClips(startProject([first]), [second])
  const caps = (table: Record<string, SaveCapabilities>) => (item: VideoClip) => table[item.id] ?? CHROME

  it('o arquivo sai no formato do primeiro: no Firefox, MP4 com som não dá; WEBM primeiro, dá', () => {
    const project = join(clip(), clip(5, { id: 'b', name: 'b.webm' }))
    expect(saveBlocker(project, renderPlans(project), caps({ a: NO_AAC, b: webm }))).toBe(
      'Para unir vídeos, o som também é refeito, e este navegador não consegue gerar o som deste vídeo. Tire o som do vídeo no grupo Áudio, ou tente no Chrome, no Edge ou no Safari.',
    )
    const webmFirst = join(clip(5, { id: 'b', name: 'b.webm' }), clip())
    expect(saveBlocker(webmFirst, renderPlans(webmFirst), caps({ a: NO_AAC, b: webm }))).toBeNull()
  })

  it('um vídeo que o navegador não lê é apontado pelo nome', () => {
    const project = join(clip(), clip(5, { id: 'b', name: 'iphone.mov' }))
    expect(saveBlocker(project, renderPlans(project), caps({ b: NO_VIDEO }))).toBe('Este navegador não consegue ler a imagem de iphone.mov (HEVC). Tire esse vídeo no grupo Edição, ou tente no Chrome, no Edge ou no Safari.')
  })
})
