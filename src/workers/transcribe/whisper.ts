/**
 * O Whisper no Worker, sem a "pipeline" pronta do Transformers.js, por dois motivos: ela não descobre o idioma (sem
 * idioma, escreve em inglês) e não aceita a lista de palavras (o "prompt" do Whisper). Aqui os dois são feitos como o
 * Whisper original: o idioma é a marca de idioma mais provável logo depois do começo; a lista entra antes do começo,
 * depois da marca `<|startofprev|>`, como se fosse o texto ouvido antes, e não sai no resultado.
 */
import type { WhisperTokenizer } from '@huggingface/transformers'
import { WHISPER_RATE, isStuck, type WindowChunk } from '../../core/audio/transcript'
import type { ModelPack } from '../../core/models'
import type { Transformers } from './engine'

/** O que o Whisper lembra de texto anterior: no máximo metade das 448 posições do decodificador, menos uma. */
const MAX_PROMPT_TOKENS = 223

/** Na segunda escuta, nenhuma sequência deste tamanho se repete: é o que tira o modelo do laço. */
const NO_REPEAT = 3

interface WhisperConfig {
  decoder_start_token_id: number
  lang_to_id: Record<string, number>
  task_to_id: Record<string, number>
}

interface DecodedChunk {
  timestamp: [number | null, number | null]
  text: string
}

export interface HearOptions {
  /** O código do idioma ("pt"). */
  language: string
  /** Nomes e palavras difíceis que podem aparecer (texto livre). */
  words: string
  /** O modelo começou uma frase neste segundo da janela. */
  onTime: (seconds: number) => void
}

export interface Whisper {
  /** O idioma mais provável da janela (código do Whisper, como "pt"). */
  detectLanguage(samples: Float32Array): Promise<string>
  /** Os trechos da janela (até 30 s), em segundos dentro dela. */
  hear(samples: Float32Array, options: HearOptions): Promise<WindowChunk[]>
}

export async function loadWhisper(transformers: Transformers, pack: ModelPack): Promise<Whisper> {
  const { AutoProcessor, AutoTokenizer, Tensor, WhisperForConditionalGeneration, WhisperTextStreamer } = transformers
  const [model, processor, tokenizer] = await Promise.all([
    WhisperForConditionalGeneration.from_pretrained(pack.id, { dtype: 'q8', device: 'wasm' }),
    AutoProcessor.from_pretrained(pack.id),
    AutoTokenizer.from_pretrained(pack.id) as Promise<WhisperTokenizer>,
  ])
  const config = model.generation_config as unknown as WhisperConfig
  const features = processor.feature_extractor?.config as { hop_length: number; chunk_length: number } | undefined
  if (!features) throw new Error('Whisper sem o extrator de características.')
  const { hop_length: hop, chunk_length: chunkSeconds } = features
  const timePrecision = chunkSeconds / (model.config as unknown as { max_source_positions: number }).max_source_positions
  const startOfPrevious = Number(tokenizer.convert_tokens_to_ids('<|startofprev|>'))
  const transcribeTask = config.task_to_id.transcribe
  if (transcribeTask === undefined || !Number.isFinite(startOfPrevious)) throw new Error('Whisper sem as marcas esperadas.')

  const featuresOf = async (samples: Float32Array) => ((await processor(samples)) as { input_features: InstanceType<typeof Tensor> }).input_features

  return {
    async detectLanguage(samples) {
      const start = new Tensor('int64', BigInt64Array.from([BigInt(config.decoder_start_token_id)]), [1, 1])
      const { logits } = (await model({ input_features: await featuresOf(samples), decoder_input_ids: start })) as { logits: { data: Float32Array; dims: number[] } }
      const vocabulary = logits.dims.at(-1) ?? 0
      const last = logits.data.subarray(logits.data.length - vocabulary)
      let best = 'en'
      let bestScore = -Infinity
      for (const [token, id] of Object.entries(config.lang_to_id)) {
        const score = last[id] ?? -Infinity
        if (score > bestScore) [best, bestScore] = [token.slice(2, -2), score]
      }
      return best
    },

    async hear(samples, { language, words, onTime }) {
      const languageToken = config.lang_to_id[`<|${language}|>`]
      if (languageToken === undefined) throw new Error(`Idioma desconhecido: ${language}`)
      const hint = words.trim() === '' ? [] : tokenizer.encode(` ${words.trim()}`, { add_special_tokens: false }).slice(-MAX_PROMPT_TOKENS)
      const prefix = [...(hint.length > 0 ? [startOfPrevious, ...hint] : []), config.decoder_start_token_id, languageToken, transcribeTask]
      // O modelo marca o começo de cada frase enquanto escreve: o progresso anda dentro da janela, não só no fim dela.
      const newStreamer = () => new WhisperTextStreamer(tokenizer, { skip_prompt: true, callback_function: () => {}, on_chunk_start: onTime, time_precision: timePrecision })
      const inputs = await featuresOf(samples)
      const listen = async (extra: object = {}): Promise<WindowChunk[]> => {
        const output = (await model.generate({
          inputs,
          decoder_input_ids: prefix,
          return_timestamps: true,
          num_frames: Math.floor(samples.length / hop),
          streamer: newStreamer(),
          ...extra,
        } as never)) as { tolist: () => Array<Array<bigint | number>> }
        // A saída começa pelo que entrou (a lista e as marcas de começo); só o que vem depois foi ouvido.
        const tokens = (output.tolist()[0] ?? []).map(Number).slice(prefix.length)
        const [, decoded] = tokenizer._decode_asr([{ tokens: tokens.map(BigInt), stride: [samples.length / WHISPER_RATE, 0, 0] }], { time_precision: timePrecision, return_timestamps: true, force_full_sequences: false }) as [string, { chunks?: DecodedChunk[] }]
        return (decoded.chunks ?? []).map((chunk) => ({ start: chunk.timestamp[0], end: chunk.timestamp[1], text: chunk.text }))
      }
      const heard = await listen()
      // Voz fraca ou com chiado prende o modelo numa repetição, e o resto da janela se perde: ele ouve de novo, sem poder
      // repetir. Medido com fala real (FLEURS pt_br) longe do microfone: de 97% para 30% das palavras erradas.
      return isStuck(heard.map(({ text }) => text).join(' ')) ? listen({ no_repeat_ngram_size: NO_REPEAT }) : heard
    },
  }
}
