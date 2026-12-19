import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { packsFor, SPEECH_DETECTOR, WHISPER_BASE } from '../../core/audio/speech-models'
import { BACKGROUND_MODEL } from '../../core/image/background-model'
import { UPSCALE_MODEL } from '../../core/image/upscale-model'
import { ALL_MODEL_PACKS } from '../../core/models'
import { ALL_DOWNLOADS, downloadsFor, ENGINES, ORT_WASM_BYTES, ORT_WASM_URL } from './model-store'

const require = createRequire(import.meta.url)
const mib = (packs: Parameters<typeof downloadsFor>[0]) => downloadsFor(packs).reduce((sum, item) => sum + item.bytes, 0) / 1024 / 1024

describe('o que o Transcrever áudio baixa', () => {
  it('o tamanho do motor é o do pacote instalado (a tela promete o tamanho antes de baixar)', () => {
    const wasm = require.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm')
    expect(statSync(wasm).size).toBe(ORT_WASM_BYTES)
    expect(statSync(require.resolve('onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm')).size).toBe(ENGINES.gpu.bytes)
  })

  it('o modelo, o detector de fala e o motor, todos do próprio site', () => {
    const downloads = downloadsFor(packsFor({ precision: 'normal', speakers: false }))
    expect(downloads.map((item) => item.url)).toEqual([
      ...WHISPER_BASE.files.map((file) => `/modelos/${WHISPER_BASE.id}/${file.path}`),
      ...SPEECH_DETECTOR.files.map((file) => `/modelos/${SPEECH_DETECTOR.id}/${file.path}`),
      ORT_WASM_URL,
    ])
    expect(ALL_DOWNLOADS.every((item) => item.url.startsWith('/'))).toBe(true)
    expect(ALL_DOWNLOADS).toHaveLength(ALL_MODEL_PACKS.reduce((sum, pack) => sum + pack.files.length, 0) + 2)
  })

  it('os tamanhos que a tela e a política de privacidade prometem', () => {
    expect(mib(packsFor({ precision: 'normal', speakers: false }))).toBeCloseTo(91.7, 1)
    expect(mib(packsFor({ precision: 'normal', speakers: true })) - mib(packsFor({ precision: 'normal', speakers: false }))).toBeCloseTo(7.8, 1)
    expect(mib(packsFor({ precision: 'high', speakers: false }))).toBeCloseTo(255.9, 1)
    expect(mib(packsFor({ precision: 'high', speakers: true }))).toBeCloseTo(263.8, 1)
  })

  it('o Remover fundo baixa o próprio modelo e o mesmo motor', () => {
    const downloads = downloadsFor([BACKGROUND_MODEL])
    expect(downloads.map((item) => item.url)).toEqual([`/modelos/${BACKGROUND_MODEL.id}/onnx/model_quantized.onnx`, ORT_WASM_URL])
    // Os dois guardados juntos: baixar um não apaga o outro do cache como se fosse de uma versão anterior.
    for (const item of [...downloads, ...downloadsFor(packsFor({ precision: 'high', speakers: true }))]) expect(ALL_DOWNLOADS).toContainEqual(item)
    expect(mib([BACKGROUND_MODEL])).toBeCloseTo(57.4, 1)
  })

  it('o Ampliar com IA na placa de vídeo baixa o motor dela no lugar do comum, e os dois ficam guardados', () => {
    const downloads = downloadsFor([UPSCALE_MODEL], 'gpu')
    expect(downloads.map((item) => item.url)).toEqual([`/modelos/${UPSCALE_MODEL.id}/realesr-general-x4v3.onnx`, ENGINES.gpu.url])
    for (const item of downloads) expect(ALL_DOWNLOADS).toContainEqual(item)
    expect(ENGINES.gpu.url).not.toBe(ORT_WASM_URL)
    expect(downloads.reduce((sum, item) => sum + item.bytes, 0) / 1024 / 1024).toBeCloseTo(30.3, 1)
  })
})
