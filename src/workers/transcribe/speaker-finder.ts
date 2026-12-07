/**
 * Separar quem fala, no Worker: o som entra em blocos e, a cada 10 s com fala, o pyannote diz onde cada voz fala
 * (numeradas só dentro do pedaço) e o WeSpeaker tira a "impressão" de cada voz, do trecho em que ela fala sozinha. No
 * fim, impressões parecidas viram a mesma pessoa (`clusterVoices`, em `core/audio/speakers.ts`). Do áudio, só fica na
 * memória o pedaço atual.
 */
import { SEGMENT_WINDOW_SECONDS, clusterVoices, windowTurns, type LocalTurn, type SpeakerTurn, type VoicePrint } from '../../core/audio/speakers'
import { SPEAKER_EMBEDDING, SPEAKER_SEGMENTATION } from '../../core/audio/speech-models'
import { WHISPER_RATE, type SpeechGuide } from '../../core/audio/transcript'
import type { Transformers } from './engine'

/** Pedaço com menos fala que isto (pelo detector de fala) nem é analisado. */
const MIN_WINDOW_SPEECH = 0.5
/** Voz que fala sozinha menos que isto no pedaço não dá uma impressão confiável. */
const MIN_PRINT_SECONDS = 1

interface FrameScores {
  data: Float32Array
  dims: number[]
}

export interface SpeakerFinder {
  /** Mais som (16 kHz, uma voz), na ordem; `speech` já precisa conhecer esse som. */
  push(samples: Float32Array, speech: SpeechGuide): Promise<void>
  /** Analisa o último pedaço, menor que 10 s, e devolve onde cada pessoa fala. */
  finish(speech: SpeechGuide): Promise<SpeakerTurn[]>
}

export async function createSpeakerFinder({ AutoFeatureExtractor, AutoModel, AutoModelForAudioFrameClassification, AutoProcessor }: Transformers): Promise<SpeakerFinder> {
  const [segmenter, segmentInputs, embedder, embeddingInputs] = await Promise.all([
    AutoModelForAudioFrameClassification.from_pretrained(SPEAKER_SEGMENTATION.id, { dtype: 'q8', device: 'wasm' }),
    AutoProcessor.from_pretrained(SPEAKER_SEGMENTATION.id),
    AutoModel.from_pretrained(SPEAKER_EMBEDDING.id, { dtype: 'q8', device: 'wasm' }),
    AutoFeatureExtractor.from_pretrained(SPEAKER_EMBEDDING.id),
  ])
  const windowLength = SEGMENT_WINDOW_SECONDS * WHISPER_RATE
  const piece = new Float32Array(windowLength)
  let filled = 0
  let offset = 0
  let windowIndex = 0
  const turns: Array<LocalTurn & { key: string }> = []
  const prints: VoicePrint[] = []

  const printOf = async (samples: Float32Array): Promise<Float32Array> => {
    const output = (await embedder(await embeddingInputs(samples))) as Record<string, { data: Float32Array } | undefined>
    const vector = (output.last_hidden_state ?? Object.values(output)[0])?.data
    if (!vector) throw new Error('WeSpeaker sem resposta.')
    return vector
  }

  const analyze = async (samples: Float32Array, speech: SpeechGuide) => {
    const start = offset / WHISPER_RATE
    const index = windowIndex
    windowIndex += 1
    offset += samples.length
    if (speech.speechIn(start, start + samples.length / WHISPER_RATE) < MIN_WINDOW_SPEECH) return
    const { logits } = (await segmenter(await segmentInputs(samples))) as { logits: FrameScores }
    const frames = logits.dims[1] ?? 0
    if (frames === 0) return
    const local = windowTurns(logits.data, frames, samples.length / frames / WHISPER_RATE, start)
    for (const voice of new Set(local.map((turn) => turn.voice))) {
      const key = `${index}:${voice}`
      const alone = local.filter((turn) => turn.voice === voice && turn.alone)
      const seconds = alone.reduce((sum, turn) => sum + turn.end - turn.start, 0)
      for (const turn of local) if (turn.voice === voice) turns.push({ ...turn, key })
      if (seconds < MIN_PRINT_SECONDS) continue
      // Os trechos em que a voz fala sozinha, emendados: a impressão sai de todos eles juntos.
      const audio = new Float32Array(alone.reduce((sum, turn) => sum + Math.round((turn.end - turn.start) * WHISPER_RATE), 0))
      let at = 0
      for (const turn of alone) {
        const from = Math.round((turn.start - start) * WHISPER_RATE)
        const part = samples.subarray(from, from + Math.round((turn.end - turn.start) * WHISPER_RATE))
        audio.set(part, at)
        at += part.length
      }
      prints.push({ key, vector: await printOf(audio.subarray(0, at)), seconds, at: alone[0]?.start ?? start })
    }
  }

  return {
    async push(samples, speech) {
      let at = 0
      while (at < samples.length) {
        const take = Math.min(windowLength - filled, samples.length - at)
        piece.set(samples.subarray(at, at + take), filled)
        filled += take
        at += take
        if (filled < windowLength) break
        filled = 0
        await analyze(piece, speech)
      }
    },
    async finish(speech) {
      // Um resto curto demais não tem frase para separar (e o pyannote precisa de um mínimo de som).
      if (filled >= WHISPER_RATE / 2) await analyze(piece.slice(0, filled), speech)
      filled = 0
      const people = clusterVoices(prints)
      return turns.flatMap(({ start, end, key }) => {
        const speaker = people.get(key)
        return speaker === undefined ? [] : [{ start, end, speaker }]
      })
    },
  }
}
