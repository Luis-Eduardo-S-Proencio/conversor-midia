import { safeBaseName } from '../../../core/file-name'
import { formatDimensions } from '../../../core/format'
import { isUntouched } from '../../../core/image/photo-edit'
import { UserError, isAbort, userMessage } from '../../../core/user-error'
import { runImageTool } from '../../../workers/image-tools-client'
import type { ImageFormatChoice } from '../../../workers/image-tools.worker'
import type { OptionChecks } from '../../editor/session-options'
import type { KitFile, RunResult } from '../../kit/types'
import type { RunTask } from '../../kit/useRun'
import { editOf, type EditorState } from './edit-state'

export interface PhotoInfo {
  width: number
  height: number
}

export type PhotoFile = KitFile<PhotoInfo>

export interface ExportOptions {
  format: ImageFormatChoice
  /** De 30 a 100. */
  quality: number
}

export const EXPORT_DEFAULTS: ExportOptions = { format: 'same', quality: 92 }

export const FORMAT_CHOICES: ReadonlyArray<{ value: ImageFormatChoice; label: string }> = [
  { value: 'same', label: 'Formato original' },
  { value: 'jpeg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WEBP' },
  { value: 'avif', label: 'AVIF' },
]

export const QUALITY_RANGE = { min: 30, max: 100 } as const

export const EXPORT_CHECKS: OptionChecks<ExportOptions> = {
  format: (value) => FORMAT_CHOICES.some((choice) => choice.value === value),
  quality: (value) => typeof value === 'number' && Number.isInteger(value) && value >= QUALITY_RANGE.min && value <= QUALITY_RANGE.max,
}

const KEPT_NOTE = 'sem alterações, a original foi mantida, com os metadados.'

/** Nada editado, no mesmo formato e na qualidade de sempre: gravar de novo só tiraria qualidade. */
export function keepsOriginal(photo: PhotoFile, state: EditorState, { format, quality }: ExportOptions): boolean {
  return format === 'same' && quality === EXPORT_DEFAULTS.quality && photo.info !== undefined && isUntouched(photo.info, editOf(state, photo.id))
}

/** Todas as fotos, uma de cada vez, com todas as edições juntas. Uma que falha não derruba as outras. */
export async function exportPhotos(photos: readonly PhotoFile[], state: EditorState, options: ExportOptions, { signal, onProgress, onStep }: RunTask): Promise<RunResult> {
  const files: RunResult['files'] = []
  const notes: string[] = []
  const say = (photo: PhotoFile, text: string) => notes.push(photos.length > 1 ? `${photo.file.name}: ${text}` : text.charAt(0).toUpperCase() + text.slice(1))
  let failure: unknown
  let size: PhotoInfo | undefined
  for (const [index, photo] of photos.entries()) {
    if (photos.length > 1) onStep(`Imagem ${index + 1} de ${photos.length}`)
    try {
      if (keepsOriginal(photo, state, options)) {
        files.push({ name: photo.file.name, blob: photo.file })
        say(photo, KEPT_NOTE)
      } else {
        const output = await runImageTool('exportPhoto', { file: photo.file, edit: editOf(state, photo.id), format: options.format, quality: options.quality / 100 }, { signal })
        files.push({ name: `${safeBaseName(photo.file.name, 'imagem')}-editada.${output.extension}`, blob: output.blob })
        size = output
        if (output.note) say(photo, output.note)
      }
    } catch (error) {
      if (isAbort(error) || signal.aborted) throw error
      if (import.meta.env.DEV) console.error(error)
      failure = error
      say(photo, `não foi possível processar. ${userMessage(error)}`)
    }
    onProgress((index + 1) / photos.length)
  }
  if (files.length === 0) throw failure ?? new UserError('Nenhuma foto para exportar.')
  return { files, notes, zipName: 'imagens-editadas.zip', ...(photos.length === 1 && size && { details: [{ label: 'Medidas', value: formatDimensions(size.width, size.height) }] }) }
}
