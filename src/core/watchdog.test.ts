import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watch } from './watchdog'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('watch', () => {
  it('avisa uma vez só, depois do silêncio inteiro', () => {
    const silence = vi.fn()
    watch(silence, 10_000)
    vi.advanceTimersByTime(9_000)
    expect(silence).not.toHaveBeenCalled()
    vi.advanceTimersByTime(60_000)
    expect(silence).toHaveBeenCalledTimes(1)
  })

  it('cada sinal recomeça a conta, e parar encerra', () => {
    const silence = vi.fn()
    const guard = watch(silence, 10_000)
    for (let step = 0; step < 5; step += 1) {
      vi.advanceTimersByTime(8_000)
      guard.touch()
    }
    guard.stop()
    vi.advanceTimersByTime(60_000)
    expect(silence).not.toHaveBeenCalled()
  })
})
