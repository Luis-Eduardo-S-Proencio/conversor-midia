import { describe, expect, it } from 'vitest'
import { safeZipPath } from './zip-path'

describe('safeZipPath', () => {
  it('nunca sobe pastas nem sai para a raiz', () => {
    expect(safeZipPath('../../windows/x.txt')).toBeNull()
    expect(safeZipPath('a/../../b')).toBeNull()
    expect(safeZipPath('..\\x')).toBeNull()
    expect(safeZipPath('/etc/passwd')).toBe('etc/passwd')
    expect(safeZipPath('C:\\x\\y.txt')).toBe('C_/x/y.txt')
  })

  it('limpa caracteres proibidos e de controle; nada sobrando é recusado', () => {
    expect(safeZipPath('a<b>?.txt')).toBe('a_b__.txt')
    expect(safeZipPath('a\u0000b')).toBe('a_b')
    expect(safeZipPath('./pasta//foto.jpg')).toBe('pasta/foto.jpg')
    expect(safeZipPath('///')).toBeNull()
  })
})
