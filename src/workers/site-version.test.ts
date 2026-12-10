import { describe, expect, it } from 'vitest'
import { servesOtherVersion } from './site-version'

const html = (script: string) => `<!doctype html><html><head><script type="module" crossorigin src="${script}"></script></head><body></body></html>`

describe('servesOtherVersion', () => {
  it('o mesmo código: a aba está na versão do servidor', () => {
    expect(servesOtherVersion('/assets/index-Abc123.js', html('/assets/index-Abc123.js'))).toBe(false)
  })

  it('outro código: o site foi atualizado depois que a aba abriu', () => {
    expect(servesOtherVersion('/assets/index-Abc123.js', html('/assets/index-Xyz789.js'))).toBe(true)
  })

  it('no servidor de desenvolvimento, o mesmo endereço sem hash', () => {
    expect(servesOtherVersion('/src/main.tsx', html('/src/main.tsx'))).toBe(false)
  })
})
