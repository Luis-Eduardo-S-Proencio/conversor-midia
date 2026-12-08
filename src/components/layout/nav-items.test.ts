import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../../app/tool-catalog'
import { categoryOfPath, TAB_ITEMS } from './nav-items'

describe('categoryOfPath', () => {
  it('a página da categoria e tudo dentro dela têm o tom dela', () => {
    expect(categoryOfPath('/imagens')).toBe('image')
    expect(categoryOfPath('/imagens/editar')).toBe('image')
    expect(categoryOfPath('/videos/comprimir')).toBe('video')
    expect(categoryOfPath('/documentos/converter')).toBe('document')
    expect(categoryOfPath('/audio/transcrever')).toBe('audio')
    expect(categoryOfPath('/utilitarios/qr-code')).toBe('utility')
  })

  it('o Início, o Sobre e endereços só parecidos ficam neutros', () => {
    expect(categoryOfPath('/')).toBeUndefined()
    expect(categoryOfPath('/sobre')).toBeUndefined()
    expect(categoryOfPath('/_design')).toBeUndefined()
    expect(categoryOfPath('/imagens-antigas')).toBeUndefined()
    expect(categoryOfPath('/audios')).toBeUndefined()
  })

  it('cada aba de categoria leva o tom da categoria do mesmo endereço', () => {
    for (const item of TAB_ITEMS) expect(item.category).toBe(categoryOfPath(item.to))
    expect(TAB_ITEMS.filter((item) => item.category).map((item) => item.category)).toEqual(CATEGORIES.map((category) => category.id))
  })
})
