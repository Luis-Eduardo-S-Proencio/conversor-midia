import { describe, expect, it } from 'vitest'
import { MAX_ENGINE_THREADS, engineThreads } from './engine-threads'

describe('engineThreads', () => {
  it('fica com uma linha sem o isolamento entre origens, qualquer que seja o aparelho', () => {
    for (const cores of [1, 2, 8, 16, undefined]) expect(engineThreads(false, cores)).toBe(1)
  })

  it('usa metade dos núcleos, arredondada para cima, até 4', () => {
    expect(engineThreads(true, 1)).toBe(1)
    expect(engineThreads(true, 2)).toBe(1)
    expect(engineThreads(true, 3)).toBe(2)
    expect(engineThreads(true, 4)).toBe(2)
    expect(engineThreads(true, 6)).toBe(3)
    expect(engineThreads(true, 8)).toBe(4)
    expect(engineThreads(true, 32)).toBe(MAX_ENGINE_THREADS)
  })

  it('fica com uma linha quando o navegador não informa os núcleos', () => {
    expect(engineThreads(true, undefined)).toBe(1)
    expect(engineThreads(true, 0)).toBe(1)
    expect(engineThreads(true, Number.NaN)).toBe(1)
  })
})
