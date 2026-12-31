import type { MetaItem } from '../../../components/ui/MetaChips'
import { toDb } from '../../../core/audio/dsp'
import { planAudio, type AudioProject, type SoundInput, type TrackPlan } from '../../../core/audio/edit'
import { UserError } from '../../../core/user-error'
import { runMedia } from '../../../workers/media-tools-client'
import type { RenderSource } from '../../../workers/media/render-audio'
import type { OptionChecks } from '../../editor/session-options'
import type { KitFile, RunResult } from '../../kit/types'
import type { RunTask } from '../../kit/useRun'
import { AUDIO_DEFAULTS, audioOutput, availableTargets, durationLabel, isBitrate, mediaBase, type AudioInfo, type AudioOptions } from '../common'

export type SoundFile = KitFile<AudioInfo>

export const EXPORT_DEFAULTS: AudioOptions = AUDIO_DEFAULTS

export const EXPORT_CHECKS: OptionChecks<AudioOptions> = {
  target: (value) => availableTargets().some((choice) => choice.value === value && !choice.disabled),
  bitrate: isBitrate,
}

const NO_PAUSE_NOTE = 'Nenhuma pausa foi encontrada com esses ajustes. Aumente o limite de volume ou diminua a duração mínima.'

export const signedDb = (gain: number) => {
  const db = toDb(gain)
  return `${db > 0 ? '+' : ''}${db.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dB`
}

/** Por que um som não chega ao volume dos outros no Nivelar. */
export const shortLevelNote = (missing: number, name = 'Este áudio') => `${name} está muito baixo: o aumento máximo é de 20 dB, e ele ficará ${missing.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dB abaixo do nível padrão.`

export const pausesLabel = (count: number) => (count === 1 ? '1 pausa' : `${count} pausas`)

export interface AudioExport {
  /** Os sons abertos, na ordem da edição. */
  sounds: readonly SoundFile[]
  /** O que se sabe de cada um (duração e medidas), na mesma ordem. */
  inputs: readonly SoundInput[]
  sources: Readonly<Record<string, RenderSource>>
  project: AudioProject
  options: AudioOptions
}

const sourcesOf = (track: TrackPlan, sources: AudioExport['sources']): Record<string, RenderSource> => Object.fromEntries(track.sounds.flatMap(({ id }) => (sources[id] ? [[id, sources[id]]] : [])))

/**
 * Todos os arquivos que saem, cada um gravado de uma vez, com todas as edições: um só (os sons em sequência) ou um
 * por som, cada um dividido em partes se for o caso.
 */
export async function exportAudio({ sounds, inputs, sources, project, options }: AudioExport, { signal, onProgress }: RunTask): Promise<RunResult> {
  const plan = planAudio(project, inputs)
  if (plan.tracks.length === 0) throw new UserError('O resultado ficaria vazio. Altere as opções.')
  const total = plan.tracks.reduce((sum, track) => sum + track.duration, 0)
  const files: RunResult['files'] = []
  let done = 0
  for (const track of plan.tracks) {
    const results = await runMedia('renderAudio', { track, sources: sourcesOf(track, sources), split: project.split, output: audioOutput(options) }, { signal, onProgress: (value) => onProgress(total > 0 ? (done + value * track.duration) / total : 0) })
    done += track.duration
    const first = sounds.find((sound) => sound.id === track.sounds[0]?.id)
    const base = first ? mediaBase(first.file, 'audio') : 'audio'
    const size = String(results.length).length
    files.push(...results.map(({ blob }, index) => ({ name: `${base}${results.length > 1 ? `-parte-${String(index + 1).padStart(size, '0')}` : '-editado'}.${options.target}`, blob })))
  }

  const planned = Object.values(plan.sounds)
  const pauses = planned.reduce((sum, sound) => sum + sound.silence.count, 0)
  const removed = planned.reduce((sum, sound) => sum + sound.silence.removed, 0)
  const only = plan.tracks.length === 1 && plan.tracks[0]?.sounds.length === 1 ? plan.sounds[plan.tracks[0].sounds[0]?.id ?? ''] : undefined
  const changedVolume = project.volume.mode === 'normalize' || project.volume.gain !== 0
  const details: MetaItem[] = [
    { label: 'Duração', value: durationLabel(total) },
    ...(files.length > plan.tracks.length ? [{ label: 'Partes', value: `${files.length} partes` }] : []),
    ...(only && changedVolume ? [{ label: 'Ajuste', value: signedDb(only.gain) }] : []),
    ...(project.silence.on && pauses > 0 ? [{ label: 'Removido', value: `${durationLabel(removed)} em ${pausesLabel(pauses)}` }] : []),
  ]
  const zipBase = sounds.length === 1 && sounds[0] ? `${mediaBase(sounds[0].file, 'audio')}-partes` : 'audios-editados'
  const quiet = planned.flatMap(({ id, missing }) => (missing > 0 ? [shortLevelNote(missing, sounds.length > 1 ? sounds.find((sound) => sound.id === id)?.file.name : undefined)] : []))
  return { files, zipName: `${zipBase}.zip`, details, notes: [...(project.silence.on && pauses === 0 ? [NO_PAUSE_NOTE] : []), ...quiet] }
}
