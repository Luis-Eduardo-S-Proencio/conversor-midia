/** AVIF pelo codificador da AOM em WebAssembly (os navegadores só leem): cerca de 3,5 MB, baixados só quando usados. */
import wasmUrl from '@jsquash/avif/codec/enc/avif_enc.wasm?url'
import { UserError } from '../core/user-error'

interface AvifModule {
  encode: (data: Uint8Array, width: number, height: number, options: Record<string, number | boolean>) => Uint8Array | null
}

let module: Promise<AvifModule> | null = null

async function load(): Promise<AvifModule> {
  const { default: create } = await import('@jsquash/avif/codec/enc/avif_enc.js')
  return (await (create as unknown as (options: object) => Promise<AvifModule>)({ noInitialRun: true, locateFile: () => wasmUrl })) as AvifModule
}

/** O AVIF chega à mesma aparência do JPG com um número de qualidade menor. */
const QUALITY_SCALE = 72
/** De 0 (lento, menor) a 10: este grava uma foto de celular em poucos segundos. */
const SPEED = 8

/** Uma imagem grande demais estouraria a memória do codificador. */
const MAX_PIXELS = 24_000_000

export async function encodeAvif(image: ImageData, quality: number): Promise<Blob> {
  if (image.width * image.height > MAX_PIXELS) throw new UserError('Esta imagem é grande demais para AVIF. Reduza para até 24 megapixels ou escolha WEBP.')
  module ??= load()
  let encoder: AvifModule
  try {
    encoder = await module
  } catch (error) {
    module = null
    if (import.meta.env.DEV) console.error(error)
    throw new UserError('Não foi possível carregar o gerador de AVIF. Confira a internet e tente de novo.')
  }
  const output = encoder.encode(new Uint8Array(image.data.buffer), image.width, image.height, {
    quality: Math.round(Math.min(1, Math.max(0.1, quality)) * QUALITY_SCALE),
    qualityAlpha: -1,
    denoiseLevel: 0,
    tileColsLog2: 1,
    tileRowsLog2: 1,
    speed: SPEED,
    subsample: 1,
    chromaDeltaQ: false,
    sharpness: 0,
    tune: 0,
    enableSharpYUV: false,
    bitDepth: 8,
    lossless: false,
  })
  if (!output) throw new UserError('Não foi possível gerar o AVIF.')
  return new Blob([new Uint8Array(output)], { type: 'image/avif' })
}
