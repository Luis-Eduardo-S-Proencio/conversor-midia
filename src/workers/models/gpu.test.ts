import { describe, expect, it, vi } from 'vitest'
import { hasUsableGpu } from './gpu'

const offering = (adapter: object | null) => ({ requestAdapter: vi.fn(async () => adapter) })

describe('placa de vídeo no Ampliar com IA', () => {
  it('no computador com placa de vídeo, sim', async () => {
    expect(await hasUsableGpu({ finePointer: true, gpu: offering({ info: { isFallbackAdapter: false } }) })).toBe(true)
    expect(await hasUsableGpu({ finePointer: true, gpu: offering({}) })).toBe(true)
  })

  it('em celular e tablet, não, e nem pergunta ao navegador', async () => {
    const gpu = offering({})
    expect(await hasUsableGpu({ finePointer: false, gpu })).toBe(false)
    expect(gpu.requestAdapter).not.toHaveBeenCalled()
  })

  it('sem WebGPU, sem placa, com a de reserva ou com erro: fica o processador', async () => {
    expect(await hasUsableGpu({ finePointer: true })).toBe(false)
    expect(await hasUsableGpu({ finePointer: true, gpu: offering(null) })).toBe(false)
    expect(await hasUsableGpu({ finePointer: true, gpu: offering({ info: { isFallbackAdapter: true } }) })).toBe(false)
    expect(await hasUsableGpu({ finePointer: true, gpu: offering({ isFallbackAdapter: true }) })).toBe(false)
    expect(await hasUsableGpu({ finePointer: true, gpu: { requestAdapter: () => Promise.reject(new Error('bloqueada')) } })).toBe(false)
  })
})
