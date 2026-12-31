import { describe, expect, it } from 'vitest'
import { bitrateFor, bitratesOf } from './bitrate'

describe('qualidade de cada formato', () => {
  it('M4A: só o que o codificador entrega (96 a 192); MP3 e OGG, o que foi pedido', () => {
    expect(bitratesOf('m4a', [320, 256, 192, 128, 96, 64])).toEqual([192, 128, 96])
    expect(bitratesOf('mp3', [320, 256, 192, 128, 96, 64])).toEqual([320, 256, 192, 128, 96, 64])
  })

  it('a escolha feita em outro formato vira a mais próxima que existe no M4A', () => {
    expect([64_000, 96_000, 128_000, 192_000, 256_000, 320_000].map((value) => bitrateFor('m4a', value))).toEqual([96_000, 96_000, 128_000, 192_000, 192_000, 192_000])
    expect(bitrateFor('ogg', 64_000)).toBe(64_000)
  })
})
