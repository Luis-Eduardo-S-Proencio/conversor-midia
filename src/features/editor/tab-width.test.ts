import { describe, expect, it } from 'vitest'
import { tabWidth } from './tab-width'

describe('tabWidth', () => {
  it('cabendo, cada grupo fica com a sua parte', () => {
    expect(tabWidth(760, 6)).toBeUndefined()
    expect(tabWidth(352, 4)).toBeUndefined()
    expect(tabWidth(0, 6)).toBeUndefined()
  })

  it('não cabendo, o último visível aparece pela metade', () => {
    for (const width of [312, 352, 382, 420]) {
      const each = tabWidth(width, 6) ?? 0
      expect(each).toBeGreaterThanOrEqual(72)
      const visible = width / each
      expect(visible - Math.floor(visible)).toBeCloseTo(0.5)
    }
  })
})
