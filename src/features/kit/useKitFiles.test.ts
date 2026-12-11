import { describe, expect, it } from 'vitest'
import { MANY, type InputSpec } from './types'
import { inputHint, maxFiles } from './useKitFiles'

describe('inputHint', () => {
  const photos: InputSpec = { kinds: ['jpeg', 'png'], max: MANY, noun: { one: 'imagem', many: 'imagens', female: true } }

  it('vários de uma vez, sem tamanho nem quantidade máxima', () => {
    expect(inputHint(photos)).toBe('JPG ou PNG, várias de uma vez.')
    expect(inputHint({ kinds: ['pdf'], max: MANY, noun: { one: 'PDF', many: 'PDFs' } })).toBe('PDF, vários de uma vez.')
  })

  it('um por vez diz só os formatos, e a dica da ferramenta vem como outra frase', () => {
    expect(inputHint({ ...photos, max: 1 })).toBe('JPG ou PNG.')
    expect(inputHint({ ...photos, max: 1, hint: 'Fotos da câmera também' })).toBe('JPG ou PNG. Fotos da câmera também.')
  })

  it('quando a ferramenta precisa de um número, ele aparece', () => {
    expect(inputHint({ ...photos, max: 2 })).toBe('JPG ou PNG, até 2 imagens de uma vez.')
  })

  it('qualquer arquivo e a dica inteira da ferramenta', () => {
    expect(inputHint({ ...photos, anyFile: true })).toBe('Qualquer arquivo, várias de uma vez.')
    expect(inputHint({ ...photos, summary: 'Um PDF ou várias fotos' })).toBe('Um PDF ou várias fotos.')
  })
})

describe('maxFiles', () => {
  it('conforme o que já está aberto: um PDF, ou fotos sem número máximo', () => {
    const input: InputSpec = { kinds: ['pdf', 'jpeg'], max: MANY, maxFor: (open) => (open.includes('pdf') ? 1 : MANY), noun: { one: 'arquivo', many: 'arquivos' } }
    expect(maxFiles(input, [{ kind: 'pdf' }])).toBe(1)
    expect(maxFiles(input, [{ kind: 'jpeg' }, { kind: 'jpeg' }])).toBe(MANY)
    expect(maxFiles({ kinds: ['pdf'], noun: { one: 'PDF', many: 'PDFs' } }, [])).toBe(1)
  })
})
