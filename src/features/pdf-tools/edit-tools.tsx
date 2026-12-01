import { Field } from '../../components/ui/Field'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { TextArea } from '../../components/ui/TextArea'
import { Toggle } from '../../components/ui/Toggle'
import type { PdfElement } from '../../core/pdf/elements'
import { UserError } from '../../core/user-error'
import { runPdf } from '../../workers/pdf-client'
import type { FormField } from '../../workers/pdf/forms'
import { PdfPreview } from '../kit/PdfPreview'
import type { RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, type PdfInfo } from './common'
import { PdfEditor, type EditorTool } from './editor/PdfEditor'

/* Editar e assinar: o mesmo editor, com ferramentas diferentes. */

interface EditOptions {
  fileId: string
  elements: readonly PdfElement[]
}

const EDIT_TOOLS: readonly EditorTool[] = ['select', 'text', 'image', 'highlight', 'ink', 'rect', 'ellipse', 'line', 'arrow', 'note', 'cover', 'signature']
const SIGN_TOOLS: readonly EditorTool[] = ['select', 'signature', 'text', 'image']

const editorFor = (tools: readonly EditorTool[]) =>
  function EditorWorkspace({ files, options, onChange, busy }: WorkspaceProps<EditOptions, PdfInfo>) {
    const [item] = files
    return item?.info ? <PdfEditor key={item.id} file={item.file} info={item.info} elements={options.elements} onChange={(elements) => onChange({ elements })} busy={busy} tools={tools} /> : null
  }

async function applyElements(file: File, elements: readonly PdfElement[], suffix: string, context: { signal: AbortSignal; onProgress: (value: number) => void }): Promise<RunResult> {
  const { blob, replaced } = await runPdf('edit', { file, elements }, context)
  return {
    files: [{ name: `${baseName(file)}-${suffix}.pdf`, blob }],
    notes: replaced > 0 ? ['Algumas letras não existem nas fontes padrão do PDF e viraram "?".'] : [],
  }
}

const startEditor = ([item]: ReadonlyArray<{ id: string }>, options: EditOptions): Partial<EditOptions> | null => (item && item.id !== options.fileId ? { fileId: item.id, elements: [] } : null)

export const edit: ToolDefinition<EditOptions, PdfInfo> = {
  id: 'pdf-edit',
  lead: 'Escreva, ponha imagens e formas, destaque trechos, desenhe e comente sobre as páginas.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: editorFor(EDIT_TOOLS),
  hideFileList: true,
  defaults: { fileId: '', elements: [] },
  onFiles: startEditor,
  caveat: 'O que você põe entra por cima da página. O texto que já existe no PDF não é reescrito: para isso, use PDF para Word.',
  validate: (options) => (options.elements.length === 0 ? 'Ponha pelo menos um item na página.' : null),
  action: 'Salvar PDF',
  busyLabel: 'Salvando o PDF',
  doneLabel: 'PDF editado',
  downloadLabel: 'Baixar PDF',
  run: ({ files, options, ...context }) => applyElements(firstFile(files).file, options.elements, 'editado', context),
}

export const sign: ToolDefinition<EditOptions, PdfInfo> = {
  id: 'pdf-sign',
  lead: 'Desenhe a assinatura, digite o nome ou use uma imagem, e ponha no lugar certo.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: editorFor(SIGN_TOOLS),
  hideFileList: true,
  defaults: { fileId: '', elements: [] },
  onFiles: startEditor,
  caveat: 'Assinatura visual, como a feita no papel: não usa certificado digital (ICP-Brasil).',
  validate: (options) => (options.elements.length === 0 ? 'Ponha a assinatura na página.' : null),
  action: 'Salvar PDF assinado',
  busyLabel: 'Salvando o PDF',
  doneLabel: 'PDF assinado',
  downloadLabel: 'Baixar PDF',
  run: ({ files, options, ...context }) => applyElements(firstFile(files).file, options.elements, 'assinado', context),
}

/* Formulário */

interface FormOptions {
  fileId: string
  values: Record<string, string>
  flatten: boolean
}

function FieldControl({ field, value, disabled, onChange }: { field: FormField; value: string; disabled: boolean; onChange: (value: string) => void }) {
  if (field.kind === 'check') return <Toggle label={field.name} checked={value !== ''} disabled={disabled} onChange={(checked) => onChange(checked ? 'sim' : '')} />
  return (
    <Field label={field.required ? `${field.name} (obrigatório)` : field.name}>
      {(control) =>
        field.kind === 'choice' || field.kind === 'list' ? (
          <Select {...control} options={[{ value: '', label: 'Nenhum' }, ...(field.options ?? []).map((option) => ({ value: option, label: option }))]} value={value} disabled={disabled} onChange={onChange} />
        ) : field.multiline ? (
          <TextArea {...control} value={value} maxLength={field.maxLength} disabled={disabled} onChange={(event) => onChange(event.currentTarget.value)} />
        ) : (
          <Input {...control} value={value} maxLength={field.maxLength} disabled={disabled} autoComplete="off" onChange={(event) => onChange(event.currentTarget.value)} />
        )
      }
    </Field>
  )
}

function FormWorkspace({ files, options, onChange, busy }: WorkspaceProps<FormOptions, FormField[]>) {
  const [item] = files
  if (!item?.info) return null
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section aria-label="Campos do formulário" className="grid max-h-[70dvh] content-start gap-4 overflow-y-auto rounded-lg border border-border bg-surface-1 p-4">
        {item.info.map((field) => (
          <FieldControl key={field.name} field={field} value={options.values[field.name] ?? ''} disabled={busy} onChange={(value) => onChange({ values: { ...options.values, [field.name]: value } })} />
        ))}
      </section>
      <PdfPreview key={item.id} file={item.file} name={item.file.name} />
    </div>
  )
}

export const form: ToolDefinition<FormOptions, FormField[]> = {
  id: 'pdf-form',
  lead: 'Preencha os campos de um formulário PDF e baixe o arquivo pronto.',
  input: PDF_INPUT,
  async inspect(file, _kind, signal) {
    const fields = await runPdf('readForm', { file }, { signal })
    if (fields.length === 0) throw new UserError('Este PDF não tem campos de formulário. Para escrever por cima da página, use Editar PDF.')
    return { info: fields, meta: [{ label: 'Campos', value: fields.length === 1 ? '1 campo' : `${fields.length} campos` }] }
  },
  Workspace: FormWorkspace,
  defaults: { fileId: '', values: {}, flatten: false },
  onFiles([item], options) {
    if (!item?.info || item.id === options.fileId) return null
    return { fileId: item.id, values: Object.fromEntries(item.info.map((field) => [field.name, field.value])) }
  },
  fields: [{ type: 'toggle', key: 'flatten', label: 'Travar as respostas', hint: 'Os campos viram texto fixo, que não dá mais para mudar.' }],
  action: 'Salvar formulário',
  busyLabel: 'Preenchendo o formulário',
  doneLabel: 'Formulário preenchido',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blob, replaced, failed } = await runPdf('fillForm', { file, values: options.values, flatten: options.flatten }, { signal, onProgress })
    return {
      files: [{ name: `${baseName(file)}-preenchido.pdf`, blob }],
      notes: [
        ...(replaced > 0 ? ['Algumas letras não existem na fonte do formulário e viraram "?".'] : []),
        ...(failed > 0 ? [`${failed === 1 ? '1 campo não aceitou' : `${failed} campos não aceitaram`} a resposta.`] : []),
      ],
    }
  },
}
