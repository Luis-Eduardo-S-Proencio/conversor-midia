import { describe, expect, it } from 'vitest'
import { shortcutLabel } from './shortcut-label'

describe('shortcutLabel', () => {
  it('⌘ no Mac, no iPhone e no iPad (que se apresenta como Mac); Ctrl nos outros', () => {
    expect(shortcutLabel('MacIntel', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('⌘')
    expect(shortcutLabel('iPhone', 'Mozilla/5.0 (iPhone)')).toBe('⌘')
    expect(shortcutLabel('', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Mobile')).toBe('⌘')
    expect(shortcutLabel('Win32', 'Mozilla/5.0 (Windows NT 10.0)')).toBe('Ctrl')
    expect(shortcutLabel('Linux armv8l', 'Mozilla/5.0 (Linux; Android 15)')).toBe('Ctrl')
  })
})
