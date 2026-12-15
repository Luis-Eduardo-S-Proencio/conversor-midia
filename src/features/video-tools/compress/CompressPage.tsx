import { Minimize2, Scaling, SlidersHorizontal } from 'lucide-react'
import { SIZE_DESTINATIONS, SIZE_DESTINATION_IDS } from '../../../app/destinations'
import { ToolShortcuts } from '../../../components/tool/ToolShortcuts'
import { Alert } from '../../../components/ui/Alert'
import { formatDimensions } from '../../../core/format'
import { codecLabel } from '../../../core/video/formats'
import type { VideoInfo } from '../../../workers/video-protocol'
import { Note } from '../shared/Note'
import { SourcePlayer } from '../shared/SourcePlayer'
import { VideoToolPage } from '../shared/VideoToolPage'
import { AdvancedOptions } from './AdvancedOptions'
import { LevelOptions, ModePicker, SizeOptions } from './CompressOptions'
import { ResolutionOptions } from './ResolutionOptions'
import type { CompressMode } from './settings'
import { useCompressTool } from './useCompressTool'

const ACTION_ICONS = { level: Minimize2, size: Minimize2, resolution: Scaling, advanced: SlidersHorizontal } as const

/** O que refazer o vídeo é em cada modo, para "... refaz o vídeo, e este navegador não consegue". */
const REDO_SUBJECT: Record<CompressMode, string> = {
  level: 'A compressão',
  size: 'A compressão',
  resolution: 'A alteração de resolução',
  advanced: 'A alteração da taxa de quadros e da taxa de bits',
}

const BLOCKED_TITLE: Record<CompressMode, string> = {
  level: 'Compressão indisponível neste navegador',
  size: 'Compressão indisponível neste navegador',
  resolution: 'Alteração de resolução indisponível neste navegador',
  advanced: 'Taxa de quadros e taxa de bits indisponíveis neste navegador',
}

/** Observações do modo, embaixo das opções: o que acontece com o vídeo, o som e os metadados. */
function modeNotes(mode: CompressMode, info: VideoInfo): string[] {
  const sound = info.hasAudio ? ' O áudio é copiado sem perda de qualidade.' : ''
  return [
    mode === 'resolution'
      ? `O vídeo é recodificado em alta qualidade, sem ultrapassar a do original. Em vídeos longos, pode levar alguns minutos.${sound}`
      : `O vídeo é recodificado. Em vídeos longos, pode levar alguns minutos.${sound}`,
    ...(mode === 'level' || mode === 'size' ? ['O tamanho final é uma estimativa. Se o resultado não ficar menor, você recebe o arquivo original.'] : []),
    ...(info.extraTracks ? ['Este vídeo tem mais de uma faixa de vídeo ou de áudio. O arquivo final mantém apenas a principal de cada tipo.'] : []),
    'Informações ocultas do arquivo, como localização e data da gravação, são removidas.',
  ]
}

export function CompressPage() {
  const compress = useCompressTool()
  const { tool, labels, choices, plan, blocker } = compress
  const { mode } = choices
  const { state } = tool
  const { info, file } = state
  const busy = state.phase === 'processing'
  const lowResolution = plan?.blocked === 'low-resolution'

  const alert =
    info && blocker === 'no-transcode'
      ? { title: BLOCKED_TITLE[mode], text: `${REDO_SUBJECT[mode]} exige recodificar o vídeo, e este navegador não processa vídeos ${codecLabel(info.codec)}. Use o Chrome, o Edge ou o Safari.` }
      : blocker === 'no-size-control'
        ? {
            title: BLOCKED_TITLE[mode],
            text: 'Este navegador recodifica o vídeo sem controlar o tamanho do arquivo, por isso a compressão não funcionaria aqui. Use o Chrome, o Edge ou o Safari. Neste navegador, ainda é possível alterar a resolução ou a taxa de quadros, nos modos Resolução e Avançado.',
          }
        : info && lowResolution
          ? {
              title: 'Este vídeo já tem resolução baixa',
              text: `O vídeo tem ${formatDimensions(info.width, info.height)}, e a menor resolução disponível é 360p. Só é possível reduzir a resolução: aumentá-la não melhora a qualidade.`,
            }
          : undefined

  function modeOptions() {
    if (!plan || !info || !file) return null
    switch (mode) {
      case 'level':
        return <LevelOptions level={choices.level} onLevelChange={(level) => compress.change({ level })} plan={plan} originalBytes={file.size} disabled={busy} />
      case 'size':
        return <SizeOptions choices={choices} onChange={compress.change} plan={plan} originalBytes={file.size} disabled={busy} />
      case 'resolution':
        return <ResolutionOptions current={info} plan={plan} originalBytes={file.size} onResolutionChange={(resolution) => compress.change({ resolution })} disabled={busy} />
      case 'advanced':
        return (
          <AdvancedOptions
            choice={choices.advanced}
            onChange={(advanced) => compress.change({ advanced })}
            plan={plan}
            frameRate={info.frameRate}
            originalBitrate={info.duration > 0 ? (file.size * 8) / info.duration : 0}
            controlsSize={info.controlsSize === true}
            disabled={busy}
          />
        )
    }
  }

  return (
    <VideoToolPage
      title="Comprimir vídeo"
      description="Diminua o tamanho do vídeo para enviar ou guardar."
      labels={labels}
      actionIcon={ACTION_ICONS[mode]}
      tool={tool}
      canStart={compress.ready}
      onStart={compress.apply}
      shortcuts={
        <ToolShortcuts
          label="Ajustar para enviar por"
          options={SIZE_DESTINATION_IDS.map((id) => ({ value: id, label: SIZE_DESTINATIONS[id].label }))}
          value={mode === 'size' && choices.size !== 'custom' ? choices.size : undefined}
          onChange={compress.changeDestination}
        />
      }
      preview={state.sourceUrl && <SourcePlayer key={state.fileId} src={state.sourceUrl} name={state.file?.name ?? ''} />}
      options={
        info && (
          <div className="grid gap-6">
            <ModePicker mode={mode} onChange={compress.changeMode} disabled={busy} />
            {alert ? (
              <Alert variant="error" title={alert.title}>
                {alert.text}
              </Alert>
            ) : (
              <>
                {modeOptions()}
                <div className="grid gap-3">
                  {modeNotes(mode, info).map((note) => (
                    <Note key={note}>{note}</Note>
                  ))}
                </div>
              </>
            )}
          </div>
        )
      }
      resultDetails={
        plan &&
        !state.result?.note && (
          <dl className="grid gap-2 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-fg-muted">Resolução final</dt>
              <dd className="tabular-nums text-fg">{formatDimensions(plan.size.width, plan.size.height)}</dd>
            </div>
            {plan.frameRate !== undefined && (
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-fg-muted">Quadros por segundo</dt>
                <dd className="tabular-nums text-fg">{plan.frameRate}</dd>
              </div>
            )}
          </dl>
        )
      }
    />
  )
}
