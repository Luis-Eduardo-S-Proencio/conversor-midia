import { describe, expect, it, vi } from 'vitest'
import { DocumentJobError, isAbortError, runDocumentJob } from './document-client'
import type { DocumentWorkerResponse, InspectPdfOutput } from './document-protocol'

/** Worker de mentira: só a troca de mensagens interessa aqui. */
class FakeWorker extends EventTarget {
  readonly posted: unknown[] = []
  terminated = false

  postMessage(message: unknown) {
    this.posted.push(message)
  }

  terminate() {
    this.terminated = true
  }

  reply(response: DocumentWorkerResponse) {
    this.dispatchEvent(new MessageEvent('message', { data: response }))
  }
}

const JOB = { kind: 'inspect', file: new Blob(['x']) } as const
const OUTPUT: InspectPdfOutput = { kind: 'inspect', info: { pages: 3, hasText: true } }

function start(options: Parameters<typeof runDocumentJob>[1] = {}) {
  const worker = new FakeWorker()
  return { worker, job: runDocumentJob(JOB, options, () => worker as unknown as Worker) }
}

describe('runDocumentJob', () => {
  it('envia a tarefa, repassa o progresso e encerra o Worker no fim', async () => {
    const onProgress = vi.fn()
    const { worker, job } = start({ onProgress })
    expect(worker.posted).toEqual([JOB])
    worker.reply({ type: 'progress', value: 0.5 })
    expect(worker.terminated).toBe(false)
    worker.reply({ type: 'done', output: OUTPUT })
    expect(await job).toEqual(OUTPUT)
    expect(onProgress).toHaveBeenCalledWith(0.5)
    expect(worker.terminated).toBe(true)
  })

  it('repassa a etapa sem terminar a tarefa, e nada depois de cancelar', async () => {
    const onStep = vi.fn()
    const onProgress = vi.fn()
    const controller = new AbortController()
    const { worker, job } = start({ onStep, onProgress, signal: controller.signal })
    worker.reply({ type: 'step', text: 'Lendo as páginas' })
    expect(onStep).toHaveBeenCalledWith('Lendo as páginas')
    expect(worker.terminated).toBe(false)
    controller.abort()
    await expect(job).rejects.toSatisfy(isAbortError)
    expect(worker.terminated).toBe(true)
  })

  it('mensagem que não é do protocolo (a do leitor de PDF ao carregar) é ignorada', async () => {
    const { worker, job } = start()
    worker.dispatchEvent(new MessageEvent('message', { data: { sourceName: 'worker', targetName: 'main', action: 'ready' } }))
    expect(worker.terminated).toBe(false)
    worker.reply({ type: 'done', output: OUTPUT })
    expect(await job).toEqual(OUTPUT)
  })

  it('Worker que morre calado (memória do celular) não deixa a tela carregando para sempre', async () => {
    const { worker, job } = start({ silence: 20 })
    await expect(job).rejects.toMatchObject({ code: 'stalled' })
    expect(worker.terminated).toBe(true)
  })

  it('erro do Worker vira erro com código', async () => {
    const { worker, job } = start()
    worker.reply({ type: 'error', code: 'password' })
    await expect(job).rejects.toMatchObject({ code: 'password' })
    expect(worker.terminated).toBe(true)
  })

  it('Worker que quebra ou nem nasce: "worker-failed"', async () => {
    const { worker, job } = start()
    worker.dispatchEvent(new Event('error', { cancelable: true }))
    await expect(job).rejects.toBeInstanceOf(DocumentJobError)
    expect(worker.terminated).toBe(true)
    await expect(
      runDocumentJob(JOB, {}, () => {
        throw new Error('sem suporte')
      }),
    ).rejects.toMatchObject({ code: 'worker-failed' })
  })

  it('cancelar encerra o Worker e rejeita como cancelamento', async () => {
    const controller = new AbortController()
    const { worker, job } = start({ signal: controller.signal })
    controller.abort()
    expect(isAbortError(await job.catch((error: unknown) => error))).toBe(true)
    expect(worker.terminated).toBe(true)
  })

  it('já cancelado: nem cria o Worker', async () => {
    const create = vi.fn()
    const signal = AbortSignal.abort()
    expect(isAbortError(await runDocumentJob(JOB, { signal }, create).catch((error: unknown) => error))).toBe(true)
    expect(create).not.toHaveBeenCalled()
  })
})
