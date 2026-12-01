import { describe, expect, it } from 'vitest'
import { ORIGINAL_SIZE, placeInSize, sizeError, sizeProblem, type SizeEdit } from './size-edit'
import { SOCIAL_PRESETS, socialPreset } from './social'

const CROP = { x: 10, y: 20, width: 400, height: 300 }
const pixels = (changes: Partial<SizeEdit>): SizeEdit => ({ ...ORIGINAL_SIZE, mode: 'pixels', ...changes })
const contentOf = (size: SizeEdit) => placeInSize(CROP, size).content

describe('campos de pixels', () => {
  it('com a proporção mantida, basta uma medida', () => {
    expect(contentOf(pixels({ width: '200' }))).toEqual({ width: 200, height: 150 })
    expect(contentOf(pixels({ height: '150' }))).toEqual({ width: 200, height: 150 })
    expect(contentOf(pixels({ width: '300', height: '150' }))).toEqual({ width: 200, height: 150 })
    expect(sizeProblem(pixels({ width: '200' }))).toBeNull()
  })

  it('com a proporção mantida, nunca amplia', () => {
    expect(contentOf(pixels({ width: '4000' }))).toEqual({ width: 400, height: 300 })
  })

  it('sem a proporção, sai exatamente nas medidas, mesmo deformando e ampliando', () => {
    expect(contentOf(pixels({ keepRatio: false, width: '1000', height: '20' }))).toEqual({ width: 1000, height: 20 })
  })

  it('campo vazio só impede exportar; enquanto a pessoa digita, não é erro', () => {
    expect(sizeProblem(pixels({}))).toBe('Preencha a largura, a altura ou as duas.')
    expect(sizeError(pixels({}))).toBeUndefined()
    expect(sizeProblem(pixels({ keepRatio: false, width: '100' }))).toBe('Sem manter a proporção, preencha a largura e a altura.')
    expect(contentOf(pixels({}))).toEqual({ width: 400, height: 300 })
  })

  it('cada medida vai de 1 a 16384 px, e o erro aponta o campo', () => {
    const message = 'Use um valor de 1 a 16384 px.'
    expect(sizeError(pixels({ width: '0' }))).toMatchObject({ message, fields: ['width'] })
    expect(sizeError(pixels({ width: '1920', height: '16385' }))).toMatchObject({ message, fields: ['height'] })
    expect(sizeError(pixels({ width: '12.5' }))).toMatchObject({ fields: ['width'] })
    expect(sizeError(pixels({ width: '16384' }))).toBeUndefined()
  })

  it('medidas exatas respeitam o limite de 50 megapixels', () => {
    expect(sizeError(pixels({ keepRatio: false, width: '16000', height: '16000' }))?.message).toBe('O resultado teria 256 megapixels; o limite é 50. Diminua a largura ou a altura.')
    expect(sizeError(pixels({ keepRatio: false, width: '10000', height: '5000' }))).toBeUndefined()
  })

  it('os campos só contam no modo de pixels', () => {
    expect(sizeProblem({ ...pixels({ width: '0' }), mode: 'percent' })).toBeNull()
    expect(contentOf({ ...pixels({ width: '0' }), mode: 'percent', percent: 25 })).toEqual({ width: 100, height: 75 })
    expect(contentOf({ ...ORIGINAL_SIZE })).toEqual({ width: 400, height: 300 })
  })
})

describe('redes sociais', () => {
  const social = (changes: Partial<SizeEdit>): SizeEdit => ({ ...ORIGINAL_SIZE, mode: 'social', ...changes })

  it('preencher: a parte do meio, na proporção exata, ocupa o quadro todo', () => {
    const { crop, content, picture } = placeInSize(CROP, social({ preset: 'ig-square', fit: 'cover' }))
    expect(crop).toEqual({ x: 60, y: 20, width: 300, height: 300 })
    expect(content).toEqual({ width: 1080, height: 1080 })
    expect(picture).toEqual({ x: 0, y: 0, width: 1080, height: 1080 })
  })

  it('inteira e fundo borrado: a foto toda, no meio do quadro', () => {
    for (const fit of ['contain', 'blur'] as const) {
      const { crop, content, picture } = placeInSize(CROP, social({ preset: 'story', fit }))
      expect(crop).toEqual(CROP)
      expect(content).toEqual({ width: 1080, height: 1920 })
      expect(picture).toEqual({ x: 0, y: 555, width: 1080, height: 810 })
    }
  })

  it('medida desconhecida vira a primeira da lista', () => {
    expect(socialPreset('nao-existe')).toBe(SOCIAL_PRESETS[0])
    expect(new Set(SOCIAL_PRESETS.map(({ id }) => id)).size).toBe(SOCIAL_PRESETS.length)
  })
})
