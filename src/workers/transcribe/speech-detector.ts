/**
 * O detector de fala (Silero VAD) no Worker: o som entra em blocos, conforme é lido, e cada 32 ms vira uma chance de
 * ser voz na linha do tempo (`SpeechTimeline`). O modelo não tem as configurações que o Transformers.js espera, então
 * roda direto no ONNX Runtime (o mesmo motor, já configurado por `loadEngine`).
 */
import { SpeechTimeline, VAD_CONTEXT, VAD_FRAME, VAD_RATE } from '../../core/audio/speech-activity'
import { SPEECH_DETECTOR } from '../../core/audio/speech-models'
import { modelFileUrl } from '../../core/models'
import { readModelFile } from '../models/model-store'

/** O estado da rede do Silero v5: 2 × 1 × 128. */
const STATE_SIZE = 2 * 128

export interface SpeechDetector {
  timeline: SpeechTimeline
  /** Analisa mais som (16 kHz, uma voz), na ordem. */
  push(samples: Float32Array): Promise<void>
  /** Analisa o que sobrou, completando o último pedaço com silêncio. */
  finish(): Promise<void>
  release(): Promise<void>
}

export async function createSpeechDetector(): Promise<SpeechDetector> {
  const [file] = SPEECH_DETECTOR.files
  if (!file) throw new Error('Detector de fala sem arquivo.')
  const ort = await import('onnxruntime-web/wasm')
  const bytes = await readModelFile({ url: modelFileUrl(SPEECH_DETECTOR, file.path), bytes: file.bytes })
  const session = await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'] })
  const timeline = new SpeechTimeline()
  const rate = new ort.Tensor('int64', BigInt64Array.from([BigInt(VAD_RATE)]), [])
  const input = new Float32Array(VAD_CONTEXT + VAD_FRAME)
  let state = new ort.Tensor('float32', new Float32Array(STATE_SIZE), [2, 1, 128])
  /** Amostras que ainda não completam um pedaço de 512. */
  const pending = new Float32Array(VAD_FRAME)
  let filled = 0

  const runFrame = async () => {
    const outputs = await session.run({ input: new ort.Tensor('float32', input.slice(), [1, input.length]), state, sr: rate })
    const chance = outputs.output?.data[0]
    const next = outputs.stateN
    if (typeof chance !== 'number' || !next) throw new Error('Detector de fala sem resposta.')
    state = next as typeof state
    timeline.push(chance)
    // O fim deste pedaço é o contexto do seguinte.
    input.copyWithin(0, input.length - VAD_CONTEXT)
  }

  return {
    timeline,
    async push(samples) {
      let at = 0
      while (at < samples.length) {
        const take = Math.min(VAD_FRAME - filled, samples.length - at)
        pending.set(samples.subarray(at, at + take), filled)
        filled += take
        at += take
        if (filled < VAD_FRAME) break
        input.set(pending, VAD_CONTEXT)
        filled = 0
        await runFrame()
      }
    },
    async finish() {
      if (filled === 0) return
      pending.fill(0, filled)
      input.set(pending, VAD_CONTEXT)
      filled = 0
      await runFrame()
    },
    release: () => session.release(),
  }
}
