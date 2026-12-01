import { describe, expect, it, vi } from 'vitest'
import type { InspectedImage } from '../../../core/image/inspect'
import type { ImageWorkerClient } from '../../../workers/image-client'
import type { ConvertJob } from '../../../workers/image-protocol'
import { BatchItemError } from '../shared/batch-process'
import { KEPT_CLEAN_NOTE, KEPT_ORIGINAL_NOTE, compressFile, compressPlan, keepsOriginal } from './compress-file'
import { DEFAULT_COMPRESS, balancedQuality, parseCompressMode, type CompressSettings } from './settings'

const { strip } = vi.hoisted(() => ({ strip: vi.fn(async () => ({ blob: new Blob([new Uint8Array(7)], { type: 'image/jpeg' }), extension: 'jpg', reencoded: false })) }))
vi.mock('../../../workers/image-tools-client', () => ({ runImageTool: strip }))

const image = (format: InspectedImage['format'], changes: Partial<InspectedImage> = {}): InspectedImage => ({
  format,
  width: 100,
  height: 80,
  hasAlpha: false,
  animated: false,
  ...changes,
})

const at = (changes: Partial<CompressSettings>): CompressSettings => ({ ...DEFAULT_COMPRESS, ...changes })
const sites = (changes: Partial<CompressSettings> = {}) => at({ mode: 'sites', ...changes })

/** Worker simulado que devolve um resultado do tamanho pedido e registra a tarefa recebida. */
function fakeClient(outputSize: number) {
  const jobs: ConvertJob[] = []
  const client = {
    run: vi.fn(async (job: ConvertJob) => {
      jobs.push(job)
      return { kind: 'convert', blob: new Blob([new Uint8Array(outputSize)], { type: `image/${job.target}` }), width: 100, height: 80 }
    }),
    dispose: () => {},
  } as unknown as ImageWorkerClient
  return { client, jobs }
}

const original = (name: string, size: number) => new File([new Uint8Array(size)], name)
const signal = new AbortController().signal

describe('modo e qualidade', () => {
  it('o endereço de Otimizar para sites abre o modo dele; o resto, o equilibrado', () => {
    expect(parseCompressMode('sites')).toBe('sites')
    expect(parseCompressMode('outro')).toBe('balanced')
    expect(parseCompressMode(null)).toBe('balanced')
  })

  it('cada nível tem a qualidade dele; "Livre" usa o número escolhido', () => {
    expect(balancedQuality(at({ level: 'light' }))).toBe(85)
    expect(balancedQuality(at({ level: 'strong' }))).toBe(50)
    expect(balancedQuality(at({ level: 'custom', customQuality: 33 }))).toBe(33)
  })
})

describe('compressPlan: equilibrado', () => {
  it('fotos saem em JPG; o resto, em WEBP quando o navegador o gera', () => {
    const target = (format: InspectedImage['format'], hasAlpha = false, webp = true) => compressPlan(image(format, { hasAlpha }), at({}), webp)?.recipe.target
    expect(target('jpeg')).toBe('jpeg')
    expect(target('heic')).toBe('jpeg')
    expect(target('avif')).toBe('jpeg')
    expect(target('avif', true)).toBe('webp')
    for (const format of ['png', 'webp', 'gif', 'bmp', 'tiff'] as const) {
      expect(target(format, true), format).toBe('webp')
      expect(target(format, false, false), format).toBe('jpeg')
    }
  })

  it('sem como reduzir (transparência sem WEBP), não há plano', () => {
    expect(compressPlan(image('png', { hasAlpha: true }), at({}), false)).toBeNull()
  })
})

describe('compressPlan: para sites', () => {
  it('reduz até o maior lado escolhido, sem ampliar as menores', () => {
    expect(compressPlan(image('png', { width: 4000, height: 3000 }), sites(), true)?.recipe).toMatchObject({ target: 'webp', quality: 0.8, resize: { width: 1600, height: 1200 } })
    expect(compressPlan(image('png', { width: 900, height: 2400 }), sites({ side: 1200 }), true)?.recipe.resize).toEqual({ width: 450, height: 1200 })
    expect(compressPlan(image('png', { width: 1600, height: 900 }), sites(), true)?.recipe.resize).toBeUndefined()
    expect(compressPlan(image('png', { width: 9000, height: 900 }), sites({ side: 0 }), true)?.recipe.resize).toBeUndefined()
  })

  it('"Formato original" mantém o que o site grava; o resto vira PNG ou JPG', () => {
    const target = (format: InspectedImage['format'], hasAlpha = false) => compressPlan(image(format, { hasAlpha }), sites({ format: 'same' }), true)?.recipe.target
    expect([target('jpeg'), target('png'), target('webp'), target('heic'), target('tiff'), target('gif'), target('avif', true)]).toEqual(['jpeg', 'png', 'webp', 'jpeg', 'png', 'png', 'png'])
  })

  it('sem WEBP no navegador, sai em JPG ou PNG, com o aviso', () => {
    expect(compressPlan(image('jpeg'), sites(), false)).toMatchObject({ recipe: { target: 'jpeg' }, note: expect.stringContaining('não gera WEBP') })
    expect(compressPlan(image('png', { hasAlpha: true }), sites(), false)?.recipe.target).toBe('png')
  })

  it('foto JPG já muito comprimida não ganha qualidade que não tem, mas reduzida não sai pior que 60%', () => {
    expect(compressPlan(image('jpeg', { jpegQuality: 70 }), sites(), true)?.recipe.quality).toBe(0.7)
    expect(compressPlan(image('jpeg', { jpegQuality: 30 }), sites(), true)?.recipe.quality).toBe(0.6)
    expect(compressPlan(image('jpeg', { jpegQuality: 95 }), sites(), true)?.recipe.quality).toBe(0.8)
  })

  it('a original só vale no mesmo formato e tamanho, e o AVIF não tem como ser só limpo', () => {
    const keep = (from: InspectedImage, settings: CompressSettings) => compressPlan(from, settings, true)?.keep
    expect(keep(image('webp'), sites())).toBe('clean')
    expect(keep(image('jpeg'), sites())).toBeUndefined()
    expect(keep(image('webp', { width: 4000 }), sites())).toBeUndefined()
    expect(keep(image('avif'), sites({ format: 'avif' }))).toBeUndefined()
    expect(keep(image('jpeg'), at({}))).toBe('as-is')
  })

  it('keepsOriginal: igual ou maior não vale a pena', () => {
    const plan = { recipe: { target: 'jpeg', quality: 0.8, background: '#ffffff' }, keep: 'as-is' } as const
    expect(keepsOriginal(plan, 1000, 999)).toBe(false)
    expect(keepsOriginal(plan, 1000, 1000)).toBe(true)
    expect(keepsOriginal({ recipe: plan.recipe }, 1000, 5000)).toBe(false)
  })
})

describe('compressFile', () => {
  it('JPG: recodifica em JPG com a qualidade do nível e entrega a versão menor', async () => {
    const { client, jobs } = fakeClient(400)
    const output = await compressFile({ file: original('praia.jpg', 1000), image: image('jpeg'), settings: at({}), canEncodeWebp: true, client, signal })

    expect(jobs[0]).toMatchObject({ kind: 'convert', target: 'jpeg', quality: 0.7 })
    expect(output.name).toBe('praia.jpg')
    expect(output.note).toBeUndefined()
    expect(output.blob.size).toBe(400)
  })

  it('PNG vira WEBP quando o navegador gera WEBP', async () => {
    const { client, jobs } = fakeClient(300)
    const output = await compressFile({ file: original('tela.png', 1000), image: image('png', { hasAlpha: true }), settings: at({}), canEncodeWebp: true, client, signal })
    expect(jobs[0]?.target).toBe('webp')
    expect(output.name).toBe('tela.webp')
  })

  it('se a versão reduzida ficar maior ou igual, mantém o original intacto e avisa', async () => {
    const file = new File([Uint8Array.from({ length: 1000 }, (_, index) => index % 251)], 'baixa.JPEG')
    const { client } = fakeClient(1000)
    const output = await compressFile({ file, image: image('jpeg'), settings: at({ level: 'light' }), canEncodeWebp: true, client, signal })

    expect(new Uint8Array(await output.blob.arrayBuffer())).toEqual(new Uint8Array(await file.arrayBuffer()))
    expect(output.name).toBe('baixa.jpg')
    expect(output.note).toBe(KEPT_ORIGINAL_NOTE)
  })

  it('a original mantida sai com o tipo e a extensão do formato real, não com os informados', async () => {
    // JPG renomeado para .png: o sistema informa image/png pela extensão.
    const file = new File([new Uint8Array(1000)], 'renomeada.png', { type: 'image/png' })
    const { client } = fakeClient(1000)
    const output = await compressFile({ file, image: image('jpeg'), settings: at({}), canEncodeWebp: true, client, signal })
    expect(output.name).toBe('renomeada.jpg')
    expect(output.blob.type).toBe('image/jpeg')
  })

  it('HEIC que já é menor que o JPG continua HEIC, e não uma conversão dele', async () => {
    const file = new File([Uint8Array.from({ length: 500 }, (_, index) => index % 251)], 'IMG_1.HEIC')
    const { client } = fakeClient(900)
    const output = await compressFile({ file, image: image('heic'), settings: at({}), canEncodeWebp: true, client, signal })
    expect(output.name).toBe('IMG_1.heic')
    expect(output.blob.type).toBe('image/heic')
    expect(new Uint8Array(await output.blob.arrayBuffer())).toEqual(new Uint8Array(await file.arrayBuffer()))
    expect(output.note).toBe(KEPT_ORIGINAL_NOTE)
  })

  it('para sites: nome próprio e, sem ganho no mesmo formato, a original limpa dos metadados', async () => {
    const smaller = fakeClient(300)
    const output = await compressFile({ file: original('loja.png', 1000), image: image('png', { width: 4000, height: 3000 }), settings: sites(), canEncodeWebp: true, client: smaller.client, signal })
    expect(output.name).toBe('loja-web.webp')
    expect(smaller.jobs[0]).toMatchObject({ target: 'webp', resize: { width: 1600, height: 1200 } })
    expect(strip).not.toHaveBeenCalled()

    const kept = await compressFile({ file: original('capa.jpg', 1000), image: image('jpeg'), settings: sites({ format: 'same' }), canEncodeWebp: true, client: fakeClient(1200).client, signal })
    expect(strip).toHaveBeenCalledOnce()
    expect(kept.name).toBe('capa-web.jpg')
    expect(kept.blob.size).toBe(7)
    expect(kept.note).toBe(KEPT_CLEAN_NOTE)
  })

  it('para sites: outro formato sai como foi pedido, mesmo sem ganho', async () => {
    const output = await compressFile({ file: original('capa.jpg', 1000), image: image('jpeg'), settings: sites(), canEncodeWebp: true, client: fakeClient(1200).client, signal })
    expect(output.name).toBe('capa-web.webp')
    expect(output.blob.size).toBe(1200)
  })

  it('sem WEBP no navegador: imagem transparente é recusada com explicação, sem processar', async () => {
    const { client } = fakeClient(300)
    await expect(
      compressFile({ file: original('logo.png', 1000), image: image('png', { hasAlpha: true }), settings: at({}), canEncodeWebp: false, client, signal }),
    ).rejects.toBeInstanceOf(BatchItemError)
    expect(client.run).not.toHaveBeenCalled()
  })
})
