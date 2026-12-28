import { describe, expect, it } from 'vitest'
import { MUSIC_DEFAULTS, type VideoMusic } from '../../../core/video/music'
import { MUSIC_ROW, ORIGINAL_ROW, originalLabel, soundTrackLayout } from './sound-track'

const music = (id: number, start: number, end: number, extra: Partial<VideoMusic> = {}): VideoMusic => ({
  id,
  file: new Blob(['x']),
  name: `audio-${id}.mp3`,
  duration: 60,
  ...MUSIC_DEFAULTS,
  replace: true,
  start,
  end,
  ...extra,
})

describe('faixas de áudio da linha do tempo', () => {
  it('sem nada para mostrar, não ocupam espaço', () => {
    expect(soundTrackLayout(true, [], [], 10).height).toBe(0)
  })

  it('apenas trechos silenciados: só a faixa "Áudio do vídeo"', () => {
    const layout = soundTrackLayout(true, [{ start: 1, end: 2 }], [], 10)
    expect(layout.height).toBe(ORIGINAL_ROW + 4)
    expect(layout.spans).toEqual([{ start: 1, end: 2, state: 'silenced' }])
  })

  it('os áudios que se sobrepõem ficam em linhas diferentes, na ordem da lista', () => {
    const layout = soundTrackLayout(true, [], [music(1, 4, 8), music(2, 0, 5), music(3, 8, 10)], 10)
    expect(layout.blocks.map(({ music: item, row }) => [item.id, row])).toEqual([
      [1, 1],
      [2, 0],
      [3, 0],
    ])
    expect(layout.height).toBe(ORIGINAL_ROW + 2 * MUSIC_ROW + 4)
  })

  it('o bloco para no fim do vídeo; o que cai todo depois dele não aparece', () => {
    const layout = soundTrackLayout(true, [], [music(1, 6, 20), music(2, 12, 15)], 10)
    expect(layout.blocks.map(({ start, end }) => [start, end])).toEqual([[6, 10]])
  })

  it('o leitor de tela ouve o resumo da faixa "Áudio do vídeo"', () => {
    expect(originalLabel(soundTrackLayout(false, [], [], 10).spans)).toBe('Áudio do vídeo: removido')
    expect(originalLabel([])).toBe('Áudio do vídeo: original em todo o vídeo')
    const spans = soundTrackLayout(true, [{ start: 0, end: 1 }], [music(1, 2, 3), music(2, 4, 5), music(3, 6, 7, { replace: false })], 10).spans
    expect(originalLabel(spans)).toBe('Áudio do vídeo: silenciado em 1 trecho, substituído em 2 trechos e misturado com outro áudio em 1 trecho')
  })
})
