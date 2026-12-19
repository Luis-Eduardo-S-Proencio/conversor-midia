import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { throttled } from './video-common'

describe('throttled', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('avisa no máximo a cada 100 ms, e o fim sempre passa', () => {
    const report = vi.fn()
    const progress = throttled(report)
    progress(0.1)
    progress(0.2) // cedo demais
    vi.advanceTimersByTime(99)
    progress(0.3)
    vi.advanceTimersByTime(1)
    progress(0.4)
    progress(1)
    expect(report.mock.calls.map(([value]) => value)).toEqual([0.1, 0.4, 1])
  })

  it('não repete a mesma porcentagem', () => {
    const report = vi.fn()
    const progress = throttled(report)
    progress(0.5)
    vi.advanceTimersByTime(500)
    progress(0.501)
    expect(report).toHaveBeenCalledTimes(1)
  })
})
