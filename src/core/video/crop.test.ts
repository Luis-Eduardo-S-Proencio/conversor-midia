import { describe, expect, it } from 'vitest'
import { encodableSize } from './crop'

describe('recorte de vídeo', () => {
  it('medidas ímpares perdem 1 px', () => {
    expect(encodableSize({ width: 1081, height: 1919 })).toEqual({ width: 1080, height: 1918 })
    expect(encodableSize({ width: 1920, height: 1080 })).toEqual({ width: 1920, height: 1080 })
  })
})
