import { useState } from 'react'
import { BusyNote } from '../../../components/ui/BusyNote'
import { Alert } from '../../../components/ui/Alert'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { IMAGE_KINDS } from '../../../core/file-kind'
import { safeBaseName } from '../../../core/file-name'
import { formatDimensions } from '../../../core/format'
import { reducedNotice } from '../../../core/image/messages'

import { runImageTool } from '../../../workers/image-tools-client'
import type { ImageEdit, ImageFormatChoice } from '../../../workers/image-tools.worker'
import { MANY, type FieldSpec, type Inspected, type InputSpec, type KitFile, type RunContext, type RunResult, type ToolDefinition, type WorkspaceProps } from '../../kit/types'
import { useImagePreview } from './useImagePreview'

export interface ImageInfo {
  width: number
  height: number
}

export const imageInput = (max: number, extra: Partial<InputSpec> = {}): InputSpec => ({ kinds: IMAGE_KINDS, max, noun: { one: 'imagem', many: 'imagens', female: true }, ...extra })

export async function inspectImage(file: File, _kind: unknown, signal: AbortSignal, onPaper = false): Promise<Inspected<ImageInfo>> {
  const { width, height, thumbnail, replacement } = await runImageTool('inspect', { file, onPaper }, { signal })
  return {
    info: { width, height },
    meta: [{ label: 'Medidas', value: formatDimensions(width, height) }],
    thumbnail,
    ...(replacement && { replacement: { blob: replacement, notice: reducedNotice(file.name, width, height) } }),
  }
}

export const imageBase = (file: File) => safeBaseName(file.name, 'imagem')

export interface FormatOptions {
  format: ImageFormatChoice
  quality: number
}

export const FORMAT_DEFAULTS: FormatOptions = { format: 'same', quality: 92 }

export function formatFields<O extends FormatOptions>(): FieldSpec<O>[] {
  return [
    {
      type: 'select',
      key: 'format' as Extract<keyof O, string>,
      label: 'Salvar em',
      options: [
        { value: 'same', label: 'Formato original' },
        { value: 'jpeg', label: 'JPG' },
        { value: 'png', label: 'PNG' },
        { value: 'webp', label: 'WEBP' },
        { value: 'avif', label: 'AVIF' },
      ],
      hint: (options) => (options.format === 'avif' ? 'AVIF gera o arquivo mais leve, mas leva mais tempo para salvar.' : undefined),
    },
    { type: 'slider', key: 'quality' as Extract<keyof O, string>, label: 'Qualidade', min: 30, max: 100, format: (value) => `${value}%`, when: (options) => options.format !== 'png' },
  ]
}

/** Aplica a mesma edição em cada imagem, uma de cada vez. */
async function editAll<O extends FormatOptions>(context: RunContext<O, ImageInfo>, toEdit: (options: O, file: KitFile<ImageInfo>) => ImageEdit, suffix: string): Promise<RunResult> {
  const { files, options, signal, onProgress, onStep } = context
  const results: RunResult['files'] = []
  const outputs: Array<{ width: number; height: number }> = []
  for (const [index, item] of files.entries()) {
    if (files.length > 1) onStep(`Imagem ${index + 1} de ${files.length}`)
    const output = await runImageTool('edit', { file: item.file, edit: toEdit(options, item), format: options.format, quality: options.quality / 100 }, { signal })
    results.push({ name: `${imageBase(item.file)}-${suffix}.${output.extension}`, blob: output.blob })
    outputs.push(output)
    onProgress((index + 1) / files.length)
  }
  const [only] = outputs
  return {
    files: results,
    zipName: `imagens-${suffix}.zip`,
    beforeBytes: files.reduce((sum, item) => sum + item.file.size, 0),
    ...(outputs.length === 1 && only && { details: [{ label: 'Medidas', value: formatDimensions(only.width, only.height) }] }),
  }
}

/**
 * Prévia grande da imagem editada; com várias, dá para escolher qual ver. Toque para ver a original. Sem edição
 * (`null`), só a original, com `info` dizendo por quê.
 */
export function EditPreview({ files, edit, note, info }: { files: ReadonlyArray<KitFile<ImageInfo>>; edit: ImageEdit | null; note?: (removed: number | null) => string | null; info?: string }) {
  const [chosen, setChosen] = useState(0)
  const [view, setView] = useState<'edited' | 'original'>('edited')
  const item = files[Math.min(chosen, files.length - 1)]
  const edited = edit !== null && view === 'edited'
  const { url, error, removed } = useImagePreview(item?.file, edited ? edit : null)
  const message = note?.(removed)
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {edit !== null && (
          <SegmentedControl
            label="Mostrar"
            hideLabel
            compact
            options={[
              { value: 'edited', label: 'Prévia' },
              { value: 'original', label: 'Original' },
            ]}
            value={view}
            onChange={setView}
          />
        )}
        {files.length > 1 && (
          <label className="flex items-center gap-2 text-sm text-fg-muted">
            Imagem
            <select value={Math.min(chosen, files.length - 1)} onChange={(event) => setChosen(Number(event.currentTarget.value))} className="h-11 max-w-56 truncate rounded-md border border-stroke bg-bg px-2 text-base text-fg">
              {files.map((file, index) => (
                <option key={file.id} value={index}>
                  {file.file.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {/* Presa no alto do celular (StickyStage), a prévia fica mais baixa: `--preview-max-h` e `--preview-min-h`. */}
      <div className="grid min-h-[var(--preview-min-h,16rem)] place-items-center overflow-hidden rounded-lg border border-border bg-bg p-3">
        {error ? <p className="text-sm text-danger">{error}</p> : url ? <img src={url} alt={edited ? `Prévia de ${item?.file.name ?? ''}` : `Original: ${item?.file.name ?? ''}`} className="max-h-[var(--preview-max-h,55dvh)] max-w-full bg-checker object-contain" /> : <BusyNote>Abrindo a prévia…</BusyNote>}
      </div>
      {info && <p className="text-caption font-normal text-fg-muted">{info}</p>}
      {message && (
        <Alert variant="warning" title="Confira a prévia" live={false}>
          {message}
        </Alert>
      )}
    </div>
  )
}

interface EditToolSpec<O extends FormatOptions> {
  id: string
  defaults: O
  fields: readonly FieldSpec<O>[]
  toEdit: (options: O, file?: KitFile<ImageInfo>) => ImageEdit
  suffix: string
  action: string
  busyLabel: string
  doneLabel: string
  max?: number
  caveat?: string
  validate?: ToolDefinition<O, ImageInfo>['validate']
  note?: (removed: number | null) => string | null
  /** O tamanho do arquivo não é o assunto desta ferramenta. */
  hideSizes?: boolean
}

/** Ferramenta de edição em lote: opções, prévia ao vivo e o mesmo ajuste em todas as imagens. */
export function editTool<O extends FormatOptions>(spec: EditToolSpec<O>): ToolDefinition<O, ImageInfo> {
  function Workspace({ files, options }: WorkspaceProps<O, ImageInfo>) {
    return <EditPreview files={files} edit={spec.toEdit(options, files[0])} note={spec.note} />
  }
  return {
    id: spec.id,
    input: imageInput(spec.max ?? MANY),
    inspect: inspectImage,
    Workspace,
    stickyWorkspace: true,
    defaults: spec.defaults,
    fields: [...spec.fields, ...formatFields<O>()],
    caveat: spec.caveat,
    validate: spec.validate,
    action: spec.action,
    busyLabel: spec.busyLabel,
    doneLabel: spec.doneLabel,
    async run(context) {
      const { beforeBytes, ...result } = await editAll(context, spec.toEdit, spec.suffix)
      return { ...result, ...(!spec.hideSizes && { beforeBytes }) }
    },
  }
}

