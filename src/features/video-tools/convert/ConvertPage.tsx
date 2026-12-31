import { ArrowLeftRight, Music } from 'lucide-react'
import type { ReactNode } from 'react'
import { ToolShortcuts } from '../../../components/tool/ToolShortcuts'
import { Alert } from '../../../components/ui/Alert'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { formatBytes } from '../../../core/format'
import { AUDIO_FORMATS, REENCODED_AUDIO_BITRATE } from '../../../core/video/audio'
import { VIDEO_FORMATS, type VideoFormat } from '../../../core/video/formats'
import { SourcePlayer } from '../shared/SourcePlayer'
import { VideoToolPage } from '../shared/VideoToolPage'
import { AudioOptions } from './AudioOptions'
import { ConvertOptions } from './ConvertOptions'
import { AUDIO_OUTPUT_LABELS, CONVERT_LABELS, OUTPUT_OPTIONS, audioActionLabel, noTargetExplanation, videoActionLabel } from './settings'
import { useConvertTool } from './useConvertTool'

const AUDIO_SHORTCUTS = [
  { value: 'mp3', label: 'MP3' },
  { value: 'm4a', label: 'M4A' },
] as const

const VIDEO_SHORTCUTS = (Object.keys(VIDEO_FORMATS) as VideoFormat[]).map((value) => ({ value, label: VIDEO_FORMATS[value].label }))

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-fg-muted">{term}</dt>
      <dd className="text-right text-fg tabular-nums">{children}</dd>
    </div>
  )
}

export function ConvertPage() {
  const convert = useConvertTool()
  const { tool, output, plan, audioChoice } = convert
  const { state } = tool
  const { info } = state
  const busy = state.phase === 'processing'
  const audioOutput = output === 'audio'

  const blocker = !info
    ? undefined
    : audioOutput
      ? !info.hasAudio
        ? { title: 'Este vídeo não tem áudio', text: 'Não há áudio para extrair. Escolha um vídeo com áudio.' }
        : !audioChoice?.available
          ? {
              title: 'Extração indisponível neste navegador',
              text: 'O áudio deste vídeo precisa ser recodificado, e este navegador não consegue decodificá-lo. Use o Chrome, o Edge ou o Safari.',
            }
          : undefined
      : !plan
        ? { title: 'Conversão indisponível neste navegador', text: noTargetExplanation(convert.unavailablePlans, info.codec) }
        : undefined

  function outputOptions() {
    if (!info) return null
    if (blocker) {
      return (
        <Alert variant="error" title={blocker.title}>
          {blocker.text}
        </Alert>
      )
    }
    if (audioOutput) {
      return (
        audioChoice && (
          <AudioOptions
            choices={convert.audioOptions}
            choice={audioChoice}
            onFormatChange={convert.changeAudioFormat}
            canDecodeAudio={info.canDecodeAudio}
            extraTracks={info.extraTracks}
            disabled={busy}
          />
        )
      )
    }
    return (
      plan && (
        <ConvertOptions
          choices={convert.choices}
          plan={plan}
          onTargetChange={convert.changeTarget}
          modeChoices={convert.modeChoices}
          mode={convert.mode}
          onModeChange={convert.changeMode}
          unavailablePlans={convert.unavailablePlans}
          codec={info.codec}
          audioBitrate={convert.audioBitrate}
          extraTracks={info.extraTracks}
          alreadyIn={convert.pickedTarget === info.format ? info.format : undefined}
          disabled={busy}
        />
      )
    )
  }

  function resultDetails() {
    if (audioOutput) {
      return (
        audioChoice &&
        state.result && (
          <dl className="grid gap-2 text-sm">
            <Detail term="Tamanho">{formatBytes(state.result.size)}</Detail>
            <Detail term="Formato">{AUDIO_FORMATS[audioChoice.format].label}</Detail>
            <Detail term="Áudio">{audioChoice.copy ? 'Copiado sem perda de qualidade' : `Recodificado a ${REENCODED_AUDIO_BITRATE / 1000} kbit/s`}</Detail>
          </dl>
        )
      )
    }
    if (!plan) return null
    const audio = audioActionLabel(plan, convert.audioBitrate)
    return (
      <dl className="grid gap-2 text-sm">
        <Detail term="Formato">{VIDEO_FORMATS[plan.target].label}</Detail>
        <Detail term="Vídeo">{videoActionLabel(plan)}</Detail>
        {audio && <Detail term="Áudio">{audio}</Detail>}
      </dl>
    )
  }

  return (
    <VideoToolPage
      title={audioOutput ? 'Extrair áudio' : 'Converter vídeo'}
      labels={audioOutput ? AUDIO_OUTPUT_LABELS : CONVERT_LABELS}
      actionIcon={audioOutput ? Music : ArrowLeftRight}
      tool={tool}
      canStart={convert.canStart && !blocker}
      onStart={convert.apply}
      shortcuts={
        <div className="grid gap-4">
          <ToolShortcuts label="Converter para" options={VIDEO_SHORTCUTS} value={audioOutput ? undefined : convert.pickedTarget} onChange={convert.pickVideoShortcut} />
          <ToolShortcuts
            label="Extrair o áudio em"
            options={AUDIO_SHORTCUTS}
            value={audioOutput && (convert.pickedAudio === 'mp3' || convert.pickedAudio === 'm4a') ? convert.pickedAudio : undefined}
            onChange={convert.pickAudioShortcut}
          />
        </div>
      }
      preview={state.sourceUrl && <SourcePlayer key={state.fileId} src={state.sourceUrl} name={state.file?.name ?? ''} />}
      options={
        info && (
          <div className="grid gap-6">
            <SegmentedControl label="Saída" options={OUTPUT_OPTIONS} value={output} onChange={convert.changeOutput} disabled={busy} />
            {outputOptions()}
          </div>
        )
      }
      resultDetails={resultDetails()}
    />
  )
}
