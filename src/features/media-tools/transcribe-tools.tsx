import { SPEAKER_EMBEDDING, SPEAKER_SEGMENTATION, SPEECH_DETECTOR, WHISPER_BASE, WHISPER_SMALL, packsFor, type ModelPack, type TranscribePrecision } from '../../core/audio/speech-models'
import { formatSrt, formatVtt, speakerCount, subtitleCues, transcriptText } from '../../core/audio/transcript-files'
import { LANGUAGES, MAX_TRANSCRIBE_SECONDS, MAX_WORDS_LENGTH, type TranscribeLanguage } from '../../core/audio/transcript'
import { formatBytes } from '../../core/format'
import { UserError } from '../../core/user-error'
import { formatTime } from '../../core/video/time'
import { runTranscribe } from '../../workers/transcribe-client'
import { bytesToDownload, downloadsFor, packsToDownload } from '../../workers/transcribe/model-store'
import type { ConfirmRequest, RunResult, ToolDefinition } from '../kit/types'
import { audioInput, inspectAudio, mediaBase, type AudioInfo } from './common'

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

const HOURS = MAX_TRANSCRIBE_SECONDS / 3600
const TOO_LONG = `A transcrição aceita gravações de até ${HOURS} horas. Corte o áudio em partes (no Editar áudio) e transcreva uma de cada vez.`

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

async function inspect(file: File, kind: unknown, signal: AbortSignal) {
  const inspected = await inspectAudio(file, kind, signal)
  if (inspected.info.duration > MAX_TRANSCRIBE_SECONDS) throw new UserError(TOO_LONG)
  return inspected
}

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
      ? `Uma parte do motor de transcrição foi atualizada e precisa ser baixada de novo: ${size}.`
      : `Para transcrever, este navegador precisa baixar uma vez ${listOf(names)}: ${size}.${missing.bytes > 20_000_000 ? ' Prefira uma rede Wi-Fi.' : ''}`
  const kept = missing.stored ? 'Fica tudo guardado no aparelho, e as próximas transcrições funcionam até sem internet.' : 'Este navegador não deixa guardar os modelos (pode ser uma janela anônima): eles serão baixados de novo a cada transcrição.'
  return { title: 'Baixar os modelos de transcrição?', description: `${need} ${kept} O seu áudio não é enviado: tudo acontece no aparelho.`, confirmLabel: 'Baixar e transcrever', cancelLabel: 'Agora não' }
}

function caveat({ precision, speakers }: TranscribeOptions): string {
  const high = precision === 'high'
  const size = formatBytes(high ? HIGH_BYTES : NORMAL_BYTES)
  return [
    `Até ${HOURS} horas por gravação.`,
    `Na primeira vez, os modelos de transcrição (${size}${speakers ? `, mais ${formatBytes(SPEAKERS_BYTES)} para separar quem fala` : ''}) são baixados e ficam guardados no aparelho.`,
    high
      ? `Precisa de ${HIGH_MEMORY} de memória livre e, mesmo no computador, pode levar quase o tempo da própria gravação (no celular, bem mais).`
      : `Precisa de ${NORMAL_MEMORY} de memória livre e, no celular, pode levar mais tempo que a própria gravação.`,
    'Música e barulho ficam de fora.',
    'Confira o texto: nenhum reconhecimento de fala acerta tudo.',
  ].join(' ')
}

const countWords = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length

const peopleLabel = (count: number) => (count === 1 ? '1 pessoa' : `${count.toLocaleString('pt-BR')} pessoas`)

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
  lead: 'Transforme a fala de uma gravação (aula, reunião, áudio do WhatsApp, vídeo) em texto e em legenda. Tudo acontece no seu aparelho: o áudio não é enviado a lugar nenhum.',
  input: audioInput(1),
  inspect,
  defaults: { language: 'pt', precision: 'normal', speakers: false, words: '' },
  fields: [
    {
      type: 'select',
      key: 'language',
      label: 'Idioma da fala',
      options: LANGUAGES.map(({ value, label }) => ({ value, label })),
      hint: ({ language }) => (language === 'auto' ? 'O idioma é descoberto pela primeira fala e vale para a gravação inteira.' : undefined),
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
          ? `Erra menos, principalmente em gravações difíceis, mas leva cerca de ${HIGH_SLOWER} mais tempo, usa mais memória e baixa um modelo maior (${formatBytes(HIGH_BYTES)} ao todo).`
          : 'Boa para a maioria das gravações, e mais rápida.',
    },
    {
      type: 'toggle',
      key: 'speakers',
      label: 'Separar quem fala',
      hint: 'Marca “Pessoa 1”, “Pessoa 2”… no texto e nas legendas. Acerta mais quando uma pessoa fala de cada vez, e deixa a transcrição um pouco mais lenta.',
    },
    {
      type: 'text',
      key: 'words',
      label: 'Nomes e palavras difíceis (opcional)',
      placeholder: 'Ex.: Kwiatkowski, Guarapuava',
      maxLength: MAX_WORDS_LENGTH,
      hint: 'Nomes de pessoas, lugares ou termos técnicos que aparecem na fala, separados por vírgula. Ajuda a escrevê-los certo, mas não garante.',
    },
  ],
  caveat,
  confirm: confirmDownload,
  action: 'Transcrever',
  busyLabel: TRANSCRIBE_STAGE,
  doneLabel: 'Transcrição pronta',
  againLabel: 'Transcrever outro áudio',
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
        { label: 'Palavras', value: countWords(text).toLocaleString('pt-BR') },
        { label: 'Legendas', value: cues.length.toLocaleString('pt-BR') },
        ...(options.language === 'auto' ? [{ label: 'Idioma detectado', value: languageName(language) }] : []),
        ...(options.speakers ? [{ label: 'Pessoas', value: peopleLabel(speakerCount(segments)) }] : []),
      ],
      zipName: `${base}-transcricao.zip`,
    }
  },
}
