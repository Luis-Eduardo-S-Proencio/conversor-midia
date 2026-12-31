import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import type { ConvertPlan, TargetChoice, VideoMode } from '../../../core/video/convert'
import { VIDEO_FORMATS, type VideoFormat } from '../../../core/video/formats'
import { Note } from '../shared/Note'
import { audioActionLabel, unavailableNote, videoActionLabel } from './settings'
import type { ModeChoice } from './useConvertTool'

const MODE_LABELS: Record<VideoMode, string> = { compatible: 'Compatível', fast: 'Rápido' }

const MODE_DESCRIPTIONS: Record<VideoMode, string> = {
  compatible: 'Recodifica o vídeo em H.264, formato reproduzido em praticamente qualquer aparelho, inclusive no Windows e em modelos antigos. Em vídeos longos, pode levar alguns minutos.',
  fast: 'Mantém o vídeo em HEVC, como o iPhone gravou: conversão rápida e sem perda de qualidade. Alguns computadores com Windows e aparelhos antigos podem não reproduzi-lo.',
}

/** Quanto demora e onde toca, conforme o que é copiado e o que é refeito. */
function describePlan({ target, video, audio }: ConvertPlan): string {
  const speed =
    video === 'encode'
      ? 'O vídeo será recodificado, o que pode levar alguns minutos em arquivos longos. A qualidade é preservada, sem aumentar o tamanho do arquivo sem necessidade.'
      : audio === 'encode'
        ? 'O vídeo é copiado e apenas o áudio é recodificado: a conversão é rápida, mesmo em arquivos longos.'
        : 'Apenas o formato do arquivo muda: a conversão é rápida, mesmo em arquivos longos, e sem perda de qualidade.'
  if (target === 'webm') return `${speed} iPhones e Macs mais antigos podem não reproduzir WEBM.`
  if (target === 'mkv') return `${speed} No iPhone e em muitos celulares, arquivos MKV só abrem em aplicativos como o VLC.`
  return speed
}

interface ConvertOptionsProps {
  choices: readonly TargetChoice[]
  plan: ConvertPlan
  onTargetChange: (target: VideoFormat) => void
  /** Escolha entre "compatível" e "rápido"; vazia quando não se aplica (só HEVC para MP4, MOV ou MKV). */
  modeChoices: readonly ModeChoice[]
  mode: VideoMode
  onModeChange: (mode: VideoMode) => void
  /** Planos dos formatos desligados, para explicar o motivo. */
  unavailablePlans: readonly ConvertPlan[]
  /** Codec do vídeo original ("hevc"...), para as explicações. */
  codec: string
  /** Taxa do som, se ele for refeito, em bits por segundo. */
  audioBitrate: number
  extraTracks: boolean
  /** O formato pedido antes de abrir (atalho), quando o vídeo já está nele. */
  alreadyIn?: VideoFormat
  disabled?: boolean
}

/** Formato final, o modo para HEVC, o que é copiado e o que é refeito, e por que algum formato está desligado. */
export function ConvertOptions({
  choices,
  plan,
  onTargetChange,
  modeChoices,
  mode,
  onModeChange,
  unavailablePlans,
  codec,
  audioBitrate,
  extraTracks,
  alreadyIn,
  disabled = false,
}: ConvertOptionsProps) {
  const targets = choices.map(({ target, available }) => ({ value: target, label: VIDEO_FORMATS[target].label, disabled: !available }))
  const modes = modeChoices.map(({ mode: value, available }) => ({ value, label: MODE_LABELS[value], disabled: !available }))
  const audio = audioActionLabel(plan, audioBitrate)

  return (
    <div className="grid gap-6">
      {alreadyIn && <Note tone="text-warning">{`Este vídeo já está em ${VIDEO_FORMATS[alreadyIn].label}. Escolha abaixo outro formato, se precisar.`}</Note>}
      <div className="grid gap-2">
        <SegmentedControl label="Formato de saída" options={targets} value={plan.target} onChange={onTargetChange} disabled={disabled} />
        {modes.length === 0 && <p className="text-xs text-fg-muted">{describePlan(plan)}</p>}
      </div>

      {modes.length > 0 && (
        <div className="grid gap-2">
          <SegmentedControl label="Vídeo HEVC (iPhone)" options={modes} value={mode} onChange={onModeChange} disabled={disabled} />
          <p className="text-xs text-fg-muted">{MODE_DESCRIPTIONS[mode]}</p>
          {modeChoices.some((choice) => choice.mode === 'compatible' && !choice.available) && (
            <p className="text-xs text-fg-muted">
              Modo Compatível indisponível: este navegador não processa vídeos HEVC. Para converter em H.264, use o Safari, o Chrome ou o Edge.
            </p>
          )}
        </div>
      )}

      <dl className="grid gap-2 border-t border-border pt-4 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-fg-muted">Vídeo</dt>
          <dd className="text-right text-fg">{videoActionLabel(plan)}</dd>
        </div>
        {audio && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-fg-muted">Áudio</dt>
            <dd className="text-right text-fg">{audio}</dd>
          </div>
        )}
      </dl>

      {unavailablePlans.map((unavailable) => (
        <Note key={unavailable.target}>{unavailableNote(unavailable, codec)}</Note>
      ))}
      {extraTracks && <Note>Este vídeo tem mais de uma faixa de vídeo ou de áudio. O arquivo convertido mantém apenas a principal de cada tipo.</Note>}
      <Note>Informações ocultas do arquivo, como localização e data da gravação, são removidas.</Note>
    </div>
  )
}
