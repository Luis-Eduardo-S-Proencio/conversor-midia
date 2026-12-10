import { describe, expect, it } from 'vitest'
import type { InputSpec } from './types'
import { fitTotal, inputHint } from './useKitFiles'

const MB = 1024 * 1024
const fileOf = (name: string, size: number) => new File([new Uint8Array(size)], name)

describe('fitTotal', () => {
  it('sem limite, entram todos', () => {
    const incoming = [fileOf('a.jpg', 10), fileOf('b.jpg', 20)]
    expect(fitTotal(incoming, [], undefined)).toEqual(incoming)
  })

  it('entram na ordem até a soma com os abertos passar do limite, e o resto fica de fora', () => {
    const open = [{ file: fileOf('aberto.jpg', 40) }]
    const incoming = [fileOf('a.jpg', 30), fileOf('b.jpg', 30), fileOf('c.jpg', 5)]
    // 40 + 30 = 70 cabe; + 30 = 100 passa de 90: b fica, e c também (a ordem escolhida não pula ninguém).
    expect(fitTotal(incoming, open, 90).map((file) => file.name)).toEqual(['a.jpg'])
  })

  it('exatamente no limite ainda cabe', () => {
    expect(fitTotal([fileOf('a.jpg', 50), fileOf('b.jpg', 50)], [], 100)).toHaveLength(2)
  })

  it('com os abertos já no limite, nada entra', () => {
    expect(fitTotal([fileOf('a.jpg', 1)], [{ file: fileOf('cheio.jpg', 100) }], 100)).toEqual([])
  })
})

describe('inputHint', () => {
  const photos: InputSpec = { kinds: ['jpeg', 'png'], max: 100, maxBytes: 50 * MB, noun: { one: 'imagem', many: 'imagens', female: true } }

  it('diz a soma permitida quando há uma', () => {
    expect(inputHint({ ...photos, maxTotalBytes: 250 * MB })).toBe('JPG ou PNG, até 50 MB cada, até 100 imagens de uma vez, 250 MB juntas.')
  })

  it('no masculino para arquivos masculinos', () => {
    const pdfs: InputSpec = { kinds: ['pdf'], max: 100, maxBytes: 100 * MB, maxTotalBytes: 250 * MB, noun: { one: 'PDF', many: 'PDFs' } }
    expect(inputHint(pdfs)).toBe('PDF, até 100 MB cada, até 100 PDFs de uma vez, 250 MB juntos.')
  })

  it('sem soma, a dica de antes', () => {
    expect(inputHint(photos)).toBe('JPG ou PNG, até 50 MB cada, até 100 imagens de uma vez.')
  })

  it('um arquivo por vez não fala de soma', () => {
    expect(inputHint({ ...photos, max: 1, maxTotalBytes: 250 * MB })).toBe('JPG ou PNG, até 50 MB.')
  })
})
