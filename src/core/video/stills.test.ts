import { describe, expect, it } from 'vitest'
import { FRAMES_DEFAULTS, coverName, coverTime, frameName, frameTimes } from './stills'

describe('quadros do vídeo editado', () => {
  it('uma quantidade, espalhados pelo meio de partes iguais', () => {
    expect(frameTimes({ ...FRAMES_DEFAULTS, count: 4 }, 8)).toEqual({ ok: true, times: [1, 3, 5, 7] })
  })

  it('a cada tantos segundos, desde o começo', () => {
    expect(frameTimes({ ...FRAMES_DEFAULTS, mode: 'every', every: 2 }, 7)).toEqual({ ok: true, times: [0, 2, 4, 6] })
  })

  it('nos momentos escritos, em ordem e sem repetir', () => {
    expect(frameTimes({ ...FRAMES_DEFAULTS, mode: 'points', points: '0:03 1 3' }, 8)).toEqual({ ok: true, times: [1, 3] })
    expect(frameTimes({ ...FRAMES_DEFAULTS, mode: 'points', points: '0:09' }, 8).ok).toBe(false)
  })

  it('mais de 300 quadros pede um intervalo maior', () => {
    expect(frameTimes({ ...FRAMES_DEFAULTS, mode: 'every', every: 0.1 }, 60)).toEqual({ ok: false, message: 'O limite é de 300 quadros. Aumente o intervalo.' })
  })

  it('nomes como os do Extrair quadros', () => {
    expect(frameName('praia', 6, 12, 'jpeg')).toBe('praia-quadro-07.jpg')
    expect(frameName('praia', 0, 3, 'png')).toBe('praia-quadro-1.png')
  })
})

describe('capa', () => {
  it('o momento escrito, dentro do vídeo editado', () => {
    expect(coverTime('0:02', 8)).toEqual({ ok: true, times: [2] })
    expect(coverTime('8', 8)).toEqual({ ok: true, times: [7.999] })
    expect(coverTime('0:09', 8)).toEqual({ ok: false, message: 'Esse momento ultrapassa o fim do vídeo.' })
    expect(coverTime('amanhã', 8)).toEqual({ ok: false, message: 'Informe o momento, como 0:05.' })
    expect(coverName('praia', 'png')).toBe('praia-miniatura.png')
  })
})
