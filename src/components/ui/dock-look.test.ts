import { describe, expect, it } from 'vitest'
import { DOCK_LOOKS, dockLook } from './dock-look'

describe('nome curto na barra do celular', () => {
  it('está dentro do nome inteiro, que é o que o leitor de tela e o comando de voz usam (WCAG 2.5.3)', () => {
    for (const [label, { short }] of Object.entries(DOCK_LOOKS)) if (short) expect(label.toLowerCase(), label).toContain(short.toLowerCase())
  })

  it('opção sem desenho próprio fica com o nome dela', () => {
    expect(dockLook('Opção nova')).toEqual({})
  })
})
