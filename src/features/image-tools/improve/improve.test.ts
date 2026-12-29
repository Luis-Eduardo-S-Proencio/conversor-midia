import { describe, expect, it, vi } from 'vitest'
import type { InspectedImage } from '../../../core/image/inspect'
import type { ImageWorkerClient } from '../../../workers/image-client'
import type { ConvertJob } from '../../../workers/image-protocol'
import { UserError } from '../../../core/user-error'
import type { TaskSession } from '../../../workers/rpc-client'
import type { UpscaleTasks } from '../../../workers/upscale.worker'
import { BatchItemError } from '../shared/batch-process'
import { improveFile } from './improve-file'
import { factorFor, improveDefaults, improveProblem, improveRequest, improveSettings, improvesWithAi, parseImproveMode, presetFor } from './settings'

const photo: InspectedImage = { format: 'jpeg', width: 4000, height: 3000, hasAlpha: false, animated: false, jpegQuality: 75 }

describe('por onde começar', () => {
  it('os endereços das ferramentas de antes abrem no começo certo', () => {
    expect(parseImproveMode('nitidez')).toBe('sharpen')
    expect(parseImproveMode('ampliar')).toBe('upscale')
    expect(parseImproveMode('ruido')).toBe('denoise')
    expect(parseImproveMode(null)).toBe('auto')
    expect(parseImproveMode('constructor')).toBe('auto')
  })

  it('cada começo liga só o dele, e sempre há o que fazer', () => {
    expect(improveDefaults('sharpen')).toMatchObject({ sharpen: 100, denoise: 0, factor: '1' })
    expect(improveDefaults('denoise')).toMatchObject({ sharpen: 0, denoise: 50, factor: '1' })
    expect(improveDefaults('upscale')).toMatchObject({ sharpen: 0, denoise: 0, factor: '2', crisp: 40 })
    expect(improveDefaults('auto')).toMatchObject({ method: 'ai', kind: 'auto', adjust: 'auto', texture: 'auto', factor: 'auto', tone: true })
    for (const mode of ['auto', 'sharpen', 'denoise', 'upscale'] as const) expect(improveProblem(improveDefaults(mode), [photo]), mode).toBeUndefined()
    expect(presetFor('upscale')).not.toHaveProperty('quality')
  })

  it('as porcentagens viram a força de cada conta', () => {
    expect(improveSettings({ ...improveDefaults('upscale'), factor: '1.5', sharpen: 150, denoise: 20 }, photo)).toEqual({ sharpen: 1.5, radius: 2, denoise: 0.2, factor: 1.5, crisp: 0.4 })
  })

  it('a inteligência artificial é o padrão em todos os começos, também no tamanho original', () => {
    for (const mode of ['auto', 'sharpen', 'denoise', 'upscale'] as const) expect(improvesWithAi(improveDefaults(mode)), mode).toBe(true)
    expect(improvesWithAi({ ...improveDefaults('upscale'), method: 'math' })).toBe(false)
  })

  it('tamanho automático: amplia a pequena, e a grande fica do mesmo tamanho', () => {
    expect(factorFor('auto', { width: 539, height: 568 })).toBe(4)
    expect(factorFor('auto', { width: 1200, height: 800 })).toBe(2)
    expect(factorFor('auto', { width: 1600, height: 1200 })).toBe(1.5)
    expect(factorFor('auto', photo)).toBe(1)
    expect(factorFor('3', photo)).toBe(3)
  })

  it('por cálculo, os ajustes automáticos vão como pedido, e o Worker mede a imagem', () => {
    expect(improveRequest(improveDefaults('auto'), photo)).toEqual({ auto: true, factor: 1, tone: true })
    expect(improveRequest(improveDefaults('sharpen'), photo)).toMatchObject({ sharpen: 1, factor: 1 })
  })
})

describe('o que falta para começar', () => {
  it('tudo desligado', () => {
    expect(improveProblem({ ...improveDefaults('sharpen'), method: 'math', sharpen: 0 }, [photo])).toContain('Escolha a nitidez')
    // Os modelos sempre têm o que fazer, e o automático também.
    expect(improveProblem({ ...improveDefaults('sharpen'), sharpen: 0 }, [photo])).toBeUndefined()
    expect(improveProblem({ ...improveDefaults('auto'), method: 'math' }, [photo])).toBeUndefined()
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
    improveFile({ file: new File([new Uint8Array(20)], 'férias 1.jpeg'), image, values: { ...improveDefaults('sharpen'), method: 'math', ...changes }, canEncodeWebp, client, signal: new AbortController().signal, onProgress: () => {} })

  it('tudo numa gravação só, no formato original e na qualidade escolhida', async () => {
    const output = await improved(photo, { denoise: 30, factor: '2' })
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0]?.[0]).toMatchObject({ kind: 'convert', target: 'jpeg', quality: 0.95, improve: { sharpen: 1, denoise: 0.3, factor: 2 } })
    expect(output.name).toBe('férias 1-melhorada.jpg')
  })

  it('foto muito comprimida: a qualidade não é a dela, para o defeito não voltar', async () => {
    await improved({ ...photo, jpegQuality: 35 })
    expect(run.mock.lastCall?.[0]).toMatchObject({ quality: 0.95 })
  })

  it('TIFF sai em PNG; WEBP sem codificador sai em JPG, com o aviso', async () => {
    expect((await improved({ ...photo, format: 'tiff', jpegQuality: undefined })).name).toBe('férias 1-melhorada.png')
    const output = await improved({ ...photo, format: 'webp', jpegQuality: undefined }, {}, false)
    expect(output.name).toBe('férias 1-melhorada.jpg')
    expect(output.note).toContain('não gera WEBP')
  })

  describe('com a inteligência artificial', () => {
    const bitmap = () => ({ close: vi.fn() }) as unknown as ImageBitmap
    const upscalerWith = (upscale: (input: { file: Blob; factor: number }) => Promise<{ image: ImageBitmap; kind?: 'photo' | 'drawing'; stretch?: number }>) =>
      ({ call: vi.fn(async (_name: string, input: { file: Blob; factor: number }) => ({ kind: 'photo', stretch: 1, ...(await upscale(input)) })), dispose: () => {} }) as unknown as TaskSession<UpscaleTasks>
    const withModel = (upscaler: TaskSession<UpscaleTasks>, changes: Partial<ReturnType<typeof improveDefaults>> = {}) =>
      improveFile({ file: new File([new Uint8Array(20)], 'férias 1.jpeg'), image: photo, values: { ...improveDefaults('upscale'), ...changes }, canEncodeWebp: true, client, upscaler, signal: new AbortController().signal, onProgress: () => {} })

    it('o modelo amplia; o Worker de imagens só grava, com a imagem dele e sem o ruído nem o aumento do cálculo', async () => {
      const image = bitmap()
      const upscaler = upscalerWith(async () => ({ image }))
      const output = await withModel(upscaler, { factor: '3', denoise: 50 })
      expect(upscaler.call).toHaveBeenCalledWith('upscale', expect.objectContaining({ factor: 3, autoFactor: false, texture: 'auto', tone: false }), expect.anything())
      const job = run.mock.lastCall?.[0]
      expect(job).toMatchObject({ kind: 'convert', target: 'jpeg', quality: 0.95, source: image })
      expect(job).not.toHaveProperty('improve')
      expect(image.close).toHaveBeenCalled()
      expect(output.name).toBe('férias 1-melhorada.jpg')
    })

    it('diz o tipo reconhecido e se a imagem estava esticada; com o tipo escolhido, só o segundo', async () => {
      const upscaler = upscalerWith(async () => ({ image: bitmap(), kind: 'drawing', stretch: 3 }))
      expect((await withModel(upscaler)).note).toMatch(/^Tipo reconhecido: desenho ou texto\. A imagem estava ampliada/)
      expect((await withModel(upscaler, { kind: 'drawing' })).note).toMatch(/^A imagem estava ampliada/)
      expect(upscaler.call).toHaveBeenLastCalledWith('upscale', expect.objectContaining({ kind: 'drawing' }), expect.anything())
      expect((await withModel(upscalerWith(async () => ({ image: bitmap() })))).note).toBe('Tipo reconhecido: foto.')
    })

    it('a nitidez adicional vem depois do modelo, sem ampliar de novo e sem halo', async () => {
      await withModel(upscalerWith(async () => ({ image: bitmap() })), { factor: '2', extra: 120, sharpen: 80, denoise: 40 })
      expect(run.mock.lastCall?.[0].improve).toEqual({ sharpen: 1.2, radius: 2, denoise: 0, factor: 1, crisp: 0, limited: true })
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
