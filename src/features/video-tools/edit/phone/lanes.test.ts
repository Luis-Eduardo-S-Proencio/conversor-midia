import { describe, expect, it } from 'vitest'
import { MUSIC_DEFAULTS, type VideoMusic } from '../../../../core/video/music'
import { newText, type VideoText } from '../../../../core/video/text'
import { movePieceTo, type Edit } from '../../../../core/video/timeline'
import { laneBlocks } from './lanes'
import { PHONE_PANELS, TEXT_TABS, panelNeeds } from './panels'

/** Duas partes de um vídeo de 8 s: 0–4 e 4–8. */
const parts: Edit = { pieces: [0, 4].map((start, index) => ({ id: index + 1, start, end: start + 4, speed: 1, reverse: false })), nextId: 3 }
const text = (id: number, start: number, end: number, written = `Texto ${id}`): VideoText => ({ ...newText(id, start, 8, written), start, end })
const music = (id: number, start: number, end: number) => ({ ...MUSIC_DEFAULTS, id, name: `m${id}.mp3`, start, end }) as VideoMusic

describe('as linhas da barra do celular', () => {
  it('textos no mesmo momento ficam em linhas diferentes; as músicas, embaixo deles', () => {
    const blocks = laneBlocks(parts.pieces, [text(1, 0, 3), text(2, 1, 4), text(3, 5, 7)], [music(1, 0, 8)])
    expect(blocks.map(({ kind, id, row }) => [kind, id, row])).toEqual([
      ['text', 1, 0],
      ['text', 2, 1],
      ['text', 3, 0],
      ['music', 1, 2],
    ])
  })

  it('sem textos, a primeira linha continua livre para o botão de adicionar', () => {
    expect(laneBlocks(parts.pieces, [], [music(1, 2, 6)])).toMatchObject([{ kind: 'music', row: 1, start: 2, end: 6 }])
  })

  it('no tempo do vídeo editado: o texto acompanha a parte que mudou de lugar', () => {
    const turned = movePieceTo(parts, 1, 1) as Edit
    expect(laneBlocks(turned.pieces, [text(1, 1, 3)], [])).toMatchObject([{ start: 5, end: 7, others: [] }])
  })

  it('texto cortado pela troca de ordem: o bloco é o pedaço maior, e o outro aparece junto', () => {
    const turned = movePieceTo(parts, 1, 1) as Edit
    const [block] = laneBlocks(turned.pieces, [text(1, 1, 5)], [])
    expect(block).toMatchObject({ start: 5, end: 8 })
    expect(block?.others).toMatchObject([{ start: 0, end: 1 }])
  })

  it('texto e música fora do que sobrou do vídeo não aparecem', () => {
    const rest = [parts.pieces[0]!]
    expect(laneBlocks(rest, [text(1, 5, 7)], [music(1, 6, 8)])).toEqual([])
    expect(laneBlocks(rest, [], [music(1, 2, 8)])).toMatchObject([{ start: 2, end: 4 }])
  })

  it('texto ainda sem nada escrito tem um nome para o leitor de tela', () => {
    expect(laneBlocks(parts.pieces, [text(1, 0, 3, ' ')], [])[0]?.label).toBe('sem texto, texto de 0:00,00 a 0:03,00 do vídeo original')
  })
})

describe('os painéis do celular', () => {
  it('cada um tem um nome só dele', () => {
    expect(new Set(PHONE_PANELS.map(({ id }) => id)).size).toBe(PHONE_PANELS.length)
    expect(TEXT_TABS.map(({ title }) => title)).toEqual(['Escrever', 'Estilo', 'Fonte', 'Cor', 'Lugar', 'Tempo'])
  })

  it('o que precisa estar selecionado', () => {
    expect(['texto-cor', 'musica-volume', 'parte-velocidade', 'texto', 'musica', 'cortar'].map(panelNeeds)).toEqual(['text', 'music', 'video', null, null, null])
  })
})
