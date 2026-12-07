import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { MODEL_PACKS, packsFor, SPEECH_DETECTOR, WHISPER_BASE } from '../../core/audio/speech-models'
import { ALL_DOWNLOADS, downloadsFor, ORT_WASM_BYTES, ORT_WASM_URL } from './model-store'

const require = createRequire(import.meta.url)
const mib = (packs: Parameters<typeof downloadsFor>[0]) => downloadsFor(packs).reduce((sum, item) => sum + item.bytes, 0) / 1024 / 1024

describe('o que o Transcrever áudio baixa', () => {
  it('o tamanho do motor é o do pacote instalado (a tela promete o tamanho antes de baixar)', () => {
    const wasm = require.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm')
    expect(statSync(wasm).size).toBe(ORT_WASM_BYTES)
  })

  it('o modelo, o detector de fala e o motor, todos do próprio site', () => {
    const downloads = downloadsFor(packsFor({ precision: 'normal', speakers: false }))
    expect(downloads.map((item) => item.url)).toEqual([
      ...WHISPER_BASE.files.map((file) => `/modelos/${WHISPER_BASE.id}/${file.path}`),
      ...SPEECH_DETECTOR.files.map((file) => `/modelos/${SPEECH_DETECTOR.id}/${file.path}`),
      ORT_WASM_URL,
    ])
    expect(ALL_DOWNLOADS.every((item) => item.url.startsWith('/'))).toBe(true)
    expect(ALL_DOWNLOADS).toHaveLength(MODEL_PACKS.reduce((sum, pack) => sum + pack.files.length, 0) + 1)
  })

  it('os tamanhos que a tela e a política de privacidade prometem', () => {
    expect(mib(packsFor({ precision: 'normal', speakers: false }))).toBeCloseTo(91.7, 1)
    expect(mib(packsFor({ precision: 'normal', speakers: true })) - mib(packsFor({ precision: 'normal', speakers: false }))).toBeCloseTo(7.8, 1)
    expect(mib(packsFor({ precision: 'high', speakers: false }))).toBeCloseTo(255.9, 1)
    expect(mib(packsFor({ precision: 'high', speakers: true }))).toBeCloseTo(263.8, 1)
  })
})
