import { describe, expect, it } from 'vitest'
import { controlLabel, isSearchShortcut } from './shortcut-label'

describe('controlLabel', () => {
  it('⌃ no Mac, no iPhone e no iPad (que se apresenta como Mac); Ctrl nos outros', () => {
    expect(controlLabel('MacIntel', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('⌃')
    expect(controlLabel('iPhone', 'Mozilla/5.0 (iPhone)')).toBe('⌃')
    expect(controlLabel('', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Mobile')).toBe('⌃')
    expect(controlLabel('Win32', 'Mozilla/5.0 (Windows NT 10.0)')).toBe('Ctrl')
    expect(controlLabel('Linux armv8l', 'Mozilla/5.0 (Linux; Android 15)')).toBe('Ctrl')
  })
})

describe('isSearchShortcut', () => {
  const key = (changes: Partial<Parameters<typeof isSearchShortcut>[0]>) => ({ key: ' ', code: 'Space', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, ...changes })

  it('Ctrl+Espaço, pelo código ou pela tecla', () => {
    expect(isSearchShortcut(key({}))).toBe(true)
    expect(isSearchShortcut(key({ code: '' }))).toBe(true)
    expect(isSearchShortcut(key({ key: 'Unidentified' }))).toBe(true)
  })

  it('não o Ctrl+K de antes, nem Espaço sozinho, nem ⌘ Espaço (Spotlight) ou com outras teclas juntas', () => {
    expect(isSearchShortcut(key({ key: 'k', code: 'KeyK' }))).toBe(false)
    expect(isSearchShortcut(key({ ctrlKey: false }))).toBe(false)
    expect(isSearchShortcut(key({ ctrlKey: false, metaKey: true }))).toBe(false)
    expect(isSearchShortcut(key({ shiftKey: true }))).toBe(false)
    expect(isSearchShortcut(key({ altKey: true }))).toBe(false)
  })
})
