import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { AUDIO_FORMATS, REENCODED_AUDIO_BITRATE, type AudioChoice, type AudioFormat } from '../../../core/video/audio'
import { Note } from '../shared/Note'

const KBPS = REENCODED_AUDIO_BITRATE / 1000

/** O que acontece com o som no formato escolhido, e onde ele toca. */
function describeAudioChoice({ format, copy }: AudioChoice): string {
  if (copy && format === 'webm') {
    return 'Cópia exata do áudio original: rápida e sem perda de qualidade. iPhones mais antigos podem não reproduzir WEBM; nesse caso, escolha M4A ou MP3.'
  }
  if (copy) return 'Cópia exata do áudio original: rápida, sem perda de qualidade e compatível com praticamente qualquer aparelho.'
  if (format === 'mp3') {
    return `O áudio é recodificado em MP3 a ${KBPS} kbit/s, compatível com qualquer aparelho, inclusive os mais antigos. Em vídeos longos, pode levar alguns minutos.`
  }
  return `O áudio é recodificado em AAC a ${KBPS} kbit/s, compatível com praticamente qualquer aparelho, inclusive o iPhone.`
}

/** Por que um formato está indisponível, em linguagem simples. */
function unavailableNotes(choices: readonly AudioChoice[], canDecodeAudio: boolean): string[] {
  const missing = choices.filter((choice) => !choice.available).map((choice) => choice.format)
  if (missing.length === 0) return []
  if (!canDecodeAudio) {
    const labels = missing.map((format) => AUDIO_FORMATS[format].label).join(' e ')
    const verb = missing.length > 1 ? 'ficam indisponíveis' : 'fica indisponível'
    return [`Este navegador não consegue decodificar o áudio deste vídeo, por isso ${labels} ${verb}. Use o Chrome, o Edge ou o Safari.`]
  }
  return missing.map((format) =>
    format === 'mp3'
      ? 'MP3 indisponível: este navegador bloqueia o codificador de MP3, como ocorre no iPhone com o Modo de Isolamento ativado.'
      : 'M4A indisponível: este navegador não gera esse formato a partir deste áudio. Use o Chrome, o Edge ou o Safari.',
  )
}

interface AudioOptionsProps {
  choices: readonly AudioChoice[]
  choice: AudioChoice
  onFormatChange: (format: AudioFormat) => void
  canDecodeAudio: boolean
  extraTracks: boolean
  disabled?: boolean
}

/** Formato do arquivo de som: a cópia do som original primeiro, depois os refeitos, com o que cada um faz. */
export function AudioOptions({ choices, choice, onFormatChange, canDecodeAudio, extraTracks, disabled = false }: AudioOptionsProps) {
  const options = choices.map(({ format, available }) => ({ value: format, label: AUDIO_FORMATS[format].label, disabled: !available }))

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <SegmentedControl label="Formato do áudio" options={options} value={choice.format} onChange={onFormatChange} disabled={disabled} />
        <p className="text-xs text-fg-muted">{describeAudioChoice(choice)}</p>
      </div>
      {unavailableNotes(choices, canDecodeAudio).map((note) => (
        <Note key={note}>{note}</Note>
      ))}
      {extraTracks && <Note>Este vídeo tem mais de uma faixa de vídeo ou de áudio. O arquivo extraído contém apenas o áudio da principal.</Note>}
      <Note>Informações ocultas do arquivo, como localização e data da gravação, são removidas.</Note>
    </div>
  )
}
