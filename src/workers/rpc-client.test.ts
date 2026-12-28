import { describe, expect, it, vi } from 'vitest'
import { isAbort } from '../core/user-error'
import { createSession, oneShot } from './rpc-client'
import type { RpcRequest, RpcResponse } from './rpc-host'

class FakeWorker extends EventTarget {
  readonly posted: RpcRequest[] = []
  terminated = false
  postMessage(message: RpcRequest) {
    this.posted.push(message)
  }
  terminate() {
    this.terminated = true
  }
  reply(response: RpcResponse) {
    this.dispatchEvent(new MessageEvent('message', { data: response }))
  }
}

type Tasks = { make: (input: string) => Promise<string> }

function session() {
  const worker = new FakeWorker()
  return { worker, ...createSession<Tasks>(() => worker as unknown as Worker) }
}

describe('mensagens do Worker para a interface', () => {
  it('cada pedido recebe só o próprio progresso e as próprias etapas', async () => {
    const { worker, call } = session()
    const first = { onProgress: vi.fn(), onStep: vi.fn() }
    const second = { onProgress: vi.fn(), onStep: vi.fn() }
    const a = call('make', 'a', first)
    const b = call('make', 'b', second)
    const [one, two] = worker.posted.map((request) => request.rpc) as [number, number]
    worker.reply({ rpc: two, type: 'step', text: 'Gravando o PDF' })
    worker.reply({ rpc: one, type: 'progress', value: 0.4 })
    worker.reply({ rpc: two, type: 'done', output: 'B' })
    worker.reply({ rpc: one, type: 'done', output: 'A' })
    expect(await Promise.all([a, b])).toEqual(['A', 'B'])
    expect(first.onProgress.mock.calls).toEqual([[0.4]])
    expect(first.onStep).not.toHaveBeenCalled()
    expect(second.onStep.mock.calls).toEqual([['Gravando o PDF']])
    expect(second.onProgress).not.toHaveBeenCalled()
  })

  it('o que chega depois de cancelar é ignorado', async () => {
    const { worker, call } = session()
    const controller = new AbortController()
    const options = { onProgress: vi.fn(), onStep: vi.fn(), signal: controller.signal }
    const job = call('make', 'a', options)
    const rpc = worker.posted[0]?.rpc ?? 0
    controller.abort()
    await expect(job).rejects.toSatisfy(isAbort)
    worker.reply({ rpc, type: 'progress', value: 0.9 })
    worker.reply({ rpc, type: 'step', text: 'Gravando o PDF' })
    worker.reply({ rpc, type: 'done', output: 'A' })
    expect(options.onProgress).not.toHaveBeenCalled()
    expect(options.onStep).not.toHaveBeenCalled()
  })

  it('com limite de silêncio, o Worker calado vira erro com explicação', async () => {
    const worker = new FakeWorker()
    const job = oneShot<Tasks>(() => worker as unknown as Worker)('make', 'a', { silence: 20 })
    await expect(job).rejects.toThrow(/memória/)
    expect(worker.terminated).toBe(true)
  })

  it('um Worker por tarefa: cancelar o encerra', async () => {
    const worker = new FakeWorker()
    const controller = new AbortController()
    const job = oneShot<Tasks>(() => worker as unknown as Worker)('make', 'a', { signal: controller.signal })
    controller.abort()
    await expect(job).rejects.toSatisfy(isAbort)
    expect(worker.terminated).toBe(true)
  })
})
