import { describe, expect, it, vi } from 'vitest'
import type { InspectedImage } from '../../../core/image/inspect'
import type { ImageWorkerClient } from '../../../workers/image-client'
import type { ConvertJob } from '../../../workers/image-protocol'
import { UserError } from '../../../core/user-error'
import type { TaskSession } from '../../../workers/rpc-client'
import type { UpscaleTasks } from '../../../workers/upscale.worker'
import { BatchItemError } from '../shared/batch-process'
import { improveFile } from './improve-file'
import { improveDefaults, improveProblem, improveSettings, parseImproveMode, presetFor, upscalesWithAi } from './settings'

const photo: InspectedImage = { format: 'jpeg', width: 4000, height: 3000, hasAlpha: false, animated: false, jpegQuality: 75 }

describe('por onde começar', () => {
  it('os endereços das ferramentas de antes abrem no começo certo', () => {
    expect(parseImproveMode('nitidez')).toBe('sharpen')
    expect(parseImproveMode('ampliar')).toBe('upscale')
    expect(parseImproveMode('ruido')).toBe('denoise')
    expect(parseImproveMode(null)).toBe('sharpen')
    expect(parseImproveMode('constructor')).toBe('sharpen')
  })

  it('cada começo liga só o dele, e sempre há o que fazer', () => {
    expect(improveDefaults('sharpen')).toMatchObject({ sharpen: 100, denoise: 0, factor: '1' })
    expect(improveDefaults('denoise')).toMatchObject({ sharpen: 0, denoise: 50, factor: '1' })
    expect(improveDefaults('upscale')).toMatchObject({ sharpen: 0, denoise: 0, factor: '2', crisp: 40 })
    for (const mode of ['sharpen', 'denoise', 'upscale'] as const) expect(improveProblem(improveDefaults(mode), [photo]), mode).toBeUndefined()
    expect(presetFor('upscale')).not.toHaveProperty('quality')
  })

  it('as porcentagens viram a força de cada conta', () => {
    expect(improveSettings({ ...improveDefaults('upscale'), factor: '1.5', sharpen: 150, denoise: 20 })).toEqual({ sharpen: 1.5, radius: 2, denoise: 0.2, factor: 1.5, crisp: 0.4 })
  })

  it('a inteligência artificial é o padrão, mas só amplia quando há aumento', () => {
    expect(improveDefaults('upscale').method).toBe('ai')
    expect(upscalesWithAi(improveDefaults('upscale'))).toBe(true)
    expect(upscalesWithAi(improveDefaults('sharpen'))).toBe(false)
    expect(upscalesWithAi({ ...improveDefaults('upscale'), method: 'math' })).toBe(false)
  })
})

describe('o que falta para começar', () => {
  it('tudo desligado', () => {
    expect(improveProblem({ ...improveDefaults('sharpen'), sharpen: 0 }, [photo])).toContain('Escolha a nitidez')
  })

  it('todas grandes demais para o aumento; se alguma cabe, pode começar', () => {
    const values = { ...improveDefaults('upscale'), factor: '4' as const }
    const huge = { ...photo, width: 6000, height: 4500 }
    expect(improveProblem(values, [huge])).toContain('268 megapixels')
    expect(improveProblem(values, [huge, { width: 800, height: 600 }])).toBeUndefined()
    expect(improveProblem(values, [])).toBeUndefined()
  })
})

describe('improveFile', () => {
  const run = vi.fn(async (job: ConvertJob) => ({ kind: 'convert', blob: new Blob([new Uint8Array(9)], { type: `image/${job.target}` }), width: 1, height: 1 }))
  const client = { run, dispose: () => {} } as unknown as ImageWorkerClient
  const improved = (image: InspectedImage, changes: Partial<ReturnType<typeof improveDefaults>> = {}, canEncodeWebp = true) =>
    improveFile({ file: new File([new Uint8Array(20)], 'férias 1.jpeg'), image, values: { ...improveDefaults('sharpen'), ...changes }, canEncodeWebp, client, signal: new AbortController().signal, onProgress: () => {} })

  it('tudo numa gravação só, no formato original e sem passar da qualidade da foto', async () => {
    const output = await improved(photo, { denoise: 30, factor: '2' })
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0]?.[0]).toMatchObject({ kind: 'convert', target: 'jpeg', quality: 0.75, improve: { sharpen: 1, denoise: 0.3, factor: 2 } })
    expect(output.name).toBe('férias 1-melhorada.jpg')
  })

  it('foto muito comprimida: a qualidade não cai abaixo de 60%, para o defeito não voltar', async () => {
    await improved({ ...photo, jpegQuality: 35 })
    expect(run.mock.lastCall?.[0]).toMatchObject({ quality: 0.6 })
  })

  it('TIFF sai em PNG; WEBP sem codificador sai em JPG, com o aviso', async () => {
    expect((await improved({ ...photo, format: 'tiff', jpegQuality: undefined })).name).toBe('férias 1-melhorada.png')
    const output = await improved({ ...photo, format: 'webp', jpegQuality: undefined }, {}, false)
    expect(output.name).toBe('férias 1-melhorada.jpg')
    expect(output.note).toContain('não gera WEBP')
  })

  describe('com a inteligência artificial', () => {
    const bitmap = () => ({ close: vi.fn() }) as unknown as ImageBitmap
    const upscalerWith = (upscale: (input: { file: Blob; factor: number }) => Promise<{ image: ImageBitmap }>) =>
      ({ call: vi.fn(async (_name: string, input: { file: Blob; factor: number }) => upscale(input)), dispose: () => {} }) as unknown as TaskSession<UpscaleTasks>
    const withModel = (upscaler: TaskSession<UpscaleTasks>, changes: Partial<ReturnType<typeof improveDefaults>> = {}) =>
      improveFile({ file: new File([new Uint8Array(20)], 'férias 1.jpeg'), image: photo, values: { ...improveDefaults('upscale'), ...changes }, canEncodeWebp: true, client, upscaler, signal: new AbortController().signal, onProgress: () => {} })

    it('o modelo amplia; o Worker de imagens só grava, com a imagem dele e sem o ruído nem o aumento do cálculo', async () => {
      const image = bitmap()
      const upscaler = upscalerWith(async () => ({ image }))
      const output = await withModel(upscaler, { factor: '3', denoise: 50 })
      expect(upscaler.call).toHaveBeenCalledWith('upscale', expect.objectContaining({ factor: 3 }), expect.anything())
      const job = run.mock.lastCall?.[0]
      expect(job).toMatchObject({ kind: 'convert', target: 'jpeg', quality: 0.75, source: image })
      expect(job).not.toHaveProperty('improve')
      expect(image.close).toHaveBeenCalled()
      expect(output.name).toBe('férias 1-melhorada.jpg')
    })

    it('a nitidez pedida vem depois do modelo, sem ampliar de novo', async () => {
      await withModel(upscalerWith(async () => ({ image: bitmap() })), { factor: '2', sharpen: 120, denoise: 40 })
      expect(run.mock.lastCall?.[0].improve).toEqual({ sharpen: 1.2, radius: 2, denoise: 0, factor: 1, crisp: 0.4 })
    })

    it('falha prevista do modelo chega à pessoa como está', async () => {
      const failing = upscalerWith(async () => {
        throw new UserError('Faltou memória.')
      })
      await expect(withModel(failing)).rejects.toThrow(BatchItemError)
      await expect(withModel(failing)).rejects.toThrow('Faltou memória.')
    })

    it('ampliação por cálculo não usa o modelo', async () => {
      const upscaler = upscalerWith(async () => ({ image: bitmap() }))
      await withModel(upscaler, { method: 'math' })
      expect(upscaler.call).not.toHaveBeenCalled()
      expect(run.mock.lastCall?.[0]).toMatchObject({ improve: { factor: 2 } })
    })
  })
})
