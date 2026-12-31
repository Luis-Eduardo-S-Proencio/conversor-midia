import { SPEAKER_EMBEDDING, SPEAKER_SEGMENTATION, SPEECH_DETECTOR, WHISPER_BASE, WHISPER_SMALL, packsFor, type TranscribePrecision } from '../../core/audio/speech-models'
import type { ModelPack } from '../../core/models'
import { formatSrt, formatVtt, speakerCount, subtitleCues, transcriptText } from '../../core/audio/transcript-files'
import { LANGUAGES, MAX_WORDS_LENGTH, type TranscribeLanguage } from '../../core/audio/transcript'
import { formatBytes } from '../../core/format'
import { UserError } from '../../core/user-error'
import { formatTime } from '../../core/video/time'
import { runTranscribe } from '../../workers/transcribe-client'
import { bytesToDownload, downloadsFor, packsToDownload } from '../../workers/models/model-store'
import type { ConfirmRequest, RunResult, ToolDefinition } from '../kit/types'
import { audioInput, incompleteWarning, inspectAudio, mediaBase, type AudioInfo } from './common'

/*
 * Transcrever áudio: o Whisper roda no próprio aparelho (Worker com o Transformers.js) e devolve o texto, a legenda em
 * SRT (a que o Editar vídeo abre) e em VTT. Um detector de fala deixa de fora a música e o barulho; se a pessoa pedir,
 * dois modelos de voz separam quem fala. Os modelos vêm do próprio site, só depois de a pessoa confirmar o tamanho, e
 * ficam guardados. O áudio nunca sai do aparelho.
 */

interface TranscribeOptions {
  language: TranscribeLanguage
  precision: TranscribePrecision
  speakers: boolean
  words: string
}

/** Tela de toque (celular e tablet), ou computador com pouca memória: a precisão alta não cabe com folga. */
const LIGHT_DEVICE = matchMedia('(pointer: coarse)').matches || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 8

const DOWNLOAD_STAGE = 'Baixando os modelos'
const TRANSCRIBE_STAGE = 'Transcrevendo'

/** A marca de UTF-8 no começo do SRT: com ela, os players antigos não trocam os acentos. */
const BOM = String.fromCharCode(0xfeff)

/** O tamanho de tudo o que estas opções usam, com o motor. */
const totalBytes = (packs: readonly ModelPack[]) => downloadsFor(packs).reduce((sum, item) => sum + item.bytes, 0)
const NORMAL_BYTES = totalBytes(packsFor({ precision: 'normal', speakers: false }))
const SPEAKERS_BYTES = totalBytes(packsFor({ precision: 'normal', speakers: true })) - NORMAL_BYTES
const HIGH_BYTES = totalBytes(packsFor({ precision: 'high', speakers: false }))

/** Medido em 07/12/2026 no Chromium do computador (ver CLAUDE.md, Transcrever áudio): o maior uso da aba em cada precisão. */
const NORMAL_MEMORY = 'cerca de 800 MB'
const HIGH_MEMORY = 'cerca de 1,4 GB'
/** Normal: cerca de 0,3 da duração da gravação no computador; alta: cerca de 0,9. */
const HIGH_SLOWER = 'três vezes'

const choiceOf = ({ precision, speakers }: TranscribeOptions) => ({ precision, speakers })

/** Como a pergunta chama cada modelo. */
const PACK_NAMES = new Map<ModelPack, string>([
  [WHISPER_BASE, 'o modelo que reconhece a fala'],
  [WHISPER_SMALL, 'o modelo de alta precisão'],
  [SPEECH_DETECTOR, 'o detector de fala'],
  [SPEAKER_SEGMENTATION, 'os modelos que separam quem fala'],
  [SPEAKER_EMBEDDING, 'os modelos que separam quem fala'],
])

function listOf(names: readonly string[]): string {
  const unique = [...new Set(names)]
  return unique.length < 2 ? (unique[0] ?? '') : `${unique.slice(0, -1).join(', ')} e ${unique.at(-1)}`
}

/** Antes do primeiro uso (ou de uma opção que pede outro modelo), diz o que vai ser baixado e o tamanho, e pede confirmação. */
async function confirmDownload(options: TranscribeOptions): Promise<ConfirmRequest | null> {
  const packs = packsFor(choiceOf(options))
  let missing = { bytes: totalBytes(packs), stored: false }
  let what: readonly ModelPack[] = packs
  try {
    ;[missing, what] = await Promise.all([bytesToDownload(packs), packsToDownload(packs)])
  } catch (error) {
    // Sem saber o que está guardado, pergunta como se faltasse tudo.
    if (import.meta.env.DEV) console.warn(error)
  }
  if (missing.bytes === 0) return null
  const size = formatBytes(missing.bytes)
  const names = what.flatMap((pack) => PACK_NAMES.get(pack) ?? [])
  const need =
    names.length === 0
      ? `Uma parte do motor de transcrição foi atualizada e precisa ser baixada novamente: ${size}.`
      : `Para transcrever, este navegador precisa baixar uma vez ${listOf(names)}: ${size}.${missing.bytes > 20_000_000 ? ' Prefira uma rede Wi-Fi.' : ''}`
  const kept = missing.stored ? 'Tudo fica guardado no aparelho e não precisará ser baixado novamente.' : 'Este navegador não permite guardar os modelos (talvez seja uma janela anônima): eles serão baixados novamente a cada transcrição.'
  return { title: 'Baixar os modelos de transcrição?', description: `${need} ${kept} Seu áudio não é enviado: todo o processamento ocorre no aparelho.`, confirmLabel: 'Baixar e transcrever', cancelLabel: 'Agora não' }
}

function caveat({ precision, speakers }: TranscribeOptions): string {
  const high = precision === 'high'
  const size = formatBytes(high ? HIGH_BYTES : NORMAL_BYTES)
  return [
    `Na primeira vez, os modelos de transcrição (${size}${speakers ? `, mais ${formatBytes(SPEAKERS_BYTES)} para separar quem fala` : ''}) são baixados e ficam guardados no aparelho.`,
    high
      ? `Requer ${HIGH_MEMORY} de memória livre e, mesmo no computador, pode levar quase a duração da própria gravação (no celular, bem mais).`
      : `Requer ${NORMAL_MEMORY} de memória livre e, no celular, pode levar mais tempo que a duração da gravação.`,
    'Música e ruídos são ignorados.',
    'Revise o texto: nenhum reconhecimento de fala é perfeito.',
    'Transcreva a fala de outras pessoas apenas com o consentimento delas.',
  ].join(' ')
}

const countWords = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length

const counted = (count: number, one: string, many: string) => `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`

/** "pt" → "Português", no idioma da interface. */
function languageName(code: string): string {
  try {
    const name = new Intl.DisplayNames(['pt-BR'], { type: 'language' }).of(code) ?? code
    return name.charAt(0).toLocaleUpperCase('pt-BR') + name.slice(1)
  } catch {
    return code
  }
}

export const transcribe: ToolDefinition<TranscribeOptions, AudioInfo> = {
  id: 'audio-transcribe',
  input: audioInput(1),
  inspect: inspectAudio,
  warning: incompleteWarning,
  // No computador, a alta: em falas reais, erra pouco mais da metade das palavras que a normal erra. No celular, a
  // memória dela (1,4 GB) derrubaria a página em muitos aparelhos: fica à escolha da pessoa.
  defaults: { language: 'pt', precision: LIGHT_DEVICE ? 'normal' : 'high', speakers: false, words: '' },
  fields: [
    {
      type: 'select',
      key: 'language',
      label: 'Idioma da fala',
      options: LANGUAGES.map(({ value, label }) => ({ value, label })),
      hint: ({ language }) => (language === 'auto' ? 'O idioma é identificado pela primeira fala e aplicado à gravação inteira.' : undefined),
    },
    {
      type: 'segmented',
      key: 'precision',
      label: 'Precisão',
      columns: 2,
      options: [
        { value: 'normal', label: 'Normal' },
        { value: 'high', label: 'Alta' },
      ],
      hint: ({ precision }) =>
        precision === 'high'
          ? `Erra bem menos palavras, principalmente em gravações difíceis, mas leva cerca de ${HIGH_SLOWER} mais tempo, usa mais memória e exige um modelo maior (${formatBytes(HIGH_BYTES)} no total).`
          : `Mais rápida e leve, para falas claras e próximas do microfone. Para gravações difíceis, use a Alta${LIGHT_DEVICE ? ', se o aparelho tiver memória para ela' : ''}.`,
    },
    {
      type: 'toggle',
      key: 'speakers',
      label: 'Separar quem fala',
      hint: 'Identifica “Pessoa 1”, “Pessoa 2”… no texto e nas legendas. Funciona melhor quando uma pessoa fala de cada vez e deixa a transcrição um pouco mais lenta.',
    },
    {
      type: 'text',
      key: 'words',
      label: 'Nomes e palavras difíceis (opcional)',
      placeholder: 'Ex.: Kwiatkowski, Guarapuava',
      maxLength: MAX_WORDS_LENGTH,
      hint: 'Nomes de pessoas, lugares ou termos técnicos mencionados na fala, separados por vírgula. Ajuda a transcrevê-los corretamente, mas não garante.',
    },
  ],
  caveat,
  confirm: confirmDownload,
  action: 'Transcrever',
  busyLabel: TRANSCRIBE_STAGE,
  doneLabel: 'Transcrição pronta',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const [item] = files
    if (!item) throw new UserError('Escolha um áudio.')
    const choice = choiceOf(options)
    const { bytes } = await bytesToDownload(packsFor(choice))
    if (bytes > 0) {
      onProgress(0, DOWNLOAD_STAGE)
      await runTranscribe('prepareModel', choice, { signal, onProgress: (value) => onProgress(value, DOWNLOAD_STAGE) })
    }
    onProgress(0, TRANSCRIBE_STAGE)
    const { segments, duration, language } = await runTranscribe(
      'transcribe',
      { file: item.file, language: options.language, words: options.words, ...choice },
      { signal, onProgress: (value) => onProgress(value, TRANSCRIBE_STAGE) },
    )
    const text = transcriptText(segments)
    const cues = subtitleCues(segments)
    const base = mediaBase(item.file, 'audio')
    return {
      files: [
        { name: `${base}.txt`, blob: new Blob([`${text}\n`], { type: 'text/plain;charset=utf-8' }) },
        { name: `${base}.srt`, blob: new Blob([BOM + formatSrt(cues)], { type: 'application/x-subrip;charset=utf-8' }) },
        { name: `${base}.vtt`, blob: new Blob([formatVtt(cues)], { type: 'text/vtt;charset=utf-8' }) },
      ],
      text,
      details: [
        { label: 'Duração', value: formatTime(duration) },
        { label: 'Palavras', value: counted(countWords(text), 'palavra', 'palavras') },
        { label: 'Legendas', value: counted(cues.length, 'legenda', 'legendas') },
        ...(options.language === 'auto' ? [{ label: 'Idioma detectado', value: languageName(language) }] : []),
        ...(options.speakers ? [{ label: 'Pessoas', value: counted(speakerCount(segments), 'pessoa', 'pessoas') }] : []),
      ],
      zipName: `${base}-transcricao.zip`,
    }
  },
}
