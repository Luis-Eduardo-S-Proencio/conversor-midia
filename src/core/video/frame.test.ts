import { describe, expect, it } from 'vitest'
import type { Matrix } from '../image/orientation'
import { PLAIN_FRAME, contentBox, cropFraction, cropPixels, frameChanges, frameMatrix, framedSize, leavesRoom, outputSize, sanitizeFrame, turnFrame, type VideoFrame } from './frame'

const HD = { width: 1920, height: 1080 }
const frame = (extra: Partial<VideoFrame>): VideoFrame => ({ ...PLAIN_FRAME, ...extra })

describe('medidas do arquivo', () => {
  it('na proporção original, as do vídeo girado e recortado, pares', () => {
    expect(outputSize({ width: 320, height: 240 }, PLAIN_FRAME)).toEqual({ width: 320, height: 240 })
    expect(outputSize({ width: 320, height: 240 }, turnFrame(PLAIN_FRAME, 'rotate-right'))).toEqual({ width: 240, height: 320 })
    expect(outputSize({ width: 240, height: 320 }, frame({ crop: { x: 0, y: 0, width: 1, height: 161 / 320 } }))).toEqual({ width: 240, height: 160 })
  })

  it('numa proporção nova, como o Mudar proporção: o quadro cresce até caber o vídeo (no máximo 1920 px) ou corta', () => {
    expect(outputSize(HD, frame({ ratio: '9:16' }))).toEqual({ width: 1080, height: 1920 })
    expect(outputSize(HD, frame({ ratio: '9:16', fill: 'cover' }))).toEqual({ width: 608, height: 1080 })
    expect(outputSize({ width: 320, height: 240 }, frame({ ratio: '16:9' }))).toEqual({ width: 426, height: 240 })
    expect(outputSize({ width: 320, height: 240 }, frame({ ratio: '1:1' }))).toEqual({ width: 320, height: 320 })
  })
})

describe('onde o vídeo fica no quadro', () => {
  it('inteiro, centrado, com sobras; ou cobrindo tudo', () => {
    expect(contentBox(HD, { width: 1080, height: 1920 }, 'contain')).toEqual({ x: 0, y: 656.25, width: 1080, height: 607.5 })
    expect(contentBox(HD, { width: 1080, height: 1920 }, 'cover').height).toBe(1920)
    expect(leavesRoom(contentBox(HD, { width: 1080, height: 1920 }, 'contain'), { width: 1080, height: 1920 })).toBe(true)
  })

  it('quase a mesma proporção (lados pares) estica um nada, sem fresta', () => {
    const box = contentBox({ width: 241, height: 161 }, { width: 240, height: 160 }, 'contain')
    expect(box).toEqual({ x: 0, y: 0, width: 240, height: 160 })
    expect(leavesRoom(box, { width: 240, height: 160 })).toBe(false)
  })
})

describe('a conta de girar, recortar e escalar', () => {
  const apply = ([a, b, c, d, e, f]: Matrix, x: number, y: number) => [a * x + c * y + e, b * x + d * y + f].map((value) => Math.round(value * 1000) / 1000)

  it('sem mudar nada, cada ponto fica no lugar', () => {
    expect(frameMatrix({ width: 320, height: 240 }, PLAIN_FRAME, { width: 320, height: 240 })).toEqual([1, 0, 0, 1, 0, 0])
  })

  it('girado para a direita: o canto de cima à esquerda vai para cima à direita', () => {
    const matrix = frameMatrix({ width: 320, height: 240 }, turnFrame(PLAIN_FRAME, 'rotate-right'), { width: 240, height: 320 })
    expect(apply(matrix, 0, 0)).toEqual([240, 0])
    expect(apply(matrix, 0, 240)).toEqual([0, 0])
  })

  it('recortado e escalado: o canto da área vai ao canto da caixa', () => {
    const matrix = frameMatrix({ width: 320, height: 240 }, frame({ crop: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 } }), { width: 320, height: 240 })
    expect(apply(matrix, 160, 120)).toEqual([0, 0])
    expect(apply(matrix, 320, 240)).toEqual([320, 240])
  })
})

describe('girar com a área recortada', () => {
  it('a área vai junto com o quadro; quatro giros voltam ao começo', () => {
    const start = frame({ crop: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 } })
    const right = turnFrame(start, 'rotate-right')
    expect(right.crop?.x).toBeCloseTo(0.4)
    expect(right.crop).toMatchObject({ y: 0.1, width: 0.4, height: 0.3 })
    let turned = start
    for (let index = 0; index < 4; index += 1) turned = turnFrame(turned, 'rotate-right')
    expect(turned.orientation).toEqual(start.orientation)
    expect(turned.crop?.x).toBeCloseTo(0.1)
    expect(turned.crop?.y).toBeCloseTo(0.2)
    expect(turnFrame(turnFrame(start, 'flip-horizontal'), 'flip-horizontal').crop?.x).toBeCloseTo(0.1)
  })

  it('o que mudou', () => {
    expect(frameChanges(PLAIN_FRAME)).toEqual([])
    expect(frameChanges(turnFrame(frame({ ratio: '1:1', crop: { x: 0, y: 0, width: 0.5, height: 1 } }), 'flip-vertical'))).toEqual(['rotate', 'crop', 'ratio'])
    expect(framedSize({ width: 320, height: 240 }, frame({ crop: { x: 0, y: 0, width: 0.5, height: 1 } }))).toEqual({ width: 160, height: 240 })
  })
})

describe('área em pixels (os campos do Recortar)', () => {
  it('vai e volta; o vídeo inteiro vira sem recorte', () => {
    const size = { width: 320, height: 240 }
    const crop = cropFraction({ x: 160, y: 0, width: 160, height: 120 }, size)
    expect(cropPixels(crop, size)).toEqual({ x: 160, y: 0, width: 160, height: 120 })
    expect(cropFraction({ x: 0, y: 0, width: 320, height: 240 }, size)).toBeNull()
    expect(cropPixels(null, size)).toEqual({ x: 0, y: 0, width: 320, height: 240 })
  })
})

describe('validação no Worker', () => {
  it('sem quadro, o original; recusa o que está fora do lugar', () => {
    expect(sanitizeFrame(undefined)).toEqual(PLAIN_FRAME)
    expect(sanitizeFrame(frame({ ratio: '2:1' as never }))).toBeNull()
    expect(sanitizeFrame(frame({ color: 'red' }))).toBeNull()
    expect(sanitizeFrame(frame({ crop: { x: 0.5, y: 0, width: 0.6, height: 1 } }))).toBeNull()
    expect(sanitizeFrame(frame({ orientation: { quarterTurns: 5 as never, mirrored: false } }))).toBeNull()
  })
})
