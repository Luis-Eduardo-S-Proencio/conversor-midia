/**
 * Transcrever áudio no Worker. O som é lido uma vez, em blocos a 16 kHz numa voz só; cada bloco passa primeiro pelo
 * detector de fala (e, se a pessoa pediu, pela separação de quem fala) e depois pelo Whisper, que ouve 30 s por vez
 * (`transcribeWindows` decide as janelas, as emendas, o que pular e o que descartar). Tudo é lido do próprio site.
 */
import { assignSpeakers } from '../../core/audio/speakers'
import { packsFor, type TranscribePrecision } from '../../core/audio/speech-models'
import { MAX_TRANSCRIBE_SECONDS, WHISPER_RATE, transcribeWindows, whisperLanguage, wordsHint, type Segment, type TranscribeLanguage } from '../../core/audio/transcript'
import { UserError } from '../../core/user-error'
import { openAudio, readPcm } from '../media/pcm'
import type { TaskContext } from '../rpc-host'
import { loadEngine } from './engine'
import { downloadModels } from '../models/model-store'
import { createSpeakerFinder, type SpeakerFinder } from './speaker-finder'
import { createSpeechDetector, type SpeechDetector } from './speech-detector'
import { loadWhisper } from './whisper'

export interface ModelChoice {
  precision: TranscribePrecision
  /** Separar quem fala. */
  speakers: boolean
}

export interface TranscribeInput extends ModelChoice {
  file: File
  language: TranscribeLanguage
  /** Nomes e palavras difíceis que podem aparecer na fala. */
  words: string
}

export interface TranscribeOutput {
  segments: Segment[]
  /** Duração do som, em segundos. */
  duration: number
  /** O idioma da transcrição (código do Whisper, como "pt"): o escolhido ou o descoberto. */
  language: string
}

const TOO_LONG = `A transcrição aceita gravações de até ${MAX_TRANSCRIBE_SECONDS / 3600} horas. Corte o áudio em partes (no Editar áudio) e transcreva uma de cada vez.`
const NO_SPEECH = 'Não foi encontrada fala nesta gravação.'

/** Conferido também aqui: a escolha vem de fora do Worker. */
const modelChoice = (input: ModelChoice): ModelChoice => ({ precision: input.precision === 'high' ? 'high' : 'normal', speakers: input.speakers === true })

/** Baixa e guarda o que falta dos modelos escolhidos e do motor (a pessoa já confirmou o tamanho). */
export async function prepareModel(input: ModelChoice, { progress }: TaskContext): Promise<void> {
  await downloadModels(packsFor(modelChoice(input)), progress)
}

/** Cada bloco de som passa pelo detector de fala (e pela separação de quem fala) antes de seguir para o Whisper. */
async function* analyzed(blocks: AsyncIterable<Float32Array[]>, detector: SpeechDetector, finder: SpeakerFinder | null): AsyncGenerator<Float32Array> {
  for await (const [mono] of blocks) {
    if (!mono) continue
    await detector.push(mono)
    await finder?.push(mono, detector.timeline)
    yield mono
  }
  await detector.finish()
}

export async function transcribe(input: TranscribeInput, { progress }: TaskContext): Promise<TranscribeOutput> {
  const choice = modelChoice(input)
  const words = wordsHint(input.words)
  const opened = await openAudio(input.file)
  let detector: SpeechDetector | null = null
  try {
    const { duration, track } = opened
    if (duration > MAX_TRANSCRIBE_SECONDS) throw new UserError(TOO_LONG)
    const transformers = await loadEngine()
    const [whisperPack] = packsFor(choice)
    if (!whisperPack) throw new Error('Sem modelo de transcrição.')
    const [whisper, speechDetector, finder] = await Promise.all([loadWhisper(transformers, whisperPack), createSpeechDetector(), choice.speakers ? createSpeakerFinder(transformers) : null])
    detector = speechDetector
    let language = whisperLanguage(input.language)
    let done = 0
    const advance = (seconds: number) => {
      done = Math.max(done, Math.min(1, seconds / duration))
      progress(done)
    }
    let segments = await transcribeWindows(analyzed(readPcm(track, { rate: WHISPER_RATE, channels: 1 }), speechDetector, finder), {
      speech: speechDetector.timeline,
      onAdvance: advance,
      async hear(samples, start) {
        // "Detectar sozinho": o idioma vem da primeira janela com fala e vale para a gravação inteira.
        language ??= await whisper.detectLanguage(samples)
        return whisper.hear(samples, { language, words, onTime: (time) => advance(start + time) })
      },
    })
    if (segments.length === 0 || language === null) throw new UserError(NO_SPEECH)
    if (finder) {
      const turns = await finder.finish(speechDetector.timeline)
      // Sem nenhuma voz que desse para reconhecer, quem fala é uma pessoa só.
      segments = turns.length > 0 ? assignSpeakers(segments, turns) : segments.map((segment) => ({ ...segment, speaker: 1 }))
    }
    return { segments, duration, language }
  } finally {
    await detector?.release().catch((error: unknown) => {
      if (import.meta.env.DEV) console.warn(error)
    })
    opened.input.dispose()
  }
}
