import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isMatroskaCutShort } from './matroska-size'

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../../../tests/fixtures/videos/${name}`, import.meta.url)))

describe('WEBM e MKV cortados', () => {
  it('inteiro, não; sem o fim, sim', () => {
    for (const name of ['segundos.webm', 'quadrantes.mkv']) {
      const bytes = fixture(name)
      expect(isMatroskaCutShort(bytes.subarray(0, 1024), bytes.length)).toBe(false)
      expect(isMatroskaCutShort(bytes.subarray(0, 1024), Math.floor(bytes.length * 0.6))).toBe(true)
    }
  })

  it('sem tamanho anunciado (gravação ao vivo), não dá para saber: não acusa', () => {
    const live = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x80, 0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])
    expect(isMatroskaCutShort(live, live.length)).toBe(false)
  })

  it('outro formato ou bytes soltos, não', () => {
    expect(isMatroskaCutShort(fixture('segundos.mp4').subarray(0, 1024), 10)).toBe(false)
    expect(isMatroskaCutShort(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), 4)).toBe(false)
    expect(isMatroskaCutShort(new Uint8Array(), 0)).toBe(false)
  })
})
