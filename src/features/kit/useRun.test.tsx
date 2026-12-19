import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { RunResult } from './types'
import { measuredOf, operationOf, useRun, type RunTask } from './useRun'

const RESULT: RunResult = { files: [{ name: 'a.txt', blob: new Blob(['a']) }] }

/** Uma tarefa que só termina quando o teste manda. */
function manual() {
  let task: RunTask | undefined
  let finish: (result: RunResult) => void = () => {}
  let fail: (error: unknown) => void = () => {}
  const run = (given: RunTask) => {
    task = given
    return new Promise<RunResult>((resolve, reject) => {
      finish = resolve
      fail = reject
    })
  }
  return { run, task: () => task as RunTask, finish: () => finish(RESULT), fail: (error: unknown) => fail(error) }
}

const open = () => renderHook(() => useRun({ busyLabel: 'Comprimindo', doneLabel: 'Pronto', announce: () => {} }))

describe('useRun', () => {
  it('progresso, etapa e conclusão', async () => {
    const { result, act } = await open()
    const job = manual()
    await act(() => void result.current.start(job.run))
    expect(operationOf(result.current, 'Comprimindo', {})).toMatchObject({ title: 'Comprimindo', value: undefined })
    await act(() => {
      job.task().onStep('Gravando o PDF')
      job.task().onProgress(0.42)
    })
    expect(operationOf(result.current, 'Comprimindo', {})).toMatchObject({ value: 0.42, step: 'Gravando o PDF' })
    await act(() => job.finish())
    await expect.poll(() => result.current.phase).toBe('done')
    expect(operationOf(result.current, 'Comprimindo', {})).toBeNull()
    expect(measuredOf(0)).toBeUndefined()
  })

  it('a mesma porcentagem não renderiza de novo', async () => {
    const renders = vi.fn()
    const { result, act } = await renderHook(() => {
      renders()
      return useRun({ busyLabel: 'Comprimindo', doneLabel: 'Pronto', announce: () => {} })
    })
    const job = manual()
    await act(() => void result.current.start(job.run))
    await act(() => job.task().onProgress(0.3))
    await act(() => job.task().onProgress(0.3001))
    renders.mockClear()
    for (let index = 2; index < 60; index += 1) await act(() => job.task().onProgress(0.3 + index / 10_000))
    expect(renders.mock.calls.length).toBeLessThanOrEqual(1)
    expect(result.current.progress).toBe(0.3)
  })

  it('cancelada, a operação antiga não mexe na nova nem no resultado dela', async () => {
    const { result, act } = await open()
    const old = manual()
    const next = manual()
    await act(() => void result.current.start(old.run))
    const firstId = result.current.runId
    await act(() => result.current.cancel())
    expect(old.task().signal.aborted).toBe(true)
    expect(result.current.phase).toBe('idle')
    await act(() => void result.current.start(next.run))
    await act(() => next.task().onProgress(0.1))
    await act(() => {
      old.task().onProgress(0.9)
      old.task().onStep('Etapa antiga')
      old.finish()
    })
    expect(result.current).toMatchObject({ phase: 'processing', progress: 0.1, step: '', result: null })
    expect(result.current.runId).not.toBe(firstId)
    await act(() => old.fail(new Error('tarde demais')))
    expect(result.current.phase).toBe('processing')
    await act(() => next.finish())
    await expect.poll(() => result.current.phase).toBe('done')
  })

  it('falhou: explica, e tentar de novo começa do zero', async () => {
    const { result, act } = await open()
    const bad = manual()
    await act(() => void result.current.start(bad.run))
    await act(() => job(bad))
    await expect.poll(() => result.current.phase).toBe('failed')
    expect(result.current.error).not.toBe('')
    const good = manual()
    await act(() => void result.current.start(good.run))
    expect(result.current).toMatchObject({ phase: 'processing', error: '', progress: 0, step: '', stage: '' })
    await act(() => good.finish())
    await expect.poll(() => result.current.phase).toBe('done')

    function job(target: ReturnType<typeof manual>) {
      target.task().onProgress(0.5)
      target.fail(new Error('quebrou'))
    }
  })

  it('sair da tela cancela a tarefa e o resto dela é ignorado', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result, act, unmount } = await open()
    const job = manual()
    await act(() => void result.current.start(job.run))
    await unmount()
    expect(job.task().signal.aborted).toBe(true)
    job.task().onProgress(0.8)
    job.task().onStep('Tarde')
    job.finish()
    await Promise.resolve()
    expect(errors).not.toHaveBeenCalled()
    errors.mockRestore()
  })
})
