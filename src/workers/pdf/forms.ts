/** Formulários (AcroForm): ler os campos, preencher e, se pedido, transformar em texto fixo. */
import { PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField, type PDFField } from '@cantoo/pdf-lib'
import { toWinAnsi } from '../../core/pdf/elements'
import { UserError } from '../../core/user-error'
import { loadPdf, savePdf } from './load'

export interface FormField {
  name: string
  kind: 'text' | 'check' | 'choice' | 'list'
  value: string
  options?: string[]
  multiline?: boolean
  maxLength?: number
  required: boolean
}

function describe(field: PDFField): FormField | null {
  const base = { name: field.getName(), required: field.isRequired() }
  if (field.isReadOnly()) return null
  if (field instanceof PDFTextField) {
    const maxLength = field.getMaxLength()
    return { ...base, kind: 'text', value: field.getText() ?? '', multiline: field.isMultiline(), ...(maxLength !== undefined && { maxLength }) }
  }
  if (field instanceof PDFCheckBox) return { ...base, kind: 'check', value: field.isChecked() ? 'sim' : '' }
  if (field instanceof PDFRadioGroup) return { ...base, kind: 'choice', value: field.getSelected() ?? '', options: field.getOptions() }
  if (field instanceof PDFDropdown) return { ...base, kind: 'choice', value: field.getSelected()[0] ?? '', options: field.getOptions() }
  if (field instanceof PDFOptionList) return { ...base, kind: 'list', value: field.getSelected()[0] ?? '', options: field.getOptions() }
  return null // botões e assinaturas digitais
}

export async function readForm({ file }: { file: Blob }): Promise<FormField[]> {
  const doc = await loadPdf(file)
  return doc.getForm().getFields().flatMap((field) => describe(field) ?? [])
}

export async function fillForm({ file, values, flatten }: { file: Blob; values: Record<string, string>; flatten: boolean }): Promise<{ blob: Blob; replaced: number; failed: number }> {
  const doc = await loadPdf(file)
  const form = doc.getForm()
  if (form.hasXFA()) form.deleteXFA()
  let replaced = 0
  let failed = 0
  for (const [name, value] of Object.entries(values)) {
    const field = form.getFieldMaybe(name)
    if (!field) continue
    try {
      if (field instanceof PDFTextField) {
        const safe = toWinAnsi(value)
        replaced += safe.replaced
        field.setText(safe.text)
      } else if (field instanceof PDFCheckBox) {
        if (value) field.check()
        else field.uncheck()
      } else if (field instanceof PDFRadioGroup || field instanceof PDFDropdown || field instanceof PDFOptionList) {
        if (value) field.select(value)
        else field.clear()
      }
    } catch (error) {
      failed += 1
      if (import.meta.env.DEV) console.warn(error)
    }
  }
  try {
    form.updateFieldAppearances()
    if (flatten) form.flatten()
  } catch (error) {
    if (import.meta.env.DEV) console.warn(error)
    if (flatten) throw new UserError('Este formulário não pode virar texto fixo. Desligue essa opção e tente de novo.')
  }
  return { blob: await savePdf(doc), replaced, failed }
}
