import { describe, expect, it } from 'vitest'
import { samplePages } from './pdf-check'

describe('páginas conferidas por inteiro', () => {
  it('todas, até o limite', () => {
    expect(samplePages(3)).toEqual([0, 1, 2])
    expect(samplePages(40)).toHaveLength(40)
  })

  it('acima dele, bem espalhadas, sempre com a primeira e a última', () => {
    const pages = samplePages(1000)
    expect(pages).toHaveLength(40)
    expect(pages[0]).toBe(0)
    expect(pages.at(-1)).toBe(999)
    expect(new Set(pages).size).toBe(40)
  })
})
